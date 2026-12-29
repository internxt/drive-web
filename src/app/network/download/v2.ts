import { Network } from '@internxt/sdk/dist/network';
import packageJson from '../../../../package.json';
import { getSha256 } from '../../crypto/services/utils';
import { NetworkFacade } from '../NetworkFacade';
import envService from 'services/env.service';
import { MultipartDownload } from './MultipartDownload';
import { NetworkCredentials } from 'app/network/types/helper-types';

type DownloadProgressCallback = (totalBytes: number, downloadedBytes: number) => void;
type FileStream = ReadableStream<Uint8Array>;
type DownloadFileResponse = Promise<FileStream>;
export type DownloadFileOptions = { notifyProgress: DownloadProgressCallback; abortController?: AbortController };

interface DownloadFileParams {
  bucketId: string;
  fileId: string;
  options?: DownloadFileOptions;
}

interface DownloadOwnFileWithMnemonicParams extends DownloadFileParams {
  creds: NetworkCredentials;
  key: { mnemonic: string; bucketKey?: never };
}

interface DownloadOwnFileWithBucketKeyParams extends DownloadFileParams {
  creds: NetworkCredentials;
  key: { bucketKey: Buffer; mnemonic?: never };
}

type DownloadFileFunction = (
  params: DownloadOwnFileWithMnemonicParams | DownloadOwnFileWithBucketKeyParams,
) => DownloadFileResponse;

const createNetworkFacade = (auth: { username: string; password: string }): NetworkFacade =>
  new NetworkFacade(
    Network.client(
      envService.getVariable('storjBridge'),
      {
        clientName: 'drive-web',
        clientVersion: packageJson.version,
      },
      {
        bridgeUser: auth.username,
        userId: auth.password,
      },
    ),
  );

async function getAuthFromCredentials(creds: NetworkCredentials): Promise<{ username: string; password: string }> {
  return {
    username: creds.user,
    password: await getSha256(creds.pass),
  };
}

const downloadOwnFile = async (params: DownloadOwnFileWithMnemonicParams) => {
  const {
    bucketId,
    fileId,
    key: { mnemonic },
    options,
  } = params;
  const auth = await getAuthFromCredentials(params.creds);

  return createNetworkFacade(auth).download(bucketId, fileId, mnemonic, {
    downloadingCallback: options?.notifyProgress,
    abortController: options?.abortController,
  });
};

const downloadOwnFileWithBucketKey = async (params: DownloadOwnFileWithBucketKeyParams) => {
  const {
    bucketId,
    fileId,
    key: { bucketKey },
    options,
  } = params;
  const auth = await getAuthFromCredentials(params.creds);

  return createNetworkFacade(auth).downloadWithBucketKey(bucketId, fileId, bucketKey, {
    downloadingCallback: options?.notifyProgress,
    abortController: options?.abortController,
  });
};

async function multipartDownloadOwnFile(
  params: DownloadOwnFileWithMnemonicParams & { fileSize: number },
): Promise<FileStream> {
  const {
    bucketId,
    fileId,
    key: { mnemonic },
    fileSize,
    options,
  } = params;
  const auth = await getAuthFromCredentials(params.creds);

  return new MultipartDownload(createNetworkFacade(auth)).downloadFile({
    bucketId,
    fileId,
    mnemonic,
    fileSize,
    options: {
      downloadingCallback: options?.notifyProgress,
      abortController: options?.abortController,
    },
  });
}

async function multipartDownloadOwnFileWithBucketKey(
  params: DownloadOwnFileWithBucketKeyParams & { fileSize: number },
): Promise<FileStream> {
  const {
    bucketId,
    fileId,
    key: { bucketKey },
    fileSize,
    options,
  } = params;
  const auth = await getAuthFromCredentials(params.creds);

  return new MultipartDownload(createNetworkFacade(auth)).downloadFile({
    bucketId,
    fileId,
    mnemonic: '',
    fileSize,
    options: {
      bucketKey,
      downloadingCallback: options?.notifyProgress,
      abortController: options?.abortController,
    },
  });
}

export async function multipartDownload(
  params: (DownloadOwnFileWithMnemonicParams | DownloadOwnFileWithBucketKeyParams) & {
    fileSize: number;
  },
): Promise<FileStream> {
  const isOwnFileDownload = Boolean(params.creds && params.key.mnemonic);
  const isOwnFileWithBucketKeyDownload = Boolean(params.creds && params.key.bucketKey);

  if (isOwnFileDownload) {
    return multipartDownloadOwnFile(params as DownloadOwnFileWithMnemonicParams & { fileSize: number });
  } else if (isOwnFileWithBucketKeyDownload) {
    return multipartDownloadOwnFileWithBucketKey(params as DownloadOwnFileWithBucketKeyParams & { fileSize: number });
  } else {
    throw new Error('DOWNLOAD ERRNO. 0');
  }
}

export async function downloadChunkFile(
  params: DownloadOwnFileWithMnemonicParams & { chunkStart: number; chunkEnd: number },
): Promise<FileStream> {
  const {
    bucketId,
    fileId,
    key: { mnemonic },
    chunkStart,
    chunkEnd,
    options,
  } = params;
  const auth = await getAuthFromCredentials(params.creds);

  return createNetworkFacade(auth).downloadChunk({
    bucketId,
    fileId,
    mnemonic,
    chunkStart,
    chunkEnd,
    options: {
      downloadingCallback: options?.notifyProgress,
      abortController: options?.abortController,
    },
  });
}

const downloadFile: DownloadFileFunction = (params) => {
  if (params.creds && params.key.mnemonic) {
    return downloadOwnFile(params as DownloadOwnFileWithMnemonicParams);
  } else if (params.creds && params.key.bucketKey) {
    return downloadOwnFileWithBucketKey(params as DownloadOwnFileWithBucketKeyParams);
  } else {
    throw new Error('DOWNLOAD ERRNO. 0');
  }
};

export default downloadFile;
