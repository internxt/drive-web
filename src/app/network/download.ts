import { GetPublicDownloadLink } from 'app/network/types';
import { createDecipheriv, Decipher } from 'crypto';

import { buildProgressStream, joinReadableBinaryStreams } from 'services/stream.service';
import { getFileInfoWithAuth, getFileInfoWithToken, getMirrors, Mirror } from './requests';

import { FileVersionOneError } from '@internxt/sdk/dist/network/download';
import envService from 'services/env.service';

import { generateFileKey, generateFileKeyFromBucketKey } from './crypto';
import downloadFileV2, {
  multipartDownload,
  downloadFileWithLink,
  DownloadFileWithLinkParams,
  multipartDownloadWithLink,
} from './download/v2';
import { FileKey, NetworkCredentials } from 'app/network/types/helper-types';

export type DownloadProgressCallback = (totalBytes: number, downloadedBytes: number) => void;
export type Downloadable = { fileId: string | null; bucketId: string };

interface FileInfo {
  bucket: string;
  mimetype: string;
  filename: string;
  frame: string;
  size: number;
  id: string;
  created: Date;
  hmac: {
    value: string;
    type: string;
  };
  erasure?: {
    type: string;
  };
  index: string;
}

export function getDecryptedStream(
  encryptedContentSlices: ReadableStream<Uint8Array>[],
  decipher: Decipher,
): ReadableStream<Uint8Array> {
  const encryptedStream = joinReadableBinaryStreams(encryptedContentSlices);

  let keepReading = true;

  const decryptedStream = new ReadableStream({
    async pull(controller) {
      if (!keepReading) return;

      const reader = encryptedStream.getReader();
      const status = await reader.read();

      if (status.done) {
        controller.close();
      } else {
        controller.enqueue(decipher.update(status.value));
      }

      reader.releaseLock();
    },
    cancel() {
      keepReading = false;
    },
  });

  return decryptedStream;
}

async function getFileDownloadStream(
  downloadUrls: string[],
  decipher: Decipher,
  abortController?: AbortController,
): Promise<ReadableStream> {
  const encryptedContentParts: ReadableStream<Uint8Array>[] = [];

  for (const downloadUrl of downloadUrls) {
    const useProxy =
      envService.getVariable('dontUseProxy') !== 'true' && !new URL(downloadUrl).hostname.includes('internxt');
    const fetchUrl = (useProxy ? envService.getVariable('proxy') + '/' : '') + downloadUrl;
    const encryptedStream = await fetch(fetchUrl, { signal: abortController?.signal }).then((res) => {
      if (!res.body) {
        throw new Error('No content received');
      }

      return res.body;
    });

    encryptedContentParts.push(encryptedStream);
  }

  return getDecryptedStream(encryptedContentParts, decipher);
}

export interface IDownloadParams {
  bucketId: string;
  fileId: string | null;
  creds?: NetworkCredentials;
  key?: FileKey;
  token?: string;
  encryptionKey?: Buffer;
  /** Gets the link from Drive instead of asking the bridge for it */
  getLink?: GetPublicDownloadLink;
  fileSize?: number;
  options?: {
    notifyProgress: DownloadProgressCallback;
    abortController?: AbortController;
  };
}

interface MetadataRequiredForDownload {
  mirrors: Mirror[];
  fileMeta: FileInfo;
}

async function getRequiredFileMetadataWithToken(
  bucketId: string,
  fileId: string,
  token: string,
): Promise<MetadataRequiredForDownload> {
  const fileMeta: FileInfo = await getFileInfoWithToken(bucketId, fileId, token);
  const mirrors: Mirror[] = await getMirrors(bucketId, fileId, null, token);

  return { fileMeta, mirrors };
}

async function getRequiredFileMetadataWithAuth(
  bucketId: string,
  fileId: string,
  creds: NetworkCredentials,
): Promise<MetadataRequiredForDownload> {
  const fileMeta: FileInfo = await getFileInfoWithAuth(bucketId, fileId, creds);
  const mirrors: Mirror[] = await getMirrors(bucketId, fileId, creds);

  return { fileMeta, mirrors };
}

export function downloadFile(params: IDownloadParams): Promise<ReadableStream<Uint8Array>> {
  if (params.getLink) {
    return downloadFileWithLink(params as DownloadFileWithLinkParams);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const downloadFileV2Promise = downloadFileV2(params as any);

  return downloadFileV2Promise.catch((err) => {
    if (err instanceof FileVersionOneError) {
      return _downloadFile(params);
    }

    throw err;
  });
}

export async function multipartDownloadFile(params: IDownloadParams): Promise<ReadableStream<Uint8Array>> {
  if (params.getLink) {
    return multipartDownloadWithLink(params as DownloadFileWithLinkParams & { fileSize: number });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const downloadMultipartPromise = multipartDownload(params as any);

  return downloadMultipartPromise.catch((err) => {
    if (err instanceof FileVersionOneError) {
      return _downloadFile(params);
    }

    throw err;
  });
}

export async function _downloadFile(params: IDownloadParams): Promise<ReadableStream<Uint8Array>> {
  const { bucketId, fileId, token, creds } = params;

  let metadata: MetadataRequiredForDownload;

  if (creds) {
    metadata = await getRequiredFileMetadataWithAuth(bucketId, fileId ?? '', creds);
  } else if (token) {
    metadata = await getRequiredFileMetadataWithToken(bucketId, fileId ?? '', token);
  } else {
    throw new Error('Download error 1');
  }

  const { mirrors, fileMeta } = metadata;
  const downloadUrls: string[] = mirrors.map((m) => m.url);

  const index = Buffer.from(fileMeta.index, 'hex');
  const iv = index.slice(0, 16);
  let key: Buffer;

  if (params.encryptionKey) {
    key = params.encryptionKey;
  } else if (params.key?.mnemonic) {
    key = await generateFileKey(params.key.mnemonic, bucketId, index);
  } else if (params.key?.bucketKey) {
    key = await generateFileKeyFromBucketKey(params.key.bucketKey, index);
  } else {
    throw new Error('Download error code 1');
  }

  const downloadStream = await getFileDownloadStream(
    downloadUrls,
    createDecipheriv('aes-256-ctr', key, iv),
    params.options?.abortController,
  );

  return buildProgressStream(downloadStream, (readBytes) => {
    params.options?.notifyProgress(metadata.fileMeta.size, readBytes);
  });
}
