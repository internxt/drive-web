import { FailedUploadItem } from 'app/tasks/types';
import { UploadItem } from '../types';
import { UploadFailure } from '../uploadFailure';
import { canBeRetried, toFailedUploadItem } from '../failedUploadItem';

export class FailureList {
  private readonly failedItems = new Map<UploadItem, FailedUploadItem>();
  private readonly errors = new Map<UploadItem, UploadFailure['error']>();

  add(item: UploadItem, failure: UploadFailure, retry: () => Promise<void>): void {
    this.failedItems.set(item, toFailedUploadItem(item, failure, retry));
    this.errors.delete(item);
    this.errors.set(item, failure.error);
  }

  remove(item: UploadItem): boolean {
    this.errors.delete(item);
    return this.failedItems.delete(item);
  }

  getLatestError(): UploadFailure['error'] | undefined {
    return [...this.errors.values()].at(-1);
  }

  isEmpty(): boolean {
    return this.failedItems.size === 0;
  }

  takeRetryable(pickedItem?: UploadItem): UploadItem[] {
    const retryableItems = [...this.failedItems]
      .filter(([, failedItem]) => canBeRetried(failedItem))
      .filter(([item]) => !pickedItem || item === pickedItem)
      .map(([item]) => item);

    for (const item of retryableItems) {
      this.failedItems.set(item, { ...(this.failedItems.get(item) as FailedUploadItem), isRetrying: true });
    }
    return retryableItems;
  }

  toFailedItems(): FailedUploadItem[] {
    return [...this.failedItems.values()];
  }
}
