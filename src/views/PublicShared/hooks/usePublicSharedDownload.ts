import { PublicDownloadType } from '@internxt/sdk/dist/drive/share/types';
import { useRef, useState } from 'react';
import { ErrorMessages } from 'app/core/constants';
import { getIsTypeAllowedAndFileExtensionGroupValues } from 'app/drive/components/FileViewer/utils/fileViewerUtils';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import { PublicFilesDownloader } from 'app/share/services/publicDownload.service';
import { downloadPublicSharedItems } from 'app/share/services/share.service';
import { AdvancedSharedItem } from 'app/share/types';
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

const usePublicSharedDownload = ({ sharingId, code, accessToken, resourcesToken }: UsePublicSharedDownloadProps) => {
  const [isDownloading, setIsDownloading] = useState(false);
  // Null when a zip is downloaded, because its total size is unknown
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadedItemsCount, setDownloadedItemsCount] = useState(0);
  const [previewItem, setPreviewItem] = useState<AdvancedSharedItem | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const previewRequestIdRef = useRef(0);

  const downloadItems = (itemsToDownload: AdvancedSharedItem[]) => {
    if (isDownloading || itemsToDownload.length === 0) {
      return;
    }

    const isSingleFile = itemsToDownload.length === 1 && !itemsToDownload[0].isFolder;
    setDownloadProgress(isSingleFile ? 0 : null);
    setDownloadedItemsCount(0);
    setIsDownloading(true);

    downloadPublicSharedItems({
      items: itemsToDownload,
      sharingId,
      code,
      accessToken,
      resourcesToken,
      updateNumItems: () => setDownloadedItemsCount((previousCount) => previousCount + 1),
      onProgress: (downloadedRatio) => setDownloadProgress(Math.trunc(downloadedRatio * 100)),
    })
      .catch((err) => {
        const { message } = errorService.castError(err);
        const isCancelledFromBrowser = message === ErrorMessages.DownloadCancelledFromBrowser;
        if (isCancelledFromBrowser) return;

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
    downloadProgress,
    downloadedItemsCount,
    downloadItems,
    previewItem,
    previewBlob,
    previewProgress,
    openPreview,
    closePreview,
  };
};

export default usePublicSharedDownload;
