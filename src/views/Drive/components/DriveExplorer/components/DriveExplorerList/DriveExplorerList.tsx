import { useAppSelector } from 'app/store/hooks';
import storageSelectors from 'app/store/slices/storage/storage.selectors';
import { fetchSortedFolderContentThunk } from 'app/store/slices/storage/storage.thunks/fetchSortedFolderContentThunk';
import { toggleFavoriteThunk } from 'views/Favorites/store/toggleFavoriteThunk';
import { fetchFavoritesThunk } from 'views/Favorites/store/fetchFavoritesThunk';
import React, { memo, useCallback, useState } from 'react';
import { connect, useSelector } from 'react-redux';
import { getDriveListOrder, getListHeaders } from './getListHeaders';

import { ListShareLinksItem, Role } from '@internxt/sdk/dist/drive/share/types';
import navigationService from 'services/navigation.service';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import { skinSkeleton, skinSkeletonTrash } from 'components/Skeleton';
import { moveItemsToTrash } from 'views/Trash/services';
import { OrderDirection, OrderSettings } from 'app/core/types';
import shareService from 'app/share/services/share.service';
import { AppDispatch, RootState } from 'app/store';
import { sharedThunks } from 'app/store/slices/sharedLinks';
import { storageActions } from 'app/store/slices/storage';
import { uiActions, uiSelectors } from 'app/store/slices/ui';
import workspacesSelectors from 'app/store/slices/workspaces/workspaces.selectors';
import { DriveItemData, DriveItemDetails, SortField } from 'app/drive/types';
import EditItemNameDialog from 'app/drive/components/EditItemNameDialog/EditItemNameDialog';
import ShareWithTeamDialog from 'app/drive/components/ShareWithTeamDialog/ShareWithTeamDialog';
import DriveExplorerListItem from './DriveExplorerListItem';
import {
  contextMenuDriveFolderNotSharedLink,
  contextMenuDriveFolderShared,
  contextMenuDriveItemShared,
  contextMenuDriveNotSharedLink,
  contextMenuMultipleSelectedTrashItems,
  contextMenuSelectedItems,
  contextMenuTrashFolder,
  contextMenuTrashItems,
  contextMenuWorkspaceFile,
  contextMenuWorkspaceFolder,
} from '../DriveItemContextMenu';
import { List } from '@internxt/ui';
import { DownloadManager } from 'app/network/DownloadManager';
import { useVersionHistoryMenuConfig } from 'views/Drive/hooks/useVersionHistoryMenuConfig';
import { updateAnchorOnSelect } from 'views/Drive/hooks/useShiftSelection';
import { ShiftSelectionProvider, useShiftSelectionContext } from 'views/Drive/contexts/ShiftSelectionContext';
import { useMoveItems } from 'hooks/moveItems/useMoveItems';
import { getDriveItemId } from 'utils/driveItemsUtils';

interface DriveExplorerListProps {
  folderId: string;
  isLoading: boolean;
  forceLoading: boolean;
  items: DriveItemData[];
  selectedItems: DriveItemData[];
  order: OrderSettings;
  driveItemsOrder: string;
  disableKeyboardShortcuts: boolean;
  dispatch: AppDispatch;
  onEndOfScroll(): void;
  hasMoreItems: boolean;
  isTrash: boolean;
  isRecents: boolean;
  isFavorites: boolean;
  onHoverListItems?: (areHover: boolean) => void;
  onOpenStopSharingAndMoveToTrashDialog: () => void;
  showStopSharingConfirmation: boolean;
  roles: Role[];
  resetPaginationState: () => void;
}

type ContextMenuDriveItem = DriveItemData | Pick<DriveItemData, SortField> | (ListShareLinksItem & { code: string });

type ObjectWithUuid = { uuid: string };

function findUniqueItems<T extends ObjectWithUuid>(array1: T[], array2: T[]): T[] {
  const result: T[] = [];
  const map = new Map<string, T>();

  for (const item of array1) {
    map.set(item.uuid, item);
  }

  for (const item of array2) {
    if (map.has(item.uuid)) {
      map.delete(item.uuid);
    } else {
      result.push(item);
    }
  }

  return [...result, ...Array.from(map.values())];
}

const createDriveListItem = (item: DriveItemData, isTrash?: boolean) => (
  <DriveExplorerListItem item={item} isTrash={isTrash} />
);

const resetDriveOrder = ({
  dispatch,
  orderType,
  direction,
  currentFolderId,
}: {
  dispatch: AppDispatch;
  orderType: string;
  direction: string;
  currentFolderId: string;
}) => {
  dispatch(storageActions.setDriveItemsSort(orderType));
  dispatch(storageActions.setDriveItemsOrder(direction));

  dispatch(storageActions.setHasMoreDriveFolders({ folderId: currentFolderId, status: true }));
  dispatch(storageActions.setHasMoreDriveFiles({ folderId: currentFolderId, status: true }));
  dispatch(fetchSortedFolderContentThunk(currentFolderId));
};

const DriveExplorerListContent: React.FC<DriveExplorerListProps> = memo((props) => {
  const {
    dispatch,
    isLoading,
    order,
    hasMoreItems,
    onEndOfScroll,
    forceLoading,
    roles,
    isTrash,
    isRecents,
    isFavorites,
  } = props;
  const selectedWorkspace = useSelector(workspacesSelectors.getSelectedWorkspace);
  const workspaceCredentials = useAppSelector(workspacesSelectors.getWorkspaceCredentials);
  const [editNameItem, setEditNameItem] = useState<DriveItemData | null>(null);
  const shiftSelectionContext = useShiftSelectionContext();
  const { restoreItemFromTrash, restoreItemsFromTrash } = useMoveItems();

  const isWorkspaceSelected = !!selectedWorkspace;
  const isSelectedMultipleItemsAndNotTrash = props.selectedItems.length > 1 && !isTrash;
  const isSelectedSharedItem =
    props.selectedItems.length === 1 &&
    props.selectedItems?.[0].sharings &&
    props.selectedItems?.[0].sharings.length > 0;
  const isSelectedSharedItems =
    (props.selectedItems.length > 1 && props.selectedItems.some((item) => item.sharings && item.sharings.length > 0)) ||
    isSelectedSharedItem;

  const { translate } = useTranslationContext();

  const versionHistoryMenuConfig = useVersionHistoryMenuConfig(props.selectedItems[0]);

  const onSelectedItemsChanged = (changes: { props: DriveItemData; value: boolean }[]) => {
    let updatedSelectedItems = props.selectedItems;

    for (const change of changes) {
      updatedSelectedItems = updatedSelectedItems.filter((item) => item.uuid !== change.props.uuid);
      if (change.value) {
        updatedSelectedItems = [...updatedSelectedItems, change.props];
      }
    }

    const deselectedItems = findUniqueItems<DriveItemData>(updatedSelectedItems, props.selectedItems);
    dispatch(storageActions.deselectItems(deselectedItems));
    dispatch(storageActions.selectItems(updatedSelectedItems));

    if (shiftSelectionContext) {
      updateAnchorOnSelect(shiftSelectionContext.anchorRef, changes);
    }
  };

  const currentFolderId = useAppSelector(storageSelectors.currentFolderId);
  const isPersonalDrive = !isWorkspaceSelected && !isTrash && !isFavorites && !isRecents;
  const canSortByModified = !isPersonalDrive;
  const listOrder = getDriveListOrder(order, props.driveItemsOrder, isPersonalDrive);
  const skeleton = isTrash ? skinSkeletonTrash : skinSkeleton;

  const resetFavoritesOrder = () => {
    dispatch(storageActions.resetFavoritesPagination());
    dispatch(fetchFavoritesThunk());
  };

  const sortBy = (value: { field: SortField; direction: 'ASC' | 'DESC' }) => {
    let direction = OrderDirection.Asc;
    const isSameSortField = listOrder.by === value.field;
    if (isSameSortField) {
      const isCurrentlyDescending = listOrder.direction === OrderDirection.Desc;
      direction = isCurrentlyDescending ? OrderDirection.Asc : OrderDirection.Desc;
    }

    dispatch(storageActions.setOrder({ by: value.field, direction }));

    if (value.field === 'name') {
      if (isTrash) {
        props.resetPaginationState();
      } else if (isFavorites) {
        resetFavoritesOrder();
      } else {
        resetDriveOrder({ dispatch, orderType: 'plainName', direction, currentFolderId });
      }
    }

    if (value.field === 'updatedAt') {
      if (isTrash) {
        props.resetPaginationState();
      } else if (isFavorites) {
        resetFavoritesOrder();
      } else {
        resetDriveOrder({ dispatch, orderType: 'updatedAt', direction, currentFolderId });
      }
    }

    if (value.field === 'expiresAt') {
      if (isTrash) {
        props.resetPaginationState();
      }
    }
  };

  function handleMouseEnter() {
    props.onHoverListItems?.(true);
  }

  function handleMouseLeave() {
    props.onHoverListItems?.(false);
  }

  const renameItem = useCallback(
    (item) => {
      setEditNameItem(item as DriveItemData);
    },
    [setEditNameItem],
  );

  const moveItem = useCallback(
    (item: ContextMenuDriveItem) => {
      dispatch(storageActions.setItemsToMove([item as DriveItemData]));
      dispatch(uiActions.setIsMoveItemsDialogOpen(true));
    },
    [dispatch, storageActions, uiActions],
  );

  const restoreItem = useCallback(
    async (item: DriveItemData | Pick<DriveItemData, SortField | 'parent'>) => {
      await restoreItemFromTrash(item as DriveItemData);
    },
    [restoreItemFromTrash],
  );

  const deletePermanently = useCallback(
    (item: DriveItemData | Pick<DriveItemData, SortField>) => {
      dispatch(storageActions.setItemsToDelete([item as DriveItemData]));
      dispatch(uiActions.setIsDeleteItemsDialogOpen(true));
    },
    [dispatch, storageActions, uiActions],
  );

  const openPreview = useCallback(
    (item: ContextMenuDriveItem) => {
      const driveItem = item as DriveItemData;
      navigationService.pushFile(driveItem.uuid, selectedWorkspace?.workspaceUser.workspaceId);
    },
    [dispatch, uiActions],
  );

  const showDetails = useCallback(
    (item: DriveItemData) => {
      const itemDetails: DriveItemDetails = {
        ...item,
        isShared: !!item.sharings?.length,
        view: 'Drive',
      };
      dispatch(uiActions.setItemDetailsItem(itemDetails));
      dispatch(uiActions.setIsItemDetailsDialogOpen(true));
    },
    [dispatch, uiActions],
  );

  const getLink = useCallback(
    (item: ContextMenuDriveItem) => {
      const driveItem = item as DriveItemData;
      shareService.getPublicShareLink(driveItem.uuid, driveItem.isFolder ? 'folder' : 'file');
    },
    [dispatch, sharedThunks],
  );

  const copyLink = useCallback(
    (item: ContextMenuDriveItem) => {
      const driveItem = item as DriveItemData;
      shareService.getPublicShareLink(driveItem.uuid, driveItem.isFolder ? 'folder' : 'file');
    },
    [dispatch, sharedThunks],
  );

  const openLinkSettings = useCallback(
    (item: ContextMenuDriveItem) => {
      dispatch(
        storageActions.setItemToShare({
          share: (item as DriveItemData)?.shares?.[0],
          item: item as DriveItemData,
        }),
      );
      dispatch(uiActions.setIsShareDialogOpen(true));
    },
    [dispatch, storageActions, uiActions],
  );

  const downloadItem = useCallback(
    (item: ContextMenuDriveItem) => {
      DownloadManager.downloadItem({
        payload: [item as DriveItemData],
        selectedWorkspace,
        workspaceCredentials,
      });
    },
    [selectedWorkspace, workspaceCredentials],
  );

  const toggleFavorite = useCallback(
    (item: ContextMenuDriveItem) => {
      dispatch(toggleFavoriteThunk([item as DriveItemData]));
    },
    [dispatch],
  );

  const viewVersionHistory = useCallback(
    (item: ContextMenuDriveItem) => {
      dispatch(uiActions.setVersionHistoryItem(item as DriveItemData));
      dispatch(uiActions.setIsVersionHistorySidebarOpen(true));
    },
    [dispatch, uiActions],
  );

  const moveToTrash = useCallback(
    (items: ContextMenuDriveItem[]) => {
      if (isSelectedSharedItems) {
        props.onOpenStopSharingAndMoveToTrashDialog();
      } else {
        moveItemsToTrash(items as DriveItemData[], () => dispatch(fetchSortedFolderContentThunk(currentFolderId)));
      }
    },
    [isSelectedSharedItems, props.onOpenStopSharingAndMoveToTrashDialog, moveItemsToTrash, dispatch, currentFolderId],
  );

  const selectedItemsContextMenu = contextMenuSelectedItems({
    selectedItems: props.selectedItems,
    moveItems: () => {
      dispatch(storageActions.setItemsToMove(props.selectedItems));
      dispatch(uiActions.setIsMoveItemsDialogOpen(true));
    },
    downloadItems: () => {
      DownloadManager.downloadItem({
        payload: props.selectedItems,
        selectedWorkspace,
        workspaceCredentials,
      });
    },
    moveToTrash: () => moveToTrash(props.selectedItems),
  });

  const multipleSelectedTrashItemsContextMenu = contextMenuMultipleSelectedTrashItems({
    restoreItem: async () => {
      await restoreItemsFromTrash(props.selectedItems);
    },
    deletePermanently: () => {
      dispatch(storageActions.setItemsToDelete(props.selectedItems));
      dispatch(uiActions.setIsDeleteItemsDialogOpen(true));
    },
  });

  const folderSharedTrashMenu = contextMenuTrashFolder({
    restoreItem: restoreItem,
    showDetails: showDetails,
    deletePermanently: deletePermanently,
  });

  const fileSharedTrashMenu = contextMenuTrashItems({
    openPreview: openPreview,
    restoreItem: restoreItem,
    showDetails: showDetails,
    deletePermanently: deletePermanently,
  });

  const selectedSharedFolderMenu = contextMenuDriveFolderShared({
    copyLink: copyLink,
    openShareAccessSettings: (item) => {
      openLinkSettings(item);
    },
    showDetails,
    renameItem: renameItem,
    moveItem: moveItem,
    downloadItem: downloadItem,
    viewVersionHistory: viewVersionHistory,
    moveToTrash: props.onOpenStopSharingAndMoveToTrashDialog,
    versionHistoryConfig: versionHistoryMenuConfig,
    toggleFavorite: toggleFavorite,
    isFavorited: !!props.selectedItems[0]?.isFavorite,
  });

  const selectedSharedFileMenu = contextMenuDriveItemShared({
    openPreview: openPreview,
    showDetails,
    copyLink: copyLink,
    openShareAccessSettings: (item) => {
      openLinkSettings(item);
    },
    renameItem: renameItem,
    moveItem: moveItem,
    downloadItem: downloadItem,
    viewVersionHistory: viewVersionHistory,
    moveToTrash: props.onOpenStopSharingAndMoveToTrashDialog,
    versionHistoryConfig: versionHistoryMenuConfig,
    toggleFavorite: toggleFavorite,
    isFavorited: !!props.selectedItems[0]?.isFavorite,
  });

  const selectedFolderMenu = contextMenuDriveFolderNotSharedLink({
    shareLink: openLinkSettings,
    showDetails,
    getLink: getLink,
    renameItem: renameItem,
    moveItem: moveItem,
    downloadItem: downloadItem,
    moveToTrash: () => moveToTrash(props.selectedItems),
    viewVersionHistory: viewVersionHistory,
    versionHistoryConfig: versionHistoryMenuConfig,
    toggleFavorite: toggleFavorite,
    isFavorited: !!props.selectedItems[0]?.isFavorite,
  });

  const selectedFileMenu = contextMenuDriveNotSharedLink({
    shareLink: openLinkSettings,
    openPreview: openPreview,
    showDetails,
    getLink: getLink,
    renameItem: renameItem,
    moveItem: moveItem,
    downloadItem: downloadItem,
    moveToTrash: () => moveToTrash(props.selectedItems),
    viewVersionHistory: viewVersionHistory,
    versionHistoryConfig: versionHistoryMenuConfig,
    toggleFavorite: toggleFavorite,
    isFavorited: !!props.selectedItems[0]?.isFavorite,
  });

  const shareWithTeam = () => {
    dispatch(uiActions.setIsShareWhithTeamDialogOpen(true));
  };

  const workspaceItemMenu = contextMenuWorkspaceFile({
    shareLink: openLinkSettings,
    shareWithTeam: shareWithTeam,
    openPreview: openPreview,
    showDetails,
    getLink: getLink,
    renameItem: renameItem,
    moveItem: moveItem,
    downloadItem: downloadItem,
    moveToTrash: () => moveToTrash(props.selectedItems),
    viewVersionHistory: viewVersionHistory,
    versionHistoryConfig: versionHistoryMenuConfig,
  });

  const workspaceFolderMenu = contextMenuWorkspaceFolder({
    shareLink: openLinkSettings,
    shareWithTeam: shareWithTeam,
    showDetails,
    getLink: getLink,
    renameItem: renameItem,
    moveItem: moveItem,
    downloadItem: downloadItem,
    moveToTrash: () => moveToTrash(props.selectedItems),
    viewVersionHistory: viewVersionHistory,
    versionHistoryConfig: versionHistoryMenuConfig,
  });

  const getContextMenu = () => {
    if (isSelectedMultipleItemsAndNotTrash) {
      return selectedItemsContextMenu;
    }

    if (isTrash) {
      if (props.selectedItems.length > 1) {
        return multipleSelectedTrashItemsContextMenu;
      }

      if (props.selectedItems[0]?.isFolder) {
        return folderSharedTrashMenu;
      }

      return fileSharedTrashMenu;
    }

    if (isSelectedSharedItem && !isWorkspaceSelected) {
      if (props.selectedItems[0]?.isFolder) {
        return selectedSharedFolderMenu;
      }

      return selectedSharedFileMenu;
    }

    if (isWorkspaceSelected) {
      if (props.selectedItems[0]?.isFolder) {
        return workspaceFolderMenu;
      }
      return workspaceItemMenu;
    }

    if (props.selectedItems[0]?.isFolder) {
      return selectedFolderMenu;
    }
    return selectedFileMenu;
  };

  const menu = getContextMenu();

  return (
    <div className="flex h-full grow flex-col">
      <div className="h-full w-full overflow-y-auto">
        {editNameItem && (
          <EditItemNameDialog
            item={editNameItem}
            isOpen={true}
            onSuccess={() => {
              setTimeout(() => dispatch(fetchSortedFolderContentThunk(currentFolderId)), 500);
            }}
            onClose={() => {
              setEditNameItem(null);
            }}
          />
        )}
        <ShareWithTeamDialog item={props.selectedItems[0]} roles={roles} />
        <List<DriveItemData, SortField>
          getItemId={getDriveItemId}
          header={getListHeaders(translate, isRecents, isTrash, canSortByModified)}
          checkboxDataCy="driveListHeaderCheckbox"
          disableKeyboardShortcuts={props.disableKeyboardShortcuts || props.showStopSharingConfirmation}
          items={props.items}
          isLoading={isLoading}
          forceLoading={forceLoading}
          itemComposition={[(item) => createDriveListItem(item, isTrash)]}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          skinSkeleton={skeleton}
          emptyState={<></>}
          onNextPage={onEndOfScroll}
          onEnterPressed={(driveItem) => {
            if (driveItem.isFolder) {
              navigationService.pushFolder(driveItem.uuid, selectedWorkspace?.workspaceUser.workspaceId);
            } else {
              navigationService.pushFile(driveItem.uuid, selectedWorkspace?.workspaceUser.workspaceId);
            }
          }}
          hasMoreItems={hasMoreItems}
          menu={menu}
          selectedItems={props.selectedItems}
          keyboardShortcuts={['unselectAll', 'selectAll', 'multiselect']}
          keyBoardShortcutActions={{
            onBackspaceKeyPressed: () => {
              if (props.selectedItems.length) {
                moveToTrash(props.selectedItems);
              }
            },
            onRKeyPressed: () => {
              if (props.selectedItems.length === 1) {
                const selectedItem = props.selectedItems[0];
                renameItem(selectedItem);
              }
            },
          }}
          onOrderByChanged={sortBy}
          orderBy={{
            field: listOrder.by as SortField,
            direction: listOrder.direction,
          }}
          onSelectedItemsChanged={onSelectedItemsChanged}
          disableItemCompositionStyles={true}
        />
      </div>
    </div>
  );
});

const DriveExplorerList: React.FC<DriveExplorerListProps> = memo((props) => (
  <ShiftSelectionProvider items={props.items} toggleOnModifierClick={false}>
    <DriveExplorerListContent {...props} />
  </ShiftSelectionProvider>
));

export default connect((state: RootState) => ({
  selectedItems: state.storage.selectedItems,
  order: state.storage.order,
  driveItemsOrder: state.storage.driveItemsOrder,
  forceLoading: state.storage.forceLoading,
  roles: state.shared.roles,
  disableKeyboardShortcuts: uiSelectors.isSomeDialogOpen(state),
}))(DriveExplorerList);
