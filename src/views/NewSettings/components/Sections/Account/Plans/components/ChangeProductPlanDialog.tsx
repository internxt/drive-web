import { useState } from 'react';
import { Button, Modal } from '@internxt/ui';
import { UserSubscription, UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { bytesToString } from 'app/drive/services/size.service';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import { useAppSelector } from 'app/store/hooks';
import dateService from 'services/date.service';
import errorService from 'services/error.service';
import { CheckoutBillingTermSelector } from 'views/Checkout/components/CheckoutBillingTermSelector';
import { useProductBillingTerms } from 'views/Checkout/hooks/useProductBillingTerms';
import { currencyService, paymentService } from 'views/Checkout/services';
import { Currency } from 'views/Checkout/types';
import { formatPrice } from 'views/Checkout/utils/formatPrice';
import { getPlanTitle } from 'views/Checkout/utils/getPlanTitle';
import { AvailablePlan } from '../../../../../hooks/useAvailablePlans';

interface ChangeProductPlanDialogProps {
  plan: AvailablePlan;
  subscription: Extract<UserSubscription, { type: 'subscription' }>;
  onClose: () => void;
  onPlanChanged: () => void;
  onLifetimeChosen: (lifetimePriceId: string) => void;
  onCancelSubscription: () => void;
}

const Notice = ({ text, isWarning = false }: { text: string; isWarning?: boolean }) => (
  <p
    className={`rounded-xl p-4 text-sm ${isWarning ? 'border border-red/20 bg-red/10 text-red' : 'bg-gray-5 text-gray-80'}`}
  >
    {text}
  </p>
);

const ChangeProductPlanDialog = ({
  plan,
  subscription,
  onClose,
  onPlanChanged,
  onLifetimeChosen,
  onCancelSubscription,
}: ChangeProductPlanDialogProps) => {
  const { translate } = useTranslationContext();
  const isCancellationScheduled = useAppSelector((state) => !!state.plan.individualPlan?.cancellation?.scheduled);
  const usedBytes = useAppSelector((state) => state.plan.usageDetails?.total ?? 0);
  const commitment = useAppSelector((state) => state.plan.individualPlan?.commitment);
  const isTaxEnabled = useAppSelector((state) => !!state.plan.individualPlan?.tax?.enabled);

  const [chosenPriceId, setChosenPriceId] = useState<string>();
  const [isChangingPlan, setIsChangingPlan] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();
  const eligibleChosenPriceId = chosenPriceId === subscription.priceId ? undefined : chosenPriceId;

  const { billingTerms, selectedPlan, isProductUnavailable } = useProductBillingTerms({
    productId: plan.productId,
    currency: subscription.currency,
    isPromoCodeResolved: true,
    selectedPriceId: eligibleChosenPriceId,
  });

  const isCommitmentLocked = !!commitment?.enabled && !commitment.isElegibleForCancellation;
  const earlyCancellationFee = (commitment?.remainingMonths ?? 0) > 1 ? commitment?.earlyCancellationFee : undefined;
  const canCancelSubscription = isCommitmentLocked && (!isCancellationScheduled || earlyCancellationFee !== undefined);
  const selectableBillingTerms = isCommitmentLocked
    ? billingTerms?.map((billingTerm) => ({ ...billingTerm, isDisabled: true }))
    : billingTerms;

  const chosenBillingTerm = billingTerms?.find((billingTerm) => billingTerm.priceId === eligibleChosenPriceId);
  const isLifetimeChosen = chosenBillingTerm?.interval === 'lifetime';
  const showScheduledCancellationNotice = isCancellationScheduled && !isCommitmentLocked && !isLifetimeChosen;
  const amountChargedToday = chosenBillingTerm ? selectedPlan?.price.decimalAmount : undefined;
  const plusTaxesText = translate(
    'views.account.tabs.billing.cancelSubscriptionModal.options.endNow.confirmationModal.plusTaxes',
  );
  const priceChargedToday =
    chosenBillingTerm && amountChargedToday !== undefined
      ? `${Currency[chosenBillingTerm.currency]}${formatPrice(amountChargedToday)}${plusTaxesText}`
      : undefined;
  const planCapacity = bytesToString(plan.bytes);

  const chooseBillingTerm = (priceId: string) => {
    setErrorMessage(undefined);
    setChosenPriceId(priceId);
  };

  const changePlan = async (priceId: string) => {
    setIsChangingPlan(true);
    setErrorMessage(undefined);
    try {
      await paymentService.updateSubscriptionWithConfirmation({
        priceId,
        userType: UserType.Individual,
        onSuccess: onPlanChanged,
        onError: (error) =>
          setErrorMessage(error.message || translate('preferences.account.plans.changePlanDialog.error')),
      });
    } catch (error) {
      const castedError = errorService.castError(error);
      errorService.reportError(castedError);
      setErrorMessage(castedError.message || translate('preferences.account.plans.changePlanDialog.error'));
    } finally {
      setIsChangingPlan(false);
    }
  };

  const getCommitmentLockedText = () => {
    const endDate = commitment?.cancellationDate && dateService.format(commitment.cancellationDate, 'DD MMM YYYY');
    if (earlyCancellationFee === undefined) {
      return isCancellationScheduled
        ? translate('preferences.account.plans.changePlanDialog.commitmentEnding', { endDate })
        : translate('preferences.account.plans.changePlanDialog.commitmentLocked', { endDate });
    }
    const feeTaxesText = isTaxEnabled ? plusTaxesText : '';
    const fee = `${currencyService.getCurrencySymbol(subscription.currency)}${earlyCancellationFee.toFixed(2)}${feeTaxesText}`;
    return isCancellationScheduled
      ? translate('preferences.account.plans.changePlanDialog.commitmentEndingWithFee', { endDate, fee })
      : translate('preferences.account.plans.changePlanDialog.commitmentLockedWithFee', { endDate, fee });
  };

  const getConfirmText = () => {
    if (isLifetimeChosen) return translate('preferences.account.plans.changePlanDialog.continueToCheckout');
    if (!priceChargedToday) return translate('preferences.account.plans.changePlanDialog.changePlan');
    return translate('preferences.account.plans.changePlanDialog.payToday', { price: priceChargedToday });
  };

  const onConfirm = () => {
    if (!chosenBillingTerm) return;
    if (isLifetimeChosen) {
      onLifetimeChosen(chosenBillingTerm.priceId);
      return;
    }
    void changePlan(chosenBillingTerm.priceId);
  };

  const renderBillingTerms = () => {
    const commitmentNotice = isCommitmentLocked ? getCommitmentLockedText() : undefined;

    if (isProductUnavailable) {
      return (
        <>
          {commitmentNotice && <Notice text={commitmentNotice} />}
          <Notice text={translate('preferences.account.plans.changePlanDialog.unavailable')} isWarning />
        </>
      );
    }
    if (!selectableBillingTerms) {
      return <div className="h-64 animate-pulse rounded-2xl bg-gray-5" />;
    }
    return (
      <CheckoutBillingTermSelector
        terms={selectableBillingTerms}
        selectedPriceId={eligibleChosenPriceId}
        currentPriceId={subscription.priceId}
        notice={commitmentNotice}
        onBillingTermSelected={chooseBillingTerm}
      />
    );
  };

  return (
    <Modal isOpen onClose={onClose} preventClosing={isChangingPlan} maxWidth="max-w-xl">
      <div className="flex flex-col space-y-4">
        <h3 className="text-2xl font-medium text-gray-100">
          {translate('preferences.account.plans.changePlanDialog.title', {
            plan: getPlanTitle(plan.planName, planCapacity, translate),
          })}
        </h3>

        {showScheduledCancellationNotice && (
          <Notice text={translate('preferences.account.plans.changePlanDialog.scheduledCancellation')} />
        )}

        {renderBillingTerms()}

        {chosenBillingTerm?.hasCommitment && (
          <Notice text={translate('preferences.account.plans.changePlanDialog.commitment')} />
        )}
        {isLifetimeChosen && <Notice text={translate('preferences.account.plans.changePlanDialog.lifetime')} />}
        {usedBytes > plan.bytes && (
          <Notice
            text={translate('preferences.account.plans.changePlanDialog.storageExceeded', {
              usage: bytesToString(usedBytes),
              capacity: planCapacity,
            })}
            isWarning
          />
        )}
        {errorMessage && <Notice text={errorMessage} isWarning />}

        <div className="flex justify-end space-x-2">
          <Button variant="secondary" onClick={onClose} disabled={isChangingPlan}>
            {translate('preferences.account.plans.changePlanDialog.cancel')}
          </Button>
          {canCancelSubscription && (
            <Button variant="secondary" onClick={onCancelSubscription}>
              {isCancellationScheduled
                ? translate('preferences.account.plans.changePlanDialog.endCommitmentEarly')
                : translate('preferences.account.plans.changePlanDialog.cancelSubscription')}
            </Button>
          )}
          <Button variant="primary" onClick={onConfirm} loading={isChangingPlan} disabled={!chosenBillingTerm}>
            {getConfirmText()}
          </Button>
        </div>
      </div>
    </Modal>
  );
};

export default ChangeProductPlanDialog;
