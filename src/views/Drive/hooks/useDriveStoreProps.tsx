import { RootState } from 'app/store';
import { useAppSelector } from 'app/store/hooks';
import storageSelectors from 'app/store/slices/storage/storage.selectors';
import { DriveItemData, FolderPath } from 'app/drive/types';

interface DriveItemStoreProps {
  isSomeItemSelected: boolean;
  selectedItems: DriveItemData[];
  namePath: FolderPath[];
  currentFolderId: string;
  isItemSelected: (item: DriveItemData) => boolean;
  isSidenavCollapsed: boolean;
  isDriveItemInfoMenuOpen: boolean;
  isEditingName: (item: DriveItemData) => boolean;
  dirtyName: string;
}

export const useIsDriveItemSelected = (item: DriveItemData): boolean =>
  useAppSelector((state: RootState) => storageSelectors.isSelected(state, item));

export const useIsDriveItemEditingName = (item: DriveItemData): boolean =>
  useAppSelector(
    (state: RootState) =>
      item.uuid === state.ui.currentEditingNameDriveItem?.uuid &&
      item.isFolder === state.ui.currentEditingNameDriveItem?.isFolder,
  );

const useDriveItemStoreProps = (): DriveItemStoreProps => {
  const isEditingNameSelector =
    (state: RootState) =>
    (item: DriveItemData): boolean => {
      return (
        item.uuid === state.ui.currentEditingNameDriveItem?.uuid &&
        item.isFolder === state.ui.currentEditingNameDriveItem?.isFolder
      );
    };

  const isSomeItemSelected = useAppSelector(storageSelectors.isSomeItemSelected);
  const selectedItems = useAppSelector((state: RootState) => state.storage.selectedItems);
  const namePath = useAppSelector((state: RootState) => state.storage.namePath);
  const currentFolderId = useAppSelector(storageSelectors.currentFolderId);
  const isItemSelected = useAppSelector(storageSelectors.isItemSelected);
  const isSidenavCollapsed = useAppSelector((state: RootState) => state.ui.isSidenavCollapsed);
  const isDriveItemInfoMenuOpen = useAppSelector((state: RootState) => state.ui.isDriveItemInfoMenuOpen);
  const isEditingName = useAppSelector(isEditingNameSelector);
  const dirtyName = useAppSelector((state: RootState) => state.ui.currentEditingNameDirty);

  return {
    isSomeItemSelected,
    selectedItems,
    namePath,
    currentFolderId,
    isItemSelected,
    isSidenavCollapsed,
    isDriveItemInfoMenuOpen,
    isEditingName,
    dirtyName,
  };
};

export default useDriveItemStoreProps;
