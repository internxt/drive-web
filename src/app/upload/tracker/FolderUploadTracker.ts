import newStorageService from 'app/drive/services/new-storage.service';
import { DriveFolderData } from 'app/drive/types';
import { logNetworkInfoForUpload } from 'app/network/networkInformation';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import tasksService from 'app/tasks/services/tasks.service';
import { TaskStatus, TaskType, UploadFolderTask } from 'app/tasks/types';
import { folderRemovalFailedMerge } from 'app/tasks/upload/uploadTaskErrors';
import errorService from 'services/error.service';
import referralService from 'services/referral.service';
import { UploadedItem, UploadFolderItem, UploadItem } from '../types';
import { countItemsIn } from '../uploadItemTree';
import { UploadTracker, UploadTrackerProps } from './UploadTracker';

export class FolderUploadTracker extends UploadTracker<UploadFolderItem> {
  private readonly totalItems: number;
  private uploadedItems = 0;
  private createdFolder?: DriveFolderData;
  private wasUploaded = false;
  private removal?: Promise<void>;

  constructor(item: UploadFolderItem, props: UploadTrackerProps) {
    const taskId = tasksService.create<UploadFolderTask>({
      action: TaskType.UploadFolder,
      folderName: item.folder.name,
      item: item.folder,
      parentFolderId: item.parentFolderUuid,
      showNotification: true,
      cancellable: true,
      stop: () => Promise.resolve(props.stop()),
      retry: () => props.retry(),
      pause: () => Promise.resolve(props.pause()),
      resume: () => Promise.resolve(props.resume()),
    });
    super(item, props, taskId);
    this.totalItems = countItemsIn(item.folder);
  }

  protected uploadSucceeded(item: UploadItem, uploadedItem: UploadedItem): void {
    if (item === this.item) {
      this.createdFolder = uploadedItem as DriveFolderData;
      if (this.isCancelled) this.removeCreatedFolder();
    }

    this.uploadedItems++;
    this.updateProgress(this.getUploadedProgress());
  }

  protected getUploadedProgress(): number {
    return this.uploadedItems / this.totalItems;
  }

  protected async finishUpload(): Promise<void> {
    await this.removal;
    if (this.isCancelled || !this.createdFolder) return;

    this.updateTask({ status: TaskStatus.Success, itemUUID: { rootFolderUUID: this.createdFolder.uuid } });
    this.wasUploaded = true;
    if (this.failures.isEmpty()) {
      this.reportingErrors(() => {
        referralService.trackFolderUpload();
        logNetworkInfoForUpload({ folderName: this.item.folder.name });
      });
      return;
    }

    this.reportingErrors(() => this.notifyFirstFailure());
  }

  /**
   * The folder task still succeeds with what could be uploaded, so the reason its files failed is told apart.
   */
  private notifyFirstFailure(): void {
    const error = this.failures.getFirstError();
    if (!error?.message) return;

    notificationsService.show({ text: error.message, type: ToastType.Error, requestId: error.requestId });
  }

  /**
   * Once the folder was uploaded, cancelling a retry only stops what is being retried: the folder keeps what the
   * user already saw uploaded.
   */
  cancel(): void {
    super.cancel();
    if (!this.wasUploaded) this.removeCreatedFolder();
  }

  private removeCreatedFolder(): void {
    if (!this.createdFolder || this.removal) return;

    this.removal = this.removeFolder(this.createdFolder);
  }

  private async removeFolder(folder: DriveFolderData): Promise<void> {
    try {
      await newStorageService.deleteFolderByUuid(folder.uuid);
    } catch (error) {
      errorService.reportError(error);
      this.updateTask(folderRemovalFailedMerge());
      return;
    }

    this.reportingErrors(() => this.props.onItemRemoved?.(folder, this.item.parentFolderUuid));
  }
}
