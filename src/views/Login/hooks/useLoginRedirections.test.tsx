import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { workspacesService } from 'services';
import { AppDispatch } from 'app/store';
import useLoginRedirections from './useLoginRedirections';

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('services', () => ({
  workspacesService: { validateWorkspaceInvitation: vi.fn() },
  errorService: { reportError: vi.fn() },
}));

vi.mock('services/referral.service', () => ({
  default: { getReferralOpenQueryParams: vi.fn() },
}));

vi.mock('app/store/slices/workspaces/workspacesStore', () => ({
  workspaceThunks: { fetchWorkspaces: vi.fn() },
}));

vi.mock('utils/timeUtils', () => ({ wait: vi.fn().mockResolvedValue(undefined) }));

describe('Invitations answered from an email link', () => {
  const processInvitation = vi.fn();
  const processWorkspaceInvitation = vi.fn();
  const showNotification = vi.fn();
  const dispatch = vi.fn() as unknown as AppDispatch;

  const openLink = (search: string) => {
    globalThis.history.replaceState({}, '', `/login${search}`);
    const { result } = renderHook(() =>
      useLoginRedirections({ navigateTo: vi.fn(), processInvitation, processWorkspaceInvitation, showNotification }),
    );
    return result.current;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    processInvitation.mockResolvedValue(undefined);
    processWorkspaceInvitation.mockResolvedValue(undefined);
    vi.mocked(workspacesService.validateWorkspaceInvitation).mockResolvedValue({ uuid: 'invitation-id' });
  });

  test.each([
    { action: 'accept', isDecline: false },
    { action: 'decline', isDecline: true },
  ])('When the link is to $action a shared item, then the invitation is answered', async ({ action, isDecline }) => {
    const { handleShareInvitation } = openLink(`?sharingId=sharing-id&action=${action}`);

    await handleShareInvitation();

    expect(processInvitation).toHaveBeenCalledWith(isDecline, 'sharing-id');
    expect(showNotification).toHaveBeenCalledWith(expect.objectContaining({ isError: false }));
  });

  test.each([
    { action: 'accept', isDecline: false },
    { action: 'decline', isDecline: true },
  ])('When the link is to $action a workspace, then the invitation is answered', async ({ action, isDecline }) => {
    const { handleWorkspaceInvitation } = openLink(`?invitationId=invitation-id&action=${action}`);

    await handleWorkspaceInvitation(dispatch);

    expect(processWorkspaceInvitation).toHaveBeenCalledWith(isDecline, 'invitation-id');
    expect(showNotification).toHaveBeenCalledWith(expect.objectContaining({ isError: false }));
  });

  test('When an old link still includes a token, then the token is ignored', async () => {
    const { handleShareInvitation } = openLink('?sharingId=sharing-id&action=accept&token=old-token');

    await handleShareInvitation();

    expect(processInvitation).toHaveBeenCalledWith(false, 'sharing-id');
  });

  test('When the invitation can not be answered, then an error is shown', async () => {
    processInvitation.mockRejectedValue(new Error('Forbidden'));
    const { handleShareInvitation } = openLink('?sharingId=sharing-id&action=accept');

    await handleShareInvitation();

    expect(showNotification).toHaveBeenCalledWith({
      text: 'modals.shareModal.invite.error.acceptedError',
      isError: true,
    });
  });

  test('When there is no invitation in the link, then nothing is answered', async () => {
    const { handleShareInvitation, handleWorkspaceInvitation } = openLink('');

    await handleShareInvitation();
    await handleWorkspaceInvitation(dispatch);

    expect(processInvitation).not.toHaveBeenCalled();
    expect(processWorkspaceInvitation).not.toHaveBeenCalled();
  });
});
