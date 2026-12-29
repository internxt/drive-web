import navigationService from 'services/navigation.service';
import { DriveItemData } from 'app/drive/types';

export const isItemInteractive = (item: Pick<DriveItemData, 'isFolder' | 'deleted' | 'status'>): boolean => {
  return (item.isFolder && !item.deleted) || (!item.isFolder && item.status === 'EXISTS');
};

export const openDriveItem = (item: DriveItemData, workspaceId?: string): void => {
  if (!isItemInteractive(item)) return;

  if (item.isFolder) {
    navigationService.pushFolder(item.uuid, workspaceId);
  } else {
    navigationService.pushFile(item.uuid, workspaceId);
  }
};
