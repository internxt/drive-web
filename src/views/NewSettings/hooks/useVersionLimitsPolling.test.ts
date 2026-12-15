import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FileLimitsResponse } from '@internxt/sdk/dist/drive/storage/types';
import { fileVersionsActions } from 'app/store/slices/fileVersions';
import { useVersionLimitsPolling } from './useVersionLimitsPolling';

const { mockDispatch, mockFetchedLimits, mockState } = vi.hoisted(() => ({
  mockDispatch: vi.fn(),
  mockFetchedLimits: vi.fn(),
  mockState: { limits: null as unknown },
}));

vi.mock('app/store/hooks', () => ({
  useAppDispatch: () => mockDispatch,
}));

vi.mock('react-redux', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-redux')>()),
  useSelector: () => mockState.limits,
}));

const limits = (maxVersions: number) =>
  ({
    versioning: { enabled: true, maxFileSize: 100, retentionDays: 30, maxVersions },
  }) as FileLimitsResponse;

const pollUntilDone = async (poll: Promise<void>) => {
  await act(async () => {
    await vi.runAllTimersAsync();
    await poll;
  });
};

describe('Waiting for the file version limits to change after a plan change', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockState.limits = limits(10);
    mockDispatch.mockImplementation((action) =>
      typeof action === 'function' ? { unwrap: () => mockFetchedLimits() } : action,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  test('When the limits change, then the cached versions are cleared and polling stops', async () => {
    mockFetchedLimits.mockResolvedValue({ limits: limits(20) });
    const { result } = renderHook(() => useVersionLimitsPolling());

    await pollUntilDone(result.current());

    expect(mockFetchedLimits).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenCalledWith(fileVersionsActions.clearAllCache());
  });

  test('When the limits change on a later attempt, then the cached versions are cleared after that attempt', async () => {
    mockFetchedLimits.mockResolvedValueOnce({ limits: limits(10) }).mockResolvedValue({ limits: limits(20) });
    const { result } = renderHook(() => useVersionLimitsPolling());

    await pollUntilDone(result.current());

    expect(mockFetchedLimits).toHaveBeenCalledTimes(2);
    expect(mockDispatch).toHaveBeenCalledWith(fileVersionsActions.clearAllCache());
  });

  test('When the limits never change, then it gives up after three attempts without clearing the cache', async () => {
    mockFetchedLimits.mockResolvedValue({ limits: limits(10) });
    const { result } = renderHook(() => useVersionLimitsPolling());

    await pollUntilDone(result.current());

    expect(mockFetchedLimits).toHaveBeenCalledTimes(3);
    expect(mockDispatch).not.toHaveBeenCalledWith(fileVersionsActions.clearAllCache());
  });
});
