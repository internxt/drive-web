import { SdkFactory } from 'app/core/factory/sdk';
import { DownloadManager } from 'app/network/DownloadManager';
import { DriveItemData } from 'app/drive/types';
import { WorkspaceCredentialsDetails, WorkspaceData } from '@internxt/sdk/dist/workspaces';
import { FileLimitsResponse, FileVersion, RestoreFileVersionResponse } from '@internxt/sdk/dist/drive/storage/types';

const getStorageClient = () => SdkFactory.getNewApiInstance().createNewStorageClient();

export async function getFileVersions(fileUuid: string): Promise<FileVersion[]> {
  return getStorageClient().getFileVersions(fileUuid);
}

export async function deleteVersion(fileUuid: string, versionId: string): Promise<void> {
  await getStorageClient().deleteFileVersion(fileUuid, versionId);
}

export async function restoreVersion(fileUuid: string, versionId: string): Promise<RestoreFileVersionResponse> {
  return getStorageClient().restoreFileVersion(fileUuid, versionId);
}

export async function getLimits(): Promise<FileLimitsResponse> {
  return getStorageClient().getFileVersionLimits();
}

export async function downloadVersion(
  version: FileVersion,
  fileItem: DriveItemData,
  fileName: string,
  selectedWorkspace: WorkspaceData | null,
  workspaceCredentials: WorkspaceCredentialsDetails | null,
): Promise<void> {
  const versionFileData: DriveItemData = {
    ...fileItem,
    fileId: version.networkFileId,
    size: Number(version.size),
  };

  await DownloadManager.downloadItem({
    payload: [versionFileData],
    selectedWorkspace,
    workspaceCredentials,
    downloadOptions: {
      downloadName: fileName,
      // A historical revision shares its UUID with the cached current file.
      skipFileCache: true,
    },
  });
}

const fileVersionService = {
  getFileVersions,
  deleteVersion,
  restoreVersion,
  downloadVersion,
  getLimits,
};

export default fileVersionService;
