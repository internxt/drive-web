import { useState } from 'react';
import { UserSubscription } from '@internxt/sdk/dist/drive/payments/types/types';
import { AppView } from 'app/core/types';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import { useAppDispatch } from 'app/store/hooks';
import { planThunks } from 'app/store/slices/plan';
import errorService from 'services/error.service';
import navigationService from 'services/navigation.service';
import { AvailablePlan } from './useAvailablePlans';
import { useVersionLimitsPolling } from './useVersionLimitsPolling';

const PLAN_REFRESH_DELAY_MS = 2000;

interface UsePlanChangeProps {
  subscription: UserSubscription | null | undefined;
  onClosePreferences: () => void;
  onCancelSubscription: () => void;
}

export const usePlanChange = ({ subscription, onClosePreferences, onCancelSubscription }: UsePlanChangeProps) => {
  const { translate } = useTranslationContext();
  const dispatch = useAppDispatch();
  const pollVersionLimitsUntilChanged = useVersionLimitsPolling();
  const [planToChangeTo, setPlanToChangeTo] = useState<AvailablePlan>();

  const paidSubscription =
    subscription?.type === 'subscription' || subscription?.type === 'lifetime' ? subscription : undefined;

  const goToCheckout = (query: { productId: string; planId?: string; currency?: string }) => {
    onClosePreferences();
    navigationService.push(AppView.Checkout, query);
  };

  const choosePlan = (availablePlan: AvailablePlan) => {
    if (paidSubscription) {
      setPlanToChangeTo(availablePlan);
      return;
    }
    goToCheckout({ productId: availablePlan.productId, currency: availablePlan.currency });
  };

  const closePlanChange = () => setPlanToChangeTo(undefined);

  const onPlanChanged = () => {
    setPlanToChangeTo(undefined);
    notificationsService.show({
      text: translate('preferences.account.plans.changePlanDialog.success'),
      type: ToastType.Success,
    });
    setTimeout(() => {
      void dispatch(planThunks.initializeThunk());
    }, PLAN_REFRESH_DELAY_MS);
    pollVersionLimitsUntilChanged().catch((error) => errorService.reportError(errorService.castError(error)));
  };

  const buyInCheckout = (priceId: string) => {
    if (!planToChangeTo) return;
    goToCheckout({
      productId: planToChangeTo.productId,
      planId: priceId,
      currency: paidSubscription?.type === 'subscription' ? paidSubscription.currency : planToChangeTo.currency,
    });
  };

  const cancelSubscriptionInstead = () => {
    setPlanToChangeTo(undefined);
    onCancelSubscription();
  };

  return {
    planToChangeTo,
    paidSubscription,
    choosePlan,
    closePlanChange,
    onPlanChanged,
    buyInCheckout,
    cancelSubscriptionInstead,
  };
};
