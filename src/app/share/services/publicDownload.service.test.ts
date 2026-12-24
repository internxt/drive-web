import { PublicDownloadLink, PublicDownloadType } from '@internxt/sdk/dist/drive/share/types';
import { AppError } from '@internxt/sdk';
import { SdkFactory } from 'app/core/factory/sdk';
import { getFileHmacFromShardHashes, getRipemd160FromHex, getSha256Hasher } from 'app/crypto/services/utils';
import { shouldUseMultipartDownload } from 'app/network/download/downloadFileBySize';
import { Buffer } from 'buffer';
import { createCipheriv } from 'crypto';
import { v7 as uuidV7 } from 'uuid';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PublicFilesDownloader } from './publicDownload.service';

vi.mock('app/core/factory/sdk', () => ({ SdkFactory: { getNewApiInstance: vi.fn() } }));
vi.mock('app/network/download/downloadFileBySize', () => ({ shouldUseMultipartDownload: vi.fn(() => false) }));

const SHARING_ID = uuidV7();
const FILE_UUID = uuidV7();
const OTHER_FILE_UUID = uuidV7();
const SHARING_AUTH = { sharingId: SHARING_ID, code: 'code', accessToken: 'access-token' };
const LINKS_REQUESTED_AT = new Date('2026-12-22T10:00:00.000Z').getTime();
const KEY = Buffer.alloc(32, 1);
const INDEX = Buffer.alloc(32, 2);
const CONTENT = Buffer.from('content of the shared file');

const encrypt = (content: Buffer) => createCipheriv('aes-256-ctr', KEY, INDEX.subarray(0, 16)).update(content);

const createLink = (overrides: Partial<PublicDownloadLink> = {}): PublicDownloadLink => ({
  fileUuid: FILE_UUID,
  urls: ['https://storage.test/file'],
  index: INDEX.toString('hex'),
  encryptionKey: KEY.toString('hex'),
  hmac: null,
  ...overrides,
});

describe('Download of public shared files', () => {
  const payload = { type: PublicDownloadType.File, fileUuids: [FILE_UUID, OTHER_FILE_UUID], token: 'folder-token' };
  const requestLinks = vi.fn();

  const readContent = (stream: ReadableStream<Uint8Array>) => new Response(stream).text();

  const givenStorageReturns = (content: Buffer) => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response(new Uint8Array(content)));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  const getHmac = async (encrypted: Buffer) => {
    const hasher = await getSha256Hasher();
    const sha256 = hasher.init().update(encrypted).digest();
    return getFileHmacFromShardHashes(KEY, [await getRipemd160FromHex(sha256)]);
  };

  beforeEach(() => {
    requestLinks.mockResolvedValue({ links: [createLink(), createLink({ fileUuid: OTHER_FILE_UUID })], failed: [] });
    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: () => ({ getPublicDownloadLinks: requestLinks }),
    } as never);
    givenStorageReturns(encrypt(CONTENT));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('When several files are downloaded, then all their links are requested once', async () => {
    const downloader = new PublicFilesDownloader(SHARING_AUTH, payload);

    await Promise.all([
      downloader.downloadFile(FILE_UUID, CONTENT.length),
      downloader.downloadFile(OTHER_FILE_UUID, CONTENT.length),
    ]);

    expect(requestLinks).toHaveBeenCalledTimes(1);
    expect(requestLinks).toHaveBeenCalledWith(SHARING_ID, payload, 'code', 'access-token');
  });

  test('When the links are about to expire, then they are requested again', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(LINKS_REQUESTED_AT);
    const downloader = new PublicFilesDownloader(SHARING_AUTH, payload);
    await downloader.downloadFile(FILE_UUID, CONTENT.length);

    now.mockReturnValue(LINKS_REQUESTED_AT + 31 * 60 * 1000);
    await downloader.downloadFile(FILE_UUID, CONTENT.length);

    expect(requestLinks).toHaveBeenCalledTimes(2);
  });

  test('When a file is not available, then only its download fails', async () => {
    requestLinks.mockResolvedValue({ links: [createLink()], failed: [] });
    const downloader = new PublicFilesDownloader(SHARING_AUTH, payload);

    await expect(downloader.downloadFile(OTHER_FILE_UUID, CONTENT.length)).rejects.toThrow(
      'The shared file is not available',
    );
    const stream = await downloader.downloadFile(FILE_UUID, CONTENT.length);
    expect(await readContent(stream)).toBe(CONTENT.toString());
  });

  test('When the link of a file fails, then only that link is requested again and the other files do not wait for it', async () => {
    let resolveRetry: (response: unknown) => void = () => undefined;
    requestLinks
      .mockResolvedValueOnce({ links: [createLink()], failed: [OTHER_FILE_UUID] })
      .mockReturnValueOnce(new Promise((resolve) => (resolveRetry = resolve)));
    const downloader = new PublicFilesDownloader(SHARING_AUTH, payload);

    const failedFileDownload = downloader.downloadFile(OTHER_FILE_UUID, CONTENT.length);
    const stream = await downloader.downloadFile(FILE_UUID, CONTENT.length);
    expect(await readContent(stream)).toBe(CONTENT.toString());

    resolveRetry({ links: [createLink({ fileUuid: OTHER_FILE_UUID })], failed: [] });
    expect(await readContent(await failedFileDownload)).toBe(CONTENT.toString());
    expect(requestLinks).toHaveBeenCalledTimes(2);
    expect(requestLinks).toHaveBeenLastCalledWith(
      SHARING_ID,
      { ...payload, fileUuids: [OTHER_FILE_UUID] },
      'code',
      'access-token',
    );
  });

  test('When all the links fail with a server error, then they are requested once more', async () => {
    requestLinks.mockReset();
    requestLinks
      .mockRejectedValueOnce(new AppError('Server error', 500))
      .mockResolvedValueOnce({ links: [createLink()], failed: [] });

    const stream = await new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile(FILE_UUID, CONTENT.length);

    expect(await readContent(stream)).toBe(CONTENT.toString());
    expect(requestLinks).toHaveBeenCalledTimes(2);
  });

  test('When the server error persists, then the download fails after one retry', async () => {
    requestLinks.mockReset();
    requestLinks.mockRejectedValue(new AppError('Server error', 500));

    await expect(
      new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile(FILE_UUID, CONTENT.length),
    ).rejects.toThrow('Server error');
    expect(requestLinks).toHaveBeenCalledTimes(2);
  });

  test('When the request is rejected, then it is not retried', async () => {
    requestLinks.mockReset();
    requestLinks.mockRejectedValue(new AppError('Forbidden', 403));

    await expect(
      new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile(FILE_UUID, CONTENT.length),
    ).rejects.toThrow('Forbidden');
    expect(requestLinks).toHaveBeenCalledTimes(1);
  });

  test('When the request fails, then the next attempt requests the links again', async () => {
    requestLinks.mockRejectedValueOnce(new Error('request failed'));
    const downloader = new PublicFilesDownloader(SHARING_AUTH, payload);
    await expect(downloader.downloadFile(FILE_UUID, CONTENT.length)).rejects.toThrow('request failed');

    const stream = await downloader.downloadFile(FILE_UUID, CONTENT.length);

    expect(await readContent(stream)).toBe(CONTENT.toString());
  });

  test('When a file is downloaded, then its content is decrypted and its progress is reported over its size', async () => {
    requestLinks.mockResolvedValue({ links: [createLink({ hmac: await getHmac(encrypt(CONTENT)) })], failed: [] });
    const notifyProgress = vi.fn();

    const stream = await new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile(FILE_UUID, CONTENT.length, {
      notifyProgress,
    });

    expect(await readContent(stream)).toBe(CONTENT.toString());
    expect(notifyProgress).toHaveBeenLastCalledWith(CONTENT.length, CONTENT.length);
  });

  test('When the content is damaged, then the download fails', async () => {
    requestLinks.mockResolvedValue({ links: [createLink({ hmac: 'hmac-of-the-original-content' })], failed: [] });

    const stream = await new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile(FILE_UUID, CONTENT.length);

    await expect(stream.pipeTo(new WritableStream())).rejects.toThrow('File integrity check failed');
  });

  test('When a file is large, then it is downloaded in chunks and decrypted', async () => {
    vi.mocked(shouldUseMultipartDownload).mockReturnValueOnce(true);
    const fetchMock = givenStorageReturns(encrypt(CONTENT));

    const stream = await new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile(FILE_UUID, CONTENT.length);

    expect(await readContent(stream)).toBe(CONTENT.toString());
    expect(fetchMock.mock.calls[0][1].headers.Range).toBe(`bytes=0-${CONTENT.length - 1}`);
  });

  test('When a large file is split in several urls, then they are joined in order', async () => {
    vi.mocked(shouldUseMultipartDownload).mockReturnValueOnce(true);
    const encrypted = encrypt(CONTENT);
    const urls = ['https://storage.test/1', 'https://storage.test/2'];
    requestLinks.mockResolvedValue({ links: [createLink({ urls })], failed: [] });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(new Uint8Array(encrypted.subarray(0, 10))))
      .mockResolvedValueOnce(new Response(new Uint8Array(encrypted.subarray(10))));
    vi.stubGlobal('fetch', fetchMock);

    const stream = await new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile(FILE_UUID, CONTENT.length);

    expect(await readContent(stream)).toBe(CONTENT.toString());
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(urls);
  });
});
