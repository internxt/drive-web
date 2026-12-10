import { UserSubscription, UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import dateService from 'services/date.service';
import { PlanState } from 'app/store/slices/plan';
import { getPlanInfo as formatPlanPaymentInterval } from './planUtils';

const getSubscriptionData = ({
  userSubscription,
  plan,
  local,
  userType = UserType.Individual,
}: {
  userSubscription: UserSubscription | null;
  plan: PlanState;
  local: string;
  userType?: UserType;
}): { amountInterval: string; interval: 'monthly' | 'yearly'; renewDate: string } | undefined => {
  if (userSubscription?.type === 'subscription') {
    const nextPayment = new Date(userSubscription.nextPayment * 1000);
    const renewDate = new Intl.DateTimeFormat(local, {
      month: 'long',
      day: 'numeric',
    }).format(nextPayment);
    const interval = userSubscription.interval === 'month' ? 'monthly' : 'yearly';

    const amountInterval = formatPlanPaymentInterval(
      userType == UserType.Business ? plan.businessPlan : plan.individualPlan,
    );

    return { amountInterval, interval, renewDate };
  }

  return undefined;
};

const getNextBillingDate = (userSubscription: UserSubscription | null) => {
  let nextBillingDate;
  if (userSubscription?.type === 'subscription') {
    const nextPayment = new Date(userSubscription.nextPayment * 1000);
    nextBillingDate = dateService.format(nextPayment, 'DD/MM/YY');
  }
  return nextBillingDate;
};

export { formatPlanPaymentInterval, getNextBillingDate, getSubscriptionData };
