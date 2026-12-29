import { afterEach, describe, test, expect, vi } from 'vitest';

vi.mock('./download/v2');
vi.mock('./requests');
vi.mock('./crypto');
vi.mock('services/stream.service');
vi.mock('services/env.service');

import { createCipheriv } from 'crypto';
import { buildProgressStream, joinReadableBinaryStreams } from 'services/stream.service';
import { generateFileKey } from './crypto';
import { _downloadFile, multipartDownloadFile, IDownloadParams } from './download';
import { DownloadFailedWithUnknownError } from './errors/download.errors';
import { getFileInfoWithAuth, getMirrors } from './requests';

describe('Multipart Download File', () => {
  test('When multipart download is called, then it is called with correct params', async () => {
    const mockStream = new ReadableStream();
    const params: IDownloadParams & { fileSize?: number } = {
      bucketId: 'test-bucket',
      fileId: 'test-file',
      creds: { user: 'test-user', pass: 'test-pass' },
      key: { mnemonic: 'test mnemonic' },
      fileSize: 1024,
      options: {
        notifyProgress: vi.fn(),
        abortController: new AbortController(),
      },
    };

    const { multipartDownload } = await import('./download/v2');
    vi.mocked(multipartDownload).mockResolvedValue(mockStream);

    const result = await multipartDownloadFile(params);

    expect(multipartDownload).toHaveBeenCalledWith(params);
    expect(result).toStrictEqual(mockStream);
  });

  test('When there is an unknown error, then an error indicating so is thrown', async () => {
    const unknownError = new DownloadFailedWithUnknownError(500);
    const params: IDownloadParams & { fileSize?: number } = {
      bucketId: 'test-bucket',
      fileId: 'test-file',
      creds: { user: 'test-user', pass: 'test-pass' },
      key: { mnemonic: 'test mnemonic' },
      fileSize: 1024,
      options: {
        notifyProgress: vi.fn(),
        abortController: new AbortController(),
      },
    };

    const { multipartDownload } = await import('./download/v2');
    vi.mocked(multipartDownload).mockRejectedValue(unknownError);

    await expect(multipartDownloadFile(params)).rejects.toThrow(unknownError);
    expect(multipartDownload).toHaveBeenCalledWith(params);
  });
});

describe('Download of old files (version 1)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('When an old file is downloaded, then its content is decrypted', async () => {
    const fileKey = Buffer.alloc(32, 1);
    const index = Buffer.alloc(32, 2);
    const content = 'content of an old file';
    const encryptedContent = createCipheriv('aes-256-ctr', fileKey, index.subarray(0, 16)).update(content);
    vi.mocked(getFileInfoWithAuth).mockResolvedValue({ index: index.toString('hex') } as never);
    vi.mocked(getMirrors).mockResolvedValue([{ url: 'https://storage.internxt.test/file' }] as never);
    vi.mocked(generateFileKey).mockResolvedValue(fileKey);
    vi.mocked(joinReadableBinaryStreams).mockImplementation(([stream]) => stream);
    vi.mocked(buildProgressStream).mockImplementation((stream) => stream);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new Uint8Array(encryptedContent))));

    const stream = await _downloadFile({
      bucketId: 'test-bucket',
      fileId: 'test-file',
      creds: { user: 'test-user', pass: 'test-pass' },
      key: { mnemonic: 'test mnemonic' },
    });

    expect(await new Response(stream).text()).toBe(content);
  });
});
