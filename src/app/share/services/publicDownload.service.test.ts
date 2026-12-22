import { PublicDownloadLink, PublicDownloadType } from '@internxt/sdk/dist/drive/share/types';
import { SdkFactory } from 'app/core/factory/sdk';
import { getFileHmacFromShardHashes, getRipemd160FromHex, getSha256Hasher } from 'app/crypto/services/utils';
import { shouldUseMultipartDownload } from 'app/network/download/downloadFileBySize';
import { Buffer } from 'buffer';
import { createCipheriv } from 'crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { PublicFilesDownloader } from './publicDownload.service';

vi.mock('app/core/factory/sdk', () => ({ SdkFactory: { getNewApiInstance: vi.fn() } }));
vi.mock('app/network/download/downloadFileBySize', () => ({ shouldUseMultipartDownload: vi.fn(() => false) }));

const SHARING_AUTH = { sharingId: 'sharing-id', code: 'code', accessToken: 'access-token' };
const LINKS_REQUESTED_AT = new Date('2026-12-22T10:00:00.000Z').getTime();
const KEY = Buffer.alloc(32, 1);
const INDEX = Buffer.alloc(32, 2);
const CONTENT = Buffer.from('content of the shared file');

const encrypt = (content: Buffer) => createCipheriv('aes-256-ctr', KEY, INDEX.subarray(0, 16)).update(content);

const createLink = (overrides: Partial<PublicDownloadLink> = {}): PublicDownloadLink => ({
  fileUuid: 'file-uuid',
  urls: ['https://storage.test/file'],
  index: INDEX.toString('hex'),
  encryptionKey: KEY.toString('hex'),
  hmac: null,
  ...overrides,
});

describe('Download of public shared files', () => {
  const payload = { type: PublicDownloadType.File, fileUuids: ['file-uuid', 'other-uuid'], token: 'folder-token' };
  const requestLinks = vi.fn();

  const readContent = async (stream: ReadableStream<Uint8Array>) => {
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      chunks.push(read.value);
    }
    return Buffer.concat(chunks).toString();
  };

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
    requestLinks.mockReset().mockResolvedValue({ links: [createLink(), createLink({ fileUuid: 'other-uuid' })] });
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
      downloader.downloadFile('file-uuid', CONTENT.length),
      downloader.downloadFile('other-uuid', CONTENT.length),
    ]);

    expect(requestLinks).toHaveBeenCalledTimes(1);
    expect(requestLinks).toHaveBeenCalledWith('sharing-id', payload, 'code', 'access-token');
  });

  test('When the links are about to expire, then they are requested again', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(LINKS_REQUESTED_AT);
    const downloader = new PublicFilesDownloader(SHARING_AUTH, payload);
    await downloader.downloadFile('file-uuid', CONTENT.length);

    now.mockReturnValue(LINKS_REQUESTED_AT + 31 * 60 * 1000);
    await downloader.downloadFile('file-uuid', CONTENT.length);

    expect(requestLinks).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });

  test('When a file is not available, then only its download fails', async () => {
    requestLinks.mockResolvedValue({ links: [createLink()] });
    const downloader = new PublicFilesDownloader(SHARING_AUTH, payload);

    await expect(downloader.downloadFile('other-uuid', CONTENT.length)).rejects.toThrow(
      'The shared file is not available',
    );
    const stream = await downloader.downloadFile('file-uuid', CONTENT.length);
    expect(await readContent(stream)).toBe(CONTENT.toString());
  });

  test('When the request fails, then the next attempt requests the links again', async () => {
    requestLinks.mockRejectedValueOnce(new Error('request failed'));
    const downloader = new PublicFilesDownloader(SHARING_AUTH, payload);
    await expect(downloader.downloadFile('file-uuid', CONTENT.length)).rejects.toThrow('request failed');

    const stream = await downloader.downloadFile('file-uuid', CONTENT.length);

    expect(await readContent(stream)).toBe(CONTENT.toString());
  });

  test('When a file is downloaded, then its content is decrypted and its progress is reported over its size', async () => {
    requestLinks.mockResolvedValue({ links: [createLink({ hmac: await getHmac(encrypt(CONTENT)) })] });
    const notifyProgress = vi.fn();

    const stream = await new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile('file-uuid', CONTENT.length, {
      notifyProgress,
    });

    expect(await readContent(stream)).toBe(CONTENT.toString());
    expect(notifyProgress).toHaveBeenLastCalledWith(CONTENT.length, CONTENT.length);
  });

  test('When the content is damaged, then the download fails', async () => {
    givenStorageReturns(Buffer.from('damaged content'));
    requestLinks.mockResolvedValue({ links: [createLink({ hmac: await getHmac(encrypt(CONTENT)) })] });

    const stream = await new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile('file-uuid', CONTENT.length);

    await expect(readContent(stream)).rejects.toThrow('File integrity check failed');
  });

  test('When a file is large, then it is downloaded in chunks and decrypted', async () => {
    vi.mocked(shouldUseMultipartDownload).mockReturnValueOnce(true);
    const fetchMock = givenStorageReturns(encrypt(CONTENT));

    const stream = await new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile('file-uuid', CONTENT.length);

    expect(await readContent(stream)).toBe(CONTENT.toString());
    expect(fetchMock.mock.calls[0][1].headers.Range).toBe(`bytes=0-${CONTENT.length - 1}`);
  });

  test('When a large file is split in several urls, then they are joined in order', async () => {
    vi.mocked(shouldUseMultipartDownload).mockReturnValueOnce(true);
    const encrypted = encrypt(CONTENT);
    const urls = ['https://storage.test/1', 'https://storage.test/2'];
    requestLinks.mockResolvedValue({ links: [createLink({ urls })] });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(new Uint8Array(encrypted.subarray(0, 10))))
      .mockResolvedValueOnce(new Response(new Uint8Array(encrypted.subarray(10))));
    vi.stubGlobal('fetch', fetchMock);

    const stream = await new PublicFilesDownloader(SHARING_AUTH, payload).downloadFile('file-uuid', CONTENT.length);

    expect(await readContent(stream)).toBe(CONTENT.toString());
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(urls);
  });
});
