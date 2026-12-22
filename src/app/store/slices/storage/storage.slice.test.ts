import { describe, test, expect, vi } from 'vitest';
import { DriveItemData } from 'app/drive/types';
import storageReducer, { storageActions } from '.';
import databaseService, { DatabaseCollection } from '../../../database/services/database.service';
import { StorageState } from './storage.model';
import { v7 as uuidV7 } from 'uuid';

vi.mock('./storage.thunks', () => ({ default: {}, storageExtraReducers: () => undefined }));

vi.mock('../../../database/services/database.service', () => ({
  default: { put: vi.fn(), get: vi.fn() },
  DatabaseCollection: { Levels: 'levels' },
}));

const buildDriveItemData = (overrides: Partial<DriveItemData> = {}): DriveItemData =>
  ({
    uuid: uuidV7(),
    name: 'document',
    plain_name: 'document',
    plainName: 'document',
    type: 'pdf',
    size: 1024,
    bucket: 'bucket-id',
    createdAt: '2024-01-01T00:00:00.000Z',
    created_at: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-02T00:00:00.000Z',
    deleted: false,
    deletedAt: null,
    encrypt_version: '03-aes',
    fileId: 'file-id-1',
    folderId: 10,
    folder_id: 10,
    folderUuid: 'parent-folder-uuid',
    status: 'EXISTS',
    thumbnails: [],
    currentThumbnail: null,
    isFolder: false,
    color: null,
    icon: null,
    iconId: null,
    icon_id: null,
    parentId: 10,
    parentUuid: 'parent-folder-uuid',
    parent_id: 10,
    userId: 100,
    user_id: 100,
    ...overrides,
  }) as unknown as DriveItemData;

const buildInitialState = () => storageReducer(undefined, { type: '@@INIT' });

describe('storage slice', () => {
  describe('Add items', () => {
    test('When items are added to a folder with no prior content, then the folder contains exactly those items', () => {
      const folderId = 'folder-a';
      const item = buildDriveItemData();
      const initialState = buildInitialState();

      const nextState = storageReducer(initialState, storageActions.addItems({ folderId, items: [item] }));

      expect(nextState.levels[folderId]).toEqual([item]);
    });

    test('When new items are added to a folder that already has content, then the new items appear after the existing ones', () => {
      const folderId = 'folder-b';
      const existing = buildDriveItemData({ name: 'existing.pdf' });
      const incoming = buildDriveItemData({ name: 'incoming.pdf' });

      const stateWithExisting = storageReducer(
        buildInitialState(),
        storageActions.addItems({ folderId, items: [existing] }),
      );

      const nextState = storageReducer(stateWithExisting, storageActions.addItems({ folderId, items: [incoming] }));

      expect(nextState.levels[folderId]).toEqual([existing, incoming]);
    });

    test('When an item with a duplicate uuid is added, then only the first occurrence is kept in the folder', () => {
      const folderId = 'folder-c';
      const original = buildDriveItemData({ uuid: 'shared-uuid', name: 'original.pdf' });
      const duplicate = buildDriveItemData({ uuid: 'shared-uuid', name: 'duplicate.pdf' });

      const stateWithOriginal = storageReducer(
        buildInitialState(),
        storageActions.addItems({ folderId, items: [original] }),
      );

      const nextState = storageReducer(stateWithOriginal, storageActions.addItems({ folderId, items: [duplicate] }));

      expect(nextState.levels[folderId]).toHaveLength(1);
      expect(nextState.levels[folderId][0]).toEqual(original);
    });

    test('When an item without a uuid is added and a second item has the same properties, then only the first item is kept', () => {
      const folderId = 'folder-d';
      const sharedProps = {
        uuid: undefined as unknown as string,
        id: 42,
        name: 'no-uuid-file',
        updatedAt: '2024-06-01T00:00:00.000Z',
        type: 'docx',
      };
      const first = buildDriveItemData({ ...sharedProps });
      const identicalKey = buildDriveItemData({ ...sharedProps });

      const stateWithFirst = storageReducer(buildInitialState(), storageActions.addItems({ folderId, items: [first] }));

      const nextState = storageReducer(stateWithFirst, storageActions.addItems({ folderId, items: [identicalKey] }));

      expect(nextState.levels[folderId]).toHaveLength(1);
    });

    test('When items are added to one folder, then a different folder is not affected', () => {
      const folderA = 'folder-a';
      const folderB = 'folder-b';
      const itemA = buildDriveItemData({ name: 'file-a.pdf' });
      const itemB = buildDriveItemData({ name: 'file-b.pdf' });

      const stateWithFolderB = storageReducer(
        buildInitialState(),
        storageActions.addItems({ folderId: folderB, items: [itemB] }),
      );

      const nextState = storageReducer(
        stateWithFolderB,
        storageActions.addItems({ folderId: folderA, items: [itemA] }),
      );

      expect(nextState.levels[folderA]).toEqual([itemA]);
      expect(nextState.levels[folderB]).toEqual([itemB]);
    });

    test('When items are added to a folder, then the database is updated with the deduplicated folder contents', () => {
      const folderId = 'folder-e';
      const item = buildDriveItemData();

      storageReducer(buildInitialState(), storageActions.addItems({ folderId, items: [item] }));

      expect(databaseService.put).toHaveBeenCalledWith(DatabaseCollection.Levels, folderId, [item]);
    });

    test('When an empty array of items is dispatched to a folder that already has content, then the folder content remains unchanged', () => {
      const folderId = 'folder-f';
      const existingItem = buildDriveItemData();

      const stateWithContent = storageReducer(
        buildInitialState(),
        storageActions.addItems({ folderId, items: [existingItem] }),
      );

      vi.clearAllMocks();

      const nextState = storageReducer(stateWithContent, storageActions.addItems({ folderId, items: [] }));

      expect(nextState.levels[folderId]).toEqual([existingItem]);
      expect(databaseService.put).toHaveBeenCalledWith(DatabaseCollection.Levels, folderId, [existingItem]);
    });
  });

  describe('Items are identified by uuid', () => {
    const buildFilesWithDifferentUuids = () => [
      buildDriveItemData({ name: 'first.pdf' }),
      buildDriveItemData({ name: 'second.pdf' }),
    ];

    test('When the second file is selected after the first, then both are kept in the selection', () => {
      const [first, second] = buildFilesWithDifferentUuids();

      const stateWithFirst = storageReducer(buildInitialState(), storageActions.selectItems([first]));

      const nextState = storageReducer(stateWithFirst, storageActions.selectItems([second]));

      expect(nextState.selectedItems).toEqual([first, second]);
    });

    test('When one of them is deselected, then the other one stays selected', () => {
      const [first, second] = buildFilesWithDifferentUuids();
      const stateWithSelection = storageReducer(buildInitialState(), storageActions.selectItems([first, second]));

      const nextState = storageReducer(stateWithSelection, storageActions.deselectItems([first]));

      expect(nextState.selectedItems).toEqual([second]);
    });

    test('When one of them is removed from a folder, then the other one stays in the folder', () => {
      const folderId = 'folder-same-id';
      const [first, second] = buildFilesWithDifferentUuids();
      const stateWithItems = storageReducer(
        buildInitialState(),
        storageActions.addItems({ folderId, items: [first, second] }),
      );

      const nextState = storageReducer(
        stateWithItems,
        storageActions.popItems({ folderIds: [folderId], items: first }),
      );

      expect(nextState.levels[folderId]).toEqual([second]);
    });

    test('When one of them is pushed into a folder that has the other, then both are in the folder', () => {
      const folderId = 'folder-push-same-id';
      const [first, second] = buildFilesWithDifferentUuids();
      const stateWithFirst = storageReducer(buildInitialState(), storageActions.addItems({ folderId, items: [first] }));

      const nextState = storageReducer(
        stateWithFirst,
        storageActions.pushItems({ folderIds: [folderId], items: second }),
      );

      expect(nextState.levels[folderId]).toEqual([first, second]);
    });
  });

  describe('Items that are not in the list', () => {
    const buildFiles = () => [buildDriveItemData({ name: 'first.pdf' }), buildDriveItemData({ name: 'second.pdf' })];

    test('When an item that is not selected is deselected, then the selection does not change', () => {
      const [selected, notSelected] = buildFiles();
      const stateWithSelection = storageReducer(buildInitialState(), storageActions.selectItems([selected]));

      const nextState = storageReducer(stateWithSelection, storageActions.deselectItems([notSelected]));

      expect(nextState.selectedItems).toEqual([selected]);
    });

    test('When an item that is not selected is deselected, then the selection keeps the same reference', () => {
      const [selected, notSelected] = buildFiles();
      const stateWithSelection = storageReducer(buildInitialState(), storageActions.selectItems([selected]));

      const nextState = storageReducer(stateWithSelection, storageActions.deselectItems([notSelected]));

      expect(nextState.selectedItems).toBe(stateWithSelection.selectedItems);
    });

    test('When an item that is already selected is selected again, then it is not duplicated', () => {
      const [selected] = buildFiles();
      const stateWithSelection = storageReducer(buildInitialState(), storageActions.selectItems([selected]));

      const nextState = storageReducer(stateWithSelection, storageActions.selectItems([{ ...selected }]));

      expect(nextState.selectedItems).toEqual([selected]);
    });

    test('When the selection has duplicates of an item and it is deselected, then every duplicate is removed', () => {
      const [duplicated, other] = buildFiles();
      const stateWithDuplicates = { ...buildInitialState(), selectedItems: [duplicated, other, { ...duplicated }] };

      const nextState = storageReducer(stateWithDuplicates, storageActions.deselectItems([duplicated]));

      expect(nextState.selectedItems).toEqual([other]);
    });

    test('When an item that is not on trash is popped from trash, then the trash does not change', () => {
      const [onTrash, notOnTrash] = buildFiles();
      const stateWithTrash = storageReducer(buildInitialState(), storageActions.setItemsOnTrash([onTrash]));

      const nextState = storageReducer(stateWithTrash, storageActions.popItemsToDelete([notOnTrash]));

      expect(nextState.itemsOnTrash).toEqual([onTrash]);
    });
  });

  describe('Favorites', () => {
    test('When favorites are added to existing ones, then the new items appear after the existing ones', () => {
      const existing = buildDriveItemData({ name: 'existing.pdf' });
      const incoming = buildDriveItemData({ name: 'incoming.pdf' });

      const stateWithExisting = storageReducer(buildInitialState(), storageActions.addFavorites([existing]));

      const nextState = storageReducer(stateWithExisting, storageActions.addFavorites([incoming]));

      expect(nextState.favorites).toEqual([existing, incoming]);
    });

    test('When a favorite with a duplicate uuid is added, then only the first occurrence is kept', () => {
      const original = buildDriveItemData({ uuid: 'fav-shared-uuid', name: 'original.pdf' });
      const duplicate = buildDriveItemData({ uuid: 'fav-shared-uuid', name: 'duplicate.pdf' });

      const stateWithOriginal = storageReducer(buildInitialState(), storageActions.addFavorites([original]));

      const nextState = storageReducer(stateWithOriginal, storageActions.addFavorites([duplicate]));

      expect(nextState.favorites).toHaveLength(1);
      expect(nextState.favorites[0]).toEqual(original);
    });

    test('When favorites are removed, then only the matching items disappear from the list', () => {
      const toRemove = buildDriveItemData({ isFolder: false });
      const toKeep = buildDriveItemData({ isFolder: false });
      const state = storageReducer(buildInitialState(), storageActions.addFavorites([toRemove, toKeep]));

      const nextState = storageReducer(state, storageActions.removeFavorites([toRemove]));

      expect(nextState.favorites).toEqual([toKeep]);
    });

    test('When a favorite file shares its uuid with a folder, then removing the file keeps the folder', () => {
      const file = buildDriveItemData({ isFolder: false });
      const folder = buildDriveItemData({ uuid: file.uuid, id: 2, isFolder: true });
      const state: StorageState = { ...buildInitialState(), favorites: [file, folder] };

      const nextState = storageReducer(state, storageActions.removeFavorites([file]));

      expect(nextState.favorites).toEqual([folder]);
    });

    test('When the has-more flags for favorite folders and files are set, then the state reflects the new values', () => {
      const stateWithoutMoreFolders = storageReducer(
        buildInitialState(),
        storageActions.setHasMoreFavoriteFolders(false),
      );
      const nextState = storageReducer(stateWithoutMoreFolders, storageActions.setHasMoreFavoriteFiles(false));

      expect(nextState.hasMoreFavoriteFolders).toBe(false);
      expect(nextState.hasMoreFavoriteFiles).toBe(false);
    });

    test('When the favorites pagination is reset, then the favorites are cleared and the has-more flags are restored', () => {
      const favorite = buildDriveItemData();
      let state = storageReducer(buildInitialState(), storageActions.addFavorites([favorite]));
      state = storageReducer(state, storageActions.setHasMoreFavoriteFolders(false));
      state = storageReducer(state, storageActions.setHasMoreFavoriteFiles(false));

      const nextState = storageReducer(state, storageActions.resetFavoritesPagination());

      expect(nextState.favorites).toEqual([]);
      expect(nextState.hasMoreFavoriteFolders).toBe(true);
      expect(nextState.hasMoreFavoriteFiles).toBe(true);
    });

    test('When an item is patched, then the matching favorite is updated and the rest are not affected', () => {
      const matching = buildDriveItemData({ name: 'old-name.pdf', isFolder: false });
      const other = buildDriveItemData({ name: 'other.pdf', isFolder: false });
      const state = storageReducer(buildInitialState(), storageActions.addFavorites([matching, other]));

      const nextState = storageReducer(
        state,
        storageActions.patchItem({
          uuid: matching.uuid,
          folderId: 'parent-folder-uuid',
          isFolder: false,
          patch: { name: 'new-name.pdf' },
        }),
      );

      expect(nextState.favorites[0].name).toBe('new-name.pdf');
      expect(nextState.favorites[1].name).toBe('other.pdf');
    });

    test('When the current thumbnails are cleared, then the favorites thumbnails are cleared too', () => {
      const favorite = buildDriveItemData({
        currentThumbnail: { urlObject: 'blob:thumbnail' } as unknown as DriveItemData['currentThumbnail'],
      });
      const state = storageReducer(buildInitialState(), storageActions.addFavorites([favorite]));

      const nextState = storageReducer(
        state,
        storageActions.clearCurrentThumbnailItems({ folderId: 'parent-folder-uuid' }),
      );

      expect(nextState.favorites[0].currentThumbnail).toBeNull();
    });

    test('When items are popped updating recents, then the matching favorites are removed and the rest are kept', () => {
      const toDelete = buildDriveItemData({ isFolder: false });
      const toKeep = buildDriveItemData({ isFolder: false });
      const state = storageReducer(buildInitialState(), storageActions.addFavorites([toDelete, toKeep]));

      const nextState = storageReducer(state, storageActions.popItems({ updateRecents: true, items: [toDelete] }));

      expect(nextState.favorites).toEqual([toKeep]);
    });
  });

  describe('Folder content cursors', () => {
    const setCursors = (state: StorageState, folderId: string, cursor: string | null) => {
      const withFoldersCursor = storageReducer(state, storageActions.setDriveFoldersCursor({ folderId, cursor }));
      return storageReducer(withFoldersCursor, storageActions.setDriveFilesCursor({ folderId, cursor }));
    };

    test('When the next cursors of a folder are set, then only that folder cursors change and the rest of the state is kept', () => {
      const initialState = setCursors(buildInitialState(), 'folder-b', 'cursor-b');

      const nextState = setCursors(initialState, 'folder-a', 'cursor-a');

      expect(nextState).toEqual({
        ...initialState,
        driveFoldersCursor: { 'folder-a': 'cursor-a', 'folder-b': 'cursor-b' },
        driveFilesCursor: { 'folder-a': 'cursor-a', 'folder-b': 'cursor-b' },
      });
    });

    test('When the user opens a folder again, then its stored cursors are cleared and other folders keep theirs', () => {
      const initialState = setCursors(setCursors(buildInitialState(), 'folder-a', 'cursor-a'), 'folder-b', null);

      const nextState = storageReducer(initialState, storageActions.resetLevelsFoldersLength({ folderId: 'folder-a' }));

      expect(nextState.driveFoldersCursor).toEqual({ 'folder-b': null });
      expect(nextState.driveFilesCursor).toEqual({ 'folder-b': null });
    });

    test('When the sort order changes, then the stored cursors of every folder are cleared', () => {
      const initialState = setCursors(setCursors(buildInitialState(), 'folder-a', 'cursor-a'), 'folder-b', 'cursor-b');

      const nextState = storageReducer(initialState, storageActions.setDriveItemsOrder('DESC'));

      expect(nextState).toEqual({
        ...initialState,
        driveItemsOrder: 'DESC',
        driveFoldersCursor: {},
        driveFilesCursor: {},
      });
    });

    test('When the same sort order is set again, then the stored cursors are kept', () => {
      const initialState = setCursors(buildInitialState(), 'folder-a', 'cursor-a');

      const nextState = storageReducer(initialState, storageActions.setDriveItemsOrder('ASC'));

      expect(nextState).toEqual(initialState);
    });
  });
});
