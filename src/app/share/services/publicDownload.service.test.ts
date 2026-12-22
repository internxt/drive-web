import { PublicDownloadLink, PublicDownloadType } from '@internxt/sdk/dist/drive/share/types';
import { SdkFactory } from 'app/core/factory/sdk';
import { getFileHmacFromShardHashes, getRipemd160FromHex, getSha256Hasher } from 'app/crypto/services/utils';
import { MIN_DOWNLOAD_MULTIPART_SIZE } from 'app/network/networkConstants';
import { downloadFile, multipartDownloadFile } from 'app/network/download';
import { SharedFileNotAvailableError } from 'app/network/errors/download.errors';
import { Buffer } from 'buffer';
import { createCipheriv } from 'crypto';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { PublicDownloadLinks } from './publicDownload.service';

vi.mock('app/core/factory/sdk', () => ({ SdkFactory: { getNewApiInstance: vi.fn() } }));

const ACCESS = { sharingId: 'sharing-id', code: 'code', accessToken: 'access-token' };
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

describe('Links of public shared files', () => {
  const payload = { type: PublicDownloadType.File, fileUuids: ['file-uuid', 'other-uuid'], token: 'folder-token' };
  const requestLinks = vi.fn();

  beforeEach(() => {
    requestLinks.mockReset().mockResolvedValue({ links: [createLink(), createLink({ fileUuid: 'other-uuid' })] });
    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: () => ({ getPublicDownloadLinks: requestLinks }),
    } as never);
  });

  test('When several files need their link, then all the links are requested once', async () => {
    const downloadLinks = new PublicDownloadLinks(ACCESS, payload);

    const links = await Promise.all([downloadLinks.getLink('file-uuid'), downloadLinks.getLink('other-uuid')]);

    expect(links.map(({ fileUuid }) => fileUuid)).toEqual(['file-uuid', 'other-uuid']);
    expect(requestLinks).toHaveBeenCalledTimes(1);
    expect(requestLinks).toHaveBeenCalledWith('sharing-id', payload, 'code', 'access-token');
  });

  test('When the links are about to expire, then they are requested again', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(0);
    const downloadLinks = new PublicDownloadLinks(ACCESS, payload);
    await downloadLinks.getLink('file-uuid');

    now.mockReturnValue(31 * 60 * 1000);
    await downloadLinks.getLink('file-uuid');

    expect(requestLinks).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });

  test('When a file is not available, then an error is thrown', async () => {
    requestLinks.mockResolvedValue({ links: [] });
    const downloadLinks = new PublicDownloadLinks(ACCESS, payload);

    await expect(downloadLinks.getLink('file-uuid')).rejects.toThrow(SharedFileNotAvailableError);
  });

  test('When the request fails, then the next attempt requests the links again', async () => {
    requestLinks.mockRejectedValueOnce(new Error('request failed'));
    const downloadLinks = new PublicDownloadLinks(ACCESS, payload);
    await expect(downloadLinks.getLink('file-uuid')).rejects.toThrow('request failed');

    const link = await downloadLinks.getLink('file-uuid');

    expect(link.fileUuid).toBe('file-uuid');
  });
});

describe('Download of public shared files', () => {
  const FILE = { bucketId: 'a'.repeat(24), fileId: 'b'.repeat(24) };

  const readContent = async (stream: ReadableStream<Uint8Array>) => {
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      chunks.push(read.value);
    }
    return Buffer.concat(chunks).toString();
  };

  const givenStorageReturns = (...contents: Buffer[]) => {
    const fetchMock = vi.fn();
    contents.forEach((content) => fetchMock.mockResolvedValueOnce(new Response(new Uint8Array(content))));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  const getHmac = async (encrypted: Buffer) => {
    const hasher = await getSha256Hasher();
    const sha256 = hasher.init().update(encrypted).digest();
    return getFileHmacFromShardHashes(KEY, [await getRipemd160FromHex(sha256)]);
  };

  test('When a file is downloaded, then its content is decrypted', async () => {
    const encrypted = encrypt(CONTENT);
    givenStorageReturns(encrypted);
    const link = createLink({ hmac: await getHmac(encrypted) });

    const stream = await downloadFile({ ...FILE, getLink: async () => link });

    expect(await readContent(stream)).toBe(CONTENT.toString());
  });

  test('When the content is damaged, then the download fails', async () => {
    givenStorageReturns(Buffer.from('damaged content'));
    const link = createLink({ hmac: await getHmac(encrypt(CONTENT)) });

    const stream = await downloadFile({ ...FILE, getLink: async () => link });

    await expect(readContent(stream)).rejects.toThrow('File integrity check failed');
  });

  test('When a file is split in parts, then they are joined in order whatever its size', async () => {
    const encrypted = encrypt(CONTENT);
    const fetchMock = givenStorageReturns(encrypted.subarray(0, 10), encrypted.subarray(10));
    const link = createLink({ urls: ['https://storage.test/1', 'https://storage.test/2'] });

    const stream = await multipartDownloadFile({
      ...FILE,
      getLink: async () => link,
      fileSize: MIN_DOWNLOAD_MULTIPART_SIZE,
    });

    expect(await readContent(stream)).toBe(CONTENT.toString());
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(link.urls);
  });

  test('When a file is large, then it is downloaded in chunks and decrypted', async () => {
    const fetchMock = givenStorageReturns(encrypt(CONTENT));

    const stream = await multipartDownloadFile({
      ...FILE,
      getLink: async () => createLink(),
      fileSize: CONTENT.length,
    });

    expect(await readContent(stream)).toBe(CONTENT.toString());
    expect(fetchMock.mock.calls[0][1].headers.Range).toBe(`bytes=0-${CONTENT.length - 1}`);
  });

  test('When a file is downloaded, then its progress is reported over its size', async () => {
    givenStorageReturns(encrypt(CONTENT));
    const notifyProgress = vi.fn();

    const stream = await downloadFile({
      ...FILE,
      getLink: async () => createLink(),
      fileSize: CONTENT.length,
      options: { notifyProgress },
    });
    await readContent(stream);

    expect(notifyProgress).toHaveBeenLastCalledWith(CONTENT.length, CONTENT.length);
  });
});
