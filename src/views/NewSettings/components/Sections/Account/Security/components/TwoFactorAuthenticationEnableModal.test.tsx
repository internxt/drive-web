import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosResponseError } from '@internxt/sdk/dist/shared/types/errors';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import authService, * as authServiceModule from 'services/auth.service';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import TwoFactorAuthenticationEnableModal from './TwoFactorAuthenticationEnableModal';

const translate = (key: string) => key;

vi.mock('app/i18n/provider/TranslationProvider', () => ({
  useTranslationContext: () => ({ translate }),
}));

vi.mock('services/auth.service', () => ({
  default: { store2FA: vi.fn() },
  generateNew2FA: vi.fn(),
}));

const INCORRECT_CODE = 'views.account.tabs.security.2FA.modal.errors.incorrect';
const ENABLE_BUTTON = 'views.account.tabs.security.2FA.modal.button';
const BACKUP_KEY = 'BACKUPKEY';
const PASSWORD = 'user-password';
const CODE = '123456';

const serverError = (message: string, status: number) =>
  new AxiosResponseError(message, 'PUT /auth/tfa', {
    status,
    data: { message },
    headers: { 'x-request-id': 'request-id' },
  } as unknown as ConstructorParameters<typeof AxiosResponseError>[2]);

const renderModal = () => {
  const onClose = vi.fn();
  const onEnabled = vi.fn();
  const modal = (isOpen: boolean) => (
    <TwoFactorAuthenticationEnableModal isOpen={isOpen} onClose={onClose} onEnabled={onEnabled} password={PASSWORD} />
  );
  const { rerender } = render(modal(true));

  return { onClose, onEnabled, closeModal: () => rerender(modal(false)) };
};

const submitCode = async () => {
  const next = () => fireEvent.click(screen.getByRole('button', { name: 'actions.next' }));
  next();
  await screen.findByText(BACKUP_KEY);
  next();
  next();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: CODE } });
  fireEvent.click(screen.getByRole('button', { name: ENABLE_BUTTON }));
};

describe('Enabling two-factor authentication', () => {
  let showNotification: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    showNotification = vi.spyOn(notificationsService, 'show').mockReturnValue('toast-id');
    vi.mocked(authServiceModule.generateNew2FA).mockResolvedValue({
      qr: 'data:image/png;base64,',
      backupKey: BACKUP_KEY,
    });
  });

  test('When the QR code cannot be generated, then an error is shown and the modal closes', async () => {
    vi.mocked(authServiceModule.generateNew2FA).mockRejectedValue(serverError('QR failed', 500));

    const { onClose } = renderModal();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(showNotification).toHaveBeenCalledWith({
      text: 'QR failed',
      type: ToastType.Error,
      requestId: 'request-id',
    });
  });

  test('When the QR code fails after the modal was closed, then nothing is shown', async () => {
    let failRequest: (err: Error) => void = () => undefined;
    const request = new Promise<never>((_, reject) => {
      failRequest = reject;
    });
    vi.mocked(authServiceModule.generateNew2FA).mockReturnValue(request);
    const { onClose, closeModal } = renderModal();

    closeModal();
    failRequest(serverError('QR failed', 500));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(showNotification).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('When the code is correct, then two-factor authentication is enabled and the modal closes', async () => {
    vi.mocked(authService.store2FA).mockResolvedValue(undefined);
    const { onClose, onEnabled } = renderModal();

    await submitCode();

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(authService.store2FA).toHaveBeenCalledWith(BACKUP_KEY, CODE, PASSWORD);
    expect(onEnabled).toHaveBeenCalledTimes(1);
  });

  test('When the server rejects the code, then the code is marked as incorrect', async () => {
    vi.mocked(authService.store2FA).mockRejectedValue(serverError('Invalid 2FA code', 400));
    const { onClose, onEnabled } = renderModal();

    await submitCode();

    expect(await screen.findByText(INCORRECT_CODE)).toBeInTheDocument();
    expect(showNotification).not.toHaveBeenCalled();
    expect(onEnabled).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test.each([
    ['the password is rejected', serverError('Invalid password', 400), 'Invalid password', 'request-id'],
    ['the connection fails', new Error('Network Error'), 'Network Error', undefined],
  ])(
    'When %s, then the error is shown, the code is not marked as incorrect and the user can retry',
    async (_, error, text, requestId) => {
      vi.mocked(authService.store2FA).mockRejectedValue(error);
      const { onClose } = renderModal();

      await submitCode();

      await waitFor(() => expect(showNotification).toHaveBeenCalledWith({ text, type: ToastType.Error, requestId }));
      expect(screen.queryByText(INCORRECT_CODE)).not.toBeInTheDocument();
      expect(screen.getByRole('textbox')).toHaveValue(CODE);
      await waitFor(() => expect(screen.getByRole('button', { name: ENABLE_BUTTON })).toBeEnabled());
      expect(onClose).not.toHaveBeenCalled();
    },
  );
});
