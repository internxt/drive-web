import React from 'react';
import { useStore } from 'react-redux';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi, Mock } from 'vitest';
import { DriveItemData } from 'app/drive/types';
import { useAppDispatch, useAppSelector } from 'app/store/hooks';
import storageReducer, { storageActions } from 'app/store/slices/storage';
import { ShiftSelectionProvider, useShiftSelectionContext } from '../contexts/ShiftSelectionContext';
import useShiftSelection, { splitSelectionChanges, updateAnchorOnSelect } from './useShiftSelection';

vi.mock('react-redux', () => ({
  useStore: vi.fn(),
}));

vi.mock('app/store/hooks', () => ({
  useAppDispatch: vi.fn(),
  useAppSelector: vi.fn(),
}));

const createItem = (uuid: string, isFolder: boolean, id = 1): DriveItemData =>
  ({ id, uuid, isFolder, name: uuid }) as unknown as DriveItemData;

const folderA = createItem('uuid-a', true, 1);
const fileB = createItem('uuid-b', false, 2);
const fileC = createItem('uuid-c', false, 3);
const folderD = createItem('uuid-d', true, 4);
const fileE = createItem('uuid-e', false, 5);
const items = [folderA, fileB, fileC, folderD, fileE];

const plainClick = { shiftKey: false } as React.MouseEvent;
const shiftClick = { shiftKey: true } as React.MouseEvent;
const metaClick = { shiftKey: false, metaKey: true } as React.MouseEvent;
const ctrlClick = { shiftKey: false, ctrlKey: true } as React.MouseEvent;

let state = storageReducer(undefined, { type: 'init' });
let currentFolderId = 1;
const dispatch = vi.fn((action: { type: string }) => {
  state = storageReducer(state, action);
});

const renderShiftHook = (initialItems: DriveItemData[] = items, toggleOnModifierClick = false) => {
  let listItems = initialItems;
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <ShiftSelectionProvider items={listItems} toggleOnModifierClick={toggleOnModifierClick}>
      {children}
    </ShiftSelectionProvider>
  );
  const rendered = renderHook(() => ({ ...useShiftSelection(), context: useShiftSelectionContext() }), { wrapper });
  const setItems = (newItems: DriveItemData[]) => {
    listItems = newItems;
    rendered.rerender();
  };
  return { ...rendered, setItems };
};

describe('useShiftSelection', () => {
  beforeEach(() => {
    state = storageReducer(undefined, { type: 'init' });
    currentFolderId = 1;
    (useAppSelector as Mock).mockImplementation(() => currentFolderId);
    (useStore as Mock).mockReturnValue({ getState: () => ({ storage: state }) });
    (useAppDispatch as Mock).mockReturnValue(dispatch);
  });

  test('When an item is clicked, then only that item is selected', () => {
    const { result } = renderShiftHook();

    result.current.handleItemClick(folderA, plainClick);
    result.current.handleItemClick(fileB, plainClick);

    expect(state.selectedItems).toEqual([fileB]);
  });

  test('When shift clicking after a click, then the range forward is selected', () => {
    const { result } = renderShiftHook();

    result.current.handleItemClick(fileB, plainClick);
    result.current.handleItemClick(folderD, shiftClick);

    expect(state.selectedItems).toEqual([fileB, fileC, folderD]);
  });

  test('When shift clicking before the anchor, then the range backward is selected', () => {
    const { result } = renderShiftHook();

    result.current.handleItemClick(folderD, plainClick);
    result.current.handleItemClick(fileB, shiftClick);

    expect(state.selectedItems).toEqual([fileB, fileC, folderD]);
  });

  test('When the anchor is no longer in the items, then it falls back to single select and the next shift click ranges from the new item', () => {
    const { result, setItems } = renderShiftHook();
    result.current.handleItemClick(folderA, plainClick);

    setItems([fileB, fileC, folderD, fileE]);

    result.current.handleItemClick(fileB, shiftClick);
    expect(state.selectedItems).toEqual([fileB]);

    result.current.handleItemClick(folderD, shiftClick);
    expect(state.selectedItems).toEqual([fileB, fileC, folderD]);
  });

  test('When shift clicking consecutively, then the original anchor is kept', () => {
    const { result } = renderShiftHook();

    result.current.handleItemClick(folderA, plainClick);
    result.current.handleItemClick(fileC, shiftClick);
    result.current.handleItemClick(fileE, shiftClick);

    expect(state.selectedItems).toEqual([folderA, fileB, fileC, folderD, fileE]);
  });

  test('When the current folder changes, then the anchor is reset', () => {
    const { result, rerender } = renderShiftHook();
    result.current.handleItemClick(folderA, plainClick);

    currentFolderId = 2;
    rerender();
    result.current.handleItemClick(fileC, shiftClick);

    expect(state.selectedItems).toEqual([fileC]);
  });

  test('When there is no provider, then a click selects only that item', () => {
    const { result } = renderHook(() => useShiftSelection());

    result.current.handleItemClick(fileB, shiftClick);

    expect(state.selectedItems).toEqual([fileB]);
  });

  test('When two items share the same id but have different uuid, then they are not confused', () => {
    const first = createItem('uuid-x', false, 7);
    const second = createItem('uuid-y', false, 7);
    const third = createItem('uuid-z', false, 8);
    const { result } = renderShiftHook([first, second, third]);

    result.current.handleItemClick(second, plainClick);
    result.current.handleItemClick(third, shiftClick);

    expect(state.selectedItems).toEqual([second, third]);
  });

  test.each([
    { description: 'nothing is selected', remaining: [] as DriveItemData[] },
    { description: 'other items remain selected', remaining: [fileB] },
  ])(
    'When the anchor was deselected and $description, then shift click selects only the clicked item and the next shift click ranges from it',
    ({ remaining }) => {
      const { result } = renderShiftHook();
      result.current.handleItemClick(folderA, plainClick);
      dispatch(storageActions.clearSelectedItems());
      dispatch(storageActions.selectItems(remaining));

      result.current.handleItemClick(fileC, shiftClick);
      expect(state.selectedItems).toEqual([fileC]);

      result.current.handleItemClick(fileE, shiftClick);
      expect(state.selectedItems).toEqual([fileC, folderD, fileE]);
    },
  );

  test('When nothing is selected and shift click happens, then only that item is selected and it becomes the anchor', () => {
    const { result } = renderShiftHook();

    result.current.handleItemClick(folderD, shiftClick);
    expect(state.selectedItems).toEqual([folderD]);

    result.current.handleItemClick(fileE, shiftClick);
    expect(state.selectedItems).toEqual([folderD, fileE]);
  });

  test.each([
    { key: 'cmd', event: metaClick },
    { key: 'ctrl', event: ctrlClick },
  ])('When $key clicking in list mode, then nothing is dispatched and the anchor moves to the item', ({ event }) => {
    const { result } = renderShiftHook(items, false);

    result.current.handleItemClick(fileB, event);

    expect(dispatch).not.toHaveBeenCalled();

    dispatch(storageActions.selectItems([fileB]));
    result.current.handleItemClick(folderD, shiftClick);

    expect(state.selectedItems).toEqual([fileB, fileC, folderD]);
  });

  test('When cmd clicking items in grid mode, then they are added to the selection and the last one becomes the anchor', () => {
    const { result } = renderShiftHook(items, true);

    result.current.handleItemClick(fileB, plainClick);
    result.current.handleItemClick(fileE, metaClick);
    expect(state.selectedItems).toEqual([fileB, fileE]);

    result.current.handleItemClick(folderD, shiftClick);
    expect(state.selectedItems).toEqual([folderD, fileE]);
  });

  test('When ctrl clicking a selected item in grid mode, then it is deselected and the anchor moves to it', () => {
    const { result } = renderShiftHook(items, true);
    result.current.handleItemClick(fileB, plainClick);

    result.current.handleItemClick(fileB, ctrlClick);
    expect(state.selectedItems).toEqual([]);

    result.current.handleItemClick(fileE, shiftClick);
    expect(state.selectedItems).toEqual([fileE]);
  });

  test('When the items are reordered, then the range follows the new order', () => {
    const { result, setItems } = renderShiftHook();
    result.current.handleItemClick(folderA, plainClick);

    setItems([fileE, folderD, folderA, fileC, fileB]);
    result.current.handleItemClick(fileE, shiftClick);

    expect(state.selectedItems).toEqual([fileE, folderD, folderA]);
  });

  test('When selectSingle is used, then only that item is selected and the next shift click ranges from it', () => {
    const { result } = renderShiftHook(items, true);

    result.current.selectSingle(fileB);
    expect(state.selectedItems).toEqual([fileB]);

    result.current.handleItemClick(folderD, shiftClick);
    expect(state.selectedItems).toEqual([fileB, fileC, folderD]);
  });

  test('When an item is ticked and then another is shift clicked, then the range between them is selected', () => {
    const { result } = renderShiftHook();

    dispatch(storageActions.selectItems([folderA]));
    updateAnchorOnSelect(result.current.context?.anchorRef as React.MutableRefObject<DriveItemData | null>, [
      { props: folderA, value: true },
    ]);
    result.current.handleItemClick(folderD, shiftClick);

    expect(state.selectedItems).toEqual([folderA, fileB, fileC, folderD]);
  });

  test('When a right click deselects items and selects another, then the anchor is the newly selected item', () => {
    const { result } = renderShiftHook();

    dispatch(storageActions.selectItems([folderD]));
    updateAnchorOnSelect(result.current.context?.anchorRef as React.MutableRefObject<DriveItemData | null>, [
      { props: fileB, value: false },
      { props: fileC, value: false },
      { props: folderD, value: true },
    ]);
    result.current.handleItemClick(fileE, shiftClick);

    expect(state.selectedItems).toEqual([folderD, fileE]);
  });
});

describe('updateAnchorOnSelect', () => {
  test('When the last change selects an item, then the anchor is that item', () => {
    const anchorRef = { current: null as DriveItemData | null };

    updateAnchorOnSelect(anchorRef, [
      { props: fileB, value: true },
      { props: fileC, value: true },
    ]);

    expect(anchorRef.current).toBe(fileC);
  });

  test('When the last change deselects an item, then the anchor is not changed', () => {
    const anchorRef = { current: fileB as DriveItemData | null };

    updateAnchorOnSelect(anchorRef, [{ props: fileC, value: false }]);

    expect(anchorRef.current).toBe(fileB);
  });
});

describe('splitSelectionChanges', () => {
  test('When the changes are a select-single sequence, then every deselect and the one select are split', () => {
    const changes = [
      { props: folderA, value: false },
      { props: fileB, value: false },
      { props: fileC, value: true },
    ];

    const { itemsToSelect, itemsToDeselect } = splitSelectionChanges(changes);

    expect(itemsToSelect).toEqual([fileC]);
    expect(itemsToDeselect).toEqual([folderA, fileB]);
  });

  test('When the changes mix selects and deselects, then each item goes to its own list', () => {
    const changes = [
      { props: fileB, value: true },
      { props: fileC, value: false },
      { props: folderD, value: true },
    ];

    const { itemsToSelect, itemsToDeselect } = splitSelectionChanges(changes);

    expect(itemsToSelect).toEqual([fileB, folderD]);
    expect(itemsToDeselect).toEqual([fileC]);
  });

  test('When the same item changes twice, then the last change wins', () => {
    const changes = [
      { props: fileB, value: true },
      { props: fileB, value: false },
    ];

    const { itemsToSelect, itemsToDeselect } = splitSelectionChanges(changes);

    expect(itemsToSelect).toEqual([]);
    expect(itemsToDeselect).toEqual([fileB]);
  });

  test('When a file and a folder share the same uuid, then both are kept separate', () => {
    const sharedFile = createItem('uuid-shared', false, 10);
    const sharedFolder = createItem('uuid-shared', true, 11);
    const changes = [
      { props: sharedFile, value: true },
      { props: sharedFolder, value: false },
    ];

    const { itemsToSelect, itemsToDeselect } = splitSelectionChanges(changes);

    expect(itemsToSelect).toEqual([sharedFile]);
    expect(itemsToDeselect).toEqual([sharedFolder]);
  });

  test('When there are no changes, then both lists are empty', () => {
    expect(splitSelectionChanges([])).toEqual({ itemsToSelect: [], itemsToDeselect: [] });
  });

  test('When the split is applied to the real storage reducer, then only the newly selected item stays selected', () => {
    let storageState = storageReducer(undefined, { type: 'init' });
    storageState = storageReducer(storageState, storageActions.selectItems([folderA, fileB]));
    const changes = [
      { props: folderA, value: false },
      { props: fileB, value: false },
      { props: fileC, value: true },
    ];

    const { itemsToSelect, itemsToDeselect } = splitSelectionChanges(changes);
    storageState = storageReducer(storageState, storageActions.deselectItems(itemsToDeselect));
    storageState = storageReducer(storageState, storageActions.selectItems(itemsToSelect));

    expect(storageState.selectedItems).toEqual([fileC]);
  });
});
