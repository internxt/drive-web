import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useAppDispatch } from 'app/store/hooks';
import {
  fetchVersionLimitsThunk,
  VERSION_LIMITS_POLL_MAX_ATTEMPTS,
  VERSION_LIMITS_POLL_DELAYS,
  fileVersionsSelectors,
  fileVersionsActions,
} from 'app/store/slices/fileVersions';

export const useVersionLimitsPolling = () => {
  const dispatch = useAppDispatch();
  const versionLimits = useSelector(fileVersionsSelectors.getLimits);

  const pollVersionLimitsUntilChanged = useCallback(
    async (attempt = 0, previousLimits = versionLimits) => {
      if (attempt >= VERSION_LIMITS_POLL_MAX_ATTEMPTS) return;

      const delay = VERSION_LIMITS_POLL_DELAYS[attempt] || VERSION_LIMITS_POLL_DELAYS.at(-1);
      await new Promise((resolve) => setTimeout(resolve, delay));
      const result = await dispatch(fetchVersionLimitsThunk({ isSilent: true })).unwrap();

      const hasLimitsChanged =
        previousLimits?.versioning.enabled !== result.limits.versioning.enabled ||
        previousLimits?.versioning.maxFileSize !== result.limits.versioning.maxFileSize ||
        previousLimits?.versioning.retentionDays !== result.limits.versioning.retentionDays ||
        previousLimits?.versioning.maxVersions !== result.limits.versioning.maxVersions;

      if (!hasLimitsChanged) {
        await pollVersionLimitsUntilChanged(attempt + 1, previousLimits);
        return;
      }

      dispatch(fileVersionsActions.clearAllCache());
    },
    [dispatch, versionLimits],
  );

  return pollVersionLimitsUntilChanged;
};
