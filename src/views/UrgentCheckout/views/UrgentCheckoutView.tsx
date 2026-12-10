import { CouponCodeData } from '@internxt/sdk/dist/drive/payments/types/types';
import { PriceWithTax } from '@internxt/sdk/dist/payments/types';
import { useElements, useStripe } from '@stripe/react-stripe-js';
import { IFormValues } from 'app/core/types';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import { BaseSyntheticEvent, LegacyRef } from 'react';
import { useForm } from 'react-hook-form';
import { CheckoutLoader } from 'views/Checkout/components/CheckoutLoader';
import { AuthMethodTypes } from 'views/Checkout/types';
import { CheckoutViewManager, UserInfoProps } from 'views/Checkout/types/checkout.types';
import { ChristmasGiftBadge } from '../components/ChristmasGiftBadge';
import { ChristmasLights } from '../components/ChristmasLights';
import { ChristmasSnowDrift } from '../components/ChristmasSnowDrift';
import { ChristmasSnowfall } from '../components/ChristmasSnowfall';
import { UrgentCheckoutAccountFields } from '../components/UrgentCheckoutAccountFields';
import { UrgentCheckoutHeader } from '../components/UrgentCheckoutHeader';
import { UrgentCheckoutHero } from '../components/UrgentCheckoutHero';
import { UrgentCheckoutLifetimeNotice } from '../components/UrgentCheckoutLifetimeNotice';
import { UrgentCheckoutOrderSummary } from '../components/UrgentCheckoutOrderSummary';
import { UrgentCheckoutPaymentSection } from '../components/UrgentCheckoutPaymentSection';
import { OfferCountdownCard } from '../components/OfferCountdownCard';
import { URGENT_CHECKOUT_VARIANT_IMAGE, UrgentCheckoutVariant } from '../constants';
import { getUrgentCheckoutAppearance } from '../utils/getUrgentCheckoutAppearance';
import { getUrgentCheckoutPlanSummary } from '../utils/getUrgentCheckoutPlanSummary';

const AUTH_METHOD_VALUES = {
  IS_SIGNED_IN: 'userIsSignedIn',
};

interface UrgentCheckoutViewProps {
  userInfo: UserInfoProps;
  variant: UrgentCheckoutVariant;
  userAuthComponentRef: LegacyRef<HTMLDivElement>;
  checkoutViewVariables: {
    isPaying: boolean;
    authMethod: AuthMethodTypes;
    currentSelectedPlan: PriceWithTax | null;
    isPasswordlessSignUp: boolean;
    authError?: string;
    couponCodeData?: CouponCodeData;
    pendingAccountSetupEmail?: string;
  };
  checkoutViewManager: CheckoutViewManager;
}

const UrgentCheckoutView = ({
  userInfo,
  variant,
  userAuthComponentRef,
  checkoutViewVariables,
  checkoutViewManager,
}: UrgentCheckoutViewProps): JSX.Element => {
  const stripeSDK = useStripe();
  const elements = useElements();
  const { translate } = useTranslationContext();
  const {
    isPaying,
    authError,
    authMethod,
    couponCodeData,
    currentSelectedPlan,
    isPasswordlessSignUp,
    pendingAccountSetupEmail,
  } = checkoutViewVariables;

  const {
    register,
    formState: { errors, isValid },
    handleSubmit,
    reset,
  } = useForm<IFormValues>({
    mode: 'onChange',
  });

  if (!currentSelectedPlan?.price || !currentSelectedPlan?.taxes) {
    return <CheckoutLoader />;
  }

  const appearance = getUrgentCheckoutAppearance(variant);
  const planSummary = getUrgentCheckoutPlanSummary(currentSelectedPlan, translate, couponCodeData);
  const priceLabel = `${planSummary.currencySymbol}${planSummary.discountedAmount}`;
  const isPaymentProcessing = authMethod === AUTH_METHOD_VALUES.IS_SIGNED_IN ? isPaying : isPaying && isValid;

  const onAuthMethodToggled = (newAuthMethod: AuthMethodTypes) => {
    reset({
      email: '',
      password: '',
    });
    checkoutViewManager.handleAuthMethodChange(newAuthMethod);
  };

  const handleFormSubmit = (formData: IFormValues, event?: BaseSyntheticEvent) => {
    event?.preventDefault();
    checkoutViewManager.onCheckoutButtonClicked(formData, event, stripeSDK, elements);
  };

  return (
    <form
      className={`h-full min-h-screen w-full overflow-y-auto ${appearance.pageBackgroundClassName}`}
      onSubmit={handleSubmit(handleFormSubmit)}
    >
      {appearance.hasChristmasDecorations && <ChristmasLights />}
      <div className="relative isolate mx-auto flex w-full max-w-screen-xl flex-col gap-10 px-5 py-8 sm:px-8">
        {appearance.hasChristmasDecorations && <ChristmasSnowfall />}
        <UrgentCheckoutHeader appearance={appearance} />
        <div className="flex flex-col gap-10 lg:flex-row lg:items-start lg:gap-12">
          <div className="w-full lg:w-1/2">
            <UrgentCheckoutHero
              planSummary={planSummary}
              appearance={appearance}
              creativeImage={URGENT_CHECKOUT_VARIANT_IMAGE[variant]}
            />
          </div>
          <div className="flex w-full flex-col gap-5 pb-10 lg:sticky lg:top-8 lg:w-1/2" ref={userAuthComponentRef}>
            <OfferCountdownCard
              storage={planSummary.storage}
              priceLabel={priceLabel}
              appearance={appearance}
              discountPercent={planSummary.discountPercent}
            />
            <div className="relative flex flex-col gap-5 rounded-2xl border border-navy-20 bg-navy-60 p-5">
              {appearance.hasChristmasDecorations && (
                <ChristmasGiftBadge
                  label={translate('urgentCheckout.christmas.giftBadge')}
                  className="absolute -top-3 right-5"
                />
              )}
              <UrgentCheckoutOrderSummary planSummary={planSummary} />
              {!planSummary.isRecurring && <UrgentCheckoutLifetimeNotice />}
              <UrgentCheckoutAccountFields
                authMethod={authMethod}
                authError={authError}
                errors={errors}
                register={register}
                userData={userInfo}
                isPasswordlessSignUp={isPasswordlessSignUp}
                pendingAccountSetupEmail={pendingAccountSetupEmail}
                onAuthMethodToggled={onAuthMethodToggled}
                onLogOut={checkoutViewManager.onLogOut}
              />
              <UrgentCheckoutPaymentSection
                planSummary={planSummary}
                appearance={appearance}
                isPaymentProcessing={isPaymentProcessing}
              />
            </div>
          </div>
        </div>
      </div>
      {appearance.hasChristmasDecorations && <ChristmasSnowDrift />}
    </form>
  );
};

export default UrgentCheckoutView;
