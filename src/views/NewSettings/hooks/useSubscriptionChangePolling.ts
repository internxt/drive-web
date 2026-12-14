import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { RootState } from 'app/store';
import { useAppDispatch } from 'app/store/hooks';
import { planThunks } from 'app/store/slices/plan';
import { paymentService } from 'views/Checkout/services';

const POLL_INTERVAL_MS = 2000;
const MAX_POLL_ATTEMPTS = 3;

export const useSubscriptionChangePolling = () => {
  const dispatch = useAppDispatch();
  const individualSubscription = useSelector((state: RootState) => state.plan.individualSubscription);
  const previousPriceId = individualSubscription?.type === 'subscription' ? individualSubscription.priceId : undefined;

  const refreshPlanOnceSubscriptionChanges = useCallback(async () => {
    try {
      for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS * attempt));
        const subscription = await paymentService.getUserSubscription(UserType.Individual);
        const currentPriceId = subscription.type === 'subscription' ? subscription.priceId : undefined;
        if (currentPriceId !== previousPriceId) break;
      }
    } finally {
      await dispatch(planThunks.initializeThunk());
    }
  }, [dispatch, previousPriceId]);

  return refreshPlanOnceSubscriptionChanges;
};
