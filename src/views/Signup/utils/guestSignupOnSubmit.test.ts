/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AxiosResponseError } from '@internxt/sdk/dist/shared/types/errors';
import { guestSignupOnSubmit } from './guestSignupOnSubmit';
import { AppView, IFormValues } from 'app/core/types';
import errorService from 'services/error.service';
import localStorageService from 'services/local-storage.service';
import navigationService from 'services/navigation.service';
import { parseAndDecryptUserKeys } from 'app/crypto/services/keys.service';
import { userThunks } from 'app/store/slices/user';
import { planThunks } from 'app/store/slices/plan';
import encryptedStorageService from 'services/encrypted-storage.service';

const backendError = (status: number, data: Record<string, unknown>) =>
  new AxiosResponseError('Request failed', '', { status, data, headers: {} } as never);

vi.mock(import('services/error.service'));
vi.mock(import('services/local-storage.service'));
vi.mock(import('services/encrypted-storage.service'));
vi.mock(import('services/navigation.service'));
vi.mock(import('app/crypto/services/keys.service'));
vi.mock(import('app/store/slices/user'));
vi.mock(import('app/store/slices/plan'));
vi.mock(import('app/store/slices/referrals'));

describe('guestSignupOnSubmit', () => {
  const mockDispatch = vi.fn();
  const mockSetIsLoading = vi.fn();
  const mockSetSignupError = vi.fn();
  const mockSetShowError = vi.fn();
  const mockSetPendingSetupEmail = vi.fn();
  const mockDoRegisterPreCreatedUser = vi.fn();
  const mockEvent = { preventDefault: vi.fn() } as unknown as React.BaseSyntheticEvent;

  const mockFormData: IFormValues = {
    name: '',
    lastname: '',
    email: 'test@example.com',
    password: 'password123',
    lastPassword: '',
    currentPassword: '',
    twoFactorCode: '',
    confirmPassword: '',
    acceptTerms: false,
    backupKey: '',
    createFolder: '',
    teamMembers: 0,
    token: 'recaptcha-token',
    userRole: '',
    companyName: '',
    companyVatId: '',
  };

  const mockRegistrationResponse = {
    xUser: {
      uuid: 'user-uuid',
      email: 'test@example.com',
    },
    xToken: 'access-token',
    xNewToken: 'refresh-token',
    mnemonic: 'test mnemonic',
  };

  const mockParsedKeys = {
    publicKey: 'public-key',
    privateKey: 'private-key',
    publicKyberKey: 'public-kyber-key',
    privateKyberKey: 'private-kyber-key',
  };

  beforeEach(() => {
    mockDispatch.mockResolvedValue(undefined);
    vi.mocked(parseAndDecryptUserKeys).mockReturnValue(mockParsedKeys);
    vi.mocked(userThunks.initializeUserThunk).mockReturnValue({} as any);
    vi.mocked(planThunks.initializeThunk).mockReturnValue({} as any);
  });

  it('should successfully register user and navigate to redirect page', async () => {
    const setUserThunkSpy = vi.spyOn(userThunks, 'setUserThunk');
    mockDoRegisterPreCreatedUser.mockResolvedValue(mockRegistrationResponse);

    await guestSignupOnSubmit({
      formData: mockFormData,
      event: mockEvent,
      invitationId: 'invite-123',
      doRegisterPreCreatedUser: mockDoRegisterPreCreatedUser,
      dispatch: mockDispatch,
      setIsLoading: mockSetIsLoading,
      setSignupError: mockSetSignupError,
      setShowError: mockSetShowError,
      setPendingSetupEmail: mockSetPendingSetupEmail,
      redirectTo: AppView.Drive,
    });

    expect(mockEvent.preventDefault).toHaveBeenCalled();
    expect(mockSetIsLoading).toHaveBeenCalledWith(true);
    expect(mockDoRegisterPreCreatedUser).toHaveBeenCalledWith(
      'test@example.com',
      'password123',
      'invite-123',
      'recaptcha-token',
      undefined,
    );
    expect(localStorageService.clear).toHaveBeenCalled();
    expect(encryptedStorageService.setToken).toHaveBeenCalledWith('refresh-token');
    expect(parseAndDecryptUserKeys).toHaveBeenCalledWith(mockRegistrationResponse.xUser, 'password123');
    expect(setUserThunkSpy).toHaveBeenCalledWith(expect.objectContaining({ uuid: 'user-uuid' }));
    expect(mockDispatch).toHaveBeenCalledWith(userThunks.initializeUserThunk());
    expect(mockDispatch).toHaveBeenCalledWith(planThunks.initializeThunk());
    expect(navigationService.push).toHaveBeenCalledWith(AppView.Drive);
    expect(mockSetShowError).toHaveBeenCalledWith(true);
  });

  it('When the invitation link has an email token, then it is sent on register', async () => {
    mockDoRegisterPreCreatedUser.mockResolvedValue(mockRegistrationResponse);

    await guestSignupOnSubmit({
      formData: mockFormData,
      invitationId: 'invite-123',
      invitationEmailToken: 'invitation-email-token',
      doRegisterPreCreatedUser: mockDoRegisterPreCreatedUser,
      dispatch: mockDispatch,
      setIsLoading: mockSetIsLoading,
      setSignupError: mockSetSignupError,
      setShowError: mockSetShowError,
      setPendingSetupEmail: mockSetPendingSetupEmail,
      redirectTo: AppView.Shared,
    });

    expect(mockDoRegisterPreCreatedUser).toHaveBeenCalledWith(
      'test@example.com',
      'password123',
      'invite-123',
      'recaptcha-token',
      'invitation-email-token',
    );
  });

  it('should handle registration failure and set error', async () => {
    const mockError = new Error('Registration failed');
    mockDoRegisterPreCreatedUser.mockRejectedValue(mockError);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(errorService.castError).mockReturnValue({ message: 'Registration failed' } as any);

    await guestSignupOnSubmit({
      formData: mockFormData,
      invitationId: 'invite-123',
      doRegisterPreCreatedUser: mockDoRegisterPreCreatedUser,
      dispatch: mockDispatch,
      setIsLoading: mockSetIsLoading,
      setSignupError: mockSetSignupError,
      setShowError: mockSetShowError,
      setPendingSetupEmail: mockSetPendingSetupEmail,
      redirectTo: AppView.Drive,
    });

    expect(mockSetIsLoading).toHaveBeenCalledWith(true);
    expect(mockSetIsLoading).toHaveBeenCalledWith(false);
    expect(errorService.reportError).toHaveBeenCalledWith(mockError);
    expect(errorService.castError).toHaveBeenCalledWith(mockError);
    expect(mockSetSignupError).toHaveBeenCalledWith('Registration failed');
    expect(mockSetPendingSetupEmail).toHaveBeenCalledWith(null);
    expect(mockSetShowError).toHaveBeenCalledWith(true);
    expect(navigationService.push).not.toHaveBeenCalled();
  });

  it('when the invited email already has a paid account waiting to be set up, then the pending setup is reported for that email instead of a generic error', async () => {
    mockDoRegisterPreCreatedUser.mockRejectedValue(
      backendError(403, { message: 'Account setup pending', code: 'AccountSetupPending' }),
    );

    await guestSignupOnSubmit({
      formData: mockFormData,
      invitationId: 'invite-123',
      doRegisterPreCreatedUser: mockDoRegisterPreCreatedUser,
      dispatch: mockDispatch,
      setIsLoading: mockSetIsLoading,
      setSignupError: mockSetSignupError,
      setShowError: mockSetShowError,
      setPendingSetupEmail: mockSetPendingSetupEmail,
      redirectTo: AppView.Drive,
    });

    expect(mockSetPendingSetupEmail).toHaveBeenCalledWith('test@example.com');
    expect(mockSetSignupError).toHaveBeenCalledWith(undefined);
    expect(errorService.reportError).not.toHaveBeenCalled();
    expect(mockSetShowError).toHaveBeenCalledWith(true);
    expect(navigationService.push).not.toHaveBeenCalled();
  });

  it('should handle missing token by passing empty string', async () => {
    mockDoRegisterPreCreatedUser.mockResolvedValue(mockRegistrationResponse);

    const formDataWithoutToken: IFormValues = {
      ...mockFormData,
      token: '',
    };

    await guestSignupOnSubmit({
      formData: formDataWithoutToken,
      invitationId: 'invite-123',
      doRegisterPreCreatedUser: mockDoRegisterPreCreatedUser,
      dispatch: mockDispatch,
      setIsLoading: mockSetIsLoading,
      setSignupError: mockSetSignupError,
      setShowError: mockSetShowError,
      setPendingSetupEmail: mockSetPendingSetupEmail,
      redirectTo: AppView.Drive,
    });

    expect(mockDoRegisterPreCreatedUser).toHaveBeenCalledWith(
      'test@example.com',
      'password123',
      'invite-123',
      '',
      undefined,
    );
  });
});
