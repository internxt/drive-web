import { beforeEach, describe, expect, test, vi } from 'vitest';
import navigationService from 'services/navigation.service';
import { DriveItemData } from 'app/drive/types';
import { openDriveItem } from './openDriveItem';

vi.mock('services/navigation.service', () => ({
  default: { pushFolder: vi.fn(), pushFile: vi.fn() },
}));

const anItem = (overrides: Partial<DriveItemData>) =>
  ({ uuid: 'item-uuid', isFolder: false, deleted: false, status: 'EXISTS', ...overrides }) as DriveItemData;

describe('Opening an item with the keyboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('When the item is a regular folder, then it navigates to the folder', () => {
    openDriveItem(anItem({ isFolder: true }), 'workspace-id');

    expect(navigationService.pushFolder).toHaveBeenCalledWith('item-uuid', 'workspace-id');
    expect(navigationService.pushFile).not.toHaveBeenCalled();
  });

  test('When the item is an existing file, then it navigates to the file', () => {
    openDriveItem(anItem({}), 'workspace-id');

    expect(navigationService.pushFile).toHaveBeenCalledWith('item-uuid', 'workspace-id');
    expect(navigationService.pushFolder).not.toHaveBeenCalled();
  });

  test('When the folder is deleted, then it does not navigate', () => {
    openDriveItem(anItem({ isFolder: true, deleted: true }));

    expect(navigationService.pushFolder).not.toHaveBeenCalled();
    expect(navigationService.pushFile).not.toHaveBeenCalled();
  });

  test('When the file is trashed, then it does not navigate', () => {
    openDriveItem(anItem({ status: 'TRASHED' }));

    expect(navigationService.pushFolder).not.toHaveBeenCalled();
    expect(navigationService.pushFile).not.toHaveBeenCalled();
  });
});
