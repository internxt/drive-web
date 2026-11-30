/**
 * @jest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach, beforeAll, test } from 'vitest';
import { Buffer } from 'buffer';
import { generateNewKeys } from '../../crypto/services/pgp.service';

import { UserSettings } from '@internxt/sdk/dist/shared/types/userSettings';
import { downloadFolderAsZip } from 'app/drive/services/folder.service';
import downloadService from 'app/drive/services/download.service';
import { DownloadSupport, downloadToFs, getDownloadSupport } from 'app/drive/services/download.service/downloadFile';
import { downloadFile, multipartDownloadFile } from 'app/network/download';
import { MIN_DOWNLOAD_MULTIPART_SIZE } from 'app/network/networkConstants';
import { FlatFolderZip } from 'services/zip.service';
import { SdkFactory } from '../../core/factory/sdk';
import { AdvancedSharedItem, PublicShareAccess } from '../types';
import shareService, {
  derivePublicSharingKey,
  downloadPublicSharedFile,
  downloadPublicSharedFolder,
  downloadPublicSharedFolderFile,
  downloadPublicSharedItems,
  downloadPublicSharedThumbnail,
  getPublicShareLink,
  PublicSharedFile,
} from './share.service';
import { decryptMnemonic } from './share.crypto';
import { stringUtils, aes } from '@internxt/lib';
import notificationsService from 'app/notifications/services/notifications.service';
import { SharedFiles, SharingMeta } from '@internxt/sdk/dist/drive/share/types';
import { generateFileBucketKey } from 'app/network/crypto';
import { domainManager } from './DomainManager';
import { copyTextToClipboard } from 'utils/copyToClipboard.utils';
import referralService from 'services/referral.service';
import { ToastType } from 'app/notifications/services/notifications.service';
import encryptedStorageService from 'services/encrypted-storage.service';
import { encryptMnemonic } from './share.crypto';

vi.mock('utils/copyToClipboard.utils', () => ({
  copyTextToClipboard: vi.fn(),
}));

vi.mock('services/referral.service', () => ({
  default: {
    trackShareCreated: vi.fn(),
  },
}));

vi.mock('utils', () => ({
  generateCaptchaToken: vi.fn(() => 'mocked-captcha-token'),
}));

vi.mock('app/network/download', () => ({
  downloadFile: vi.fn(),
  downloadFileWithBucketKey: vi.fn(),
  multipartDownloadFile: vi.fn(),
  getDecryptedStream: vi.fn(),
  FileVersionOneError: class FileVersionOneError extends Error {},
}));

vi.mock('app/drive/services/download.service', () => ({
  default: {
    downloadFileFromBlob: vi.fn(),
  },
}));

vi.mock('app/drive/services/download.service/downloadFile', () => ({
  DownloadSupport: { StreamApi: 'StreamApi', PartialStreamApi: 'PartialStreamApi', Blob: 'Blob' },
  downloadToFs: vi.fn(),
  getDownloadSupport: vi.fn(),
}));

vi.mock('services/zip.service', () => ({
  FlatFolderZip: vi.fn().mockImplementation(function () {
    return {
      addFile: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
    };
  }),
  createFolderWithFilesWritable: vi.fn(),
}));

vi.mock('app/drive/services/folder.service', () => ({
  default: {},
  downloadFolderAsZip: vi.fn(),
  createFilesIterator: vi.fn(),
  createFoldersIterator: vi.fn(),
  checkIfCachedSourceIsOlder: vi.fn(),
}));
vi.mock('../../core/factory/sdk', () => ({
  SdkFactory: {
    getNewApiInstance: vi.fn(() => ({
      createShareClient: vi.fn(),
    })),
  },
}));
vi.mock('services/error.service', () => ({
  default: {
    castError: vi.fn().mockImplementation((e) => ({
      message: typeof e === 'string' ? e : e.message || 'Default error message',
      requestId: 'test-request-id',
    })),
    reportError: vi.fn(),
  },
}));
vi.mock('services/encrypted-storage.service', () => ({
  default: {
    getUser: vi.fn(),
  },
}));
vi.mock('services/workspace.service', () => ({
  default: {
    getAllWorkspaceTeamSharedFolderFolders: vi.fn(),
    getAllWorkspaceTeamSharedFolderFiles: vi.fn(),
  },
}));
vi.mock('./DomainManager', () => ({ domainManager: { getDomainsList: vi.fn() } }));

describe('Encryption and Decryption', () => {
  beforeAll(() => {
    globalThis.Buffer = Buffer;
  });

  beforeEach(() => {
    vi.resetModules();
  });

  it('should return the same UUID if the input is a valid UUIDv4', () => {
    const validUuid = 'f32a91da-c799-4e13-aa17-8c4d9e0323c9';
    const result = stringUtils.decodeV4Uuid(validUuid);
    expect(result).toBe(validUuid);
  });

  it('should convert a Base64 URL-safe string to a UUID if the input is not a valid UUIDv4', () => {
    const base64UrlSafeString = '8yqR2seZThOqF4xNngMjyQ';
    const expectedUuid = 'f32a91da-c799-4e13-aa17-8c4d9e0323c9';

    const result = stringUtils.decodeV4Uuid(base64UrlSafeString);
    expect(result).toBe(expectedUuid);
  });

  it('should encode a valid UUID to a Base64 URL-safe string', () => {
    const validUuid = 'f32a91da-c799-4e13-aa17-8c4d9e0323c9';
    const expectedEncodedString = '8yqR2seZThOqF4xNngMjyQ';

    const result = stringUtils.encodeV4Uuid(validUuid);

    expect(result).toBe(expectedEncodedString);
  });

  it('should throw an error for an invalid UUID format', () => {
    const invalidUuid = 'invalid-uuid-string';
    expect(() => stringUtils.encodeV4Uuid(invalidUuid)).toThrowError();
  });
});

describe('Inviting user to Shared Folder', () => {
  const mockProps = {
    itemId: 'test-item-id',
    itemType: 'folder' as const,
    sharedWith: 'user@example.com',
    encryptionKey: 'test-encryption-key',
    encryptionAlgorithm: 'test-algorithm',
    roleId: 'test-role-id',
    notifyUser: true,
    notificationMessage: 'You have been invited',
  };

  const mockSharingInvite = {
    id: 'invite-id',
    itemId: 'test-item-id',
    itemType: 'folder',
    sharedWith: 'user@example.com',
    encryptionKey: 'test-encryption-key',
    encryptionAlgorithm: 'test-algorithm',
    roleId: 'test-role-id',
    type: 'SELF',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  test('When inviting a user, then the captcha token should be generated and included when creating the client', async () => {
    const { generateCaptchaToken } = await import('utils');
    const { SdkFactory } = await import('../../core/factory/sdk');
    const { inviteUserToSharedFolder } = await import('./share.service');

    const mockInviteUserToSharedFolderFn = vi.fn().mockResolvedValue(mockSharingInvite);
    const mockCreateShareClientFn = vi.fn(() => ({
      inviteUserToSharedFolder: mockInviteUserToSharedFolderFn,
    }));

    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: mockCreateShareClientFn,
    } as any);

    await inviteUserToSharedFolder(mockProps);

    expect(generateCaptchaToken).toHaveBeenCalledTimes(1);
    expect(mockCreateShareClientFn).toHaveBeenCalledWith('mocked-captcha-token');
    expect(mockInviteUserToSharedFolderFn).toHaveBeenCalledWith({ ...mockProps });
  });

  test('When an error occurs while inviting a user, then an error indicating so is thrown', async () => {
    const { SdkFactory } = await import('../../core/factory/sdk');
    const { inviteUserToSharedFolder } = await import('./share.service');
    const errorService = (await import('services/error.service')).default;

    const originalError = new Error('API Error');
    const mockInviteUserToSharedFolderFn = vi.fn().mockRejectedValue(originalError);
    const mockCreateShareClientFn = vi.fn(() => ({
      inviteUserToSharedFolder: mockInviteUserToSharedFolderFn,
    }));

    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: mockCreateShareClientFn,
    } as any);

    await expect(inviteUserToSharedFolder(mockProps)).rejects.toEqual(
      expect.objectContaining({ message: originalError.message }),
    );
    expect(errorService.castError).toHaveBeenCalledWith(originalError);
  });
});

describe('Get shared link', () => {
  test('When an error occurs fetching a shared link, then a notification is shown', async () => {
    vi.spyOn(shareService, 'createPublicSharingItem').mockRejectedValue(new Error('Unexpected error'));
    const showNotificationSpy = vi.spyOn(notificationsService, 'show');

    await getPublicShareLink('uuid', 'file');

    expect(showNotificationSpy).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'test-request-id' }));
  });
});

describe('Get public shared link', async () => {
  beforeAll(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  const bucket = 'test bucket';
  const mnemonic = 'test mnemonic';
  const mockPlainCode = 'mock plain code';
  const bucketKey = await generateFileBucketKey(mnemonic, bucket);
  const bucketKeyHex = Buffer.from(bucketKey.subarray(0, 32)).toString('hex');
  const encryptedCode = aes.encrypt(mockPlainCode, bucketKeyHex);

  const mockSharedFile = {
    bucket,
  } as SharedFiles;

  const validSharingId = 'f32a91da-c799-4e13-aa17-8c4d9e0323c9';

  const mockSharingMeta = {
    id: validSharingId,
    itemId: 'mock item id',
    itemType: 'file',
    ownerId: 'mock owner id',
    sharedWith: 'user id',
    encryptionKey: 'mock encryption key',
    encryptedCode: encryptedCode,
    encryptedPassword: null,
    encryptionAlgorithm: 'inxt-v3',
    createdAt: new Date(),
    updatedAt: new Date(),
    type: 'public',
    item: mockSharedFile,
    itemToken: 'mock token',
  } as SharingMeta;

  test('When encrypted code does no change, do not decrypt code', async () => {
    vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue({ bucket, mnemonic } as UserSettings);
    const spyDecrypt = vi.spyOn(aes, 'decrypt');

    const { SdkFactory } = await import('../../core/factory/sdk');
    const mockCreatePublicSharingItemFn = vi.fn(async (payload) => {
      return {
        ...mockSharingMeta,
        encryptedCode: payload.encryptedCode,
      };
    });

    const mockCreateShareClientFn = vi.fn(() => ({
      createSharing: mockCreatePublicSharingItemFn,
    }));

    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: mockCreateShareClientFn,
    } as any);

    const { createPublicShareFromOwnerUser } = await import('./share.service');
    const { publicSharingItemData, plainCode } = await createPublicShareFromOwnerUser('uuid', 'file');

    expect(plainCode).toBeDefined();
    expect(publicSharingItemData).toBeDefined();
    expect(spyDecrypt).not.toHaveBeenCalled();
  });

  test('When user is invited and mnemonic is available in sharing v2, decrypt the mnemonic and use it', async () => {
    const keys = await generateNewKeys();
    const publicKeyInBase64 = keys.publicKeyArmored;
    const publicKyberKeyBase64 = keys.publicKyberKeyBase64;
    vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue({
      bucket,
      mnemonic,
      uuid: 'test-uuid',
      keys: {
        ecc: {
          publicKey: keys.publicKeyArmored,
          privateKey: Buffer.from(keys.privateKeyArmored).toString('base64'),
        },
        kyber: {
          publicKey: keys.publicKyberKeyBase64,
          privateKey: keys.privateKyberKeyBase64,
        },
      },
    } as UserSettings);
    const spyDecrypt = vi.spyOn(aes, 'decrypt');
    const mockDifferentMnemonic = 'mock mnemonic';
    const encryptedMnemonic = await encryptMnemonic(mockDifferentMnemonic, publicKeyInBase64, publicKyberKeyBase64);
    const { SdkFactory } = await import('../../core/factory/sdk');
    const mockSharingMetaWithEncryptedMnemonic = {
      ...mockSharingMeta,
      encryptedCode: aes.encrypt(mockPlainCode, mockDifferentMnemonic),
      encryptionAlgorithm: 'inxt-v2',
    };

    const mockCreatePublicSharingItemFn = vi.fn().mockResolvedValue(mockSharingMetaWithEncryptedMnemonic);
    const mockCreateShareClientFn = vi.fn(() => ({
      createSharing: mockCreatePublicSharingItemFn,
    }));

    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: mockCreateShareClientFn,
    } as any);

    const { createPublicShareFromOwnerUser } = await import('./share.service');
    const { publicSharingItemData, plainCode } = await createPublicShareFromOwnerUser('uuid', 'file', {
      encryptedMnemonic,
    });

    expect(plainCode).toBeDefined();
    expect(publicSharingItemData).toBeDefined();
    expect(spyDecrypt).toHaveBeenCalled();
    expect(plainCode).toBe(mockPlainCode);
  });

  test('When user is invited and mnemonic is available in sharing v3, decrypt the mnemonic and compute bucketKey from it', async () => {
    const keys = await generateNewKeys();
    const publicKeyInBase64 = keys.publicKeyArmored;
    const publicKyberKeyBase64 = keys.publicKyberKeyBase64;
    vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue({
      bucket,
      mnemonic,
      uuid: 'test-uuid',
      keys: {
        ecc: {
          publicKey: keys.publicKeyArmored,
          privateKey: Buffer.from(keys.privateKeyArmored).toString('base64'),
        },
        kyber: {
          publicKey: keys.publicKyberKeyBase64,
          privateKey: keys.privateKyberKeyBase64,
        },
      },
    } as UserSettings);
    const spyDecrypt = vi.spyOn(aes, 'decrypt');
    const mockDifferentMnemonic = 'mock mnemonic';
    const encryptedMnemonic = await encryptMnemonic(mockDifferentMnemonic, publicKeyInBase64, publicKyberKeyBase64);
    const newBucketKey = await generateFileBucketKey(mockDifferentMnemonic, bucket);
    const newBucketKeyHex = Buffer.from(newBucketKey.subarray(0, 32)).toString('hex');
    const { SdkFactory } = await import('../../core/factory/sdk');
    const mockSharingMetaWithEncryptedMnemonic = {
      ...mockSharingMeta,
      encryptedCode: aes.encrypt(mockPlainCode, newBucketKeyHex),
    };

    const mockCreatePublicSharingItemFn = vi.fn().mockResolvedValue(mockSharingMetaWithEncryptedMnemonic);
    const mockCreateShareClientFn = vi.fn(() => ({
      createSharing: mockCreatePublicSharingItemFn,
    }));

    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: mockCreateShareClientFn,
    } as any);

    const { createPublicShareFromOwnerUser } = await import('./share.service');
    const { publicSharingItemData, plainCode } = await createPublicShareFromOwnerUser('uuid', 'file', {
      encryptedMnemonic,
    });

    expect(plainCode).toBeDefined();
    expect(publicSharingItemData).toBeDefined();
    expect(spyDecrypt).toHaveBeenCalled();
    expect(plainCode).toBe(mockPlainCode);
  });

  test('When encrypted code changes, decrypt code', async () => {
    vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue({ bucket, mnemonic } as UserSettings);
    const spyDecrypt = vi.spyOn(aes, 'decrypt');

    const { SdkFactory } = await import('../../core/factory/sdk');
    const mockCreatePublicSharingItemFn = vi.fn().mockResolvedValue(mockSharingMeta);
    const mockCreateShareClientFn = vi.fn(() => ({
      createSharing: mockCreatePublicSharingItemFn,
    }));

    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: mockCreateShareClientFn,
    } as any);

    const { createPublicShareFromOwnerUser } = await import('./share.service');
    const { publicSharingItemData, plainCode } = await createPublicShareFromOwnerUser('uuid', 'file');

    expect(plainCode).toBeDefined();
    expect(publicSharingItemData).toBeDefined();
    expect(spyDecrypt).toHaveBeenCalled();
    expect(plainCode).toBe(mockPlainCode);
  });
  test('When an error occurs fetching a shared link, then a notification is shown', async () => {
    vi.spyOn(shareService, 'createPublicShareFromOwnerUser').mockRejectedValue(new Error('Unexpected error'));
    const showNotificationSpy = vi.spyOn(notificationsService, 'show');

    await getPublicShareLink('uuid', 'file');

    expect(showNotificationSpy).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'test-request-id' }));
  });

  test('When domains list is not empty, use it', async () => {
    vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue({ bucket, mnemonic } as UserSettings);

    const { SdkFactory } = await import('../../core/factory/sdk');
    const mockCreatePublicSharingItemFn = vi.fn().mockResolvedValue(mockSharingMeta);
    const mockCreateShareClientFn = vi.fn(() => ({
      createSharing: mockCreatePublicSharingItemFn,
    }));
    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: mockCreateShareClientFn,
    } as any);

    vi.mocked(domainManager.getDomainsList).mockReturnValue(['https://mock-domain.com']);
    vi.mocked(copyTextToClipboard).mockResolvedValue(undefined);

    const showNotificationSpy = vi.spyOn(notificationsService, 'show');
    const trackShareCreatedSpy = vi.spyOn(referralService, 'trackShareCreated');

    const { getPublicShareLink } = await import('./share.service');
    const result = await getPublicShareLink('uuid', 'file');

    expect(copyTextToClipboard).toHaveBeenCalledWith(
      expect.stringContaining('https://mock-domain.com/sh/file/8yqR2seZThOqF4xNngMjyQ/'),
    );
    expect(showNotificationSpy).toHaveBeenCalledWith(expect.objectContaining({ type: ToastType.Success }));
    expect(trackShareCreatedSpy).toHaveBeenCalledTimes(1);
    expect(result).toEqual(expect.objectContaining({ id: validSharingId }));
  });

  test('When domains list is empty, use the fallback domain', async () => {
    vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue({ bucket, mnemonic } as UserSettings);

    const { SdkFactory } = await import('../../core/factory/sdk');
    const mockCreatePublicSharingItemFn = vi.fn().mockResolvedValue(mockSharingMeta);
    const mockCreateShareClientFn = vi.fn(() => ({
      createSharing: mockCreatePublicSharingItemFn,
    }));
    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: mockCreateShareClientFn,
    } as any);

    vi.mocked(domainManager.getDomainsList).mockReturnValue([]);
    vi.mocked(copyTextToClipboard).mockResolvedValue(undefined);

    const { getPublicShareLink } = await import('./share.service');
    await getPublicShareLink('uuid', 'file');

    expect(copyTextToClipboard).toHaveBeenCalledWith(
      expect.stringContaining(`${window.location.origin}/sh/file/8yqR2seZThOqF4xNngMjyQ/`),
    );
  });

  test('When copyTextToClipboard rejects, an error notification is shown and the error is reported', async () => {
    vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue({ bucket, mnemonic } as UserSettings);

    const { SdkFactory } = await import('../../core/factory/sdk');
    const mockCreatePublicSharingItemFn = vi.fn().mockResolvedValue(mockSharingMeta);
    const mockCreateShareClientFn = vi.fn(() => ({
      createSharing: mockCreatePublicSharingItemFn,
    }));
    vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
      createShareClient: mockCreateShareClientFn,
    } as any);

    vi.mocked(domainManager.getDomainsList).mockReturnValue(['https://mock-domain.com']);
    vi.mocked(copyTextToClipboard).mockRejectedValueOnce(new Error('Clipboard unavailable'));

    const errorService = (await import('services/error.service')).default;
    const showNotificationSpy = vi.spyOn(notificationsService, 'show');

    const { getPublicShareLink } = await import('./share.service');
    const result = await getPublicShareLink('uuid', 'file');

    expect(result).toBeUndefined();
    expect(showNotificationSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: ToastType.Error, requestId: 'test-request-id' }),
    );
    expect(errorService.reportError).toHaveBeenCalled();
  });
});

describe('decryptPublicSharingCodeWithOwner', () => {
  const bucket = 'test bucket';
  const mnemonic = 'test mnemonic';
  const plainCode = 'test plain code';

  test('When encryptionAlgorithm is NEW_SHARING_VERSION, then code is decrypted using bucket key', async () => {
    const bucketKey = await generateFileBucketKey(mnemonic, bucket);
    const bucketKeyHex = Buffer.from(bucketKey.subarray(0, 32)).toString('hex');
    const encryptedCode = aes.encrypt(plainCode, bucketKeyHex);

    vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue({ bucket, mnemonic } as UserSettings);

    const result = await shareService.decryptPublicSharingCodeWithOwner(encryptedCode, 'inxt-v3');

    expect(result).toBe(plainCode);
  });

  test('When encryptionAlgorithm is not NEW_SHARING_VERSION, then code is decrypted using mnemonic directly', async () => {
    const encryptedCode = aes.encrypt(plainCode, mnemonic);
    vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue({ bucket, mnemonic } as UserSettings);

    const result = await shareService.decryptPublicSharingCodeWithOwner(encryptedCode, 'inxt-v2');
    expect(result).toBe(plainCode);
  });

  test('When decryption fails, then an error is thrown', async () => {
    vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue({ bucket, mnemonic } as UserSettings);

    await expect(shareService.decryptPublicSharingCodeWithOwner('bad-encrypted-code', 'inxt-v3')).rejects.toThrow(
      'Length 0, cannot decrypt',
    );
  });

  describe('when user is not found', () => {
    beforeEach(() => {
      vi.restoreAllMocks();
    });

    test('createPublicShareFromOwnerUser throws and reports error when user is not found', async () => {
      vi.spyOn(encryptedStorageService, 'getUser').mockResolvedValue(undefined as any);
      const errorService = (await import('services/error.service')).default;

      await expect(shareService.createPublicShareFromOwnerUser('uuid', 'file')).rejects.toEqual(
        expect.objectContaining({ message: 'User Not Found' }),
      );
      expect(errorService.reportError).toHaveBeenCalled();
    });

    test('decryptPublicSharingCodeWithOwner throws and reports error when user is not found', async () => {
      vi.spyOn(encryptedStorageService, 'getUser').mockReturnValue(undefined as any);
      const errorService = (await import('services/error.service')).default;

      await expect(shareService.decryptPublicSharingCodeWithOwner('encrypted-code', 'inxt-v3')).rejects.toEqual(
        expect.objectContaining({ message: 'User Not Found' }),
      );
      expect(errorService.reportError).toHaveBeenCalled();
    });
  });
});

const PUBLIC_ACCESS: PublicShareAccess = { sharingId: 'sharing-id', code: 'plain-code', accessToken: 'access-token' };

const publicShareClient = {
  getPublicSharedFileDownloadAccess: vi.fn(),
  getPublicSharedThumbnailDownloadAccess: vi.fn(),
};

const issuedAccessFor = (uuid: string) => ({
  bucket: 'bucket-id',
  fileId: `${uuid}-network-id`,
  encryptionKey: 'abcd',
  token: `${uuid}-token`,
});

const stubPublicShareClient = () => {
  vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
    createShareClient: () => publicShareClient,
  } as unknown as ReturnType<typeof SdkFactory.getNewApiInstance>);
  publicShareClient.getPublicSharedFileDownloadAccess.mockImplementation(async (_sharingId: string, fileUuid: string) =>
    issuedAccessFor(fileUuid),
  );
  publicShareClient.getPublicSharedThumbnailDownloadAccess.mockImplementation(
    async (_sharingId: string, fileUuid: string) => issuedAccessFor(`${fileUuid}-thumbnail`),
  );
};

const createStream = (content: Uint8Array) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(content);
      controller.close();
    },
  });

describe('derivePublicSharingKey', () => {
  const code = 'plain-code';

  test('When sharingVersion is the new sharing version, then the decrypted hex is returned as bucketKey', () => {
    const bucketKeyHex = Buffer.from('public-sharing-bucket-key-32-byt').toString('hex');
    const encryptionKey = aes.encrypt(bucketKeyHex, code);

    const result = derivePublicSharingKey({ encryptionKey, code, sharingVersion: 'inxt-v3' });

    expect(result).toEqual({ bucketKey: Buffer.from(bucketKeyHex, 'hex') });
  });

  test('When sharingVersion is not the new sharing version, then the decrypted value is returned as mnemonic', () => {
    const mnemonic = 'test mnemonic phrase';
    const encryptionKey = aes.encrypt(mnemonic, code);

    const result = derivePublicSharingKey({ encryptionKey, code, sharingVersion: 'inxt-v2' });

    expect(result).toEqual({ mnemonic });
  });

  test('When the code does not match the encryption key, then an error is thrown', () => {
    expect(() =>
      derivePublicSharingKey({ encryptionKey: 'bad-encrypted-key', code, sharingVersion: 'inxt-v3' }),
    ).toThrow();
  });
});

describe('Download public shared items', () => {
  const CREDENTIALS = { user: 'network-user', pass: 'network-pass' };
  const KEY = { mnemonic: 'test mnemonic' };
  const CODE = 'plain-code';

  const createPublicFile = (plainName: string, fileId: string): AdvancedSharedItem =>
    ({
      uuid: `${plainName}-uuid`,
      plainName,
      name: 'encrypted-name',
      type: 'png',
      bucket: 'bucket-id',
      fileId,
      isFolder: false,
    }) as unknown as AdvancedSharedItem;

  const createPublicFolder = (plainName: string): AdvancedSharedItem =>
    ({
      id: 10,
      uuid: `${plainName}-uuid`,
      plainName,
      name: 'encrypted-name',
      isFolder: true,
    }) as unknown as AdvancedSharedItem;

  beforeEach(() => {
    vi.mocked(getDownloadSupport).mockResolvedValue(DownloadSupport.StreamApi);
    vi.mocked(downloadToFs).mockImplementation(async ({ source }) => {
      await source;
    });
  });

  test('When a single file is downloaded, then it is fetched with the share credentials and key and streamed to Downloads with its plain name and size', async () => {
    const file = { ...createPublicFile('photo', 'network-file-id'), size: '3' } as AdvancedSharedItem;
    const updateNumItems = vi.fn();
    const fileStream = createStream(new Uint8Array([1, 2, 3]));
    vi.mocked(downloadFile).mockResolvedValueOnce(fileStream);

    await downloadPublicSharedItems({
      items: [file],
      credentials: CREDENTIALS,
      key: KEY,
      code: CODE,
      updateNumItems,
    });

    expect(downloadFile).toHaveBeenCalledWith({
      bucketId: 'bucket-id',
      fileId: 'network-file-id',
      creds: CREDENTIALS,
      key: KEY,
    });
    expect(downloadToFs).toHaveBeenCalledWith({
      filename: 'photo.png',
      source: expect.any(Promise),
      support: DownloadSupport.PartialStreamApi,
      size: 3,
    });
    await expect(vi.mocked(downloadToFs).mock.calls[0][0].source).resolves.toBe(fileStream);
    expect(updateNumItems).toHaveBeenCalledTimes(1);
    expect(FlatFolderZip).not.toHaveBeenCalled();
  });

  test('When a single empty file is downloaded, then it is saved as an empty blob without requesting the network', async () => {
    const file = { ...createPublicFile('empty', null as unknown as string), size: 0 } as AdvancedSharedItem;
    const updateNumItems = vi.fn();

    await downloadPublicSharedItems({
      items: [file],
      credentials: CREDENTIALS,
      key: KEY,
      code: CODE,
      updateNumItems,
    });

    expect(downloadFile).not.toHaveBeenCalled();
    const [blob, name] = vi.mocked(downloadService.downloadFileFromBlob).mock.calls[0];
    expect((blob as Blob).size).toBe(0);
    expect(name).toBe('empty.png');
    expect(downloadToFs).not.toHaveBeenCalled();
    expect(updateNumItems).toHaveBeenCalledTimes(1);
  });

  test('When a single folder is downloaded, then it is zipped with the share credentials and key through the public iterators', async () => {
    const folder = createPublicFolder('Documents');

    await downloadPublicSharedItems({
      items: [folder],
      credentials: CREDENTIALS,
      key: KEY,
      code: CODE,
      resourcesToken: 'level-token',
    });

    expect(downloadFolderAsZip).toHaveBeenCalledWith(
      expect.objectContaining({
        folder,
        isSharedFolder: true,
        options: { credentials: CREDENTIALS, key: KEY, isPublicShare: true },
      }),
    );
    expect(downloadToFs).not.toHaveBeenCalled();
  });

  test('When several items are downloaded, then files and folders are packed into a single zip that is closed at the end', async () => {
    const file = createPublicFile('photo', 'network-file-id');
    const folder = createPublicFolder('Documents');
    vi.mocked(downloadFile).mockResolvedValueOnce(createStream(new Uint8Array([1, 2, 3])));

    await downloadPublicSharedItems({
      items: [folder, file],
      credentials: CREDENTIALS,
      key: KEY,
      code: CODE,
    });

    const zipInstance = vi.mocked(FlatFolderZip).mock.results[0].value;
    expect(downloadFolderAsZip).toHaveBeenCalledWith(
      expect.objectContaining({
        folder,
        options: expect.objectContaining({ destination: zipInstance, closeWhenFinished: false }),
      }),
    );
    expect(zipInstance.addFile).toHaveBeenCalledWith('photo.png', expect.anything());
    expect(zipInstance.close).toHaveBeenCalledTimes(1);
  });

  describe('Choosing how each file is fetched', () => {
    const BUCKET_KEY = { bucketKey: Buffer.from('bucket-key') };
    const LARGE_FILE_ID = 'large-file-id';

    const createLargeFile = (overrides: Partial<AdvancedSharedItem> = {}) =>
      ({
        ...createPublicFile('video', LARGE_FILE_ID),
        size: String(MIN_DOWNLOAD_MULTIPART_SIZE),
        ...overrides,
      }) as AdvancedSharedItem;

    const downloadItems = (items: AdvancedSharedItem[]) =>
      downloadPublicSharedItems({ items, credentials: CREDENTIALS, key: BUCKET_KEY, code: CODE });

    beforeEach(() => {
      vi.mocked(downloadFile).mockResolvedValue(createStream(new Uint8Array([1])));
      vi.mocked(multipartDownloadFile).mockResolvedValue(createStream(new Uint8Array([1])));
    });

    test('when a large file inside a public shared folder is downloaded alone, then it is fetched in chunks with its size and the share credentials and key', async () => {
      await downloadItems([createLargeFile()]);

      expect(multipartDownloadFile).toHaveBeenCalledWith({
        bucketId: 'bucket-id',
        fileId: LARGE_FILE_ID,
        creds: CREDENTIALS,
        key: BUCKET_KEY,
        fileSize: MIN_DOWNLOAD_MULTIPART_SIZE,
      });
      expect(downloadFile).not.toHaveBeenCalled();
    });

    test('when a large file and a folder are downloaded together, then the large file is fetched in chunks and added to the combined zip', async () => {
      const largeFileStream = createStream(new Uint8Array([7]));
      vi.mocked(multipartDownloadFile).mockResolvedValueOnce(largeFileStream);

      await downloadItems([createPublicFolder('Documents'), createLargeFile()]);

      const zipInstance = vi.mocked(FlatFolderZip).mock.results[0].value;
      expect(multipartDownloadFile).toHaveBeenCalledWith(
        expect.objectContaining({ fileId: LARGE_FILE_ID, fileSize: MIN_DOWNLOAD_MULTIPART_SIZE }),
      );
      expect(zipInstance.addFile).toHaveBeenCalledWith('video.png', largeFileStream);
    });

    test('when a shared file has no storage location, then the download fails with a clear message and nothing is requested', async () => {
      const fileWithoutBucket = createLargeFile({ bucket: undefined });

      await expect(downloadItems([fileWithoutBucket])).rejects.toThrow(
        'Missing network data to download shared file \'video.png\'',
      );
      expect(downloadFile).not.toHaveBeenCalled();
      expect(multipartDownloadFile).not.toHaveBeenCalled();
    });
  });

  test('When a folder is downloaded, then the folders/files iterator factories build public iterators without throwing', async () => {
    const folder = createPublicFolder('Documents');

    await downloadPublicSharedItems({
      items: [folder],
      credentials: CREDENTIALS,
      key: KEY,
      code: CODE,
      resourcesToken: 'level-token',
    });

    const { foldersIterator, filesIterator } = vi.mocked(downloadFolderAsZip).mock.calls[0][0] as {
      foldersIterator: (directoryUuid: string, token?: string) => unknown;
      filesIterator: (directoryUuid: string, token?: string) => unknown;
    };

    expect(() => foldersIterator('sub-folder-uuid')).not.toThrow();
    expect(() => filesIterator('sub-folder-uuid')).not.toThrow();
  });

  describe('Listing the folder contents while zipping', () => {
    const getIterators = async (accessToken?: string) => {
      const { SdkFactory } = await import('../../core/factory/sdk');
      const getPublicSharedFolderContentFn = vi.fn().mockResolvedValue({ items: [], token: 'next-token' });
      vi.mocked(SdkFactory.getNewApiInstance).mockReturnValue({
        createShareClient: () => ({ getPublicSharedFolderContent: getPublicSharedFolderContentFn }),
      } as any);

      await downloadPublicSharedItems({
        items: [createPublicFolder('Documents')],
        credentials: CREDENTIALS,
        key: KEY,
        code: CODE,
        accessToken,
        resourcesToken: 'level-token',
      });

      const { foldersIterator, filesIterator } = vi.mocked(downloadFolderAsZip).mock.calls.at(-1)![0] as {
        foldersIterator: (directoryUuid: string, token?: string) => { next: () => Promise<unknown> };
        filesIterator: (directoryUuid: string, token?: string) => { next: () => Promise<unknown> };
      };
      return { foldersIterator, filesIterator, getPublicSharedFolderContentFn };
    };

    test('When the link is password protected, then folders are listed with the access token and files with the code and the access token', async () => {
      const { foldersIterator, filesIterator, getPublicSharedFolderContentFn } = await getIterators('access-token');

      await foldersIterator('sub-folder-uuid').next();
      await filesIterator('sub-folder-uuid').next();

      expect(getPublicSharedFolderContentFn).toHaveBeenCalledWith(
        'sub-folder-uuid',
        'folders',
        'level-token',
        0,
        15,
        undefined,
        undefined,
        'access-token',
      );
      expect(getPublicSharedFolderContentFn).toHaveBeenCalledWith(
        'sub-folder-uuid',
        'files',
        'level-token',
        0,
        15,
        CODE,
        undefined,
        'access-token',
      );
    });

    test('When the link is not password protected, then folders are listed without the code and files with the code, and no access token is sent', async () => {
      const { foldersIterator, filesIterator, getPublicSharedFolderContentFn } = await getIterators();

      await foldersIterator('sub-folder-uuid').next();
      await filesIterator('sub-folder-uuid').next();

      expect(getPublicSharedFolderContentFn).toHaveBeenCalledWith(
        'sub-folder-uuid',
        'folders',
        'level-token',
        0,
        15,
        undefined,
        undefined,
        undefined,
      );
      expect(getPublicSharedFolderContentFn).toHaveBeenCalledWith(
        'sub-folder-uuid',
        'files',
        'level-token',
        0,
        15,
        CODE,
        undefined,
        undefined,
      );
    });
  });
});

describe('Download public shared folder file', () => {
  const FILE = { uuid: 'photo-uuid', size: '3' };

  beforeEach(() => {
    stubPublicShareClient();
    vi.mocked(downloadFile).mockImplementation(async () => createStream(new Uint8Array([1])));
  });

  test('when a visitor downloads one file from a public folder, then the file is fetched with the access token and file key issued for that file', async () => {
    await downloadPublicSharedFolderFile(PUBLIC_ACCESS, FILE);

    expect(publicShareClient.getPublicSharedFileDownloadAccess).toHaveBeenCalledWith(
      'sharing-id',
      'photo-uuid',
      'plain-code',
      'access-token',
    );
    expect(downloadFile).toHaveBeenCalledWith({
      bucketId: 'bucket-id',
      fileId: 'photo-uuid-network-id',
      encryptionKey: Buffer.from('abcd', 'hex'),
      token: 'photo-uuid-token',
    });
  });

  test('when an unprotected public folder file is requested, then download access is asked without an access token', async () => {
    await downloadPublicSharedFolderFile({ sharingId: 'sharing-id', code: 'plain-code' }, FILE);

    expect(publicShareClient.getPublicSharedFileDownloadAccess).toHaveBeenCalledWith(
      'sharing-id',
      'photo-uuid',
      'plain-code',
      undefined,
    );
  });

  test('when download access for a file is denied, then the error reaches the caller and nothing is downloaded from the network', async () => {
    publicShareClient.getPublicSharedFileDownloadAccess.mockRejectedValue(new Error('Forbidden'));

    await expect(downloadPublicSharedFolderFile(PUBLIC_ACCESS, FILE)).rejects.toThrow('Forbidden');

    expect(downloadFile).not.toHaveBeenCalled();
    expect(multipartDownloadFile).not.toHaveBeenCalled();
  });
});

describe('Download public shared thumbnail', () => {
  beforeEach(() => {
    stubPublicShareClient();
  });

  test('when a thumbnail of a public folder file is loaded, then it is fetched with the thumbnail access token and key issued for that file', async () => {
    const thumbnailContent = new Uint8Array([1, 2, 3]);
    vi.mocked(downloadFile).mockResolvedValueOnce(createStream(thumbnailContent));

    const thumbnailBlob = await downloadPublicSharedThumbnail(PUBLIC_ACCESS, 'photo-uuid');

    expect(publicShareClient.getPublicSharedThumbnailDownloadAccess).toHaveBeenCalledWith(
      'sharing-id',
      'photo-uuid',
      'plain-code',
      'access-token',
    );
    expect(downloadFile).toHaveBeenCalledWith({
      bucketId: 'bucket-id',
      fileId: 'photo-uuid-thumbnail-network-id',
      encryptionKey: Buffer.from('abcd', 'hex'),
      token: 'photo-uuid-thumbnail-token',
      options: undefined,
    });
    expect(new Uint8Array(await thumbnailBlob.arrayBuffer())).toStrictEqual(thumbnailContent);
  });
});

describe('Download public shared file', () => {
  const FILE_SIZE = 1000;
  const FILENAME = 'report.pdf';
  const NETWORK_STREAM = new ReadableStream<Uint8Array>();

  const createSharedFile = (overrides: Partial<PublicSharedFile> = {}): PublicSharedFile => ({
    bucketId: 'bucket-id',
    fileId: 'file-id',
    size: FILE_SIZE,
    encryptionKey: 'abcd',
    token: 'item-token',
    ...overrides,
  });

  const downloadSharedFile = (file = createSharedFile()) => {
    const abortController = new AbortController();
    const onProgress = vi.fn();
    const download = downloadPublicSharedFile({ file, filename: FILENAME, abortController, onProgress });
    return { download, abortController, onProgress };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDownloadSupport).mockResolvedValue(DownloadSupport.PartialStreamApi);
    vi.mocked(downloadFile).mockResolvedValue(NETWORK_STREAM);
    vi.mocked(downloadToFs).mockResolvedValue(undefined);
  });

  test('when the file is downloaded, then it is streamed with the share token and key and the progress is reported as a fraction', async () => {
    const { download, abortController, onProgress } = downloadSharedFile();
    await download;

    const { options, ...networkParams } = vi.mocked(downloadFile).mock.calls[0][0];
    options?.notifyProgress(FILE_SIZE, FILE_SIZE / 2);

    expect(networkParams).toStrictEqual({
      bucketId: 'bucket-id',
      fileId: 'file-id',
      encryptionKey: Buffer.from('abcd', 'hex'),
      token: 'item-token',
    });
    expect(options?.abortController).toBe(abortController);
    expect(onProgress).toHaveBeenCalledWith(0.5);
    await expect(vi.mocked(downloadToFs).mock.calls[0][0].source).resolves.toBe(NETWORK_STREAM);
  });

  test.each([
    [
      'the browser supports the save dialog',
      'saved straight to Downloads',
      DownloadSupport.StreamApi,
      DownloadSupport.PartialStreamApi,
    ],
    ['the user is on Brave', 'kept in memory as a blob', DownloadSupport.Blob, DownloadSupport.Blob],
  ])('when %s, then the file is %s', async (_scenario, _outcome, detected, expected) => {
    vi.mocked(getDownloadSupport).mockResolvedValue(detected);

    const { download, abortController } = downloadSharedFile();
    await download;

    expect(downloadToFs).toHaveBeenCalledWith({
      filename: FILENAME,
      source: expect.any(Promise),
      support: expected,
      abortController,
      size: FILE_SIZE,
    });
  });

  test('when the download support is still being checked, then the network download has not started yet', async () => {
    let resolveSupport!: (support: DownloadSupport) => void;
    vi.mocked(getDownloadSupport).mockReturnValue(new Promise((resolve) => (resolveSupport = resolve)));

    const { download } = downloadSharedFile();
    const hasDownloadStartedBeforeSupport = vi.mocked(downloadFile).mock.calls.length > 0;
    resolveSupport(DownloadSupport.PartialStreamApi);
    await download;

    expect(hasDownloadStartedBeforeSupport).toBe(false);
    expect(downloadFile).toHaveBeenCalledTimes(1);
  });

  test('when the shared file is empty, then an empty file is saved without downloading anything', async () => {
    const { download } = downloadSharedFile(createSharedFile({ size: 0 }));
    await download;

    expect(downloadService.downloadFileFromBlob).toHaveBeenCalledWith(new Blob([]), FILENAME);
    expect(downloadFile).not.toHaveBeenCalled();
    expect(downloadToFs).not.toHaveBeenCalled();
  });
});

describe('Download public shared folder', () => {
  test('When credentials are returned, then the folder contents are downloaded with the derived key', async () => {
    vi.spyOn(shareService, 'getPublicSharedFolderContent').mockResolvedValueOnce({
      items: [],
      token: '',
      credentials: { networkUser: 'net-user', networkPass: 'net-pass' },
    } as any);
    const encryptionKey = aes.encrypt('bucket-key-hex', 'plain-code');

    await downloadPublicSharedFolder({
      encryptionKey,
      item: { uuid: 'folder-uuid', plainName: 'Documents' },
      code: 'plain-code',
      incrementItemCount: vi.fn(),
      sharingVersion: 'inxt-v2',
    });

    expect(downloadFolderAsZip).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          credentials: { user: 'net-user', pass: 'net-pass' },
          isPublicShare: true,
        }),
      }),
    );
  });

  test('When the link is password protected, then the credentials are requested with the code and the access token', async () => {
    const getContentSpy = vi.spyOn(shareService, 'getPublicSharedFolderContent').mockResolvedValueOnce({
      items: [],
      token: '',
      credentials: { networkUser: 'net-user', networkPass: 'net-pass' },
    } as any);
    const encryptionKey = aes.encrypt('bucket-key-hex', 'plain-code');

    await downloadPublicSharedFolder({
      encryptionKey,
      item: { uuid: 'folder-uuid', plainName: 'Documents' },
      code: 'plain-code',
      accessToken: 'access-token',
      incrementItemCount: vi.fn(),
      sharingVersion: 'inxt-v2',
    });

    expect(getContentSpy).toHaveBeenCalledWith(
      'folder-uuid',
      'files',
      '',
      0,
      15,
      'plain-code',
      undefined,
      'access-token',
    );
  });

  test('When no credentials are returned, then an error is thrown', async () => {
    vi.spyOn(shareService, 'getPublicSharedFolderContent').mockResolvedValueOnce({
      items: [],
      token: '',
      credentials: null,
    } as any);
    const encryptionKey = aes.encrypt('bucket-key-hex', 'plain-code');

    await expect(
      downloadPublicSharedFolder({
        encryptionKey,
        item: { uuid: 'folder-uuid', plainName: 'Documents' },
        code: 'plain-code',
        incrementItemCount: vi.fn(),
        sharingVersion: 'inxt-v2',
      }),
    ).rejects.toThrow('No Credentials!');
  });
});
