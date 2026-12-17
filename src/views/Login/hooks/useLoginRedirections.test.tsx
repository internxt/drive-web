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

vi.mock('utils/timeUtils', () => ({ wait: () => Promise.resolve() }));

const INVITATION_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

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
    processInvitation.mockResolvedValue(undefined);
    processWorkspaceInvitation.mockResolvedValue(undefined);
    vi.mocked(workspacesService.validateWorkspaceInvitation).mockResolvedValue({ uuid: INVITATION_ID });
  });

  test.each([
    { action: 'accept', isDecline: false },
    { action: 'decline', isDecline: true },
  ])('When the link is to $action a shared item, then the invitation is answered', async ({ action, isDecline }) => {
    const { handleShareInvitation } = openLink(`?sharingId=${INVITATION_ID}&action=${action}`);

    await handleShareInvitation();

    expect(processInvitation).toHaveBeenCalledWith(isDecline, INVITATION_ID);
    expect(showNotification).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ isError: false }));
  });

  test.each([
    { action: 'accept', isDecline: false },
    { action: 'decline', isDecline: true },
  ])('When the link is to $action a workspace, then the invitation is answered', async ({ action, isDecline }) => {
    const { handleWorkspaceInvitation } = openLink(`?invitationId=${INVITATION_ID}&action=${action}`);

    await handleWorkspaceInvitation(dispatch);

    expect(processWorkspaceInvitation).toHaveBeenCalledWith(isDecline, INVITATION_ID);
    expect(showNotification).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ isError: false }));
  });

  test('When the invitation can not be answered, then an error is shown', async () => {
    processInvitation.mockRejectedValue(new Error('Forbidden'));
    const { handleShareInvitation } = openLink(`?sharingId=${INVITATION_ID}&action=accept`);

    await handleShareInvitation();

    expect(showNotification).toHaveBeenCalledWith({
      text: 'modals.shareModal.invite.error.acceptedError',
      isError: true,
    });
  });

  test('When the server rejects the session, then no error is shown and the session is reported as expired', async () => {
    processInvitation.mockRejectedValue({ status: 401 });
    processWorkspaceInvitation.mockRejectedValue({ status: 401 });
    const { handleShareInvitation, handleWorkspaceInvitation } = openLink(
      `?sharingId=${INVITATION_ID}&invitationId=${INVITATION_ID}&action=accept`,
    );

    const shareInvitation = await handleShareInvitation();
    const workspaceInvitation = await handleWorkspaceInvitation(dispatch);

    expect(shareInvitation.isSessionExpired).toBe(true);
    expect(workspaceInvitation.isSessionExpired).toBe(true);
    expect(showNotification).not.toHaveBeenCalled();
  });

  test.each([
    { id: '../../storage/trash/all', action: 'decline' },
    { id: `../../files/${INVITATION_ID}`, action: 'decline' },
    { id: `${INVITATION_ID}/../../../files`, action: 'decline' },
    { id: `${INVITATION_ID}?param=`, action: 'accept' },
    { id: INVITATION_ID, action: 'other' },
  ])('When the link is manipulated ($id, $action), then no request is made', async ({ id, action }) => {
    const encodedId = encodeURIComponent(id);
    const { handleShareInvitation, handleWorkspaceInvitation } = openLink(
      `?sharingId=${encodedId}&invitationId=${encodedId}&action=${action}`,
    );

    await handleShareInvitation();
    await handleWorkspaceInvitation(dispatch);

    expect(processInvitation).not.toHaveBeenCalled();
    expect(workspacesService.validateWorkspaceInvitation).not.toHaveBeenCalled();
    expect(processWorkspaceInvitation).not.toHaveBeenCalled();
  });
});
