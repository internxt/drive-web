import { act, renderHook, waitFor } from '@testing-library/react';
import { v7 as uuidV7 } from 'uuid';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { AdvancedSharedItem } from 'app/share/types';
import tasksService from 'app/tasks/services/tasks.service';
import { TaskStatus } from 'app/tasks/types';
import usePublicSharedDownload from './usePublicSharedDownload';

const { mockedDownloadFile } = vi.hoisted(() => ({
  mockedDownloadFile: vi.fn<PublicFilesDownloader['downloadFile']>(),
}));

vi.mock('app/share/services/publicDownload.service', () => ({
  PublicFilesDownloader: vi.fn(function () {
    return { downloadFile: mockedDownloadFile };
  }),
}));

vi.mock('app/share/services/share.service', () => ({
  downloadPublicSharedItems: vi.fn(),
}));

vi.mock('services/stream.service', () => ({
  binaryStreamToBlob: vi.fn(),
}));

vi.mock('services', () => ({
  isFileSizePreviewable: vi.fn(() => true),
}));

vi.mock('app/drive/components/FileViewer/utils/fileViewerUtils', () => ({
  getIsTypeAllowedAndFileExtensionGroupValues: vi.fn(() => ({ isTypeAllowed: true })),
}));

vi.mock('services/error.service', () => ({
  default: {
    reportError: vi.fn(),
    castError: vi.fn((e) => ({ message: e.message ?? 'Default error message' })),
  },
}));

vi.mock('app/notifications/services/notifications.service', () => ({
  default: {
    show: vi.fn(),
  },
  ToastType: {
    Error: 'error',
  },
}));

import { ErrorMessages } from 'app/core/constants';
import errorService from 'services/error.service';
import notificationsService from 'app/notifications/services/notifications.service';
import { PublicFilesDownloader } from 'app/share/services/publicDownload.service';
import { downloadPublicSharedItems } from 'app/share/services/share.service';
import { binaryStreamToBlob } from 'services/stream.service';

const mockedDownloadPublicSharedItems = vi.mocked(downloadPublicSharedItems);
const mockedBinaryStreamToBlob = vi.mocked(binaryStreamToBlob);

const CODE = 'plain-code';
const SHARING_ID = uuidV7();
const FILE_UUID = uuidV7();

const createFileItem = (overrides: Partial<AdvancedSharedItem> = {}): AdvancedSharedItem =>
  ({
    id: 1,
    uuid: FILE_UUID,
    plainName: 'file',
    name: 'encrypted-name',
    type: 'png',
    size: '100',
    bucket: 'bucket-id',
    fileId: 'network-file-id',
    isFolder: false,
    ...overrides,
  }) as AdvancedSharedItem;

const createDeferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const renderDownloadHook = ({ accessToken }: { accessToken?: string } = {}) =>
  renderHook(() =>
    usePublicSharedDownload({
      sharingId: SHARING_ID,
      code: CODE,
      accessToken,
      resourcesToken: 'resources-token',
    }),
  );

describe('usePublicSharedDownload', () => {
  describe('openPreview', () => {
    test('When a previewable file is opened, then its blob is downloaded and exposed', async () => {
      const fileStream = new ReadableStream();
      const fileBlob = new Blob(['content']);
      mockedDownloadFile.mockResolvedValue(fileStream);
      mockedBinaryStreamToBlob.mockResolvedValue(fileBlob);
      const item = createFileItem();

      const { result } = renderDownloadHook({ accessToken: 'access-token' });
      act(() => {
        result.current.openPreview(item);
      });

      expect(result.current.previewItem).toBe(item);
      await waitFor(() => {
        expect(result.current.previewBlob).toBe(fileBlob);
      });
      expect(PublicFilesDownloader).toHaveBeenCalledWith(
        { sharingId: SHARING_ID, code: CODE, accessToken: 'access-token' },
        { type: 'file', fileUuids: [FILE_UUID], token: 'resources-token' },
      );
      expect(mockedDownloadFile).toHaveBeenCalledWith(FILE_UUID, 100, { notifyProgress: expect.any(Function) });
    });

    test('When an empty file is opened, then it is not previewable and the network is not requested', () => {
      const item = createFileItem({ size: '0', fileId: null } as unknown as Partial<AdvancedSharedItem>);

      const { result } = renderDownloadHook();
      act(() => {
        result.current.openPreview(item);
      });

      expect(result.current.previewItem).toBe(item);
      expect(result.current.previewBlob).toBeNull();
      expect(mockedDownloadFile).not.toHaveBeenCalled();
    });

    test('When the preview is closed before the download finishes, then the stale blob is discarded', async () => {
      const deferred = createDeferred<ReadableStream>();
      mockedDownloadFile.mockReturnValue(deferred.promise);
      mockedBinaryStreamToBlob.mockResolvedValue(new Blob(['stale']));

      const { result } = renderDownloadHook();
      act(() => {
        result.current.openPreview(createFileItem());
      });
      act(() => {
        result.current.closePreview();
      });
      await act(async () => {
        deferred.resolve(new ReadableStream());
        await deferred.promise;
      });

      expect(result.current.previewItem).toBeNull();
      expect(result.current.previewBlob).toBeNull();
    });

    test('When another file is opened before the first download finishes, then only the last file blob is applied', async () => {
      const firstDeferred = createDeferred<ReadableStream>();
      const secondDeferred = createDeferred<ReadableStream>();
      const firstStream = new ReadableStream();
      const secondStream = new ReadableStream();
      const firstBlob = new Blob(['first']);
      const secondBlob = new Blob(['second']);
      mockedDownloadFile.mockReturnValueOnce(firstDeferred.promise).mockReturnValueOnce(secondDeferred.promise);
      mockedBinaryStreamToBlob.mockImplementation(async (stream) => (stream === firstStream ? firstBlob : secondBlob));
      const secondItem = createFileItem({ uuid: uuidV7(), fileId: 'second-network-file-id' });

      const { result } = renderDownloadHook();
      act(() => {
        result.current.openPreview(createFileItem());
      });
      act(() => {
        result.current.openPreview(secondItem);
      });
      await act(async () => {
        secondDeferred.resolve(secondStream);
        firstDeferred.resolve(firstStream);
        await Promise.all([firstDeferred.promise, secondDeferred.promise]);
      });

      await waitFor(() => {
        expect(result.current.previewBlob).toBe(secondBlob);
      });
      expect(result.current.previewItem).toBe(secondItem);
    });

    test('When a stale download reports progress, then the progress of the current preview is kept', async () => {
      const deferred = createDeferred<ReadableStream>();
      mockedDownloadFile.mockReturnValue(deferred.promise);

      const { result } = renderDownloadHook();
      act(() => {
        result.current.openPreview(createFileItem());
      });
      const staleNotifyProgress = mockedDownloadFile.mock.calls[0][2]?.notifyProgress;
      act(() => {
        result.current.closePreview();
      });
      act(() => {
        staleNotifyProgress?.(100, 50);
      });

      expect(result.current.previewProgress).toBe(0);
    });

    test('When the download of the current preview fails, then the preview is closed and an error is shown', async () => {
      mockedDownloadFile.mockRejectedValue(new Error('download failed'));

      const { result } = renderDownloadHook();
      act(() => {
        result.current.openPreview(createFileItem());
      });

      await waitFor(() => {
        expect(result.current.previewItem).toBeNull();
      });
      expect(notificationsService.show).toHaveBeenCalledWith({ text: 'download failed', type: 'error' });
    });

    test('When the item is a folder, then no preview is opened', () => {
      const { result } = renderDownloadHook();
      act(() => {
        result.current.openPreview(createFileItem({ isFolder: true }));
      });

      expect(result.current.previewItem).toBeNull();
      expect(mockedDownloadFile).not.toHaveBeenCalled();
    });
  });

  describe('downloadItems', () => {
    beforeEach(() => {
      tasksService.clearTasks();
    });

    test('When items are downloaded, then isDownloading is active and the progress is exposed until the download finishes', async () => {
      const deferred = createDeferred<void>();
      mockedDownloadPublicSharedItems.mockReturnValue(deferred.promise);

      const { result } = renderDownloadHook();
      act(() => {
        result.current.downloadItems([createFileItem()]);
      });

      expect(result.current.isDownloading).toBe(true);
      mockedDownloadPublicSharedItems.mock.calls[0][0].onProgress?.(0.45);
      const [task] = tasksService.getTasks();
      expect(task).toMatchObject({ status: TaskStatus.InProcess, progress: 0.45 });
      await act(async () => {
        deferred.resolve();
        await deferred.promise;
      });
      expect(result.current.isDownloading).toBe(false);
      expect(task.status).toBe(TaskStatus.Success);
    });

    test('When the link is password protected, then the download is started with the code and the access token', () => {
      mockedDownloadPublicSharedItems.mockResolvedValue();
      const items = [createFileItem()];

      const { result } = renderDownloadHook({ accessToken: 'access-token' });
      act(() => {
        result.current.downloadItems(items);
      });

      expect(mockedDownloadPublicSharedItems).toHaveBeenCalledWith({
        items,
        sharingId: SHARING_ID,
        code: CODE,
        accessToken: 'access-token',
        resourcesToken: 'resources-token',
        onProgress: expect.any(Function),
        onZipProgress: expect.any(Function),
        abortController: expect.any(AbortController),
      });
    });

    test('When the link is not password protected, then the download is started with the code and no access token', () => {
      mockedDownloadPublicSharedItems.mockResolvedValue();
      const items = [createFileItem()];

      const { result } = renderDownloadHook();
      act(() => {
        result.current.downloadItems(items);
      });

      expect(mockedDownloadPublicSharedItems).toHaveBeenCalledWith({
        items,
        sharingId: SHARING_ID,
        code: CODE,
        accessToken: undefined,
        resourcesToken: 'resources-token',
        onProgress: expect.any(Function),
        onZipProgress: expect.any(Function),
        abortController: expect.any(AbortController),
      });
    });

    test('When the download fails, then an error notification is shown and isDownloading is reset', async () => {
      mockedDownloadPublicSharedItems.mockRejectedValue(new Error('zip failed'));

      const { result } = renderDownloadHook();
      act(() => {
        result.current.downloadItems([createFileItem()]);
      });

      await waitFor(() => {
        expect(result.current.isDownloading).toBe(false);
      });
      expect(notificationsService.show).toHaveBeenCalledWith({ text: 'zip failed', type: 'error' });
    });

    test('when the download is cancelled from the browser, then it ends without reporting or showing an error', async () => {
      mockedDownloadPublicSharedItems.mockRejectedValue(new Error(ErrorMessages.DownloadCancelledFromBrowser));

      const { result } = renderDownloadHook();
      act(() => {
        result.current.downloadItems([createFileItem()]);
      });

      await waitFor(() => {
        expect(result.current.isDownloading).toBe(false);
      });
      expect(errorService.reportError).not.toHaveBeenCalled();
      expect(notificationsService.show).not.toHaveBeenCalled();
    });

    test('when the download is cancelled from the task panel, then it is aborted without showing an error', async () => {
      const deferred = createDeferred<void>();
      mockedDownloadPublicSharedItems.mockReturnValue(deferred.promise);

      const { result } = renderDownloadHook();
      act(() => {
        result.current.downloadItems([createFileItem()]);
      });
      await act(async () => {
        await tasksService.cancelTask(tasksService.getTasks()[0].id);
        deferred.reject(new Error('aborted'));
      });

      expect(mockedDownloadPublicSharedItems.mock.calls[0][0].abortController?.signal.aborted).toBe(true);
      expect(result.current.isDownloading).toBe(false);
      expect(notificationsService.show).not.toHaveBeenCalled();
    });

    test('when a failed download aborts the zip, then it is shown as failed instead of completed', async () => {
      mockedDownloadPublicSharedItems.mockImplementation(async ({ abortController }) => abortController?.abort());

      const { result } = renderDownloadHook();
      act(() => {
        result.current.downloadItems([createFileItem({ isFolder: true })]);
      });

      await waitFor(() => {
        expect(tasksService.getTasks()[0].status).toBe(TaskStatus.Error);
      });
      expect(notificationsService.show).toHaveBeenCalledWith({ text: 'Download aborted', type: 'error' });
    });

    test('When there are no items, then no download is started', () => {
      const { result } = renderDownloadHook();
      act(() => {
        result.current.downloadItems([]);
      });

      expect(mockedDownloadPublicSharedItems).not.toHaveBeenCalled();
    });
  });
});
