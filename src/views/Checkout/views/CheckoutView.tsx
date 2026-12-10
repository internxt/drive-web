import { CouponCodeData } from '@internxt/sdk/dist/drive/payments/types/types';
import { Loader } from '@internxt/ui';
import { PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { StripePaymentElementOptions } from '@stripe/stripe-js';
import { IFormValues } from 'app/core/types';
import { LegacyRef } from 'react';
import { useForm } from 'react-hook-form';
import { CheckoutProductCard } from '../components/CheckoutProductCard';
import { CheckoutBillingTermSelector } from '../components/CheckoutBillingTermSelector';
import { BillingTerm } from '../utils';
import { CheckoutUserAuth } from '../components/CheckoutUserAuth';
import { HeaderComponent } from '../components/Header';
import { AuthMethodTypes } from '../types';
import { CheckoutViewManager, UserInfoProps } from '../types/checkout.types';
import { PriceWithTax } from '@internxt/sdk/dist/payments/types';

export const PAYMENT_ELEMENT_OPTIONS: StripePaymentElementOptions = {
  wallets: {
    applePay: 'auto',
    googlePay: 'auto',
  },
  layout: {
    type: 'accordion',
    radios: false,
    spacedAccordionItems: true,
  },
};

interface CheckoutViewProps {
  userInfo: UserInfoProps;
  isUserAuthenticated: boolean;
  showCouponCode: boolean;
  userAuthComponentRef: LegacyRef<HTMLDivElement>;
  checkoutViewVariables: {
    isPaying: boolean;
    authMethod: AuthMethodTypes;
    authError?: string;
    couponCodeError?: string;
    couponCodeData?: CouponCodeData;
    currentSelectedPlan: PriceWithTax | null;
    isPasswordlessSignUp?: boolean;
    pendingAccountSetupEmail?: string;
    billingTerms?: BillingTerm[];
    selectedTermPriceId?: string;
    termNotice?: string;
  };
  checkoutViewManager: CheckoutViewManager;
}

const AUTH_METHOD_VALUES = {
  IS_SIGNED_IN: 'userIsSignedIn',
};

const CheckoutView = ({
  userInfo,
  isUserAuthenticated,
  showCouponCode,
  userAuthComponentRef,
  checkoutViewVariables,
  checkoutViewManager,
}: CheckoutViewProps) => {
  // Those custom hooks should be here.
  // They cannot be moved to the Parent, because it must be wrapped by <Elements> component.
  const stripeSDK = useStripe();
  const elements = useElements();
  const {
    isPaying,
    couponCodeError,
    authError,
    authMethod,
    couponCodeData,
    currentSelectedPlan,
    isPasswordlessSignUp,
    pendingAccountSetupEmail,
    billingTerms,
    selectedTermPriceId,
    termNotice,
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
    return (
      <div className="flex h-full items-center justify-center bg-gray-1">
        <Loader type="pulse" />
      </div>
    );
  }

  const selectedTerm = billingTerms?.find((term) => term.priceId === selectedTermPriceId);
  const isPaymentProcessing = authMethod === AUTH_METHOD_VALUES.IS_SIGNED_IN ? isPaying : isPaying && isValid;

  function onAuthMethodToggled(authMethod: AuthMethodTypes) {
    reset({
      email: '',
      password: '',
    });
    checkoutViewManager.handleAuthMethodChange(authMethod);
  }

  const handleFormSubmit = (formData: IFormValues, event: any) => {
    event.preventDefault();
    checkoutViewManager.onCheckoutButtonClicked(formData, event, stripeSDK, elements);
  };

  return (
    <form
      className="flex h-full overflow-y-scroll bg-gray-1 lg:w-screen xl:px-16"
      onSubmit={handleSubmit(handleFormSubmit)}
    >
      <div className="mx-auto flex w-full max-w-screen-xl px-5 py-10">
        <div className="flex w-full flex-col space-y-6">
          <HeaderComponent isUserAuthenticated={isUserAuthenticated} />
          <div className="flex flex-col items-center justify-center gap-10 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex w-full max-w-xl flex-col gap-6" ref={userAuthComponentRef}>
              <CheckoutUserAuth
                errors={errors}
                register={register}
                authMethod={authMethod}
                authError={authError}
                isPasswordlessSignUp={isPasswordlessSignUp}
                pendingAccountSetupEmail={pendingAccountSetupEmail}
                onAuthMethodToggled={onAuthMethodToggled}
                userData={userInfo}
                onLogOut={checkoutViewManager.onLogOut}
              />
              <div className="flex flex-col pb-10">
                <div className="flex flex-col w-full gap-2">
                  <PaymentElement options={PAYMENT_ELEMENT_OPTIONS} />
                </div>
              </div>
            </div>
            <div className="flex w-full max-w-xl flex-col gap-5 pb-10 lg:sticky lg:max-w-lg">
              {billingTerms && checkoutViewManager.onBillingTermSelected && (
                <CheckoutBillingTermSelector
                  terms={billingTerms}
                  selectedPriceId={selectedTermPriceId}
                  notice={termNotice}
                  onBillingTermSelected={checkoutViewManager.onBillingTermSelected}
                />
              )}
              <CheckoutProductCard
                selectedPlan={currentSelectedPlan}
                couponCodeData={couponCodeData}
                showCouponCode={showCouponCode}
                couponError={couponCodeError}
                onCouponInputChange={checkoutViewManager.onCouponInputChange}
                onRemoveAppliedCouponCode={checkoutViewManager.onRemoveAppliedCouponCode}
                isPaymentProcessing={isPaymentProcessing}
                selectedTerm={selectedTerm}
              />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};

export default CheckoutView;
