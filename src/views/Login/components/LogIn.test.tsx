import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { auth, TokenStatus } from '@internxt/lib';
import { AxiosResponseError } from '@internxt/sdk/dist/shared/types/errors';
import { AppView } from 'app/core/types';
import encryptedStorageService from 'services/encrypted-storage.service';
import navigationService from 'services/navigation.service';
import LogIn from './LogIn';
import { mockSdkFactory } from 'testUtils/sdk.mock';

const { session } = vi.hoisted(() => ({
  session: {
    user: undefined as { mnemonic: string } | undefined,
    loginResult: undefined as { user: { mnemonic: string }; mnemonic: string } | undefined,
  },
}));

vi.mock('services/auth.service', async () => {
  const actual = await vi.importActual<typeof import('services/auth.service')>('services/auth.service');
  return {
    ...actual,
    authenticateUser: async (params: Parameters<typeof actual.authenticateUser>[0]) =>
      session.loginResult ?? actual.authenticateUser(params),
  };
});

vi.mock('app/i18n/provider/TranslationProvider', () => ({
  useTranslationContext: () => ({ translate: (key: string) => key }),
}));

vi.mock('react-helmet-async', () => ({
  Helmet: () => null,
}));

vi.mock('react-redux', async () => {
  const actual = await vi.importActual<typeof import('react-redux')>('react-redux');
  return {
    ...actual,
    useSelector: (selector: (state: unknown) => unknown) => selector({ user: { user: session.user } }),
  };
});

vi.mock('app/store/hooks', () => ({
  useAppDispatch: () => vi.fn(),
}));

vi.mock('app/core/factory/sdk', () => ({
  SdkFactory: { getNewApiInstance: vi.fn() },
}));

const PENDING_EMAIL = 'pending@example.com';
const PASSWORD = 'SomePassword123!';

const backendError = (status: number, data: Record<string, unknown>) =>
  new AxiosResponseError('Request failed', '', { status, data, headers: {} } as never);

const mockAuthBackend = (authClient: Record<string, unknown>) => {
  mockSdkFactory({
    createAuthClient: authClient,
    createDesktopAuthClient: authClient,
  });
};

const submitCredentials = (container: HTMLElement, email: string) => {
  fireEvent.change(container.querySelector('input[name="email"]') as HTMLInputElement, { target: { value: email } });
  fireEvent.change(container.querySelector('input[name="password"]') as HTMLInputElement, {
    target: { value: PASSWORD },
  });
  fireEvent.click(screen.getByRole('button', { name: 'auth.button.loginAction' }));
};

const renderLogin = () =>
  render(
    <MemoryRouter>
      <LogIn />
    </MemoryRouter>,
  );

describe('Login', () => {
  beforeEach(() => {
    session.user = undefined;
    session.loginResult = undefined;
    globalThis.history.replaceState({}, '', '/login');
    globalThis.grecaptcha = {
      ready: (callback: () => void) => callback(),
      execute: async () => 'captcha-token',
    } as unknown as typeof globalThis.grecaptcha;
  });

  test('When the email has a paid account whose setup is not finished, then the user is asked to finish the setup instead of seeing an error', async () => {
    mockAuthBackend({
      securityDetails: vi
        .fn()
        .mockRejectedValue(backendError(403, { message: 'Account setup pending', code: 'AccountSetupPending' })),
    });
    const { container } = renderLogin();

    submitCredentials(container, PENDING_EMAIL);

    expect(await screen.findByText('auth.accountSetupPending.title')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'auth.accountSetupPending.resend' })).toBeInTheDocument();
    expect(screen.queryByText('Account setup pending')).not.toBeInTheDocument();
  });

  test('When the user resends the setup email from the login, then a confirmation is shown', async () => {
    const resendAccountSetupEmail = vi.fn().mockResolvedValue(undefined);
    mockAuthBackend({
      securityDetails: vi
        .fn()
        .mockRejectedValue(backendError(403, { message: 'Account setup pending', code: 'AccountSetupPending' })),
      resendAccountSetupEmail,
    });
    const { container } = renderLogin();
    submitCredentials(container, PENDING_EMAIL);

    fireEvent.click(await screen.findByRole('button', { name: 'auth.accountSetupPending.resend' }));

    expect(await screen.findByRole('status')).toHaveTextContent('auth.accountSetupPending.emailSent');
    expect(resendAccountSetupEmail).toHaveBeenCalledWith(PENDING_EMAIL);
  });

  test('When the credentials are wrong, then the usual error is shown and no setup message appears', async () => {
    mockAuthBackend({
      securityDetails: vi.fn().mockResolvedValue({ tfaEnabled: false, encryptedSalt: 'encrypted-salt' }),
      login: vi.fn().mockRejectedValue(backendError(401, { error: 'Wrong login credentials' })),
    });
    const { container } = renderLogin();

    submitCredentials(container, 'user@example.com');

    expect(await screen.findByText('Wrong login credentials')).toBeInTheDocument();
    expect(screen.queryByText('auth.accountSetupPending.title')).not.toBeInTheDocument();
  });

  describe('Opening the link of an invitation', () => {
    const INVITATION_ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const ACCOUNT = { mnemonic: 'mnemonic' };
    const acceptSharedFolderInvite = vi.fn();

    const openInvitationLink = () => {
      globalThis.history.replaceState(
        {},
        '',
        `/login?sharingId=${INVITATION_ID}&action=accept&token=token-of-the-link`,
      );
      return renderLogin();
    };

    beforeEach(() => {
      acceptSharedFolderInvite.mockResolvedValue(undefined);
      const authClient = { securityDetails: vi.fn().mockResolvedValue({ tfaEnabled: false, encryptedSalt: 'salt' }) };
      mockSdkFactory({
        createAuthClient: authClient,
        createDesktopAuthClient: authClient,
        createShareClient: { acceptSharedFolderInvite },
      });
      vi.spyOn(encryptedStorageService, 'getToken').mockReturnValue('session-token');
      vi.spyOn(auth, 'validateTokenAndCheckExpiration').mockReturnValue(TokenStatus.VALID);
      vi.spyOn(navigationService, 'push').mockReturnValue(undefined);
    });

    test('When the user has a session, then the invitation is accepted without the token of the link', async () => {
      session.user = ACCOUNT;

      openInvitationLink();

      await waitFor(() =>
        expect(acceptSharedFolderInvite).toHaveBeenCalledExactlyOnceWith({
          invitationId: INVITATION_ID,
          acceptInvite: undefined,
          token: undefined,
        }),
      );
    });

    test('When the invitation is being accepted, then the user is not redirected until it finishes', async () => {
      session.user = ACCOUNT;
      let finishAccepting: () => void = () => undefined;
      acceptSharedFolderInvite.mockReturnValue(new Promise<void>((resolve) => (finishAccepting = resolve)));

      openInvitationLink();
      await waitFor(() => expect(acceptSharedFolderInvite).toHaveBeenCalled());
      expect(navigationService.push).not.toHaveBeenCalled();
      finishAccepting();

      await waitFor(() => expect(navigationService.push).toHaveBeenCalledWith(AppView.Shared, undefined));
    });

    test('When the server rejects the session, then the invitation is accepted after logging in again', async () => {
      session.user = ACCOUNT;
      session.loginResult = { user: ACCOUNT, mnemonic: ACCOUNT.mnemonic };
      acceptSharedFolderInvite.mockRejectedValueOnce(backendError(401, {}));

      const { container } = openInvitationLink();
      await waitFor(() => expect(acceptSharedFolderInvite).toHaveBeenCalledOnce());
      await act(async () => undefined);
      expect(navigationService.push).not.toHaveBeenCalled();
      submitCredentials(container, 'user@example.com');

      await waitFor(() => expect(acceptSharedFolderInvite).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(navigationService.push).toHaveBeenCalledWith(AppView.Shared, undefined));
    });

    test('When the session has expired, then the invitation waits for the user to log in', async () => {
      session.user = ACCOUNT;
      session.loginResult = { user: ACCOUNT, mnemonic: ACCOUNT.mnemonic };
      vi.spyOn(auth, 'validateTokenAndCheckExpiration').mockReturnValue(TokenStatus.EXPIRED);

      const { container } = openInvitationLink();
      await act(async () => undefined);
      expect(acceptSharedFolderInvite).not.toHaveBeenCalled();
      expect(navigationService.push).not.toHaveBeenCalled();
      submitCredentials(container, 'user@example.com');

      await waitFor(() => expect(acceptSharedFolderInvite).toHaveBeenCalledOnce());
    });

    test('When the user has no session, then the invitation is accepted after logging in', async () => {
      session.loginResult = { user: ACCOUNT, mnemonic: ACCOUNT.mnemonic };

      const { container } = openInvitationLink();
      await act(async () => undefined);
      expect(acceptSharedFolderInvite).not.toHaveBeenCalled();
      submitCredentials(container, 'user@example.com');

      await waitFor(() => expect(acceptSharedFolderInvite).toHaveBeenCalledOnce());
    });
  });
});
