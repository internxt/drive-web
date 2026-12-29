import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import {
  DriveItemData,
  DriveItemDetails,
  FileInfoMenuItem,
  ReachedFileSizeLimitDialogInfo,
  ReachedPlanLimitDialogInfo,
  UpgradePlanDialogInfo,
} from 'app/drive/types';
import { PreviewFileItem } from '../../../share/types';
import { FileVersion } from '@internxt/sdk/dist/drive/storage/types';
import { CollisionGroup } from '../storage/storage.model';
import { RootState } from '../..';

interface UISliceState {
  isSidenavCollapsed: boolean;
  isFileLoggerOpen: boolean;
  isNameCollisionDialogOpen: boolean;
  isShareDialogOpen: boolean;
  isInvitationsDialogOpen: boolean;
  isItemDetailsDialogOpen: boolean;
  isVersionHistorySidebarOpen: boolean;
  isCreateFolderDialogOpen: boolean;
  isDeleteItemsDialogOpen: boolean;
  isDeleteVersionDialogOpen: boolean;
  isRestoreVersionDialogOpen: boolean;
  isMoveItemsDialogOpen: boolean;
  isClearTrashDialogOpen: boolean;
  isEditFolderNameDialog: boolean;
  isEditItemNameDialogOpen: boolean;
  isPreferencesDialogOpen: boolean;
  isReachedPlanLimitDialogOpen: boolean;
  isReachedFileSizeLimitDialogOpen: boolean;
  reachedFileSizeLimitDialogInfo?: ReachedFileSizeLimitDialogInfo;
  reachedPlanLimitDialogInfo?: ReachedPlanLimitDialogInfo;
  isUpgradePlanDialogOpen: boolean;
  currentUpgradePlanDialogInfo: UpgradePlanDialogInfo | null;
  isShareItemDialogOpen: boolean;
  isShareItemDialogOpenInPreviewView: boolean;
  isUploadItemsFailsDialogOpen: boolean;
  isDriveItemInfoMenuOpen: boolean;
  isDeleteBackupDialogOpen: boolean;
  isFileViewerOpen: boolean;
  fileViewerItem: PreviewFileItem | null;
  itemDetails: DriveItemDetails | null;
  versionHistoryItem: DriveItemData | null;
  versionToDelete: FileVersion | null;
  versionToRestore: FileVersion | null;
  currentFileInfoMenuItem: FileInfoMenuItem | null;
  currentEditingNameDriveItem: DriveItemData | null;
  currentEditingNameDirty: string;
  isGlobalSearch: boolean;
  isShareWhithTeamDialogOpen: boolean;
  isAutomaticTrashDisposalDialogOpen: boolean;
  nameCollisionDialogInfo?: {
    groups: CollisionGroup[];
    operation: 'move' | 'upload';
  };
}

const initialState: UISliceState = {
  isSidenavCollapsed: false,
  isFileLoggerOpen: false,
  isNameCollisionDialogOpen: false,
  isShareDialogOpen: false,
  isInvitationsDialogOpen: false,
  isItemDetailsDialogOpen: false,
  isVersionHistorySidebarOpen: false,
  isCreateFolderDialogOpen: false,
  isDeleteItemsDialogOpen: false,
  isDeleteVersionDialogOpen: false,
  isRestoreVersionDialogOpen: false,
  isMoveItemsDialogOpen: false,
  isClearTrashDialogOpen: false,
  isEditFolderNameDialog: false,
  isEditItemNameDialogOpen: false,
  isPreferencesDialogOpen: false,
  isReachedPlanLimitDialogOpen: false,
  isReachedFileSizeLimitDialogOpen: false,
  isUpgradePlanDialogOpen: false,
  currentUpgradePlanDialogInfo: null,
  isShareItemDialogOpen: false,
  isShareItemDialogOpenInPreviewView: false,
  isUploadItemsFailsDialogOpen: false,
  isDriveItemInfoMenuOpen: false,
  isDeleteBackupDialogOpen: false,
  isFileViewerOpen: false,
  fileViewerItem: null,
  itemDetails: null,
  versionHistoryItem: null,
  versionToDelete: null,
  versionToRestore: null,
  currentFileInfoMenuItem: null,
  currentEditingNameDriveItem: null,
  currentEditingNameDirty: '',
  isGlobalSearch: false,
  isShareWhithTeamDialogOpen: false,
  isAutomaticTrashDisposalDialogOpen: false,
};

export const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    setIsSidenavCollapsed: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isSidenavCollapsed = action.payload;
    },
    setIsFileLoggerOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isFileLoggerOpen = action.payload;
    },
    setIsNameCollisionDialogOpen: (
      state: UISliceState,
      action: PayloadAction<{
        open: boolean;
        info?: {
          groups: CollisionGroup[];
          operation: 'move' | 'upload';
        };
      }>,
    ) => {
      state.isNameCollisionDialogOpen = action.payload.open;
      state.nameCollisionDialogInfo = action.payload.info;
    },
    setIsShareDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isShareDialogOpen = action.payload;
    },
    setIsInvitationsDialogOpen(state: UISliceState, action: PayloadAction<boolean>) {
      state.isInvitationsDialogOpen = action.payload;
    },
    setIsItemDetailsDialogOpen(state: UISliceState, action: PayloadAction<boolean>) {
      state.isItemDetailsDialogOpen = action.payload;
    },
    setOpenFileSizeLimitReachedDialog: (
      state: UISliceState,
      action: PayloadAction<{
        open: boolean;
        info?: ReachedFileSizeLimitDialogInfo;
      }>,
    ) => {
      state.isReachedFileSizeLimitDialogOpen = action.payload.open;
      state.reachedFileSizeLimitDialogInfo = action.payload.info;
    },
    setIsVersionHistorySidebarOpen(state: UISliceState, action: PayloadAction<boolean>) {
      state.isVersionHistorySidebarOpen = action.payload;
    },
    setVersionHistoryItem: (state: UISliceState, action: PayloadAction<UISliceState['versionHistoryItem']>) => {
      state.versionHistoryItem = action.payload;
    },
    setVersionToDelete: (state: UISliceState, action: PayloadAction<UISliceState['versionToDelete']>) => {
      state.versionToDelete = action.payload;
    },
    setVersionToRestore: (state: UISliceState, action: PayloadAction<UISliceState['versionToRestore']>) => {
      state.versionToRestore = action.payload;
    },
    setIsCreateFolderDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isCreateFolderDialogOpen = action.payload;
    },
    setIsDeleteItemsDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isDeleteItemsDialogOpen = action.payload;
    },
    setIsDeleteVersionDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isDeleteVersionDialogOpen = action.payload;
    },
    setIsRestoreVersionDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isRestoreVersionDialogOpen = action.payload;
    },
    setIsMoveItemsDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isMoveItemsDialogOpen = action.payload;
    },
    setIsClearTrashDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isClearTrashDialogOpen = action.payload;
    },
    setIsEditFolderNameDialog: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isEditFolderNameDialog = action.payload;
    },
    setIsEditItemNameDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isEditItemNameDialogOpen = action.payload;
    },
    setIsPreferencesDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isPreferencesDialogOpen = action.payload;
    },
    setOpenReachedPlanLimitDialog: (
      state: UISliceState,
      action: PayloadAction<{
        open: boolean;
        info?: ReachedPlanLimitDialogInfo;
      }>,
    ) => {
      state.isReachedPlanLimitDialogOpen = action.payload.open;
      state.reachedPlanLimitDialogInfo = action.payload.info;
    },
    setIsUpgradePlanDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isUpgradePlanDialogOpen = action.payload;
    },
    setCurrentUpgradePlanDialogInfo: (state: UISliceState, action: PayloadAction<UpgradePlanDialogInfo | null>) => {
      state.currentUpgradePlanDialogInfo = action.payload;
    },
    setIsShareItemDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isShareItemDialogOpen = action.payload;
    },
    setIsShareItemDialogOpenInPreviewView: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isShareItemDialogOpenInPreviewView = action.payload;
    },
    setIsDeleteBackupDialog: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isDeleteBackupDialogOpen = action.payload;
    },
    setIsUploadItemsFailsDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isUploadItemsFailsDialogOpen = action.payload;
    },
    setIsDriveItemInfoMenuOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isDriveItemInfoMenuOpen = action.payload;
    },
    setIsFileViewerOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isFileViewerOpen = action.payload;
    },
    setFileViewerItem: (state: UISliceState, action: PayloadAction<UISliceState['fileViewerItem']>) => {
      state.fileViewerItem = action.payload;
    },
    setItemDetailsItem: (state: UISliceState, action: PayloadAction<UISliceState['itemDetails']>) => {
      state.itemDetails = action.payload;
    },
    setFileInfoItem: (state: UISliceState, action: PayloadAction<FileInfoMenuItem | null>) => {
      state.currentFileInfoMenuItem = action.payload;
    },
    setCurrentEditingNameDirty: (
      state: UISliceState,
      action: PayloadAction<UISliceState['currentEditingNameDirty']>,
    ) => {
      state.currentEditingNameDirty = action.payload;
    },
    resetState: (state: UISliceState) => {
      Object.assign(state, initialState);
    },
    setIsGlobalSearch: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isGlobalSearch = action.payload;
    },
    setIsShareWhithTeamDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isShareWhithTeamDialogOpen = action.payload;
    },
    setIsAutomaticTrashDisposalDialogOpen: (state: UISliceState, action: PayloadAction<boolean>) => {
      state.isAutomaticTrashDisposalDialogOpen = action.payload;
    },
  },
});

export const {
  setIsCreateFolderDialogOpen,
  setIsDeleteItemsDialogOpen,
  setIsMoveItemsDialogOpen,
  setIsPreferencesDialogOpen,
  setIsFileLoggerOpen,
  setOpenReachedPlanLimitDialog,
  setIsUpgradePlanDialogOpen,
  setCurrentUpgradePlanDialogInfo,
  setIsShareItemDialogOpen,
  setIsDeleteBackupDialog,
  setIsUploadItemsFailsDialogOpen,
  setIsDriveItemInfoMenuOpen,
  setIsFileViewerOpen,
  setFileViewerItem,
  setFileInfoItem,
  setCurrentEditingNameDirty,
  setIsEditFolderNameDialog,
  setIsGlobalSearch,
  setIsItemDetailsDialogOpen,
  setIsShareWhithTeamDialogOpen,
  setIsAutomaticTrashDisposalDialogOpen,
} = uiSlice.actions;

export const uiActions = uiSlice.actions;

export const uiSelectors = {
  isSomeDialogOpen: (state: RootState): boolean =>
    state.ui.isFileViewerOpen ||
    state.ui.isShareDialogOpen ||
    state.ui.isShareItemDialogOpen ||
    state.ui.isShareWhithTeamDialogOpen ||
    state.ui.isInvitationsDialogOpen ||
    state.ui.isEditFolderNameDialog ||
    state.ui.isEditItemNameDialogOpen ||
    state.ui.isMoveItemsDialogOpen ||
    state.ui.isCreateFolderDialogOpen ||
    state.ui.isDeleteItemsDialogOpen ||
    state.ui.isClearTrashDialogOpen ||
    state.ui.isAutomaticTrashDisposalDialogOpen ||
    state.ui.isNameCollisionDialogOpen ||
    state.ui.isUploadItemsFailsDialogOpen ||
    state.ui.isReachedPlanLimitDialogOpen ||
    state.ui.isReachedFileSizeLimitDialogOpen ||
    state.ui.isUpgradePlanDialogOpen ||
    state.ui.isItemDetailsDialogOpen ||
    state.ui.isDeleteVersionDialogOpen ||
    state.ui.isRestoreVersionDialogOpen ||
    state.ui.isPreferencesDialogOpen,
};

export default uiSlice.reducer;
