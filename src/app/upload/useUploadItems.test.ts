import { beforeEach, describe, expect, test, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import { RootState } from 'app/store';
import { planThunks } from 'app/store/slices/plan';
import { fileVersionsActions } from 'app/store/slices/fileVersions';
import { storageActions } from 'app/store/slices/storage';
import { fetchSortedFolderContentThunk } from 'app/store/slices/storage/storage.thunks/fetchSortedFolderContentThunk';
import { uiActions } from 'app/store/slices/ui';
import { DriveItemData } from 'app/drive/types';
import { UploadContext, uploadItems } from './uploadItems';
import { useUploadItems } from './useUploadItems';

const { dispatch, store, uploadRepository } = vi.hoisted(() => ({
  dispatch: vi.fn(),
  store: { getState: vi.fn() },
  uploadRepository: {},
}));

vi.mock('react-redux', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-redux')>()),
  useStore: () => store,
}));
vi.mock('app/store/hooks', () => ({ useAppDispatch: () => dispatch }));
vi.mock('./uploadItems', () => ({
  uploadItems: vi.fn(() => Promise.resolve()),
  startUpload: vi.fn(() => Promise.resolve()),
}));
vi.mock('app/repositories/DatabaseUploadRepository', () => ({
  default: { getInstance: () => uploadRepository },
}));
vi.mock('app/store/slices/storage/storage.thunks/fetchSortedFolderContentThunk', () => ({
  fetchSortedFolderContentThunk: vi.fn((folderUuid: string) => ({ type: 'fetchSortedFolderContent', folderUuid })),
}));

const DESTINATION_FOLDER_UUID = 'destination-folder-uuid';
const PAYLOAD = { destinationFolderUuid: DESTINATION_FOLDER_UUID, roots: [], files: [] };

const personalDriveState = {
  workspaces: { selectedWorkspace: null, workspaceCredentials: null },
  plan: { planLimit: 100, planUsage: 40, individualPlan: null, businessPlan: null },
  fileVersions: { limits: { maxUploadFileSize: 2048 } },
};

const workspaceState = {
  workspaces: {
    selectedWorkspace: {
      workspace: { id: 'workspace-id' },
      workspaceUser: { key: 'member-key', memberId: 'member-id' },
    },
    workspaceCredentials: {
      bucket: 'workspace-bucket',
      tokenHeader: 'workspace-token',
      credentials: { networkUser: 'network-user', networkPass: 'network-pass' },
    },
  },
  plan: { businessPlanLimit: 500, businessPlanUsage: 200, businessPlan: null },
  fileVersions: { limits: { maxUploadFileSize: 4096 } },
};

const startUpload = async (state: object): Promise<UploadContext> => {
  store.getState.mockReturnValue(state as unknown as RootState);
  const { result } = renderHook(() => useUploadItems());

  await result.current.uploadItems(PAYLOAD);

  return vi.mocked(uploadItems).mock.calls[0][1];
};

const dispatchedActions = () => dispatch.mock.calls.map(([action]) => action);

describe('Uploading items into the Drive the user is in', () => {
  beforeEach(() => {
    vi.spyOn(notificationsService, 'show').mockReturnValue('toast-id');
    vi.spyOn(planThunks, 'fetchUsageThunk').mockReturnValue({ type: 'fetchUsage' } as never);
    vi.spyOn(planThunks, 'fetchBusinessLimitUsageThunk').mockReturnValue({ type: 'fetchBusinessLimitUsage' } as never);
  });

  test('When the user uploads into their own Drive, then the upload uses their plan and no workspace credentials', async () => {
    const context = await startUpload(personalDriveState);

    expect(uploadItems).toHaveBeenCalledWith(PAYLOAD, expect.anything());
    expect(context.ownerUserAuthenticationData).toBeUndefined();
    expect(context.uploadRepository).toBe(uploadRepository);
    expect(context.maxUploadFileSize).toBe(2048);
    expect(context.planStorage).toStrictEqual({ limit: 100, usage: 40 });
  });

  test('When the user uploads into a workspace, then the upload uses the workspace credentials and plan', async () => {
    const context = await startUpload(workspaceState);

    expect(context.ownerUserAuthenticationData).toStrictEqual({
      bridgeUser: 'network-user',
      bridgePass: 'network-pass',
      encryptionKey: 'member-key',
      bucketId: 'workspace-bucket',
      workspaceId: 'workspace-id',
      workspacesToken: 'workspace-token',
    });
    expect(context.maxUploadFileSize).toBe(4096);
    expect(context.planStorage).toStrictEqual({ limit: 500, usage: 200 });
  });

  test('When too many items are uploaded, then the limit dialog opens and the user is warned', async () => {
    const context = await startUpload(personalDriveState);

    context.onUploadItemsLimitExceeded();

    expect(dispatchedActions()).toStrictEqual([uiActions.setIsUploadItemsFailsDialogOpen(true)]);
    expect(notificationsService.show).toHaveBeenCalledWith(expect.objectContaining({ type: ToastType.Warning }));
  });

  test('When the upload is blocked, then the matching dialog opens', async () => {
    const context = await startUpload(personalDriveState);
    const exceededFiles = [new File(['content'], 'big.iso')];
    const collisionGroups = [];

    context.onFilesTooLarge(exceededFiles);
    context.onPlanLimitReached();
    context.onNameCollisions(collisionGroups);

    expect(dispatchedActions()).toStrictEqual([
      uiActions.setOpenFileSizeLimitReachedDialog({ open: true, info: { exceededFiles } }),
      uiActions.setOpenReachedPlanLimitDialog({ open: true }),
      uiActions.setIsNameCollisionDialogOpen({ open: true, info: { groups: collisionGroups, operation: 'upload' } }),
    ]);
  });

  test('When an item is uploaded or replaced, then the folder listing is updated, its version history is invalidated and it is deselected', async () => {
    const context = await startUpload(personalDriveState);
    const item = { uuid: 'item-uuid' } as DriveItemData;

    context.onItemUploaded(item, 'parent-uuid');
    context.onItemRemoved(item, 'parent-uuid');

    expect(dispatchedActions()).toStrictEqual([
      storageActions.pushItems({ updateRecents: true, folderIds: ['parent-uuid'], items: [item] }),
      fileVersionsActions.invalidateCache('item-uuid'),
      storageActions.deselectItems([item]),
      storageActions.popItems({ folderIds: ['parent-uuid'], items: [item] }),
    ]);
  });

  test('When the upload to the own Drive finishes, then the folder and the usage are refreshed', async () => {
    const context = await startUpload(personalDriveState);

    context.onUploadFinished(DESTINATION_FOLDER_UUID);

    expect(dispatchedActions()).toStrictEqual([
      fetchSortedFolderContentThunk(DESTINATION_FOLDER_UUID),
      planThunks.fetchUsageThunk(),
    ]);
  });

  test('When the upload to a workspace finishes, then the business usage is also refreshed', async () => {
    const context = await startUpload(workspaceState);

    context.onUploadFinished(DESTINATION_FOLDER_UUID);

    expect(dispatchedActions()).toStrictEqual([
      fetchSortedFolderContentThunk(DESTINATION_FOLDER_UUID),
      planThunks.fetchUsageThunk(),
      planThunks.fetchBusinessLimitUsageThunk(),
    ]);
  });
});
