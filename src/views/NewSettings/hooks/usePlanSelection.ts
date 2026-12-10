import { useState } from 'react';
import { UserSubscription } from '@internxt/sdk/dist/drive/payments/types/types';
import { AvailablePlan } from './useAvailablePlans';

export const FREE_PLAN_ID = 'free';

export const usePlanSelection = (
  availablePlans: AvailablePlan[] | undefined,
  subscription: UserSubscription | null | undefined,
) => {
  const [selectedPlanId, setSelectedPlanId] = useState<string>();

  const isFreePlan = subscription?.type === 'free';
  const currentProductId = subscription?.type === 'free' ? undefined : subscription?.productId;
  const currentPlan = availablePlans?.find((availablePlan) => availablePlan.productId === currentProductId);
  const defaultPlanId = currentPlan?.productId ?? (isFreePlan ? FREE_PLAN_ID : availablePlans?.[0]?.productId);
  const activePlanId = selectedPlanId ?? defaultPlanId ?? FREE_PLAN_ID;
  const selectedPlan = availablePlans?.find((availablePlan) => availablePlan.productId === activePlanId);

  return { activePlanId, selectedPlan, currentPlan, currentProductId, selectPlan: setSelectedPlanId };
};
