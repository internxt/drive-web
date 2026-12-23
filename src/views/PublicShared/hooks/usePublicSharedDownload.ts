import { PublicDownloadType } from '@internxt/sdk/dist/drive/share/types';
import { useRef, useState } from 'react';
import { ErrorMessages } from 'app/core/constants';
import { getIsTypeAllowedAndFileExtensionGroupValues } from 'app/drive/components/FileViewer/utils/fileViewerUtils';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import { PublicFilesDownloader } from 'app/share/services/publicDownload.service';
import { downloadPublicSharedItems } from 'app/share/services/share.service';
import { AdvancedSharedItem } from 'app/share/types';
import tasksService from 'app/tasks/services/tasks.service';
import { DownloadFilesData, DownloadFilesTask, TaskData, TaskStatus, TaskType } from 'app/tasks/types';
import { isFileSizePreviewable } from 'services';
import errorService from 'services/error.service';
import { binaryStreamToBlob } from 'services/stream.service';

interface UsePublicSharedDownloadProps {
  sharingId: string;
  code: string;
  accessToken?: string;
  resourcesToken?: string;
}

const isTypeAllowed = (shareItem: AdvancedSharedItem) =>
  !!getIsTypeAllowedAndFileExtensionGroupValues(shareItem)?.isTypeAllowed;

const getDownloadedFile = (items: AdvancedSharedItem[]): DownloadFilesData => {
  const [firstItem] = items;

  if (items.length > 1) {
    return { name: 'Internxt', type: 'zip' };
  }

  const name = firstItem.plainName ?? firstItem.name;
  return { name, type: firstItem.isFolder ? 'zip' : firstItem.type };
};

const usePublicSharedDownload = ({ sharingId, code, accessToken, resourcesToken }: UsePublicSharedDownloadProps) => {
  const [isDownloading, setIsDownloading] = useState(false);
  const [previewItem, setPreviewItem] = useState<AdvancedSharedItem | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const previewRequestIdRef = useRef(0);

  const downloadItems = (itemsToDownload: AdvancedSharedItem[]) => {
    if (isDownloading || itemsToDownload.length === 0) {
      return;
    }

    const abortController = new AbortController();
    let isCancelledByUser = false;
    const taskId = tasksService.create<DownloadFilesTask>({
      action: TaskType.DownloadFile,
      file: getDownloadedFile(itemsToDownload),
      showNotification: true,
      cancellable: true,
      stop: async () => {
        isCancelledByUser = true;
        abortController.abort();
      },
      // Hides the retry button, which only works with the private downloads
      retry: async () => undefined,
    });
    const updateTask = (merge: Partial<TaskData>) => tasksService.updateTask({ taskId, merge });

    updateTask({ status: TaskStatus.InProcess });
    setIsDownloading(true);

    downloadPublicSharedItems({
      items: itemsToDownload,
      sharingId,
      code,
      accessToken,
      resourcesToken,
      onProgress: (downloadedRatio) => updateTask({ progress: downloadedRatio }),
      onZipProgress: (downloadedBytes) => updateTask({ downloadedProgress: downloadedBytes }),
      abortController,
    })
      .then(() => {
        // Failed downloads also abort the controller, and an aborted zip ends without an error
        if (abortController.signal.aborted) {
          throw new Error('Download aborted');
        }

        updateTask({ status: TaskStatus.Success });
      })
      .catch((err) => {
        const { message } = errorService.castError(err);
        const isCancelledFromBrowser = message === ErrorMessages.DownloadCancelledFromBrowser;
        if (isCancelledFromBrowser || isCancelledByUser) {
          updateTask({ status: TaskStatus.Cancelled });
          return;
        }

        updateTask({ status: TaskStatus.Error });
        errorService.reportError(err);
        notificationsService.show({ text: message, type: ToastType.Error });
      })
      .finally(() => {
        setIsDownloading(false);
      });
  };

  const closePreview = () => {
    previewRequestIdRef.current += 1;
    setPreviewItem(null);
    setPreviewBlob(null);
    setPreviewProgress(0);
  };

  const openPreview = (shareItem: AdvancedSharedItem) => {
    if (shareItem.isFolder) {
      return;
    }

    previewRequestIdRef.current += 1;
    const requestId = previewRequestIdRef.current;
    setPreviewItem(shareItem);
    setPreviewBlob(null);
    setPreviewProgress(0);

    const { fileId, uuid } = shareItem;
    if (!isTypeAllowed(shareItem) || !isFileSizePreviewable(Number(shareItem.size)) || !fileId) return;

    const previewDownloader = new PublicFilesDownloader(
      { sharingId, code, accessToken },
      { type: PublicDownloadType.File, fileUuids: [uuid], token: resourcesToken },
    );

    previewDownloader
      .downloadFile(uuid, Number(shareItem.size), {
        notifyProgress: (totalBytes, downloadedBytes) => {
          if (previewRequestIdRef.current === requestId) {
            setPreviewProgress(downloadedBytes / totalBytes);
          }
        },
      })
      .then((fileStream) => binaryStreamToBlob(fileStream, shareItem.type || ''))
      .then((fileBlob) => {
        if (previewRequestIdRef.current === requestId) {
          setPreviewBlob(fileBlob);
        }
      })
      .catch((err) => {
        errorService.reportError(err);
        if (previewRequestIdRef.current === requestId) {
          closePreview();
          notificationsService.show({ text: errorService.castError(err).message, type: ToastType.Error });
        }
      });
  };

  return {
    isDownloading,
    downloadItems,
    previewItem,
    previewBlob,
    previewProgress,
    openPreview,
    closePreview,
  };
};

export default usePublicSharedDownload;
