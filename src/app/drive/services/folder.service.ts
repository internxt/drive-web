import { StorageTypes } from '@internxt/sdk/dist/drive';
import { RequestCanceler } from '@internxt/sdk/dist/shared/http/types';
import { Iterator } from 'app/core/collections';
import { binaryStreamToBlob } from 'services/stream.service';
import { FlatFolderZip } from 'services/zip.service';
import { LRUFilesCacheManager } from 'app/database/services/database.service/LRUFilesCacheManager';
import { downloadFile } from 'app/network/download';
import { downloadFileBySize, shouldUseMultipartDownload } from 'app/network/download/downloadFileBySize';
import { t } from 'i18next';
import { SdkFactory } from 'app/core/factory/sdk';
import errorService from 'services/error.service';
import workspacesService from 'services/workspace.service';
import { DriveFileData, DriveFolderData, DriveFolderMetadataPayload } from '../types';
import { updateDatabaseFileSourceData } from './database.service';
import { addAllFilesToZip, addAllSharedFilesToZip } from './filesZip.service';
import { addAllFoldersToZip, addAllSharedFoldersToZip } from './foldersZip.service';
import newStorageService from './new-storage.service';
import {
  DownloadFilesType,
  FileIterator,
  FolderIterator,
  SharedFileIterator,
  SharedFolderIterator,
  isLostConnectionError,
} from '../types/download-types';
import { DriveItemBlobData } from 'app/database/services/database.service';
import dateService from 'services/date.service';
import { SharedFiles } from '@internxt/sdk/dist/drive/share/types';
import { queue, QueueObject } from 'async';
import { QueueUtilsService } from 'utils/queueUtils';
import { isFileEmpty } from 'utils/isFileEmpty';
import { FileKey, NetworkCredentials } from 'app/network/types/helper-types';

interface GetFileStreamParams {
  file: DriveFileData;
  creds: NetworkCredentials;
  key: FileKey;
  abortController?: AbortController;
  downloadProgress?: (progress: number) => void;
}

interface ZipOptions {
  destination?: FlatFolderZip;
  closeWhenFinished?: boolean;
  workspaceId?: string;
}

interface PrivateZipOptions extends ZipOptions {
  isPublicShare?: false;
  credentials: NetworkCredentials;
  key: FileKey;
}

/** Each file is downloaded with its own link, so no credentials are needed */
interface PublicZipOptions extends ZipOptions {
  isPublicShare: true;
}

type DownloadFolderAsZipOptions = PrivateZipOptions | PublicZipOptions;

const getNetworkAccess = (options: DownloadFolderAsZipOptions) => {
  if (options.isPublicShare) {
    throw new Error('Public shares have no network credentials');
  }

  return { creds: options.credentials, key: options.key };
};

export function createFolderByUuid(
  parentFolderUuid: string,
  plainName: string,
): [Promise<StorageTypes.CreateFolderResponse>, RequestCanceler] {
  const payload: StorageTypes.CreateFolderByUuidPayload = {
    plainName: plainName,
    parentFolderUuid: parentFolderUuid,
  };
  const storageClient = SdkFactory.getNewApiInstance().createNewStorageClient();
  const [promise, requestCanceler] = storageClient.createFolderByUuid(payload);

  const finalPromise = promise
    .then((response) => {
      return response;
    })
    .catch((error) => {
      throw errorService.castError(error);
    });

  return [finalPromise, requestCanceler];
}

export async function updateMetaData(
  folderUuid: string,
  metadata: DriveFolderMetadataPayload,
  resourcesToken?: string,
): Promise<void> {
  const storageClient = SdkFactory.getNewApiInstance().createNewStorageClient();

  const payload = {
    folderUuid,
    name: metadata.itemName,
  };

  return storageClient.updateFolderNameWithUUID(payload, resourcesToken);
}

class DirectoryFolderIterator implements Iterator<DriveFolderData> {
  private offset: number;
  private limit: number;
  private readonly queryValues: { workspaceId?: string; directoryUUID: string };

  constructor(queryValues: { workspaceId?: string; directoryUUID: string }, limit?: number, offset?: number) {
    this.limit = limit ?? 5;
    this.offset = offset ?? 0;
    this.queryValues = queryValues;
  }

  async next() {
    const { workspaceId, directoryUUID } = this.queryValues;

    let folders;
    if (workspaceId) {
      const [foldersPromise] = workspacesService.getWorkspaceFolders(
        workspaceId,
        directoryUUID,
        this.offset,
        this.limit,
      );
      folders = (await foldersPromise).result;
    } else {
      const [folderInfoPromise] = newStorageService.getFolderContentByUuid({
        folderUuid: directoryUUID,
        offset: this.offset,
        limit: this.limit,
      });
      folders = (await folderInfoPromise).children;
    }

    const last = (folders?.length ?? 0) < this.limit;
    this.offset += this.limit;

    return { value: folders, done: last };
  }
}

class DirectoryFilesIterator implements Iterator<DriveFileData> {
  private offset: number;
  private limit: number;
  private readonly queryValues: { workspaceId?: string; directoryUUID: string };

  constructor(queryValues: { workspaceId?: string; directoryUUID: string }, limit?: number, offset?: number) {
    this.limit = limit ?? 5;
    this.offset = offset ?? 0;
    this.queryValues = queryValues;
  }

  async next() {
    const { workspaceId, directoryUUID } = this.queryValues;

    let files;
    if (workspaceId) {
      const [filesPromise] = workspacesService.getWorkspaceFiles(workspaceId, directoryUUID, this.offset, this.limit);
      files = (await filesPromise).result;
    } else {
      const [storageFolders] = newStorageService.getFolderContentByUuid({
        folderUuid: directoryUUID,
        offset: this.offset,
        limit: this.limit,
      });
      files = (await storageFolders).files;
    }

    const last = (files?.length ?? 0) < this.limit;
    this.offset += this.limit;

    return { value: files, done: last };
  }
}

export const createFoldersIterator = (directoryUUID: string, workspaceId?: string): Iterator<DriveFolderData> => {
  return new DirectoryFolderIterator({ workspaceId, directoryUUID }, 20, 0);
};

export const createFilesIterator = (directoryUUID: string, workspaceId?: string): Iterator<DriveFileData> => {
  return new DirectoryFilesIterator({ workspaceId, directoryUUID }, 20, 0);
};

export async function getFileStream({
  file,
  creds,
  key,
  abortController,
  downloadProgress,
}: GetFileStreamParams): Promise<ReadableStream<Uint8Array>> {
  const lruFilesCacheManager = await LRUFilesCacheManager.getInstance();
  const cachedFile = await lruFilesCacheManager.get(file.uuid);
  const isCachedFileOlder = checkIfCachedSourceIsOlder({ cachedFile, file });

  if (cachedFile?.source && !isCachedFileOlder) {
    downloadProgress?.(file.size);
    return cachedFile.source.stream();
  }

  if (isFileEmpty(file)) {
    return new Blob([]).stream();
  }

  let lastReportedProgress = 0;
  const downloadedFileStream = await downloadFile({
    bucketId: file.bucket,
    fileId: file.fileId,
    creds,
    key,
    options: {
      notifyProgress: (_, progress) => {
        const progressDelta = progress - lastReportedProgress;
        downloadProgress?.(progressDelta);
        lastReportedProgress = progress;
      },
      abortController,
    },
  });

  const sourceBlob = await binaryStreamToBlob(downloadedFileStream, file.type || '');
  await updateDatabaseFileSourceData({
    folderId: file.folderId,
    sourceBlob,
    fileUuid: file.uuid,
    updatedAt: file.updatedAt,
  });

  return sourceBlob.stream();
}

type SharedFileWithFileId = SharedFiles & {
  fileId: string;
  /** Replaces the download from the bridge. Only public sharings set it for now */
  downloadFile?: () => Promise<ReadableStream<Uint8Array>>;
};

const downloadSharedFileForZip = async (
  file: SharedFiles,
  options: DownloadFolderAsZipOptions,
): Promise<ReadableStream<Uint8Array>> => {
  const fileSize = Number(file.size);
  const sharedFile = file as SharedFileWithFileId;
  let downloadedFileStream: ReadableStream<Uint8Array>;

  if (sharedFile.downloadFile) {
    downloadedFileStream = await sharedFile.downloadFile();
  } else {
    // Private sharings still use the old flow, with network credentials
    const { creds, key } = getNetworkAccess(options);
    downloadedFileStream = await downloadFileBySize({
      bucketId: file.bucket as string,
      fileId: sharedFile.fileId,
      creds,
      key,
      fileSize,
    });
  }

  const isTooLargeToCache = shouldUseMultipartDownload(fileSize);
  if (isTooLargeToCache) {
    return downloadedFileStream;
  }

  const sourceBlob = await binaryStreamToBlob(downloadedFileStream);
  await updateDatabaseFileSourceData({
    folderId: file.folderId,
    sourceBlob,
    fileUuid: file.uuid,
    updatedAt: file.updatedAt,
  });

  return sourceBlob.stream();
};

interface FolderRef {
  name: string;
  folderId: number;
  folderUuid?: string;
  folderToken?: string;
  fileToken?: string;
}

export async function downloadFolderAsZip({
  folder,
  isSharedFolder,
  foldersIterator,
  filesIterator,
  updateProgress,
  updateNumItems,
  options,
  abortController,
  downloadProgress,
}: {
  folder: Pick<DriveFolderData, 'id' | 'name' | 'uuid'> & { plainName?: string | null; plain_name?: string | null };
  isSharedFolder: boolean;
  foldersIterator: FolderIterator | SharedFolderIterator;
  filesIterator: FileIterator | SharedFileIterator;
  updateProgress: (progress: number) => void;
  updateNumItems: () => void;
  options: DownloadFolderAsZipOptions;
  abortController?: AbortController;
  downloadProgress?: (progress: number) => void;
}): Promise<{
  totalItems: DownloadFilesType;
  failedItems: DownloadFilesType;
  allItemsFailed: boolean;
}> {
  const folderId: DriveFolderData['id'] = folder.id;
  const folderName: DriveFolderData['name'] = folder.plainName ?? folder.plain_name ?? folder.name;
  const folderUUID: DriveFolderData['uuid'] = folder.uuid;
  const rootFolder: FolderRef = { folderId, name: folderName, folderUuid: folderUUID };
  const failedItems: DownloadFilesType = [];
  const totalItems: DownloadFilesType = [];
  let allItemsFailed = false;

  const workspaceId = options.workspaceId;
  let totalSize = 0;
  let totalSizeIsReady = false;
  const zip =
    options.destination ??
    new FlatFolderZip(rootFolder.name, {
      progress: (loadedBytes: number) => {
        if (totalSizeIsReady) {
          updateProgress(loadedBytes / totalSize);
        }
      },
      abortController,
    });

  const maxConcurrency = 5;
  const downloadQueue: QueueObject<FolderRef> = queue<FolderRef>((folderToDownload, next: (err?: Error) => void) => {
    if (abortController?.signal.aborted) return next(new Error('Download aborted'));

    QueueUtilsService.instance.adjustConcurrency(downloadQueue, maxConcurrency);

    if (!isSharedFolder) {
      downloadFolder(folderToDownload)
        .then(() => {
          next();
        })
        .catch((e: Error) => {
          next(e);
        });
    } else {
      downloadSharedFolder(folderToDownload)
        .then(() => {
          next();
        })
        .catch((e: Error) => {
          next(e);
        });
    }
  }, maxConcurrency);

  const addUniqueItem = (item) => {
    const isItemAlreadyAdded = totalItems.some((i) => i.uuid === item.uuid);
    if (!isItemAlreadyAdded) {
      totalItems.push(item);
    }
  };

  const downloadFolder = async (folderToDownload: FolderRef) => {
    const files = await addAllFilesToZip(
      folderToDownload.name,
      async (file) => {
        addUniqueItem(file);
        try {
          updateNumItems();
          const { creds, key } = getNetworkAccess(options);
          return await getFileStream({
            file,
            creds,
            key,
            abortController,
            downloadProgress,
          });
        } catch (error: unknown) {
          if (isLostConnectionError(error)) {
            throw error;
          }
          failedItems.push(file);
          return;
        }
      },
      (filesIterator as FileIterator)(folderToDownload.folderUuid as string, workspaceId),
      zip,
    );

    const folders = await addAllFoldersToZip(
      folderToDownload.name,
      (foldersIterator as FolderIterator)(folderToDownload.folderUuid as string, workspaceId),
      zip,
      () => {
        updateNumItems();
      },
    );

    totalSize += files.reduce((a, f) => f?.size + a, 0);

    const pendingFolders: FolderRef[] = folders.map((f) => {
      return {
        name: folderToDownload.name + '/' + (f.plainName ?? f.name),
        folderId: f.id,
        folderUuid: f.uuid,
      };
    });
    downloadQueue.push(pendingFolders);
  };

  const downloadSharedFolder = async (folderToDownload: FolderRef) => {
    const { files, token: fileToken } = await addAllSharedFilesToZip(
      folderToDownload.name,
      async (file) => {
        addUniqueItem(file);
        try {
          const lruFilesCacheManager = await LRUFilesCacheManager.getInstance();
          const cachedFile = await lruFilesCacheManager.get(file.uuid);
          const isCachedFileOlder = checkIfCachedSourceIsOlder({ cachedFile, file });

          updateNumItems();

          if (cachedFile?.source && !isCachedFileOlder) {
            updateProgress(1);
            return cachedFile.source.stream();
          }

          if (Number(file.size) === 0) {
            updateProgress(1);
            return new Blob([]).stream();
          }

          return await downloadSharedFileForZip(file, options);
        } catch (error: unknown) {
          if (isLostConnectionError(error)) {
            throw error;
          }
          failedItems.push(file);
          return;
        }
      },
      (filesIterator as SharedFileIterator)(
        folderToDownload.folderUuid as string,
        folderToDownload.folderToken ?? folderToDownload.fileToken,
      ),
      zip,
    );

    const { folders, token: folderToken } = await addAllSharedFoldersToZip(
      folderToDownload.name,
      (foldersIterator as SharedFolderIterator)(folderToDownload.folderUuid as string, folderToDownload.folderToken),
      zip,
      () => {
        updateNumItems();
      },
    );

    totalSize += files.reduce((a, f) => parseInt(f.size) + a, 0);

    const pendingFolders: FolderRef[] = folders.map((f) => {
      return {
        name: folderToDownload.name + '/' + (f.plainName ?? f.name),
        folderId: f.id,
        folderUuid: f.uuid,
        folderToken,
        fileToken,
      };
    });
    downloadQueue.push(pendingFolders);
  };

  try {
    await downloadQueue.pushAsync(rootFolder);
    while (downloadQueue.running() > 0 || downloadQueue.length() > 0) {
      await downloadQueue.drain();
    }
    allItemsFailed = totalItems.length > 0 && failedItems.length === totalItems.length;

    totalSizeIsReady = true;
    if (options.closeWhenFinished === undefined || options.closeWhenFinished === true) {
      if (allItemsFailed) {
        zip.abort();
      }
      updateProgress(1);
      await zip.close();
    }
  } catch (err) {
    const castedError = errorService.castError(err);
    zip.abort();
    await zip.close();
    throw castedError;
  }

  return { totalItems, failedItems, allItemsFailed };
}

export const checkIfCachedSourceIsOlder = ({
  cachedFile,
  file,
}: {
  cachedFile: DriveItemBlobData | undefined;
  file: DriveFileData | SharedFiles;
}): boolean => {
  const isCachedFileOlder = !cachedFile?.updatedAt
    ? true
    : dateService.isDateOneBefore({
        dateOne: cachedFile?.updatedAt,
        dateTwo: file?.updatedAt,
      });

  return isCachedFileOlder;
};

export async function moveFolderByUuid(
  folderUuid: string,
  destinationFolderUuid: string,
  newName?: string,
): Promise<StorageTypes.FolderMeta> {
  const storageClient = SdkFactory.getNewApiInstance().createNewStorageClient();
  const payload: StorageTypes.MoveFolderUuidPayload = {
    destinationFolder: destinationFolderUuid,
    name: newName,
  };

  return storageClient.moveFolderByUuid(folderUuid, payload).catch((err) => {
    const castedError = errorService.castError(err);
    if (castedError.status) {
      castedError.message = t(`tasks.move-folder.errors.${castedError.status}`);
    }
    throw castedError;
  });
}

const folderService = {
  createFolderByUuid,
  updateMetaData,
  moveFolderByUuid,
  downloadFolderAsZip,
  addAllFoldersToZip,
  addAllFilesToZip,
};

export default folderService;
