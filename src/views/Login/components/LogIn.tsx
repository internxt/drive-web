import { auth, TokenStatus } from '@internxt/lib';
import QueryString from 'qs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { SubmitHandler, useForm, useWatch } from 'react-hook-form';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';

import { RootState } from 'app/store';
import { useAppDispatch } from 'app/store/hooks';
import { userThunks } from 'app/store/slices/user';
import authService, { authenticateUser, getSecurityDetails } from 'services/auth.service';
import { twoFactorRegexPattern } from 'services/validation.service';

import { UserSettings } from '@internxt/sdk/dist/shared/types/userSettings';
import { Button } from '@internxt/ui';
import { WarningCircle } from '@phosphor-icons/react';
import { AppView, IFormValues } from 'app/core/types';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import shareService from 'app/share/services/share.service';
import PasswordInput from 'components/PasswordInput';
import TextInput from 'components/TextInput';
import { envService, errorService, navigationService, vpnAuthService, workspacesService } from 'services';
import { AuthMethodTypes } from 'views/Checkout/types';
import { useOAuthFlow } from 'views/Login/hooks/useOAuthFlow';
import useLoginRedirections from '../hooks/useLoginRedirections';
import TurnstileWidget, { TurnstileWidgetHandle } from 'components/TurnstileWidget';
import encryptedStorageService from 'services/encrypted-storage.service';
import { isAccountSetupPending } from 'services/account-setup.service';
import { AccountSetupPendingNotice } from './AccountSetupPendingNotice';

const showNotification = ({ text, isError }: { text: string; isError: boolean }) => {
  notificationsService.show({
    text,
    type: isError ? ToastType.Error : ToastType.Success,
  });
};

const hasActiveSession = () => {
  const token = encryptedStorageService.getToken();
  if (!token) {
    return false;
  }

  const tokenStatus = auth.validateTokenAndCheckExpiration(token);
  return tokenStatus !== TokenStatus.INVALID && tokenStatus !== TokenStatus.EXPIRED;
};

export default function LogIn(): JSX.Element {
  const { translate } = useTranslationContext();
  const dispatch = useAppDispatch();
  const urlParams = new URLSearchParams(globalThis.location.search);

  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [showTwoFactor, setShowTwoFactor] = useState(false);
  const [loginError, setLoginError] = useState<string[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [pendingSetupEmail, setPendingSetupEmail] = useState<string | null>(null);

  const user = useSelector((state: RootState) => state.user.user);
  const mnemonic = user?.mnemonic;

  const {
    isUniversalLinkMode,
    isSharingInvitation,
    redirectWithCredentials,
    handleShareInvitation,
    handleWorkspaceInvitation,
    isAuthOrigin,
  } = useLoginRedirections({
    navigateTo(viewId, queryMap) {
      navigationService.push(viewId, queryMap);
    },
    processInvitation: shareService.processInvitation,
    processWorkspaceInvitation: workspacesService.processInvitation,
    showNotification,
  });

  const { isOAuthFlow, handleOAuthSuccess } = useOAuthFlow({
    authOrigin: isAuthOrigin,
  });

  const turnstileRef = useRef<TurnstileWidgetHandle>(null);

  const answerInvitation = async (): Promise<{ isSessionExpired: boolean }> => {
    const shareInvitation = await handleShareInvitation();
    const workspaceInvitation = await handleWorkspaceInvitation(dispatch);
    return { isSessionExpired: shareInvitation.isSessionExpired || workspaceInvitation.isSessionExpired };
  };

  useEffect(() => {
    if (autoSubmit.enabled && autoSubmit.credentials) {
      onSubmit(getValues());
    }
  }, []);

  useEffect(() => {
    if (user && mnemonic && !isOAuthFlow && hasActiveSession()) {
      (async () => {
        await dispatch(userThunks.setUserThunk(user));
        const { isSessionExpired } = await answerInvitation();
        if (isSessionExpired) {
          return;
        }

        redirectWithCredentials(
          user,
          mnemonic,
          isUniversalLinkMode || isSharingInvitation
            ? { universalLinkMode: isUniversalLinkMode, isSharingInvitation }
            : undefined,
        );
      })();
    }
  }, []);

  const autoSubmit = useMemo(
    () => authService.extractOneUseCredentialsForAutoSubmit(new URLSearchParams(globalThis.location.search)),
    [],
  );

  const {
    register,
    formState: { errors, isValid },
    handleSubmit,
    control,
    getValues,
  } = useForm<IFormValues>({
    mode: 'onChange',
    defaultValues: autoSubmit.enabled
      ? {
          email: autoSubmit.credentials?.email,
          password: autoSubmit.credentials?.password,
        }
      : undefined,
  });

  const twoFactorCode = useWatch({
    control,
    name: 'twoFactorCode',
    defaultValue: '',
  });

  const email = useWatch({
    control,
    name: 'email',
    defaultValue: '',
  });

  useEffect(() => {
    setShowTwoFactor(false);
    setPendingSetupEmail(null);
  }, [email]);

  const sendUnblockAccountEmail = async (email: string) => {
    try {
      await authService.requestUnblockAccount(email);
    } catch (error) {
      errorService.reportError(error);
    }
  };

  const handleAuthenticationError = async (err: unknown, email: string): Promise<void> => {
    if (isAccountSetupPending(err)) {
      setLoginError([]);
      setShowErrors(false);
      setPendingSetupEmail(email);
      return;
    }

    setPendingSetupEmail(null);
    const castedError = errorService.castError(err);

    if (castedError.message.includes('not activated') && auth.isValidEmail(email)) {
      const emailEncoded = encodeURIComponent(email);
      navigationService.history.push(`/activate/${emailEncoded}`);
      return;
    }

    setLoginError([castedError.message]);
    setShowErrors(true);

    if (castedError.status === 403 && castedError.code === 'ACCOUNT_BLOCKED') {
      await sendUnblockAccountEmail(email);
      navigationService.history.push({
        pathname: AppView.BlockedAccount,
        search: QueryString.stringify({ email }),
      });
    }
  };

  const handleSuccessfulAuth = async (user: UserSettings, mnemonic: string): Promise<void> => {
    const newToken = encryptedStorageService.getToken();

    if (!newToken) {
      throw new Error('No authentication token available');
    }
    if (isOAuthFlow) {
      const success = handleOAuthSuccess(user, newToken);
      if (!success) {
        setIsLoggingIn(false);
        const errorMessage = translate('auth.login.failedToSendAuthData');
        setLoginError([errorMessage]);
        setShowErrors(true);
      }
      return;
    }

    const redirectUrl = authService.getRedirectUrl(urlParams, newToken);

    if (redirectUrl && !isUniversalLinkMode && !isSharingInvitation) {
      globalThis.location.replace(redirectUrl);
    }

    const isVPNAuth = urlParams.get('vpnAuth');
    if (isVPNAuth && newToken) {
      vpnAuthService.logIn(newToken);
    }

    const { isSessionExpired } = await answerInvitation();
    if (isSessionExpired) {
      return;
    }

    redirectWithCredentials(user, mnemonic, { universalLinkMode: isUniversalLinkMode, isSharingInvitation });
  };

  const onSubmit: SubmitHandler<IFormValues> = async (formData, event) => {
    event?.preventDefault();
    setIsLoggingIn(true);
    const { email, password } = formData;

    try {
      const securityDetails = await getSecurityDetails(email, await turnstileRef.current?.getToken());

      if (!securityDetails.tfaEnabled || showTwoFactor) {
        const loginType: 'desktop' | 'web' = isUniversalLinkMode ? 'desktop' : 'web';
        const authParams = {
          email,
          password,
          authMethod: 'signIn' as AuthMethodTypes,
          twoFactorCode,
          dispatch,
          loginType,
          turnstileToken: await turnstileRef.current?.getToken(),
          knownSecurityDetails: securityDetails,
        };

        const { user, mnemonic } = await authenticateUser(authParams);
        await handleSuccessfulAuth(user, mnemonic);
      } else {
        setShowTwoFactor(true);
        setLoginError([]);
        setShowErrors(false);
      }
    } catch (err: unknown) {
      await handleAuthenticationError(err, email);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const getSignupLink = () => {
    const currentParams = new URLSearchParams(globalThis.location.search);

    return currentParams.toString() ? '/new?' + currentParams.toString() : '/new';
  };

  return (
    <div
      className="bg-white dark:bg-gray-1 dark:border-gray-5 rounded-2xl "
      style={{ boxShadow: '0 32px 40px 0 rgba(0, 0, 0, 0.08)' }}
    >
      <Helmet>
        <link rel="canonical" href={`${envService.getVariable('hostname')}/login`} />
      </Helmet>
      <div className="flex h-fit w-[360px] flex-col items-center justify-center space-y-5 px-8 py-10">
        <h1 data-cy="loginTitle" className="text-3xl font-medium dark:text-white">
          {translate('auth.login.title')}
        </h1>

        <form data-cy="loginWrapper" className="flex w-full flex-col space-y-2" onSubmit={handleSubmit(onSubmit)}>
          <p> {translate('auth.emailFloatingLabel')}</p>
          <TextInput
            placeholder={''}
            inputDataCy="emailInput"
            label="email"
            type="email"
            register={register}
            minLength={{ value: 1, message: 'Email must not be empty' }}
            error={errors.email}
            hasError={showErrors && loginError.length > 0}
          />
          <p> {translate('auth.passwordFloatingLabel')}</p>
          <PasswordInput
            placeholder={''}
            inputDataCy="passwordInput"
            label="password"
            register={register}
            required={true}
            minLength={{ value: 1, message: 'Password must not be empty' }}
            error={errors.password}
            passwordError={showErrors && loginError.length > 0}
          />

          {showTwoFactor && (
            <PasswordInput
              label="twoFactorCode"
              placeholder={translate('auth.login.twoFactorAuthenticationCode')}
              error={errors.twoFactorCode}
              register={register}
              required={true}
              minLength={1}
              pattern={twoFactorRegexPattern}
            />
          )}

          {pendingSetupEmail && <AccountSetupPendingNotice key={pendingSetupEmail} email={pendingSetupEmail} />}

          {loginError && showErrors && (
            <div className="flex flex-row items-start pt-1">
              <div className="flex h-5 flex-row items-center">
                <WarningCircle weight="fill" className="mr-1 h-4 text-red" />
              </div>
              <span className="font-base w-56 text-sm text-red">{loginError}</span>
            </div>
          )}
          <Button
            type="submit"
            loading={isLoggingIn}
            buttonDataCy="loginButton"
            variant="primary"
            className="disabled:!bg-primary disabled:!text-white"
          >
            {isLoggingIn && isValid ? translate('auth.decrypting') : translate('auth.button.loginAction')}
          </Button>
        </form>

        <Link
          onClick={(): void => {
            // analyticsService.trackUserResetPasswordRequest();
          }}
          to="/recovery-link"
          className="w-full cursor-pointer appearance-none text-center font-medium text-primary no-underline hover:text-primary focus:text-primary-dark"
        >
          {translate('auth.login.forgotPwd')}
        </Link>

        <div className="w-full border-b border-gray-10" />

        {/* Desktop: link style */}
        <div className="hidden w-full items-center justify-center space-x-1.5 font-medium sm:flex">
          <span>{translate('auth.login.dontHaveAccount')}</span>
          <Link
            to={getSignupLink()}
            className="cursor-pointer appearance-none text-center text-primary no-underline hover:text-primary focus:text-primary-dark"
          >
            {translate('auth.login.createAccount')}
          </Link>
        </div>

        {/* Mobile: button style */}
        <div className="w-full sm:hidden">
          <p className="w-full text-center">{translate('auth.login.dontHaveAccountMobile')}</p>
          <Link to={getSignupLink()} className="mt-2 block w-full no-underline">
            <Button
              variant="secondary"
              className="w-full !border-highlight/10 !bg-white/15 !text-gray-80 !shadow-sm hover:!bg-white/25 dark:!border-white/10 dark:!text-white"
            >
              {translate('auth.login.createAccount')}
            </Button>
          </Link>
        </div>
        <TurnstileWidget ref={turnstileRef} action="login" />
      </div>
    </div>
  );
}
