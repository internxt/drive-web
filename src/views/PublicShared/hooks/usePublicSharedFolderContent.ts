import { PublicDownloadType, SharedFiles, SharedFolders } from '@internxt/sdk/dist/drive/share/types';
import { getItemPlainName } from 'app/crypto/services/utils';
import { PublicFilesDownloader } from 'app/share/services/publicDownload.service';
import shareService from 'app/share/services/share.service';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import { AdvancedSharedItem, SharedNetworkCredentials } from 'app/share/types';
import { t } from 'i18next';
import { useEffect, useRef, useState } from 'react';
import errorService from 'services/error.service';

const ITEMS_PER_PAGE = 30;

export interface PublicFolderLevel {
  uuid: string;
  name: string;
  token: string;
}

interface CachedFolderLevel {
  folders: AdvancedSharedItem[];
  files: AdvancedSharedItem[];
  nextLevelToken: string;
}

const parsePublicSharedItems = (
  responseItems: SharedFiles[] | SharedFolders[],
  isFolder: boolean,
  thumbnailsDownloader: PublicFilesDownloader,
  credentials?: SharedNetworkCredentials,
): AdvancedSharedItem[] => {
  return responseItems.map((responseItem) => {
    const shareItem = responseItem as AdvancedSharedItem;
    shareItem.isFolder = isFolder;
    shareItem.isRootLink = false;
    shareItem.name = getItemPlainName(shareItem);
    shareItem.downloadThumbnail = (options) => thumbnailsDownloader.downloadFile(shareItem.uuid, 0, options);
    if (credentials) {
      shareItem.credentials = {
        networkUser: credentials.networkUser,
        networkPass: credentials.networkPass,
      };
    }
    return shareItem;
  });
};

const usePublicSharedFolderContent = ({
  rootFolderUuid,
  rootFolderName,
  sharingId,
  code,
  accessToken,
}: {
  rootFolderUuid: string;
  rootFolderName: string;
  sharingId: string;
  code: string;
  accessToken?: string;
}) => {
  const [folderPath, setFolderPath] = useState<PublicFolderLevel[]>([
    { uuid: rootFolderUuid, name: rootFolderName, token: '' },
  ]);
  const [folders, setFolders] = useState<AdvancedSharedItem[]>([]);
  const [files, setFiles] = useState<AdvancedSharedItem[]>([]);
  const [page, setPage] = useState(0);
  const [hasMoreFolders, setHasMoreFolders] = useState(true);
  const [hasMoreFiles, setHasMoreFiles] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [nextLevelToken, setNextLevelToken] = useState('');
  const [credentials, setCredentials] = useState<SharedNetworkCredentials>();
  const levelCacheRef = useRef<Record<string, CachedFolderLevel>>({});

  const currentFolder = folderPath.at(-1) as PublicFolderLevel;
  const hasMoreItems = hasMoreFolders || hasMoreFiles;
  const isAwaitingInitialFilesLoad = !hasMoreFolders && hasMoreFiles && files.length === 0;
  const shareItems = isAwaitingInitialFilesLoad ? [] : [...folders, ...files];

  useEffect(() => {
    fetchItems();
  }, [page, currentFolder.uuid, hasMoreFolders]);

  useEffect(() => {
    if (!hasMoreItems && !hasError && !isLoading) {
      levelCacheRef.current[currentFolder.uuid] = { folders, files, nextLevelToken };
    }
  }, [hasMoreItems, hasError, isLoading, folders, files, nextLevelToken, currentFolder.uuid]);

  const fetchItems = async () => {
    if (isLoading || (!hasMoreFolders && !hasMoreFiles)) return;

    setIsLoading(true);
    try {
      await fetchLevelItems(hasMoreFolders ? 'folders' : 'files');
    } catch (error) {
      errorService.reportError(error);
      setHasError(true);
      setHasMoreFolders(false);
      setHasMoreFiles(false);
      if (folders.length > 0 || files.length > 0) {
        notificationsService.show({ text: t('error.fetchingFolderContent'), type: ToastType.Error });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const fetchLevelItems = async (type: 'folders' | 'files') => {
    const isFoldersPhase = type === 'folders';

    const response = await shareService.getPublicSharedFolderContent(
      currentFolder.uuid,
      type,
      currentFolder.token,
      page,
      ITEMS_PER_PAGE,
      isFoldersPhase ? undefined : code,
      undefined,
      accessToken,
    );

    setNextLevelToken(response.token);
    if (response.credentials) {
      setCredentials(response.credentials);
    }

    const thumbnailsDownloader = new PublicFilesDownloader(
      { sharingId, code, accessToken },
      { type: PublicDownloadType.Thumbnail, fileUuids: response.items.map(({ uuid }) => uuid), token: response.token },
    );
    const parsedItems = parsePublicSharedItems(
      response.items,
      isFoldersPhase,
      thumbnailsDownloader,
      response.credentials,
    );
    const setItems = isFoldersPhase ? setFolders : setFiles;
    setItems((previousItems) => (page === 0 ? parsedItems : [...previousItems, ...parsedItems]));

    if (parsedItems.length < ITEMS_PER_PAGE) {
      if (isFoldersPhase) {
        setPage(0);
        setHasMoreFolders(false);
      } else {
        setHasMoreFiles(false);
      }
    }
  };

  const resetLevelItems = () => {
    setFolders([]);
    setFiles([]);
    setPage(0);
    setHasMoreFolders(true);
    setHasMoreFiles(true);
    setHasError(false);
  };

  const applyLevelState = (folderUuid: string) => {
    const cachedLevel = levelCacheRef.current[folderUuid];
    if (!cachedLevel) {
      resetLevelItems();
      return;
    }
    setFolders(cachedLevel.folders);
    setFiles(cachedLevel.files);
    setNextLevelToken(cachedLevel.nextLevelToken);
    setPage(0);
    setHasMoreFolders(false);
    setHasMoreFiles(false);
    setHasError(false);
  };

  const navigateToFolder = (shareItem: AdvancedSharedItem) => {
    if (isLoading || !shareItem.isFolder) return;

    setFolderPath((previousPath) => [
      ...previousPath,
      { uuid: shareItem.uuid, name: shareItem.name, token: nextLevelToken },
    ]);
    applyLevelState(shareItem.uuid);
  };

  const navigateToFolderAtIndex = (index: number) => {
    if (isLoading || index >= folderPath.length - 1) return;

    setFolderPath((previousPath) => previousPath.slice(0, index + 1));
    applyLevelState(folderPath[index].uuid);
  };

  const onNextPage = () => {
    if (!hasMoreItems || isLoading || isAwaitingInitialFilesLoad) {
      return;
    }
    setPage((previousPage) => previousPage + 1);
  };

  return {
    folderPath,
    shareItems,
    credentials,
    nextLevelToken,
    isLoading: isLoading || isAwaitingInitialFilesLoad,
    hasError,
    hasMoreItems,
    onNextPage,
    navigateToFolder,
    navigateToFolderAtIndex,
  };
};

export default usePublicSharedFolderContent;
