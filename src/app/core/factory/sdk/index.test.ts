import { describe, it, expect, vi, beforeEach, test } from 'vitest';
import { SdkFactory } from './index';
import { LocalStorageService } from 'services/local-storage.service';
import { userThunks } from '../../../store/slices/user';
import { LocalStorageItem } from '../../types';
import { Payments, Photos, Share, Storage, Users } from '@internxt/sdk/dist/drive';
import { Checkout } from '@internxt/sdk/dist/payments';
import packageJson from '../../../../../package.json';
import { Auth } from '@internxt/sdk/dist/auth';
import { Location } from '@internxt/sdk';
import { HttpClient } from '@internxt/sdk/dist/shared/http/client';
import { USER_NOTIFICATION_MAX_RETRIES } from './retryStrategies';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import dateService from 'services/date.service';
import envService from 'services/env.service';
import { EncryptedStorageService } from 'services/encrypted-storage.service';
import { WorkspaceCredentialsDetails } from '@internxt/sdk/dist/workspaces';

const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

const MOCKED_NEW_API = 'https://api.internxt.com';
const MOCKED_PAYMENTS = 'https://payments.internxt.com';
const MOCKED_LOCATION = 'https://location.internxt.com';

vi.mock('@internxt/sdk/dist/drive', () => ({
  Users: {
    client: vi.fn(),
  },
  Share: {
    client: vi.fn(),
  },
  Storage: {
    client: vi.fn(),
  },
  Photos: {
    client: vi.fn(),
  },
  Payments: {
    client: vi.fn(),
  },
}));

vi.mock('app/notifications/services/notifications.service', () => ({
  default: {
    show: vi.fn(),
  },
  ToastType: {
    Warning: 'WARNING',
  },
}));

vi.mock('@internxt/sdk/dist/auth', () => ({
  Auth: {
    client: vi.fn(),
  },
}));

vi.mock('@internxt/sdk/dist/payments', () => ({
  Checkout: {
    client: vi.fn(),
  },
}));

vi.mock('@internxt/sdk', () => ({
  Location: {
    client: vi.fn(),
  },
}));

vi.mock('i18next', () => ({
  t: vi.fn((key: string) => key),
}));

vi.mock('services/date.service', () => ({
  default: {
    hasElapsed: vi.fn(() => true),
  },
}));

vi.mock('services/env.service', () => ({
  default: {
    isPreview: vi.fn(() => false),
    getVariable: vi.fn((key: string) => {
      if (key === 'newApi') return MOCKED_NEW_API;
      if (key === 'payments') return MOCKED_PAYMENTS;
      if (key === 'location') return MOCKED_LOCATION;
      if (key === 'sendCookiesOnAuthRequests') return 'true';
      return '';
    }),
  },
}));

vi.mock('../../../store/slices/user', () => ({
  userThunks: {
    logoutThunk: vi.fn(),
  },
}));

describe('SdkFactory', () => {
  let mockDispatch: any;
  let mockLocalStorage: LocalStorageService;
  let mockEncryptedStorage: EncryptedStorageService;

  const getNotifyCallback = () => {
    const callArgs = vi.mocked(HttpClient.enableGlobalRetry).mock.calls[0];
    const retryOptions = callArgs[0] as { onRetry: (attempt: number, delay: number) => void };
    return retryOptions.onRetry;
  };

  beforeEach(() => {
    vi.spyOn(HttpClient, 'enableGlobalRetry').mockImplementation(vi.fn());
    mockDispatch = vi.fn();
    mockLocalStorage = {
      get: vi.fn(),
    } as any;

    mockEncryptedStorage = {
      getToken: vi.fn(),
      getWorkspaceCredentials: vi.fn(),
    } as any;

    SdkFactory.initialize(mockDispatch, mockLocalStorage, mockEncryptedStorage);
  });

  describe('initialize', () => {
    it('When initialized, then the global retry is enabled with user notification strategy', () => {
      expect(HttpClient.enableGlobalRetry).toHaveBeenCalledTimes(1);
      expect(HttpClient.enableGlobalRetry).toHaveBeenCalledWith(
        expect.objectContaining({ maxRetries: USER_NOTIFICATION_MAX_RETRIES, onRetry: expect.any(Function) }),
      );
    });

    it('When SDK clients are created without calling initialize, then enableGlobalRetry is not called again', () => {
      vi.mocked(HttpClient.enableGlobalRetry).mockClear();
      vi.spyOn(mockLocalStorage, 'get').mockImplementation((key: string) => {
        if (key === 'xNewToken') return 'test-token';
        return null;
      });

      const instance = SdkFactory.getNewApiInstance();
      instance.createNewStorageClient();
      instance.createShareClient();

      expect(HttpClient.enableGlobalRetry).not.toHaveBeenCalled();
    });
  });

  describe('getNewApiSecurity', () => {
    it('should return ApiSecurity with token and default unauthorized callback', () => {
      const mockToken = 'test-token';
      vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

      const instance = SdkFactory.getNewApiInstance();
      const apiSecurity = (instance as any).getNewApiSecurity();

      expect(apiSecurity.token).toBe(mockToken);
      expect(apiSecurity.workspaceToken).toBeUndefined();
      expect(apiSecurity.unauthorizedCallback).toBeDefined();
    });

    it('should use custom unauthorized callback when provided', () => {
      const mockToken = 'test-token';
      const customCallback = vi.fn();

      vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

      const instance = SdkFactory.getNewApiInstance();
      const apiSecurity = (instance as any).getNewApiSecurity(customCallback);

      expect(apiSecurity.unauthorizedCallback).toBe(customCallback);
    });

    it('should include workspace token when workspace credentials exist', () => {
      const mockToken = 'test-token';
      const mockWorkspaceToken = 'workspace-token';
      const mockWorkspaceId = 'workspace-123';
      const mockCredentials = {
        tokenHeader: mockWorkspaceToken,
      };

      vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);
      vi.spyOn(mockLocalStorage, 'get').mockImplementation((key) => {
        if (key === LocalStorageItem.B2BworkspaceId) return mockWorkspaceId;
        return null;
      });
      vi.spyOn(mockEncryptedStorage, 'getWorkspaceCredentials').mockReturnValue(
        mockCredentials as WorkspaceCredentialsDetails,
      );

      const instance = SdkFactory.getNewApiInstance();
      const apiSecurity = (instance as any).getNewApiSecurity();

      expect(apiSecurity.token).toBe(mockToken);
      expect(apiSecurity.workspaceToken).toBe(mockWorkspaceToken);
    });

    it('should call default unauthorized callback and dispatch logout', async () => {
      const mockToken = 'test-token';

      vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

      const instance = SdkFactory.getNewApiInstance();
      const apiSecurity = (instance as any).getNewApiSecurity();

      await apiSecurity.unauthorizedCallback();

      expect(mockDispatch).toHaveBeenCalledWith(userThunks.logoutThunk());
    });

    it('should return token for Business workspace', () => {
      const mockToken = 'team-token';

      vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

      const instance = SdkFactory.getNewApiInstance();
      const apiSecurity = (instance as any).getNewApiSecurity();

      expect(apiSecurity.token).toBe(mockToken);
    });

    it('should return empty string when no token exists', () => {
      vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(undefined);

      const instance = SdkFactory.getNewApiInstance();
      const apiSecurity = (instance as any).getNewApiSecurity();

      expect(apiSecurity.token).toBe('');
    });

    it('should handle workspace token when workspace credentials is null', () => {
      const mockToken = 'test-token';
      const mockWorkspaceId = 'workspace-123';

      vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);
      vi.spyOn(mockLocalStorage, 'get').mockImplementation((key: string) => {
        if (key === LocalStorageItem.B2BworkspaceId) return mockWorkspaceId;
        return null;
      });
      vi.spyOn(mockEncryptedStorage, 'getWorkspaceCredentials').mockReturnValue(null);

      const instance = SdkFactory.getNewApiInstance();
      const apiSecurity = (instance as any).getNewApiSecurity();

      expect(apiSecurity.token).toBe(mockToken);
      expect(apiSecurity.workspaceToken).toBeUndefined();
    });

    describe('Creating the user client', () => {
      test('When the user creates the client without captcha, then the app details are the defined by default', () => {
        const mockToken = 'test-token';

        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

        const instance = SdkFactory.getNewApiInstance();
        instance.createUsersClient();

        expect(Users.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: packageJson.name,
            clientVersion: packageJson.version,
          },
          expect.any(Object),
        );
      });

      test('When the user creates the client with captcha, then the app details include the captcha header', () => {
        const mockToken = 'test-token';
        const captchaToken = 'captcha-token-123';

        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

        const instance = SdkFactory.getNewApiInstance();
        instance.createUsersClient(captchaToken);

        expect(Users.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: packageJson.name,
            clientVersion: packageJson.version,
            customHeaders: {
              'x-internxt-captcha': captchaToken,
            },
          },
          expect.any(Object),
        );
      });
    });

    describe('Creating the share client', () => {
      test('When the Share creates the client without captcha, then the app details are the defined by default', () => {
        const mockToken = 'test-token';

        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

        const instance = SdkFactory.getNewApiInstance();
        instance.createShareClient();

        expect(Share.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: packageJson.name,
            clientVersion: packageJson.version,
          },
          expect.any(Object),
        );
      });

      test('When the Share creates the client with captcha, then the app details include the captcha header', () => {
        const mockToken = 'test-token';
        const captchaToken = 'captcha-token-123';

        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

        const instance = SdkFactory.getNewApiInstance();
        instance.createShareClient(captchaToken);

        expect(Share.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: packageJson.name,
            clientVersion: packageJson.version,
            customHeaders: {
              'x-internxt-captcha': captchaToken,
            },
          },
          expect.any(Object),
        );
      });
    });

    describe('Creating the auth client', () => {
      test('When the Auth creates the client without captcha, then the app details are the defined by default', () => {
        const mockToken = 'test-token';

        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

        const instance = SdkFactory.getNewApiInstance();
        instance.createAuthClient();

        expect(Auth.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: packageJson.name,
            clientVersion: packageJson.version,
          },
          expect.any(Object),
          { withCredentials: true },
        );
      });

      test('When the Auth creates the client with captcha, then the app details include the captcha header', () => {
        const mockToken = 'test-token';
        const captchaToken = 'captcha-token-123';

        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

        const instance = SdkFactory.getNewApiInstance();
        instance.createAuthClient({ captchaToken });

        expect(Auth.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: packageJson.name,
            clientVersion: packageJson.version,
            customHeaders: {
              'x-internxt-captcha': captchaToken,
            },
          },
          expect.any(Object),
          { withCredentials: true },
        );
      });

      test('When the Auth creates the client with a turnstile token, then the app details include the turnstile header', () => {
        const turnstileToken = DUMMY_TOKEN;

        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue('test-token');

        const instance = SdkFactory.getNewApiInstance();
        instance.createAuthClient({ turnstileToken });

        expect(Auth.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: packageJson.name,
            clientVersion: packageJson.version,
            customHeaders: {
              'x-internxt-turnstile': turnstileToken,
            },
          },
          expect.any(Object),
          { withCredentials: true },
        );
      });

      test('When the Auth creates the client with both tokens, then both headers are included', () => {
        const captchaToken = 'captcha-token-123';
        const turnstileToken = DUMMY_TOKEN;

        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue('test-token');

        const instance = SdkFactory.getNewApiInstance();
        instance.createAuthClient({ captchaToken, turnstileToken });

        expect(Auth.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: packageJson.name,
            clientVersion: packageJson.version,
            customHeaders: {
              'x-internxt-captcha': captchaToken,
              'x-internxt-turnstile': turnstileToken,
            },
          },
          expect.any(Object),
          { withCredentials: true },
        );
      });

      test('When the desktop Auth client is created with a turnstile token, then the app details include the turnstile header', () => {
        const turnstileToken = DUMMY_TOKEN;

        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue('test-token');

        const instance = SdkFactory.getNewApiInstance();
        instance.createDesktopAuthClient({ turnstileToken });

        expect(Auth.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: 'drive-desktop',
            clientVersion: packageJson.version,
            customHeaders: {
              'x-internxt-turnstile': turnstileToken,
            },
          },
          expect.any(Object),
          { withCredentials: true },
        );
      });

      test('When the desktop Auth client is created without a turnstile token, then it has no custom headers', () => {
        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue('test-token');

        const instance = SdkFactory.getNewApiInstance();
        instance.createDesktopAuthClient();

        expect(Auth.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: 'drive-desktop',
            clientVersion: packageJson.version,
            customHeaders: undefined,
          },
          expect.any(Object),
          { withCredentials: true },
        );
      });
      test('When sending cookies on auth requests is disabled, then the auth clients are created without credentials', () => {
        const getVariable = vi.mocked(envService.getVariable);
        const defaultImpl = getVariable.getMockImplementation();
        getVariable.mockImplementation((key) =>
          key === 'sendCookiesOnAuthRequests' ? 'false' : (defaultImpl?.(key) ?? ''),
        );

        const instance = SdkFactory.getNewApiInstance();
        instance.createAuthClient();
        instance.createDesktopAuthClient();

        expect(Auth.client).toHaveBeenNthCalledWith(1, MOCKED_NEW_API, expect.any(Object), expect.any(Object), {
          withCredentials: false,
        });
        expect(Auth.client).toHaveBeenNthCalledWith(2, MOCKED_NEW_API, expect.any(Object), expect.any(Object), {
          withCredentials: false,
        });

        getVariable.mockImplementation(defaultImpl!);
      });
    });

    describe('Creating the storage client with a given workspace token', () => {
      const selectAnotherWorkspace = () => {
        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue('test-token');
        vi.spyOn(mockLocalStorage, 'get').mockImplementation((key) =>
          key === LocalStorageItem.B2BworkspaceId ? 'workspace-b' : null,
        );
        vi.spyOn(mockEncryptedStorage, 'getWorkspaceCredentials').mockReturnValue({
          tokenHeader: 'workspace-b-token',
        } as WorkspaceCredentialsDetails);
      };

      test.each<[string, string | undefined]>([
        ['of another workspace', 'other'],
        ['of no workspace', undefined],
      ])('When a workspace is selected and the token %s is given, then the given one is used', (_, workspaceToken) => {
        selectAnotherWorkspace();

        SdkFactory.getNewApiInstance().createNewStorageClient({ workspaceToken });

        const apiSecurity = vi.mocked(Storage.client).mock.lastCall?.[2];
        expect(apiSecurity?.token).toBe('test-token');
        expect(apiSecurity?.workspaceToken).toBe(workspaceToken);
      });
    });

    describe('Creating the photos client', () => {
      test('When the Photos client is created, then it uses the new API URL and the default app details', () => {
        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue('test-token');

        const instance = SdkFactory.getNewApiInstance();
        instance.createPhotosClient();

        expect(Photos.client).toHaveBeenCalledWith(
          MOCKED_NEW_API,
          {
            clientName: packageJson.name,
            clientVersion: packageJson.version,
          },
          expect.objectContaining({ token: 'test-token' }),
        );
      });
    });

    describe('Creating the payments clients', () => {
      const defaultAppDetails = { clientName: packageJson.name, clientVersion: packageJson.version };

      test('When the deployment is a preview, then every payments client asks for what is not released yet', async () => {
        vi.mocked(envService.isPreview).mockReturnValue(true);
        const previewAppDetails = { ...defaultAppDetails, customHeaders: { 'internxt-preview': 'true' } };
        const instance = SdkFactory.getNewApiInstance();

        await instance.createPaymentsClient();
        await instance.createCheckoutClient();
        instance.createCheckoutClientWithoutSession();

        expect(Payments.client).toHaveBeenCalledWith(MOCKED_PAYMENTS, previewAppDetails, expect.anything());
        expect(Checkout.client).toHaveBeenNthCalledWith(1, MOCKED_PAYMENTS, previewAppDetails, expect.anything());
        expect(Checkout.client).toHaveBeenNthCalledWith(2, MOCKED_PAYMENTS, previewAppDetails, { token: '' });
      });

      test('When the deployment is not a preview, then the payments clients use the default app details', async () => {
        vi.mocked(envService.isPreview).mockReturnValue(false);
        const instance = SdkFactory.getNewApiInstance();

        await instance.createCheckoutClient();

        expect(Checkout.client).toHaveBeenCalledWith(MOCKED_PAYMENTS, defaultAppDetails, expect.anything());
      });
    });

    describe('Creating the location client', () => {
      test('When the Location client is created, then it uses the location API URL and default app details', () => {
        const mockToken = 'test-token';

        vi.spyOn(mockEncryptedStorage, 'getToken').mockReturnValue(mockToken);

        const instance = SdkFactory.getNewApiInstance();
        instance.createLocationClient();

        expect(Location.client).toHaveBeenCalledWith(MOCKED_LOCATION);
      });
    });

    describe('notifyUserWithCooldown', () => {
      it('When notifyUserWithCooldown is called for the first time, then it shows a toast notification', () => {
        const onRetry = getNotifyCallback();

        onRetry(1, 1000);

        expect(notificationsService.show).toHaveBeenCalledWith({
          text: 'sdk.rateLimitToast',
          type: ToastType.Warning,
          duration: 60000,
        });
      });

      it('When notifyUserWithCooldown is called again within cooldown, then it does not show a second toast', () => {
        const onRetry = getNotifyCallback();

        onRetry(1, 1000);
        expect(notificationsService.show).toHaveBeenCalledTimes(1);

        vi.mocked(dateService.hasElapsed).mockReturnValueOnce(false);
        onRetry(2, 2000);
        expect(notificationsService.show).toHaveBeenCalledTimes(1);
      });

      it('When notifyUserWithCooldown is called after cooldown has elapsed, then it shows the toast again', () => {
        const onRetry = getNotifyCallback();

        onRetry(1, 1000);
        expect(notificationsService.show).toHaveBeenCalledTimes(1);

        vi.mocked(dateService.hasElapsed).mockReturnValueOnce(true);
        onRetry(2, 2000);
        expect(notificationsService.show).toHaveBeenCalledTimes(2);
      });
    });
  });
});
