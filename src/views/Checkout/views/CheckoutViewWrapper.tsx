import { UserSettings } from '@internxt/sdk/dist/shared/types/userSettings';
import { Elements } from '@stripe/react-stripe-js';
import { Stripe, StripeElements } from '@stripe/stripe-js';
import { BaseSyntheticEvent, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { useCheckout } from 'views/Checkout/hooks/useCheckout';
import { useSignUp } from 'views/Signup/hooks/useSignup';
import envService from 'services/env.service';
import errorService from 'services/error.service';
import localStorageService from 'services/local-storage.service';
import navigationService from 'services/navigation.service';
import { AppError } from '@internxt/sdk';
import { AppView, IFormValues, LocalStorageItem } from 'app/core/types';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import ChangePlanDialog from 'views/NewSettings/components/Sections/Account/Plans/components/ChangePlanDialog';
import longNotificationsService from 'app/notifications/services/longNotification.service';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import { paymentService, checkoutService, currencyService } from 'views/Checkout/services';
import { RootState } from 'app/store';
import { useAppDispatch, useAppSelector } from 'app/store/hooks';
import { planThunks } from 'app/store/slices/plan';
import { useThemeContext } from 'app/theme/ThemeProvider';
import { CheckoutViewManager, UserInfoProps } from '../types/checkout.types';
import CheckoutView from './CheckoutView';
import { useUserPayment } from 'views/Checkout/hooks/useUserPayment';
import { generateCaptchaToken } from 'utils/generateCaptchaToken';
import { gaService, handleImpactDTCCheckout, metaService } from '@internxt/analytics';
import { capturePostbackPartner } from 'app/analytics/partnerPostback.service';
import referralService from 'services/referral.service';
import { useCheckoutQueryParams } from '../hooks/useCheckoutQueryParams';
import { useInitializeCheckout } from '../hooks/useInitializeCheckout';
import { useProducts } from '../hooks/useProducts';
import { useProductBillingTerms } from '../hooks/useProductBillingTerms';
import { useUserLocation } from 'hooks/useUserLocation';
import {
  GCLID_COOKIE_LIFESPAN_DAYS,
  MILLISECONDS_PER_DAY,
  PRODUCT_CATALOG_ENABLED,
  STATUS_CODE_ERROR,
} from '../constants';
import { useBillingDetails } from '../hooks/useBillingDetails';
import { usePromotionalCode } from '../hooks/usePromotionalCode';
import { useAuthCheckout } from '../hooks/useAuthCheckout';
import { usePasswordlessCheckout } from '../hooks/usePasswordlessCheckout';
import { checkoutReducer, initialStateForCheckout } from '../store';
import { CheckoutLoader } from '../components/CheckoutLoader';
import UrgentCheckoutView from 'views/UrgentCheckout/views/UrgentCheckoutView';
import { getUrgentCheckoutVariant } from 'views/UrgentCheckout/constants';
import { useUrgentStripeAppearance } from 'views/UrgentCheckout/hooks/useUrgentStripeAppearance';

interface CustomerDetails {
  email: string;
  companyName: string;
  companyVatId: string;
  country: string;
  postalCode?: string;
}

const CheckoutViewWrapper = () => {
  const { translate } = useTranslationContext();
  const { checkoutTheme } = useThemeContext();
  const isUrgentCheckoutRoute = navigationService.isCurrentPath(AppView.UrgentCheckout);
  const user = useSelector<RootState, UserSettings | undefined>((state) => state.user.user);
  const [state, dispatchReducer] = useReducer(checkoutReducer, initialStateForCheckout);
  const { authMethod, isPaying, isUpdateSubscriptionDialogOpen, isUpdatingSubscription } = state;
  const { setAuthMethod, setIsUserPaying, setIsUpdateSubscriptionDialogOpen, setIsUpdatingSubscription } =
    useCheckout(dispatchReducer);

  const {
    planId: planIdParam,
    productId: productIdParam,
    promotionCode,
    currency,
    paramMobileToken,
    gclid,
    irclickid,
    utmMedium,
    utmSource,
    affiliateClickId,
  } = useCheckoutQueryParams();
  const { location: userLocationData } = useUserLocation();

  const productId = PRODUCT_CATALOG_ENABLED ? productIdParam : null;
  const [selectedTermPriceId, setSelectedTermPriceId] = useState<string>();

  const {
    couponError,
    promoCodeData,
    isInitialPromoCodeResolved,
    onPromoCodeError,
    removeCouponCode,
    fetchPromotionCode,
  } = usePromotionalCode({
    priceId: productId ? (selectedTermPriceId ?? null) : planIdParam,
    promoCodeName: promotionCode,
  });

  const productCurrency = userLocationData
    ? currencyService.getCurrencyForLocation(userLocationData.location, currency ?? undefined)
    : undefined;
  const {
    billingTerms,
    defaultTerm,
    selectedPlan: productSelectedPlan,
    replacesLifetimePlan,
    isProductUnavailable,
  } = useProductBillingTerms({
    productId,
    currency: productCurrency,
    country: userLocationData?.location,
    promoCodeName: promoCodeData?.codeName,
    isPromoCodeResolved: isInitialPromoCodeResolved,
    selectedPriceId: selectedTermPriceId,
    onlyPriceId: planIdParam ?? undefined,
    onCouponPricesError: (error) => onPromoCodeError(error, true),
  });

  useEffect(() => {
    if (!selectedTermPriceId && defaultTerm) setSelectedTermPriceId(defaultTerm.priceId);
  }, [defaultTerm]);

  const {
    selectedPlan: pricePlan,
    isPlanUnavailable,
    fetchSelectedPlan,
  } = useProducts({
    currency: currency ?? 'eur',
    translate,
    planId: productId ? null : planIdParam,
    promotionCode: promoCodeData?.codeName ?? undefined,
    userLocation: userLocationData?.location,
    userAddress: userLocationData?.ip,
    country: userLocationData?.location,
    isPromoCodeResolved: isInitialPromoCodeResolved,
  });
  const selectedPlan = productId ? productSelectedPlan : pricePlan;

  useEffect(() => {
    if (!isProductUnavailable && !isPlanUnavailable) return;

    notificationsService.show({ text: translate('checkout.error.invalidPlan'), type: ToastType.Warning });
    navigationService.push(user ? AppView.Drive : AppView.Signup);
  }, [isProductUnavailable, isPlanUnavailable]);

  const { isCheckoutReady, stripeElementsOptions, stripeSdk } = useInitializeCheckout({
    user,
    price: selectedPlan,
    checkoutTheme: isUrgentCheckoutRoute ? 'dark' : (checkoutTheme ?? 'light'),
    translate,
  });

  const urgentStripeElementsOptions = useUrgentStripeAppearance(
    stripeElementsOptions,
    isUrgentCheckoutRoute ? selectedPlan : undefined,
  );
  const elementsOptions = isUrgentCheckoutRoute ? urgentStripeElementsOptions : stripeElementsOptions;
  const urgentVariant = useMemo(
    () => getUrgentCheckoutVariant(new URLSearchParams(globalThis.location.search).get('variant')),
    [],
  );

  const { onAuthenticateUser, onEmailAlreadyHasAccount, onLogOut, authError } = useAuthCheckout({
    changeAuthMethod: setAuthMethod,
  });

  const {
    isPasswordlessSignUp,
    pendingAccountSetupEmail,
    createCustomerWithoutAccount,
    forgetAccountSetupEmail,
    handlePasswordlessPurchaseError,
  } = usePasswordlessCheckout({
    authMethod,
    onEmailAlreadyHasAccount,
  });

  const dispatch = useAppDispatch();
  const { billingCountry, billingPostalCode, getCustomerName, onPostalCodeChanges } = useBillingDetails({
    userLocation: userLocationData?.location,
  });

  const isAuthenticated = useAppSelector((state) => state.user.isAuthenticated);
  const termNotice = replacesLifetimePlan ? translate('checkout.billingTermSelector.lifetimeReplaced') : undefined;
  const { doRegister } = useSignUp('activate');
  const { handleUserPayment } = useUserPayment();
  const userAuthComponentRef = useRef<HTMLDivElement>(null);

  const userAccountName = user?.name ?? '';
  const lastName = user?.lastname ?? '';
  const fullName = userAccountName + ' ' + lastName;

  const gclidStored = localStorageService.get(LocalStorageItem.GCLID);

  const canChangePlanDialogBeOpened = selectedPlan?.price && isUpdateSubscriptionDialogOpen;

  const userInfo: UserInfoProps = {
    name: fullName,
    avatar: user?.avatar ?? null,
    email: user?.email ?? '',
  };

  const hasTrackedRef = useRef(false);

  useEffect(() => {
    if (gclid) {
      const expiryDate = new Date();
      expiryDate.setTime(expiryDate.getTime() + GCLID_COOKIE_LIFESPAN_DAYS * MILLISECONDS_PER_DAY);
      document.cookie = `gclid=${gclid}; expires=${expiryDate.toUTCString()}; path=/; domain=.internxt.com; Secure`;
      localStorageService.set(LocalStorageItem.GCLID, gclid);
    }
    if (irclickid) {
      handleImpactDTCCheckout({ irclickid, utmMedium });
    }
    capturePostbackPartner(utmSource, affiliateClickId);
    referralService.captureUcc();
  }, []);

  useEffect(() => {
    if (isAuthenticated && user) {
      setAuthMethod('userIsSignedIn');
    }
  }, [isAuthenticated, user]);

  useEffect(() => {
    if (productId || !selectedPlan?.price?.id || !selectedPlan?.price?.currency) {
      return;
    }

    if (!billingCountry) {
      return;
    }

    const debounceTimer = setTimeout(() => {
      fetchSelectedPlan({
        priceId: selectedPlan.price.id,
        currency: selectedPlan.price.currency,
        promotionCode: promotionCode ?? undefined,
        postalCode: billingPostalCode,
        country: billingCountry,
        userAddress: userLocationData?.ip,
      });
    }, 500);

    return () => clearTimeout(debounceTimer);
  }, [billingCountry, billingPostalCode, selectedPlan?.price?.id, selectedPlan?.price?.currency, userLocationData]);

  useEffect(() => {
    if (isCheckoutReady && selectedPlan?.price) {
      gaService.trackBeginCheckout({
        planId: selectedPlan.price.id,
        planPrice: selectedPlan.price.decimalAmount,
        currency: selectedPlan.price.currency ?? 'eur',
        planType: selectedPlan.price.type === 'business' ? 'business' : 'individual',
        interval: selectedPlan.price.interval,
        storage: selectedPlan.price.bytes.toString(),
        promoCodeId: promotionCode ?? undefined,
        couponCodeData: promoCodeData,
        seats: 1,
      });

      metaService.trackCheckoutStart({
        value: selectedPlan.price.decimalAmount,
        currency: selectedPlan.price.currency ?? 'eur',
        content_ids: [selectedPlan.price.id],
      });
    }
  }, [isCheckoutReady]);

  useEffect(() => {
    if (envService.isProduction() && selectedPlan?.price && isAuthenticated && !hasTrackedRef.current) {
      hasTrackedRef.current = true;
      const planPrice = selectedPlan.taxes?.amountWithTax || selectedPlan.price.amount;
      checkoutService.trackIncompleteCheckout(selectedPlan, planPrice);
    }
  }, [selectedPlan, isAuthenticated]);

  const onCheckoutCouponChanges = async (promoCodeName?: string) => {
    if (!selectedPlan?.price?.id) {
      return;
    }

    try {
      if (promoCodeName) {
        await fetchPromotionCode({ priceId: selectedPlan.price.id, promotionCode: promoCodeName });
      }
    } catch (error) {
      onPromoCodeError(error);
    }

    if (productId) return;

    try {
      await fetchSelectedPlan({
        priceId: selectedPlan.price.id,
        userAddress: userLocationData?.ip,
        currency: selectedPlan.price.currency,
        promotionCode: promoCodeName,
        country: billingCountry,
      });
    } catch (error) {
      console.error('Error fetching price with taxes', error);
    }
  };

  const onChangePlanClicked = async () => {
    setIsUpdatingSubscription(true);
    await handleSubscriptionPayment();
    setIsUpdateSubscriptionDialogOpen(false);
    setIsUpdatingSubscription(false);
    navigationService.push(AppView.Drive);
  };

  const showSuccessSubscriptionNotification = useCallback(
    () => notificationsService.show({ text: 'Subscription updated successfully', type: ToastType.Success }),
    [translate],
  );

  const handlePaymentSuccess = () => {
    showSuccessSubscriptionNotification();
    dispatch(planThunks.initializeThunk()).unwrap();
  };

  const handleErrorMessage = (error: AppError, defaultErrorMessage: string) => {
    if (error?.status && error?.status >= STATUS_CODE_ERROR.INTERNAL_SERVER_ERROR) {
      notificationsService.show({
        text: defaultErrorMessage,
        type: ToastType.Error,
        requestId: error?.requestId,
      });
    } else {
      longNotificationsService.show({
        type: ToastType.Error,
        text: error?.message,
        requestId: error?.requestId,
      });
    }
  };

  const handleSubscriptionPayment = async () => {
    if (!selectedPlan?.price?.type) {
      console.error('No selected plan available for subscription payment');
      return;
    }

    try {
      await paymentService.updateSubscriptionWithConfirmation({
        priceId: selectedPlan.price.id,
        userType: selectedPlan.price.type,
        coupon: promotionCode ?? undefined,
        onSuccess: handlePaymentSuccess,
        onError: (error) => handleErrorMessage(error, translate('notificationMessages.errorCancelSubscription')),
      });
    } catch (err) {
      const error = errorService.castError(err);
      handleErrorMessage(error, translate('notificationMessages.errorCancelSubscription'));
    }
  };

  const createCustomerForBuyerWithoutAccount = async (
    { email, companyName, companyVatId, country, postalCode }: CustomerDetails,
    confirmationTokenId: string | undefined,
  ) => {
    if (!confirmationTokenId) {
      throw new Error(translate('checkout.error.missingPaymentDetails'));
    }

    const ucc = referralService.getStoredUcc();
    const customerName = getCustomerName({ companyName, authenticatedUser: undefined, email });

    return createCustomerWithoutAccount({
      email,
      confirmationTokenId,
      customerName: customerName || undefined,
      country,
      postalCode,
      companyVatId,
      captchaToken: await generateCaptchaToken(),
      metadata: ucc ? { cello_ucc: ucc } : undefined,
    });
  };

  const createCustomerForAccount = async (
    { email, companyName, companyVatId, country, postalCode }: CustomerDetails,
    password: string,
    captchaToken: string,
  ) => {
    forgetAccountSetupEmail();

    let authenticatedUser = user;

    if (authMethod !== 'userIsSignedIn') {
      const result = await onAuthenticateUser({
        email,
        password,
        authMethod,
        dispatch,
        authCaptcha: captchaToken,
        doRegister,
        onAuthenticationFail: () => {
          userAuthComponentRef.current?.scrollIntoView();
          setIsUserPaying(false);
        },
      });

      if (result) {
        authenticatedUser = result;
      }
    }

    const customerToken = await generateCaptchaToken();
    const ucc = referralService.getStoredUcc();
    const userUuid = authenticatedUser?.uuid;
    const hasMetadata = ucc || userUuid;
    const metadata = hasMetadata
      ? {
          ...(ucc && { cello_ucc: ucc }),
          ...(userUuid && { new_user_id: userUuid }),
        }
      : undefined;
    const customerName = getCustomerName({ companyName, authenticatedUser, email });

    return checkoutService.createCustomer({
      customerName: customerName || undefined,
      country,
      postalCode,
      companyVatId,
      captchaToken: customerToken,
      metadata,
    });
  };

  const onCheckoutButtonClicked = async (
    formData: IFormValues,
    event: BaseSyntheticEvent<object, any, any> | undefined,
    stripeSDK: Stripe | null,
    elements: StripeElements | null,
  ) => {
    event?.preventDefault();

    const isStripeNotLoaded = !stripeSDK || !elements;

    if (!selectedPlan?.price?.id) {
      console.error('No selected plan available for checkout');
      setIsUserPaying(false);
      return;
    }

    if (isStripeNotLoaded) {
      console.error('Stripe.js has not loaded yet. Please try again later.');
      return;
    }

    setIsUserPaying(true);

    const { email, password, companyName, companyVatId } = formData;

    try {
      if (!billingCountry) {
        throw new Error(translate('checkout.error.countryRequired'));
      }

      const { error: elementsError } = await elements.submit();

      if (elementsError) {
        throw new Error(elementsError.message);
      }

      const { confirmationToken, error: confirmationTokenError } = await stripeSDK.createConfirmationToken({
        elements,
      });

      if (confirmationTokenError) {
        throw new Error(confirmationTokenError.message);
      }

      const confirmationTokenId = confirmationToken.id;
      const paymentPostalCode =
        confirmationToken.payment_method_preview.billing_details.address?.postal_code ?? undefined;

      const captchaToken = await generateCaptchaToken();
      const customerDetails: CustomerDetails = {
        email,
        companyName,
        companyVatId,
        country: billingCountry,
        postalCode: paymentPostalCode,
      };

      const { customerId, token } = isPasswordlessSignUp
        ? await createCustomerForBuyerWithoutAccount(customerDetails, confirmationTokenId)
        : await createCustomerForAccount(customerDetails, password, captchaToken);

      await handleUserPayment({
        confirmPayment: stripeSDK.confirmPayment,
        confirmSetupIntent: stripeSDK.confirmSetup,
        couponCodeData: promoCodeData,
        currency: selectedPlan.price.currency,
        priceId: selectedPlan.price.id,
        customerId,
        confirmationTokenId,
        translate,
        selectedPlan,
        token,
        gclidStored,
        captchaToken,
        isFirstPurchase: isPasswordlessSignUp ? true : undefined,
        isPasswordlessSignUp,
      });
    } catch (err) {
      const statusCode = (err as any).status;
      const castedError = errorService.castError(err);

      if (isPasswordlessSignUp && handlePasswordlessPurchaseError(err, email)) {
        return;
      }

      if (statusCode === STATUS_CODE_ERROR.USER_EXISTS) {
        setIsUpdateSubscriptionDialogOpen(true);
      } else if (statusCode === STATUS_CODE_ERROR.COUPON_NOT_VALID) {
        notificationsService.show({
          text: translate('notificationMessages.couponIsNotValidForUserError'),
          type: ToastType.Error,
        });
      } else {
        handleErrorMessage(castedError, translate('notificationMessages.errorCreatingSubscription'));
      }
    } finally {
      setIsUserPaying(false);
    }
  };

  const checkoutViewManager: CheckoutViewManager = {
    onCouponInputChange: onCheckoutCouponChanges,
    onLogOut,
    onCheckoutButtonClicked,
    onRemoveAppliedCouponCode: removeCouponCode,
    handleAuthMethodChange: setAuthMethod,
    onPostalCodeChanges,
    onBillingTermSelected: productId ? setSelectedTermPriceId : undefined,
  };

  return (
    <>
      {isCheckoutReady && elementsOptions && stripeSdk && selectedPlan?.price && selectedPlan?.taxes ? (
        <Elements stripe={stripeSdk} options={elementsOptions}>
          {isUrgentCheckoutRoute ? (
            <UrgentCheckoutView
              checkoutViewVariables={{
                isPaying,
                authMethod,
                couponCodeData: promoCodeData,
                authError: authError ?? undefined,
                currentSelectedPlan: selectedPlan,
                isPasswordlessSignUp,
                pendingAccountSetupEmail,
              }}
              variant={urgentVariant}
              userAuthComponentRef={userAuthComponentRef}
              userInfo={userInfo}
              checkoutViewManager={checkoutViewManager}
            />
          ) : (
            <CheckoutView
              checkoutViewVariables={{
                isPaying,
                authMethod,
                couponCodeData: promoCodeData,
                couponCodeError: couponError ?? undefined,
                authError: authError ?? undefined,
                currentSelectedPlan: selectedPlan,
                isPasswordlessSignUp,
                pendingAccountSetupEmail,
                billingTerms,
                selectedTermPriceId: productSelectedPlan?.price.id,
                termNotice,
              }}
              userAuthComponentRef={userAuthComponentRef}
              showCouponCode={!paramMobileToken}
              userInfo={userInfo}
              isUserAuthenticated={isAuthenticated}
              checkoutViewManager={checkoutViewManager}
            />
          )}
          {canChangePlanDialogBeOpened ? (
            <ChangePlanDialog
              isDialogOpen={isUpdateSubscriptionDialogOpen}
              setIsDialogOpen={setIsUpdateSubscriptionDialogOpen}
              onPlanClick={onChangePlanClicked}
              priceSelected={{
                amount: selectedPlan.price.amount,
                currency: selectedPlan.price.currency,
                interval: selectedPlan.price.interval,
                userType: selectedPlan.price.type,
                bytes: selectedPlan.price.bytes,
                id: selectedPlan.price.id,
              }}
              isUpdatingSubscription={isUpdatingSubscription}
              subscriptionSelected={selectedPlan.price.type}
            />
          ) : undefined}
        </Elements>
      ) : (
        <CheckoutLoader />
      )}
    </>
  );
};

export default CheckoutViewWrapper;
