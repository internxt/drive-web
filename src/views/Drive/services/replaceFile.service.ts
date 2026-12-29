import { StorageTypes } from '@internxt/sdk/dist/drive';
import { SdkFactory } from 'app/core/factory/sdk';
import { DriveFileData } from 'app/drive/types';

export interface ReplaceFilePayload {
  fileId?: string;
  size: number;
  modificationTime: string;
}

export async function replaceFile(
  fileUuid: string,
  payload: ReplaceFilePayload,
  workspaceToken?: string,
): Promise<DriveFileData> {
  // The upload may finish after the user switched workspace, so the token is the one from when it started.
  const storageClient = SdkFactory.getNewApiInstance().createNewStorageClient({ workspaceToken });
  // The SDK type is narrower than what it sends: the whole payload goes to the backend.
  return storageClient.replaceFile(fileUuid, payload as StorageTypes.ReplaceFile);
}

const replaceFileService = {
  replaceFile,
};

export default replaceFileService;
