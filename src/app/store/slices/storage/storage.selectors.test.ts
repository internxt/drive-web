import { describe, test, expect, vi } from 'vitest';
import { v7 as uuidV7 } from 'uuid';
import { DriveItemData } from 'app/drive/types';
import { RootState } from '../..';
import storageSelectors from './storage.selectors';
import storageReducer, { storageActions } from '.';

vi.mock('./storage.thunks', () => ({ default: {}, storageExtraReducers: () => undefined }));

vi.mock('../../../database/services/database.service', () => ({
  default: { put: vi.fn(), get: vi.fn() },
  DatabaseCollection: { Levels: 'levels' },
}));

const buildState = (selectedItems: Partial<DriveItemData>[]): RootState =>
  ({ storage: { selectedItems } }) as unknown as RootState;

const buildRealState = (storage: ReturnType<typeof storageReducer>): RootState => ({ storage }) as unknown as RootState;

describe('storage selectors', () => {
  describe('isSelected', () => {
    const initialState = storageReducer(undefined, { type: '@@INIT' });

    test('When the item is selected, then it is selected', () => {
      const item = { uuid: uuidV7(), isFolder: false } as DriveItemData;
      const state = buildRealState(storageReducer(initialState, storageActions.selectItems([item])));

      expect(storageSelectors.isSelected(state, item)).toBe(true);
    });

    test('When the item is not selected, then it is not selected', () => {
      const item = { uuid: uuidV7(), isFolder: false } as DriveItemData;
      const other = { uuid: uuidV7(), isFolder: false } as DriveItemData;
      const state = buildRealState(storageReducer(initialState, storageActions.selectItems([item])));

      expect(storageSelectors.isSelected(state, other)).toBe(false);
    });

    test('When a file is selected, then a folder with the same uuid is not selected', () => {
      const uuid = uuidV7();
      const file = { uuid, isFolder: false } as DriveItemData;
      const folder = { uuid, isFolder: true } as DriveItemData;
      const state = buildRealState(storageReducer(initialState, storageActions.selectItems([file])));

      expect(storageSelectors.isSelected(state, file)).toBe(true);
      expect(storageSelectors.isSelected(state, folder)).toBe(false);
      expect(storageSelectors.isItemSelected(state)(folder)).toBe(false);
    });

    test('When the selection changes, then the result reflects the new selection', () => {
      const first = { uuid: uuidV7(), isFolder: false } as DriveItemData;
      const second = { uuid: uuidV7(), isFolder: false } as DriveItemData;
      const stateWithFirst = storageReducer(initialState, storageActions.selectItems([first]));
      const stateWithBoth = storageReducer(stateWithFirst, storageActions.selectItems([second]));

      expect(storageSelectors.isSelected(buildRealState(stateWithFirst), second)).toBe(false);
      expect(storageSelectors.isSelected(buildRealState(stateWithBoth), second)).toBe(true);
    });

    test('When the selection array is the same, then the result is the same', () => {
      const item = { uuid: uuidV7(), isFolder: false } as DriveItemData;
      const state = buildRealState(storageReducer(initialState, storageActions.selectItems([item])));

      expect(storageSelectors.isSelected(state, item)).toBe(storageSelectors.isSelected(state, item));
    });
  });

  describe('isItemSelected', () => {
    test('When the item is in the selection, then it is selected', () => {
      const item = { uuid: uuidV7(), isFolder: false } as DriveItemData;

      expect(storageSelectors.isItemSelected(buildState([item]))(item)).toBe(true);
    });

    test('When the item is not in the selection, then it is not selected', () => {
      const selected = { uuid: uuidV7(), isFolder: false } as DriveItemData;
      const other = { uuid: uuidV7(), isFolder: false } as DriveItemData;

      expect(storageSelectors.isItemSelected(buildState([selected]))(other)).toBe(false);
    });

    test('When another file with no id is selected, then the item is not selected', () => {
      const selected = { uuid: uuidV7(), isFolder: false } as DriveItemData;
      const other = { uuid: uuidV7(), isFolder: false } as DriveItemData;

      expect(storageSelectors.isItemSelected(buildState([selected]))(other)).toBe(false);
    });
  });
});
