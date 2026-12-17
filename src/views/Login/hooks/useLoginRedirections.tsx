import { UserSettings } from '@internxt/sdk/dist/shared/types/userSettings';
import { t } from 'i18next';
import { AppView } from 'app/core/types';
import { workspacesService, errorService } from 'services';
import referralService from 'services/referral.service';
import { workspaceThunks } from 'app/store/slices/workspaces/workspacesStore';
import { AppDispatch } from 'app/store';
import { wait } from 'utils/timeUtils';

const INVITATION_ACTIONS = ['accept', 'decline'];

const isInvitationLinkValid = (invitationId: string | null, action: string | null): invitationId is string =>
  !!invitationId && INVITATION_ACTIONS.includes(action ?? '');

// The id ends up in the path of a request made with the session of the user, so a crafted link could reach other endpoints
const getInvitationIdFromLink = (urlParams: URLSearchParams, param: string): string | null => {
  const invitationId = urlParams.get(param);
  return invitationId ? encodeURIComponent(invitationId) : null;
};

const isSessionExpiredError = (error: unknown): boolean => (error as { status?: number })?.status === 401;

const useLoginRedirections = ({
  navigateTo,
  processInvitation,
  processWorkspaceInvitation,
  showNotification,
}: {
  navigateTo: (viewId: AppView, queryMap?: Record<string, unknown>) => void;
  processInvitation: (isDeclineAction: boolean, sharingId: string) => Promise<void>;
  processWorkspaceInvitation: (isDeclineAction: boolean, invitationId: string) => Promise<void>;
  showNotification: ({ text, isError }: { text: string; isError: boolean }) => void;
}) => {
  const urlParams = new URLSearchParams(globalThis.location.search);

  const sharingId = getInvitationIdFromLink(urlParams, 'sharingId');
  const folderuuidToRedirect = urlParams.get('folderuuid');
  const workspaceInvitationId = getInvitationIdFromLink(urlParams, 'invitationId');

  const sharingAction = urlParams.get('action');

  const redirectUri = urlParams.get('redirectUri');

  const isSharingInvitation = !!sharingId;
  const isUniversalLinkMode = urlParams.get('universalLink') === 'true';
  const isAuthOrigin = urlParams.get('authOrigin');

  const handleShareInvitation = async (): Promise<{ isSessionExpired: boolean }> => {
    if (!isInvitationLinkValid(sharingId, sharingAction)) {
      return { isSessionExpired: false };
    }

    const isDeclineAction = sharingAction === 'decline';

    try {
      await processInvitation(isDeclineAction, sharingId);

      const notificationText = isDeclineAction
        ? t('modals.shareModal.invite.declinedSuccessfully')
        : t('modals.shareModal.invite.acceptedSuccessfully');
      showNotification({ text: notificationText, isError: false });
    } catch (error) {
      if (isSessionExpiredError(error)) {
        return { isSessionExpired: true };
      }

      errorService.reportError(error);
      const notificationText = isDeclineAction
        ? t('modals.shareModal.invite.error.declinedError')
        : t('modals.shareModal.invite.error.acceptedError');
      showNotification({ text: notificationText, isError: true });
    }

    return { isSessionExpired: false };
  };

  const handleWorkspaceInvitation = async (dispatch: AppDispatch): Promise<{ isSessionExpired: boolean }> => {
    if (!isInvitationLinkValid(workspaceInvitationId, sharingAction)) {
      return { isSessionExpired: false };
    }

    const isDeclineAction = sharingAction === 'decline';

    try {
      await workspacesService.validateWorkspaceInvitation(workspaceInvitationId);
    } catch (error) {
      errorService.reportError(error);
      showNotification({
        text: t('linkExpired.title'),
        isError: true,
      });

      return { isSessionExpired: false };
    }

    try {
      await processWorkspaceInvitation(isDeclineAction, workspaceInvitationId);

      const notificationText = isDeclineAction
        ? t('preferences.workspace.members.invitationFlow.declinedSuccessfully')
        : t('preferences.workspace.members.invitationFlow.acceptedSuccessfully');
      showNotification({ text: notificationText, isError: false });
      wait(2000)
        .then(() => dispatch(workspaceThunks.fetchWorkspaces()))
        .catch((error) => errorService.reportError(error));
    } catch (error) {
      if (isSessionExpiredError(error)) {
        return { isSessionExpired: true };
      }

      errorService.reportError(error);
      const notificationText = isDeclineAction
        ? t('preferences.workspace.members.invitationFlow.error.declinedError')
        : t('preferences.workspace.members.invitationFlow.error.acceptedError');
      showNotification({ text: notificationText, isError: true });
    }

    return { isSessionExpired: false };
  };

  const redirectWithCredentials = (
    user: UserSettings,
    mnemonic: string,
    options?: { universalLinkMode: boolean; isSharingInvitation: boolean },
  ) => {
    if (folderuuidToRedirect) {
      return navigateTo(AppView.Shared, { folderuuid: folderuuidToRedirect });
    }

    if (mnemonic && options?.isSharingInvitation) {
      return navigateTo(AppView.Shared);
    }

    if (mnemonic && !options?.universalLinkMode) {
      return navigateTo(AppView.Drive, referralService.getReferralOpenQueryParams());
    }

    // This is a redirect for the universal link mode.
    if (mnemonic && options?.universalLinkMode) {
      const params: Record<string, unknown> = {
        universalLink: true,
      };
      if (redirectUri) {
        params['redirectUri'] = redirectUri;
      }
      return navigateTo(AppView.UniversalLinkSuccess, params);
    }
  };

  return {
    redirectWithCredentials,
    handleShareInvitation,
    isUniversalLinkMode,
    isSharingInvitation,
    handleWorkspaceInvitation,
    isAuthOrigin,
  };
};

export default useLoginRedirections;
