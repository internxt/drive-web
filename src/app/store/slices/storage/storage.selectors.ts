import { RootState } from '../..';
import { DriveItemData } from 'app/drive/types';

const rootFolderId = (state: RootState): string => {
  const { user } = state.user;

  const selectedWorkspace = state.workspaces.selectedWorkspace;
  const rootFolderId = (selectedWorkspace ? selectedWorkspace?.workspaceUser.rootFolderId : user?.rootFolderId) ?? '';
  return rootFolderId;
};

const selectedKeysCache = new WeakMap<DriveItemData[], Set<string>>();

export const getSelectionKey = (item: DriveItemData): string => `${item.isFolder}-${item.uuid}`;

const getSelectedKeys = (selectedItems: DriveItemData[]): Set<string> => {
  let keys = selectedKeysCache.get(selectedItems);
  if (!keys) {
    keys = new Set(selectedItems.map(getSelectionKey));
    selectedKeysCache.set(selectedItems, keys);
  }
  return keys;
};

const storageSelectors = {
  rootFolderId,
  currentFolderId(state: RootState): string {
    const { namePath } = state.storage;

    const currentFolderId = namePath.length > 0 ? namePath[namePath.length - 1].uuid : rootFolderId(state);
    return currentFolderId;
  },
  currentFolderPath(state: RootState): string {
    return state.storage.namePath.reduce((t, path) => `${t}${path.name}/`, '/');
  },
  bucket(state: RootState): string {
    return state.user.user?.bucket ?? '';
  },
  isCurrentFolderEmpty(state: RootState): boolean {
    const currentFolderId = this.currentFolderId(state);
    return this.levelItems(state)(currentFolderId).length === 0;
  },
  isFolderInNamePath(state: RootState): (folderId: string) => boolean {
    return (folderId) => state.storage.namePath.map((p) => p.uuid).includes(folderId);
  },
  currentFolderItems(state: RootState): DriveItemData[] {
    const currentFolderId = this.currentFolderId(state);
    return this.levelItems(state)(currentFolderId);
  },
  hasMoreFiles(state: RootState): boolean {
    return state.storage.hasMoreDriveFiles[state.storage.currentPath.uuid];
  },
  hasMoreFolders(state: RootState): boolean {
    return state.storage.hasMoreDriveFolders[state.storage.currentPath.uuid];
  },
  levelItems(state: RootState): (folderId: string) => DriveItemData[] {
    return (folderId) => state.storage.levels[folderId] || [];
  },
  filteredItems(state: RootState): (items: DriveItemData[]) => DriveItemData[] {
    return (items) => {
      const filteredItems = items.filter((item) => {
        const filters = state.storage.filters;
        const fullName = item.isFolder ? item.name : item.name + `.${item.type}`;

        return fullName.toLowerCase().match(filters.text.toLowerCase());
      });

      return filteredItems;
    };
  },
  isItemSelected(state: RootState): (item: DriveItemData) => boolean {
    return (item) => getSelectedKeys(state.storage.selectedItems).has(getSelectionKey(item));
  },
  isSelected: (state: RootState, item: DriveItemData): boolean =>
    getSelectedKeys(state.storage.selectedItems).has(getSelectionKey(item)),
  isSomeItemSelected: (state: RootState): boolean => state.storage.selectedItems.length > 0,
};

export default storageSelectors;
