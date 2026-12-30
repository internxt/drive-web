import { aes, stringUtils } from '@internxt/lib';
import { ShareTypes } from '@internxt/sdk/dist/drive';
import {
  AcceptInvitationToSharedFolderPayload,
  CreateSharingPayload,
  ListAllSharedFoldersResponse,
  ListSharedItemsResponse,
  PublicDownloadType,
  PublicSharedItemInfo,
  Role,
  ShareDomainsResponse,
  ShareFolderWithUserPayload,
  SharedFiles,
  SharedFolderSize,
  SharedFolders,
  SharedFoldersInvitationsAsInvitedUserResponse,
  SharingInfo,
  SharingInvite,
  SharingMeta,
  UpdateUserRolePayload,
  UpdateUserRoleResponse,
} from '@internxt/sdk/dist/drive/share/types';
import { WorkspaceCredentialsDetails, WorkspaceData } from '@internxt/sdk/dist/workspaces';
import { t } from 'i18next';
import { Iterator } from '../../core/collections';
import { SdkFactory } from '../../core/factory/sdk';
import errorService from 'services/error.service';
import workspacesService from 'services/workspace.service';
import { downloadFolderAsZip } from 'app/drive/services/folder.service';
import { DownloadManager } from '../../network/DownloadManager';
import { DownloadFileOptions } from 'app/network/download/v2';
import downloadService from 'app/drive/services/download.service';
import { DownloadSupport, downloadToFs, getDownloadSupport } from 'app/drive/services/download.service/downloadFile';
import { FlatFolderZip } from 'services/zip.service';
import notificationsService, { ToastType } from '../../notifications/services/notifications.service';
import { AdvancedSharedItem, PublicSharingAuth } from '../types';
import { MAX_FILES_PER_LINKS_REQUEST, PublicFilesDownloader } from './publicDownload.service';
import { domainManager } from './DomainManager';
import { generateCaptchaToken } from 'utils';
import { copyTextToClipboard } from 'utils/copyToClipboard.utils';
import _ from 'utils/lodash';
import referralService from 'services/referral.service';
import { generateFileBucketKey } from 'app/network/crypto';
import encryptedStorageService from 'services/encrypted-storage.service';
import { decryptMnemonic } from './share.crypto';

const NEW_SHARING_VERSION = 'inxt-v3';
export function updateShareLink(params: ShareTypes.UpdateShareLinkPayload): Promise<ShareTypes.ShareLink> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.updateShareLink(params).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getAllSharedFolders(
  page: number,
  perPage: number,
  orderBy?: 'views:ASC' | 'views:DESC' | 'createdAt:ASC' | 'createdAt:DESC',
): Promise<ListAllSharedFoldersResponse> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getAllSharedFolders(page, perPage, orderBy).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getAllSharedFiles(
  page: number,
  perPage: number,
  orderBy?: 'views:ASC' | 'views:DESC' | 'createdAt:ASC' | 'createdAt:DESC',
): Promise<ListAllSharedFoldersResponse> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getAllSharedFiles(page, perPage, orderBy).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getSharedFolderContent(
  sharedFolderId: string,
  type: 'folders' | 'files',
  invitedToken: string | null,
  page: number,
  perPage: number,
  orderBy?: 'views:ASC' | 'views:DESC' | 'createdAt:ASC' | 'createdAt:DESC',
): Promise<ListSharedItemsResponse> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient
    .getSharedFolderContent(sharedFolderId, type, invitedToken, page, perPage, orderBy)
    .catch((error) => {
      throw error;
    });
}

export function getPublicSharedFolderContent(
  sharedFolderId: string,
  type: 'folders' | 'files',
  token: string | null,
  page: number,
  perPage: number,
  code?: string,
  orderBy?: 'views:ASC' | 'views:DESC' | 'createdAt:ASC' | 'createdAt:DESC',
  accessToken?: string,
): Promise<ListSharedItemsResponse> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient
    .getPublicSharedFolderContent(sharedFolderId, type, token, page, perPage, code, orderBy, accessToken)
    .catch((error) => {
      throw error;
    });
}

export function deleteShareLink(shareId: string): Promise<{ deleted: boolean; shareId: string }> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.deleteShareLink(shareId).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getShareDomains(): Promise<ShareDomainsResponse> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getShareDomains().catch((error) => {
    throw errorService.castError(error);
  });
}

export function getSharingRoles(): Promise<Role[]> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getSharingRoles().catch((error) => {
    throw errorService.castError(error);
  });
}

export async function inviteUserToSharedFolder(props: ShareFolderWithUserPayload): Promise<SharingInvite> {
  const captchaToken = await generateCaptchaToken();
  const shareClient = SdkFactory.getNewApiInstance().createShareClient(captchaToken);
  return shareClient.inviteUserToSharedFolder({ ...props }).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getUsersOfSharedFolder({
  itemType,
  folderId,
}: {
  itemType: string;
  folderId: string;
}): Promise<Record<'users', any[]> | Record<'error', string>> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getAllAccessUsers({ itemType, folderId }).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getSharedFolderInvitationsAsInvitedUser({
  limit = 10,
  offset = 0,
}: {
  limit?: number;
  offset?: number;
}): Promise<{ invites: SharedFoldersInvitationsAsInvitedUserResponse[] }> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getSharedFolderInvitationsAsInvitedUser({ limit, offset }).catch((error) => {
    throw errorService.castError(error);
  });
}

export function declineSharedFolderInvite({
  invitationId,
  token,
}: {
  invitationId: string;
  token?: string;
}): Promise<void> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.declineSharedFolderInvite(invitationId, token).catch((error) => {
    throw errorService.castError(error);
  });
}

export function acceptSharedFolderInvite({
  invitationId,
  acceptInvite,
  token,
}: {
  invitationId: string;
  acceptInvite?: AcceptInvitationToSharedFolderPayload;
  token?: string;
}): Promise<void> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.acceptSharedFolderInvite({ invitationId, acceptInvite, token }).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getUserRoleOfSharedFolder(sharingId: string): Promise<Role> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getUserRole(sharingId).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getPublicSharedItemInfo(sharingId: string): Promise<PublicSharedItemInfo> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getPublicSharedItemInfo(sharingId).catch((error) => {
    throw errorService.castError(error);
  });
}

export function updateUserRoleOfSharedFolder({
  newRoleId,
  sharingId,
}: UpdateUserRolePayload): Promise<UpdateUserRoleResponse> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient
    .updateUserRole({
      newRoleId,
      sharingId,
    })
    .catch((error) => {
      throw errorService.castError(error);
    });
}

export function removeUserRole({
  itemType,
  itemId,
  userId,
}: {
  itemType: string;
  itemId: string;
  userId: string;
}): Promise<{ message: string }> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.removeUserRole({ itemType, itemId, userId }).catch((error) => {
    throw errorService.castError(error);
  });
}

export function stopSharingItem(itemType: string, itemId: string): Promise<void> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.stopSharingFolder(itemType, itemId);
}

export const createPublicShareFromOwnerUser = async (
  uuid: string,
  itemType: 'folder' | 'file',
  options?: {
    plainPassword?: string;
    encryptedMnemonic?: string;
  },
): Promise<{ publicSharingItemData: SharingMeta; plainCode: string }> => {
  const user = await encryptedStorageService.getUser();
  if (!user) {
    const error = errorService.castError('User Not Found');
    errorService.reportError(error);
    throw error;
  }
  const { mnemonic, bucket } = user;
  const { plainPassword, encryptedMnemonic } = options ?? {};

  let plainCode = stringUtils.generateRandomStringUrlSafe(8);
  const bucketKey = await generateFileBucketKey(mnemonic, bucket);
  const bucketKeyHex = Buffer.from(bucketKey.subarray(0, 32)).toString('hex');

  const encryptedKey = aes.encrypt(bucketKeyHex, plainCode);
  const encryptedCode = aes.encrypt(plainCode, bucketKeyHex);
  const encryptedPassword = plainPassword ? aes.encrypt(plainPassword, plainCode) : null;

  const publicSharingItemData = await createPublicSharingItem({
    encryptionAlgorithm: NEW_SHARING_VERSION,
    encryptionKey: encryptedKey,
    itemType,
    itemId: uuid,
    encryptedCode,
    persistPreviousSharing: true,
    ...(encryptedPassword && { encryptedPassword }),
  });

  const { encryptedCode: encryptedCodeFromResponse, encryptionAlgorithm: encryptionAlgorithmFromResponse } =
    publicSharingItemData;

  let mnemonicToUse = mnemonic;
  let bucketKeyToUse = bucketKeyHex;
  const isUserInvited = publicSharingItemData.ownerId !== user.uuid;
  if (isUserInvited && encryptedMnemonic) {
    const ownerMnemonic = await decryptMnemonic(encryptedMnemonic);
    if (ownerMnemonic) {
      mnemonicToUse = ownerMnemonic;
      if (encryptionAlgorithmFromResponse === NEW_SHARING_VERSION) {
        const newBucketKey = await generateFileBucketKey(mnemonicToUse, bucket);
        bucketKeyToUse = Buffer.from(newBucketKey.subarray(0, 32)).toString('hex');
      }
    }
  }
  if (encryptedCodeFromResponse !== encryptedCode) {
    const key = encryptionAlgorithmFromResponse === NEW_SHARING_VERSION ? bucketKeyToUse : mnemonicToUse;
    plainCode = aes.decrypt(encryptedCodeFromResponse, key);
  }

  return { publicSharingItemData, plainCode };
};

const decryptPublicSharingCodeWithOwner = async (encryptedCode: string, encryptionAlgorithm: string) => {
  const user = await encryptedStorageService.getUser();
  if (!user) {
    const error = errorService.castError('User Not Found');
    errorService.reportError(error);
    throw error;
  }
  const { mnemonic } = user;
  let key = mnemonic;
  if (encryptionAlgorithm === NEW_SHARING_VERSION) {
    const { bucket } = user;
    const bucketKey = await generateFileBucketKey(mnemonic, bucket);
    const bucketKeyHex = Buffer.from(bucketKey.subarray(0, 32)).toString('hex');

    key = bucketKeyHex;
  }
  return aes.decrypt(encryptedCode, key);
};

const getRandomElement = (list: string[]) => {
  if (list.length === 0) {
    return null;
  }

  const randomIndex = Math.floor(Math.random() * list.length);

  return list[randomIndex];
};

export const getPublicShareLink = async (
  uuid: string,
  itemType: 'folder' | 'file',
  encryptedMnemonic?: string,
): Promise<SharingMeta | void> => {
  try {
    const { publicSharingItemData, plainCode } = await createPublicShareFromOwnerUser(uuid, itemType, {
      encryptedMnemonic,
    });
    const { id: sharingId } = publicSharingItemData;

    const domains = domainManager.getDomainsList();
    let selectedDomain = getRandomElement(domains);

    if (!selectedDomain) {
      selectedDomain = window.location.origin;
    }

    const encodedSharingId = stringUtils.encodeV4Uuid(sharingId);

    const publicShareLink = `${selectedDomain}/sh/${itemType}/${encodedSharingId}/${plainCode}`;

    await copyTextToClipboard(publicShareLink);

    notificationsService.show({ text: t('shared-links.toast.copy-to-clipboard'), type: ToastType.Success });
    referralService.trackShareCreated();
    return publicSharingItemData;
  } catch (error) {
    const castedError = errorService.castError(error);
    notificationsService.show({
      text: t('modals.shareModal.errors.copy-to-clipboard'),
      type: ToastType.Error,
      requestId: castedError.requestId,
    });
    errorService.reportError(error);
  }
};

class DirectorySharedFolderIterator implements Iterator<SharedFolders> {
  private page: number;
  private itemsPerPage: number;
  private readonly queryValues: { directoryId: string; resourcesToken?: string; workspaceId?: string; teamId?: string };

  constructor(
    queryValues: { directoryId: string; resourcesToken?: string; workspaceId?: string; teamId?: string },
    page?: number,
    itemsPerPage?: number,
  ) {
    this.page = page ?? 0;
    this.itemsPerPage = itemsPerPage ?? 5;
    this.queryValues = queryValues;
  }

  async next() {
    const { directoryId, resourcesToken, workspaceId } = this.queryValues;
    let items;
    if (workspaceId) {
      const [promise] = workspacesService.getAllWorkspaceTeamSharedFolderFolders(
        workspaceId,
        directoryId,
        this.page,
        this.itemsPerPage,
        resourcesToken,
      );
      const response = await promise;
      items = response;
    } else {
      items = await getSharedFolderContent(directoryId, 'folders', resourcesToken ?? '', this.page, this.itemsPerPage);
    }
    const folders = items.items.map((folder) => ({ ...folder, name: folder?.plainName ?? folder.name }));
    this.page += 1;

    const done = folders.length < this.itemsPerPage;

    return { value: folders as SharedFolders[], done: done, token: items.token };
  }
}

class DirectorySharedFilesIterator implements Iterator<SharedFiles> {
  private page: number;
  private itemsPerPage: number;
  private readonly queryValues: { directoryId: string; resourcesToken?: string; workspaceId?: string; teamId?: string };

  constructor(
    queryValues: { directoryId: string; resourcesToken?: string; workspaceId?: string; teamId?: string },
    page?: number,
    itemsPerPage?: number,
  ) {
    this.page = page ?? 0;
    this.itemsPerPage = itemsPerPage ?? 15;
    this.queryValues = queryValues;
  }

  async next() {
    const { directoryId, resourcesToken, workspaceId } = this.queryValues;
    let items;
    if (workspaceId) {
      const [promise] = workspacesService.getAllWorkspaceTeamSharedFolderFiles(
        workspaceId,
        directoryId,
        this.page,
        this.itemsPerPage,
        resourcesToken,
      );
      const response = await promise;
      items = response;
    } else {
      items = await getSharedFolderContent(directoryId, 'files', resourcesToken ?? '', this.page, this.itemsPerPage);
    }
    const files = items.items.map((file) => ({ ...file, name: file?.plainName ?? file.name }));
    this.page += 1;
    const done = files.length < this.itemsPerPage;

    return { value: files, done: done, token: items.token };
  }
}

class DirectoryPublicSharedFolderIterator implements Iterator<SharedFolders> {
  private page: number;
  private itemsPerPage: number;
  private readonly queryValues: { directoryId: string; resourcesToken?: string; code?: string; accessToken?: string };

  constructor(
    queryValues: { directoryId: string; resourcesToken?: string; code?: string; accessToken?: string },
    page?: number,
    itemsPerPage?: number,
  ) {
    this.page = page ?? 0;
    this.itemsPerPage = itemsPerPage ?? 5;
    this.queryValues = queryValues;
  }

  async next() {
    const { directoryId, resourcesToken, accessToken } = this.queryValues;
    const items = await getPublicSharedFolderContent(
      directoryId,
      'folders',
      resourcesToken ?? '',
      this.page,
      this.itemsPerPage,
      undefined,
      undefined,
      accessToken,
    );
    const folders = items.items.map((folder) => ({ ...folder, name: folder?.plainName ?? folder.name }));
    this.page += 1;

    const done = folders.length < this.itemsPerPage;

    return { value: folders as SharedFolders[], done: done, token: items.token };
  }
}

interface PublicSharedFilesQuery extends PublicSharingAuth {
  directoryId: string;
  resourcesToken?: string;
  getDownloadOptions: () => DownloadFileOptions;
}

class DirectoryPublicSharedFilesIterator implements Iterator<SharedFiles> {
  private page: number;
  private itemsPerPage: number;
  private readonly queryValues: PublicSharedFilesQuery;

  constructor(queryValues: PublicSharedFilesQuery, page?: number, itemsPerPage?: number) {
    this.page = page ?? 0;
    this.itemsPerPage = itemsPerPage ?? 15;
    this.queryValues = queryValues;
  }

  async next() {
    const { directoryId, resourcesToken, sharingId, code, accessToken, getDownloadOptions } = this.queryValues;

    const items = await getPublicSharedFolderContent(
      directoryId,
      'files',
      resourcesToken ?? '',
      this.page,
      this.itemsPerPage,
      code,
      undefined,
      accessToken,
    );
    const pageDownloader = new PublicFilesDownloader(
      { sharingId, code, accessToken },
      { type: PublicDownloadType.File, fileUuids: items.items.map((file) => file.uuid), token: items.token },
    );
    const files = items.items.map((file) => ({
      ...file,
      name: file?.plainName ?? file.name,
      downloadFile: () => pageDownloader.downloadFile(file.uuid, Number(file.size), getDownloadOptions()),
    }));
    this.page += 1;
    const done = files.length < this.itemsPerPage;

    return { value: files, done: done, token: items.token };
  }
}

export async function downloadSharedFiles({
  creds,
  decryptedEncryptionKey,
  selectedItems,
  token,
  teamId,
  selectedWorkspace,
  workspaceCredentials,
}: {
  creds: { user: string; pass: string };
  decryptedEncryptionKey: string;
  selectedItems: AdvancedSharedItem[];
  token?: string;
  teamId?: string;
  selectedWorkspace: WorkspaceData | null;
  workspaceCredentials: WorkspaceCredentialsDetails | null;
}): Promise<void> {
  const sharingCredentials = {
    credentials: { ...creds },
    key: {
      mnemonic: decryptedEncryptionKey,
    },
  };

  if (selectedItems.length === 1 && !selectedItems[0].isFolder) {
    await DownloadManager.downloadItem({
      payload: selectedItems,
      selectedWorkspace,
      workspaceCredentials,
      downloadCredentials: sharingCredentials,
    });
  } else {
    const initPage = 0;
    const itemsPerPage = 15;

    const workspaceId = selectedWorkspace?.workspace.id;

    const createFoldersIterator = (directoryUuid: string, resourcesToken?: string) => {
      return new DirectorySharedFolderIterator(
        { directoryId: directoryUuid, resourcesToken: resourcesToken ?? token, workspaceId, teamId },
        initPage,
        itemsPerPage,
      );
    };

    const createFilesIterator = (directoryUuid: string, resourcesToken?: string) => {
      return new DirectorySharedFilesIterator(
        { directoryId: directoryUuid, resourcesToken: resourcesToken ?? token, workspaceId, teamId },
        initPage,
        itemsPerPage,
      );
    };

    const payload: AdvancedSharedItem[] = [];

    for (const selectedItem of selectedItems) {
      const item = selectedItem;
      payload.push({
        ...item,
        credentials: {
          ...item.credentials,
          mnemonic: await decryptMnemonic(item.encryptionKey),
        },
      });
    }

    await DownloadManager.downloadItem({
      payload,
      selectedWorkspace,
      workspaceCredentials,
      downloadCredentials: sharingCredentials,
      createFilesIterator,
      createFoldersIterator,
      downloadOptions: {
        areSharedItems: true,
      },
    });
  }
}

const getPublicItemDownloadName = (item: AdvancedSharedItem): string => {
  const extension = item.type ? `.${item.type}` : '';
  return `${item.plainName ?? item.name}${extension}`;
};

const getSupportWithoutSavePicker = async (): Promise<DownloadSupport> => {
  const support = await getDownloadSupport();
  return support === DownloadSupport.StreamApi ? DownloadSupport.PartialStreamApi : support;
};

interface SaveToDownloadsOptions {
  filename: string;
  size: number;
  isEmptyFile: boolean;
  getSource: () => Promise<ReadableStream>;
  abortController?: AbortController;
}

const saveToDownloads = async ({
  filename,
  size,
  isEmptyFile,
  getSource,
  abortController,
}: SaveToDownloadsOptions): Promise<void> => {
  if (isEmptyFile) {
    return downloadService.downloadFileFromBlob(new Blob([]), filename);
  }

  const support = await getSupportWithoutSavePicker();
  return downloadToFs({ filename, source: getSource(), support, abortController, size });
};

const hasNetworkContent = (item: AdvancedSharedItem): item is AdvancedSharedItem & { fileId: string } =>
  Number(item.size) !== 0 && !!item.fileId;

export async function downloadPublicSharedItems({
  items,
  sharingId,
  code,
  accessToken,
  resourcesToken,
  updateNumItems,
  onProgress,
  onZipProgress,
  abortController,
}: {
  items: AdvancedSharedItem[];
  sharingId: string;
  code: string;
  accessToken?: string;
  resourcesToken?: string;
  updateNumItems?: () => void;
  /** Only reported when a single file is downloaded, because the total size of a zip is unknown */
  onProgress?: (downloadedRatio: number) => void;
  onZipProgress?: (downloadedBytes: number) => void;
  abortController?: AbortController;
}): Promise<void> {
  const initPage = 0;
  const itemsPerPage = 15;
  let zipDownloadedBytes = 0;

  const getZipFileOptions = (): DownloadFileOptions => {
    let fileDownloadedBytes = 0;

    return {
      abortController,
      notifyProgress: (_totalBytes, downloadedBytes) => {
        zipDownloadedBytes += downloadedBytes - fileDownloadedBytes;
        fileDownloadedBytes = downloadedBytes;
        onZipProgress?.(zipDownloadedBytes);
      },
    };
  };

  const createFoldersIterator = (directoryUuid: string, token?: string) => {
    return new DirectoryPublicSharedFolderIterator(
      { directoryId: directoryUuid, resourcesToken: token ?? resourcesToken, code, accessToken },
      initPage,
      itemsPerPage,
    );
  };

  const createFilesIterator = (directoryUuid: string, token?: string) => {
    return new DirectoryPublicSharedFilesIterator(
      {
        directoryId: directoryUuid,
        resourcesToken: token ?? resourcesToken,
        sharingId,
        code,
        accessToken,
        getDownloadOptions: getZipFileOptions,
      },
      initPage,
      itemsPerPage,
    );
  };

  const selectedFileUuids = items.filter((item) => !item.isFolder && hasNetworkContent(item)).map(({ uuid }) => uuid);
  const downloaderByFileUuid = new Map<string, PublicFilesDownloader>();
  for (const batchFileUuids of _.chunk(selectedFileUuids, MAX_FILES_PER_LINKS_REQUEST)) {
    const batchDownloader = new PublicFilesDownloader(
      { sharingId, code, accessToken },
      { type: PublicDownloadType.File, fileUuids: batchFileUuids, token: resourcesToken },
    );
    batchFileUuids.forEach((uuid) => downloaderByFileUuid.set(uuid, batchDownloader));
  }

  const downloadFileStream = async (file: AdvancedSharedItem, options: DownloadFileOptions) => {
    const fileDownloader = downloaderByFileUuid.get(file.uuid);

    if (!fileDownloader) {
      return new Blob([]).stream();
    }

    return fileDownloader.downloadFile(file.uuid, Number(file.size), options);
  };

  if (items.length === 1 && !items[0].isFolder) {
    const [file] = items;
    await saveToDownloads({
      filename: getPublicItemDownloadName(file),
      size: Number(file.size),
      isEmptyFile: !hasNetworkContent(file),
      abortController,
      getSource: () =>
        downloadFileStream(file, {
          abortController,
          notifyProgress: (totalBytes, downloadedBytes) => onProgress?.(downloadedBytes / totalBytes),
        }),
    });
    updateNumItems?.();
    return;
  }

  const downloadFolderToZip = (folder: AdvancedSharedItem, destination?: FlatFolderZip) =>
    downloadFolderAsZip({
      folder,
      isSharedFolder: true,
      foldersIterator: createFoldersIterator,
      filesIterator: createFilesIterator,
      updateProgress: () => {},
      updateNumItems: updateNumItems ?? (() => {}),
      abortController,
      options: destination ? { isPublicShare: true, destination, closeWhenFinished: false } : { isPublicShare: true },
    });

  if (items.length === 1) {
    await downloadFolderToZip(items[0]);
  } else {
    const zip = new FlatFolderZip('Internxt', { abortController });

    for (const item of items) {
      if (item.isFolder) {
        await downloadFolderToZip(item, zip);
      } else {
        const fileStream = await downloadFileStream(item, getZipFileOptions());
        zip.addFile(getPublicItemDownloadName(item), fileStream);
        updateNumItems?.();
      }
    }

    await zip.close();
  }

  // An aborted zip ends without an error, even when it was aborted because a download failed
  if (abortController?.signal.aborted) {
    throw new Error(t('tasks.messages.failedToDownload'));
  }
}

export async function downloadPublicSharedFolder({
  item,
  token,
  sharingId,
  code,
  accessToken,
  incrementItemCount,
}: {
  item;
  token?: string;
  sharingId: string;
  code: string;
  accessToken?: string;
  incrementItemCount: () => void;
}): Promise<void> {
  await downloadPublicSharedItems({
    items: [{ ...item, isFolder: true } as AdvancedSharedItem],
    sharingId,
    code,
    accessToken,
    resourcesToken: token,
    updateNumItems: incrementItemCount,
  });
}

export interface PublicSharedFile {
  uuid: string;
  fileId: string | null;
  size: number;
}

interface PublicSharedFileStreamOptions {
  sharingAuth: PublicSharingAuth;
  file: PublicSharedFile;
  abortController: AbortController;
  onProgress: (downloadedRatio: number) => void;
}

export interface DownloadPublicSharedFileOptions extends PublicSharedFileStreamOptions {
  filename: string;
}

export function getPublicSharedFileStream({
  sharingAuth,
  file,
  abortController,
  onProgress,
}: PublicSharedFileStreamOptions): Promise<ReadableStream<Uint8Array>> {
  const fileDownloader = new PublicFilesDownloader(sharingAuth, {
    type: PublicDownloadType.File,
    fileUuids: [file.uuid],
  });

  return fileDownloader.downloadFile(file.uuid, file.size, {
    abortController,
    notifyProgress: (totalBytes, downloadedBytes) => onProgress(downloadedBytes / totalBytes),
  });
}

export async function downloadPublicSharedFile({
  filename,
  ...streamOptions
}: DownloadPublicSharedFileOptions): Promise<void> {
  const { file, abortController } = streamOptions;

  return saveToDownloads({
    filename,
    size: file.size,
    abortController,
    isEmptyFile: file.size === 0 || !file.fileId,
    getSource: () => getPublicSharedFileStream(streamOptions),
  });
}

export const processInvitation = async (isDeclineAction: boolean, invitationId: string): Promise<void> => {
  const invitationData = { invitationId };

  const response = isDeclineAction
    ? await shareService.declineSharedFolderInvite(invitationData)
    : await shareService.acceptSharedFolderInvite(invitationData);

  return response;
};

export function createPublicSharingItem(publicSharingPayload: CreateSharingPayload): Promise<SharingMeta> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.createSharing(publicSharingPayload).catch((error) => {
    throw errorService.castError(error);
  });
}
export function validateSharingInvitation(sharingId: string): Promise<{ uuid: string }> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.validateInviteExpiration(sharingId).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getPublicSharingMeta(sharingId: string, code: string, password?: string): Promise<SharingMeta> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getSharingMeta(sharingId, code, password).catch((error) => {
    throw error;
  });
}

export function updateSharingType(itemId: string, itemType: 'file' | 'folder', sharingType: string): Promise<void> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.updateSharingType({ itemId, itemType, sharingType }).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getSharingType(itemId: string, itemType: 'file' | 'folder'): Promise<SharingMeta> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getSharingType({ itemId, itemType }).catch((error) => {
    throw errorService.castError(error);
  });
}

export function getSharingInfo(itemId: string, itemType: 'file' | 'folder'): Promise<SharingInfo> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getSharingInfo({ itemId, itemType }).catch((error) => {
    throw errorService.castError(error);
  });
}

export async function saveSharingPassword(
  sharingId: string,
  plainPassword: string,
  encryptedCode: string,
  encryptionAlgorithm: string,
): Promise<SharingMeta> {
  const code = await decryptPublicSharingCodeWithOwner(encryptedCode, encryptionAlgorithm);
  const encryptedPassword = aes.encrypt(plainPassword, code);

  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.saveSharingPassword(sharingId, encryptedPassword).catch((error) => {
    throw errorService.castError(error);
  });
}

export function removeSharingPassword(sharingId: string): Promise<void> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.removeSharingPassword(sharingId).catch((error) => {
    throw errorService.castError(error);
  });
}

export async function getSharedFolderSize(id: string): Promise<SharedFolderSize> {
  const shareClient = SdkFactory.getNewApiInstance().createShareClient();
  return shareClient.getSharedFolderSize(id).catch((error) => {
    throw errorService.castError(error);
  });
}

const shareService = {
  updateShareLink,
  deleteShareLink,
  getAllSharedFolders,
  getAllSharedFiles,
  getSharingType,
  getSharingInfo,
  getShareDomains,
  stopSharingItem,
  removeUserRole,
  getSharedFolderContent,
  downloadSharedFiles,
  decryptPublicSharingCodeWithOwner,
  getUsersOfSharedFolder,
  updateUserRoleOfSharedFolder,
  getUserRoleOfSharedFolder,
  acceptSharedFolderInvite,
  declineSharedFolderInvite,
  processInvitation,
  createPublicSharingItem,
  createPublicShareFromOwnerUser,
  updateSharingType,
  getPublicSharingMeta,
  getPublicSharedFolderContent,
  getPublicShareLink,
  saveSharingPassword,
  removeSharingPassword,
  validateSharingInvitation,
  getPublicSharedItemInfo,
  getSharedFolderSize,
  inviteUserToSharedFolder,
  getSharedFolderInvitationsAsInvitedUser,
  getSharingRoles,
  getPublicSharedFileStream,
  downloadPublicSharedFile,
};

export default shareService;
