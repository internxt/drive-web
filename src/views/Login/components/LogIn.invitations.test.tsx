import { beforeEach, describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { authenticateUser, getSecurityDetails } from 'services/auth.service';
import LogIn from './LogIn';

const { state, redirections } = vi.hoisted(() => ({
  state: { user: { user: undefined as { mnemonic: string } | undefined } },
  redirections: {
    isUniversalLinkMode: false,
    isSharingInvitation: true,
    isAuthOrigin: null,
    handleShareInvitation: vi.fn(),
    handleWorkspaceInvitation: vi.fn(),
    redirectWithCredentials: vi.fn(),
  },
}));

vi.mock('../hooks/useLoginRedirections', () => ({ default: () => redirections }));

vi.mock('views/Login/hooks/useOAuthFlow', () => ({
  useOAuthFlow: () => ({ isOAuthFlow: false, handleOAuthSuccess: vi.fn() }),
}));

vi.mock('services/auth.service', () => ({
  default: {
    extractOneUseCredentialsForAutoSubmit: () => ({ enabled: false }),
    getRedirectUrl: () => null,
  },
  authenticateUser: vi.fn(),
  getSecurityDetails: vi.fn(),
}));

vi.mock('services', () => ({
  envService: { getVariable: () => 'https://drive.test' },
  errorService: { castError: (error: Error) => error, reportError: vi.fn() },
  navigationService: { push: vi.fn(), history: { push: vi.fn() } },
  vpnAuthService: { logIn: vi.fn() },
  workspacesService: { processInvitation: vi.fn() },
}));

vi.mock('services/encrypted-storage.service', () => ({ default: { getToken: () => 'session-token' } }));
vi.mock('services/account-setup.service', () => ({ isAccountSetupPending: () => false }));
vi.mock('app/share/services/share.service', () => ({ default: { processInvitation: vi.fn() } }));
vi.mock('app/store/slices/user', () => ({ userThunks: { setUserThunk: vi.fn() } }));
vi.mock('app/store/hooks', () => ({ useAppDispatch: () => vi.fn() }));
vi.mock('app/notifications/services/notifications.service', () => ({
  default: { show: vi.fn() },
  ToastType: { Error: 'error', Success: 'success' },
}));
vi.mock('app/i18n/provider/TranslationProvider', () => ({
  useTranslationContext: () => ({ translate: (key: string) => key }),
}));
vi.mock('react-helmet-async', () => ({ Helmet: () => null }));
vi.mock('react-redux', () => ({ useSelector: (selector: (value: unknown) => unknown) => selector(state) }));
vi.mock('components/TurnstileWidget', () => ({ default: () => null }));
vi.mock('./AccountSetupPendingNotice', () => ({ AccountSetupPendingNotice: () => null }));

const ACCOUNT = { mnemonic: 'mnemonic' };

const openLogin = () =>
  render(
    <MemoryRouter>
      <LogIn />
    </MemoryRouter>,
  );

const logIn = (container: HTMLElement) => {
  fireEvent.change(container.querySelector('input[name="email"]') as HTMLInputElement, {
    target: { value: 'user@example.com' },
  });
  fireEvent.change(container.querySelector('input[name="password"]') as HTMLInputElement, {
    target: { value: 'SomePassword123!' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'auth.button.loginAction' }));
};

const expectInvitationAnsweredBeforeRedirecting = async () => {
  await waitFor(() => expect(redirections.redirectWithCredentials).toHaveBeenCalledTimes(1));
  const [redirectOrder] = redirections.redirectWithCredentials.mock.invocationCallOrder;

  for (const answerInvitation of [redirections.handleShareInvitation, redirections.handleWorkspaceInvitation]) {
    expect(answerInvitation).toHaveBeenCalledTimes(1);
    expect(answerInvitation.mock.invocationCallOrder[0]).toBeLessThan(redirectOrder);
  }
};

describe('Login from an invitation link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.user.user = undefined;
    vi.mocked(getSecurityDetails).mockResolvedValue({ tfaEnabled: false } as never);
    vi.mocked(authenticateUser).mockResolvedValue({ user: ACCOUNT, mnemonic: ACCOUNT.mnemonic } as never);
  });

  test('When the user already has a session, then the invitation is answered before leaving the login', async () => {
    state.user.user = ACCOUNT;

    openLogin();

    await expectInvitationAnsweredBeforeRedirecting();
    expect(authenticateUser).not.toHaveBeenCalled();
  });

  test('When the user has no session, then the invitation is not answered until they log in', async () => {
    const { container } = openLogin();

    expect(redirections.handleShareInvitation).not.toHaveBeenCalled();
    expect(redirections.handleWorkspaceInvitation).not.toHaveBeenCalled();

    logIn(container);

    await expectInvitationAnsweredBeforeRedirecting();
  });

  test('When the login fails, then the invitation is not answered', async () => {
    vi.mocked(authenticateUser).mockRejectedValue(new Error('Wrong login credentials'));
    const { container } = openLogin();

    logIn(container);

    expect(await screen.findByText('Wrong login credentials')).toBeInTheDocument();
    expect(redirections.handleShareInvitation).not.toHaveBeenCalled();
    expect(redirections.handleWorkspaceInvitation).not.toHaveBeenCalled();
  });
});
