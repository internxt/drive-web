import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import RetryManager, { RetryableTask, RetryableTaskStatus, RetryableTaskType } from 'app/network/RetryManager';
import { DownloadManager } from 'app/network/DownloadManager';
import { useRetryManagerFailedItems } from './useRetryManagerFailedItems';

vi.mock('app/store/hooks', () => ({ useAppSelector: vi.fn() }));
vi.mock('app/network/DownloadManager', () => ({ DownloadManager: { downloadItem: vi.fn() } }));
vi.mock('app/store/slices/workspaces/workspaces.selectors', () => ({
  default: { getSelectedWorkspace: vi.fn(), getWorkspaceCredentials: vi.fn() },
}));

const aFailedDownload = (): RetryableTask => ({
  taskId: 'task-2',
  type: RetryableTaskType.Download,
  params: {
    uuid: 'uuid-7',
    plainName: 'Report',
    name: 'encrypted',
    type: 'pdf',
    size: 10,
    updatedAt: '2025-01-09',
    isFolder: false,
  },
  status: RetryableTaskStatus.Failed,
});

describe('Failed downloads kept by the retry manager', () => {
  beforeEach(() => {
    vi.spyOn(RetryManager, 'changeStatus');
    vi.mocked(DownloadManager.downloadItem).mockResolvedValue(undefined as never);
  });

  test('When a download failed, then it is shown with its decrypted name', () => {
    const { result } = renderHook(() => useRetryManagerFailedItems([aFailedDownload()]));

    expect(result.current[0]).toEqual(expect.objectContaining({ name: 'Report', type: 'pdf', isRetrying: false }));
  });

  test('When a failed download is retried, then it is downloaded again and shown as failed if it still is', async () => {
    const failedDownload = aFailedDownload();
    const { result } = renderHook(() => useRetryManagerFailedItems([failedDownload]));

    result.current[0].retry();

    expect(RetryManager.changeStatus).toHaveBeenCalledWith('task-2', RetryableTaskStatus.Retrying, { uuid: 'uuid-7' });
    await vi.waitFor(() =>
      expect(RetryManager.changeStatus).toHaveBeenLastCalledWith('task-2', RetryableTaskStatus.Failed, {
        uuid: 'uuid-7',
      }),
    );
    expect(DownloadManager.downloadItem).toHaveBeenCalledWith(
      expect.objectContaining({ payload: [failedDownload.params], taskId: 'task-2' }),
    );
  });

  test('When a failed download cannot be retried, then it is shown as not retryable', () => {
    const notRetryable = { ...aFailedDownload(), retryable: false };

    const { result } = renderHook(() => useRetryManagerFailedItems([notRetryable]));

    expect(result.current[0].isRetryable).toBe(false);
  });
});
