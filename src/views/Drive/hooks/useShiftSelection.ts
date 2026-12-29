import { useCallback } from 'react';
import { useStore } from 'react-redux';
import { DriveItemData } from 'app/drive/types';
import { useAppDispatch } from 'app/store/hooks';
import type { RootState } from 'app/store';
import { storageActions } from 'app/store/slices/storage';
import { getSelectionKey } from 'app/store/slices/storage/storage.selectors';
import { useShiftSelectionContext } from '../contexts/ShiftSelectionContext';

const isSameItem = (a: DriveItemData, b: DriveItemData): boolean => a.uuid === b.uuid && a.isFolder === b.isFolder;

export const updateAnchorOnSelect = (
  anchorRef: React.MutableRefObject<DriveItemData | null>,
  changes: { props: DriveItemData; value: boolean }[],
): void => {
  const lastChange = changes.at(-1);
  if (lastChange?.value) {
    anchorRef.current = lastChange.props;
  }
};

export const splitSelectionChanges = (
  changes: { props: DriveItemData; value: boolean }[],
): { itemsToSelect: DriveItemData[]; itemsToDeselect: DriveItemData[] } => {
  const lastChangeByKey = new Map<string, { props: DriveItemData; value: boolean }>();
  for (const change of changes) {
    lastChangeByKey.set(getSelectionKey(change.props), change);
  }

  const itemsToSelect: DriveItemData[] = [];
  const itemsToDeselect: DriveItemData[] = [];
  for (const change of lastChangeByKey.values()) {
    (change.value ? itemsToSelect : itemsToDeselect).push(change.props);
  }

  return { itemsToSelect, itemsToDeselect };
};

const useShiftSelection = () => {
  const context = useShiftSelectionContext();
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();

  const handleItemClick = useCallback(
    (item: DriveItemData, event: React.MouseEvent) => {
      if (!context) {
        dispatch(storageActions.clearSelectedItems());
        dispatch(storageActions.selectItems([item]));
        return;
      }

      const { anchorRef, items, toggleOnModifierClick } = context;

      if (event.metaKey || event.ctrlKey) {
        anchorRef.current = item;
        if (toggleOnModifierClick) {
          const { selectedItems: currentSelection } = store.getState().storage;
          const isItemSelected = currentSelection.some((i) => isSameItem(i, item));
          dispatch(isItemSelected ? storageActions.deselectItems([item]) : storageActions.selectItems([item]));
        }
        return;
      }

      const anchor = anchorRef.current;

      const { selectedItems } = store.getState().storage;
      const isAnchorSelected = !!anchor && selectedItems.some((i) => isSameItem(i, anchor));

      if (event.shiftKey && anchor && isAnchorSelected) {
        const anchorIndex = items.findIndex((i) => isSameItem(i, anchor));
        const clickedIndex = items.findIndex((i) => isSameItem(i, item));

        if (anchorIndex !== -1 && clickedIndex !== -1) {
          const start = Math.min(anchorIndex, clickedIndex);
          const end = Math.max(anchorIndex, clickedIndex);
          const range = items.slice(start, end + 1);
          dispatch(storageActions.clearSelectedItems());
          dispatch(storageActions.selectItems(range));
        } else {
          // Anchor or item not found — fallback to single-select and reset anchor
          dispatch(storageActions.clearSelectedItems());
          dispatch(storageActions.selectItems([item]));
          anchorRef.current = item;
        }
        // Anchor does NOT update on shift-click (OS behavior)
      } else {
        dispatch(storageActions.clearSelectedItems());
        dispatch(storageActions.selectItems([item]));
        anchorRef.current = item;
      }
    },
    [context, dispatch, store],
  );

  const selectSingle = useCallback(
    (item: DriveItemData) => {
      dispatch(storageActions.clearSelectedItems());
      dispatch(storageActions.selectItems([item]));
      if (context) {
        context.anchorRef.current = item;
      }
    },
    [context, dispatch],
  );

  return { handleItemClick, selectSingle };
};

export default useShiftSelection;
