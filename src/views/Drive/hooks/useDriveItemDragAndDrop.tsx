import { ConnectDragSource, ConnectDropTarget, useDrag, useDrop } from 'react-dnd';
import { NativeTypes } from 'react-dnd-html5-backend';
import { transformDraggedItems } from 'services/drag-and-drop.service';
import { DragAndDropType } from 'app/core/types';
import { useStore } from 'react-redux';
import type { RootState } from 'app/store';
import { useAppDispatch } from 'app/store/hooks';
import storageThunks from 'app/store/slices/storage/storage.thunks';
import { getCollisionGroups } from 'app/store/slices/storage/storage.thunks/renameItemsThunk';
import { uiActions } from 'app/store/slices/ui';
import { DriveItemData } from 'app/drive/types';
import { notifyUploadFailed } from 'app/upload/notifications';
import { useUploadItems } from 'app/upload/useUploadItems';

interface DragSourceCollectorProps {
  isDraggingThisItem: boolean;
}

interface DriveItemDrag {
  isDraggingThisItem: boolean;
  connectDragSource: ConnectDragSource;
}

interface DropTargetCollectorProps {
  isDraggingOverThisItem: boolean;
  canDrop: boolean;
}

interface DriveItemDrop {
  isDraggingOverThisItem: boolean;
  canDrop: boolean;
  connectDropTarget: ConnectDropTarget;
}

export const useDriveItemDrag = (item: DriveItemData): DriveItemDrag => {
  const [{ isDraggingThisItem }, connectDragSource] = useDrag<DriveItemData, unknown, DragSourceCollectorProps>(() => ({
    type: DragAndDropType.DriveItem,
    collect: (monitor) => ({
      isDraggingThisItem: monitor.isDragging(),
    }),
    item,
  }));

  return { isDraggingThisItem, connectDragSource };
};

const handleDriveItemDrop = async (
  droppedData: DriveItemData,
  item: DriveItemData,
  isSomeItemSelected: boolean,
  selectedItems: DriveItemData[],
  dispatch: ReturnType<typeof useAppDispatch>,
) => {
  const itemsToMove = isSomeItemSelected
    ? [...selectedItems, droppedData].filter(
        (a, index, self) => index === self.findIndex((b) => a.uuid === b.uuid && a.isFolder === b.isFolder),
      )
    : [droppedData];

  const groups = await getCollisionGroups([{ destinationUuid: item.uuid, items: itemsToMove }]);
  const [group] = groups;

  if (group.duplicatedItems.length > 0) {
    dispatch(uiActions.setIsNameCollisionDialogOpen({ open: true, info: { groups, operation: 'move' } }));
  }

  if (group.unrepeatedItems.length > 0) {
    dispatch(storageThunks.moveItemsThunk({ items: group.unrepeatedItems, destinationFolderId: item.uuid }));
  }
};

export const useDriveItemDrop = (item: DriveItemData): DriveItemDrop => {
  const dispatch = useAppDispatch();
  const { uploadItems } = useUploadItems();
  const store = useStore<RootState>();

  const [{ isDraggingOverThisItem, canDrop }, connectDropTarget] = useDrop<
    DriveItemData | DriveItemData[],
    unknown,
    DropTargetCollectorProps
  >(
    () => ({
      accept: item.isFolder ? [NativeTypes.FILE, DragAndDropType.DriveItem] : [],
      collect: (monitor) => ({
        isDraggingOverThisItem: monitor.isOver() && item.isFolder,
        canDrop: monitor.canDrop(),
      }),
      canDrop: () => true,
      drop: async (_, monitor) => {
        const droppedType = monitor.getItemType();

        if (!item.isFolder) {
          return;
        }

        if (droppedType === DragAndDropType.DriveItem) {
          const droppedData = monitor.getItem<DriveItemData>();
          const { selectedItems } = store.getState().storage;
          await handleDriveItemDrop(droppedData, item, selectedItems.length > 0, selectedItems, dispatch);
        } else if (droppedType === NativeTypes.FILE) {
          const { items: droppedItems } = monitor.getItem<{ items: DataTransferItemList }>();
          try {
            const { rootList, files } = await transformDraggedItems(droppedItems);
            await uploadItems({ destinationFolderUuid: item.uuid, roots: rootList, files });
          } catch (error) {
            notifyUploadFailed(error);
          }
        }
      },
    }),
    [uploadItems],
  );

  return {
    isDraggingOverThisItem,
    canDrop,
    connectDropTarget,
  };
};
