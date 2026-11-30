import { useRef, useState } from 'react';
import { ErrorMessages } from 'app/core/constants';
import { getIsTypeAllowedAndFileExtensionGroupValues } from 'app/drive/components/FileViewer/utils/fileViewerUtils';
import { FileKey, NetworkCredentials } from 'app/network/types/helper-types';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import { downloadPublicSharedFolderFile, downloadPublicSharedItems } from 'app/share/services/share.service';
import { AdvancedSharedItem, PublicShareAccess } from 'app/share/types';
import { isFileSizePreviewable } from 'services';
import errorService from 'services/error.service';
import { binaryStreamToBlob } from 'services/stream.service';

interface UsePublicSharedDownloadProps {
  access: PublicShareAccess;
  credentials?: NetworkCredentials;
  publicShareKey: FileKey;
  code: string;
  accessToken?: string;
  resourcesToken?: string;
}

const isTypeAllowed = (shareItem: AdvancedSharedItem) =>
  !!getIsTypeAllowedAndFileExtensionGroupValues(shareItem)?.isTypeAllowed;

const usePublicSharedDownload = ({
  access,
  credentials,
  publicShareKey,
  code,
  accessToken,
  resourcesToken,
}: UsePublicSharedDownloadProps) => {
  const [isDownloading, setIsDownloading] = useState(false);
  const [previewItem, setPreviewItem] = useState<AdvancedSharedItem | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewProgress, setPreviewProgress] = useState(0);
  const previewRequestIdRef = useRef(0);

  const downloadItems = (itemsToDownload: AdvancedSharedItem[]) => {
    if (isDownloading || itemsToDownload.length === 0 || !credentials) return;

    setIsDownloading(true);

    downloadPublicSharedItems({
      items: itemsToDownload,
      credentials,
      key: publicShareKey,
      code,
      accessToken,
      resourcesToken,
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
    if (shareItem.isFolder) return;

    previewRequestIdRef.current += 1;
    const requestId = previewRequestIdRef.current;
    setPreviewItem(shareItem);
    setPreviewBlob(null);
    setPreviewProgress(0);

    const fileSize = Number(shareItem.size);
    if (!isTypeAllowed(shareItem) || !isFileSizePreviewable(fileSize) || fileSize === 0) return;

    downloadPublicSharedFolderFile(access, shareItem, {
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
