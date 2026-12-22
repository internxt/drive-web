import { SharedFiles, SharedFolders } from '@internxt/sdk/dist/drive/share/types';
import { DownloadFileOptions } from 'app/network/download/v2';
import { NetworkCredentials } from 'app/network/types/helper-types';
import { DriveFileData } from '@internxt/sdk/dist/drive/storage/types';

export type DownloadThumbnailStream = (options?: DownloadFileOptions) => Promise<ReadableStream<Uint8Array>>;

export type AdvancedSharedItem = SharedFolders &
  SharedFiles & {
    isFolder: boolean;
    isRootLink: boolean;
    credentials: SharedNetworkCredentials;
    sharingId?: string;
    sharingType: 'public' | 'private';
    encryptedPassword: string | null;
    fileId?: string;
    downloadThumbnail?: DownloadThumbnailStream;
  };

/** Identifies a public sharing and proves that the visitor can open it */
export interface PublicSharingAuth {
  sharingId: string;
  code: string;
  accessToken?: string;
}

export type SharedNetworkCredentials = {
  networkUser: string;
  networkPass: string;
  mnemonic?: string;
};

export type PreviewFileItem = DriveFileData & {
  credentials?: NetworkCredentials;
  mnemonic?: string;
  folderUuid: string;
};

export type SharedNamePath = {
  id: number;
  name: string;
  token: string | null;
  uuid: string;
};

export enum UserRoles {
  Editor = 'editor',
  Reader = 'reader',
  Owner = 'owner',
}
