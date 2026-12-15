import {
  DisplayPrice,
  RenewalPeriod,
  StoragePlan,
  UserSubscription,
} from '@internxt/sdk/dist/drive/payments/types/types';
import { UsageResponseV2 } from '@internxt/sdk/dist/drive/storage/types';
import { bytesToString } from 'app/drive/services/size.service';
import { t } from 'i18next';
import { FreeStoragePlan } from 'app/drive/types';
import moneyService from 'views/Checkout/services/currency.service';
import { formatPrice } from 'views/Checkout/utils';
import { ChangePlanType } from '../components/Sections/Account/Plans/components/PlanCard';

function displayAmount(value: number, decimalPoints = 2) {
  return (value / 100).toFixed(decimalPoints);
}

const PLAN_RANKS: Record<string, number> = {
  essential: 1,
  premium: 2,
  ultimate: 3,
};

/**
 * A price with `tierId: null` grants no plan, so it ranks below every plan. Any other price without a
 * known plan name has no rank, so it is compared by storage.
 */
const getPriceRank = (price: DisplayPrice): number | undefined => {
  if (price.tierId === null) return 0;
  return price.planName ? PLAN_RANKS[price.planName] : undefined;
};

/**
 * A subscription without `tierId` comes from a backend that does not send it yet,
 * so it is matched by product and interval only.
 */
const isSamePlan = (price: DisplayPrice, subscription: UserSubscription | null): boolean => {
  if (subscription?.type !== 'subscription' && subscription?.type !== 'lifetime') return false;

  const subscriptionInterval = subscription.type === 'lifetime' ? 'lifetime' : subscription.interval;
  const isSameTier = subscription.tierId === undefined || (price.tierId ?? null) === subscription.tierId;

  return price.productId === subscription.productId && price.interval === subscriptionInterval && isSameTier;
};

const getCurrentPlanRank = (subscription: UserSubscription | null, prices: DisplayPrice[]): number | undefined => {
  if (subscription?.type === 'free' || subscription?.tierId === null) return 0;
  if (!subscription?.tierId) return undefined;

  const currentPlanName = prices.find((price) => price.tierId === subscription.tierId)?.planName;
  return currentPlanName ? PLAN_RANKS[currentPlanName] : undefined;
};

const determineSubscriptionChangeType = ({
  priceSelected,
  currentUserSubscription,
  planLimit,
  isFreePriceSelected,
  currentPlanRenewalInterval,
  prices,
}: {
  priceSelected: DisplayPrice;
  currentUserSubscription: UserSubscription | null;
  planLimit: number | null;
  isFreePriceSelected: boolean;
  currentPlanRenewalInterval: DisplayPrice['interval'] | null;
  prices: DisplayPrice[];
}): ChangePlanType => {
  const isIntervalSelected =
    priceSelected?.interval === 'month' || priceSelected?.interval === 'year' || priceSelected?.interval === 'lifetime';

  const currentStorage = planLimit ?? 0;
  const selectedPlanStorage = priceSelected?.bytes;

  if (currentUserSubscription?.type === 'free' && isFreePriceSelected) {
    return 'free';
  }

  if (isIntervalSelected) {
    if (currentUserSubscription?.type === 'lifetime' && priceSelected.interval === 'lifetime') {
      return 'upgrade';
    }

    const currentPlanRank = getCurrentPlanRank(currentUserSubscription, prices);
    const selectedPlanRank = getPriceRank(priceSelected);
    if (currentPlanRank !== undefined && selectedPlanRank !== undefined && currentPlanRank !== selectedPlanRank) {
      return currentPlanRank < selectedPlanRank ? 'upgrade' : 'downgrade';
    }

    if (currentStorage < selectedPlanStorage) {
      return 'upgrade';
    }
    if (currentStorage > selectedPlanStorage) {
      return 'downgrade';
    }
    if (currentStorage === selectedPlanStorage) {
      return getPlanChangeType(currentPlanRenewalInterval, priceSelected?.interval);
    }

    return 'free';
  }

  return 'free';
};

/**
 * Returns the type of plan change based on the current and selected intervals.
 *
 * @param {string} currentPlanRenewalInterval - The current plan renewal interval.
 * @param {string} selectedInterval - The selected interval.
 * @return {string} The type of plan change ('manage billing', 'downgrade', or 'upgrade').
 */
function getPlanChangeType(currentPlanRenewalInterval, selectedInterval) {
  const intervals = ['month', 'year', 'lifetime'];

  const currentIndex = intervals.indexOf(currentPlanRenewalInterval);
  const selectedIndex = intervals.indexOf(selectedInterval);

  if (currentIndex === selectedIndex) {
    return 'manageBilling';
  } else if (selectedIndex < currentIndex) {
    return 'downgrade';
  } else {
    return 'upgrade';
  }
}

const getProductPlanAction = ({
  currentSubscription,
  currentPlanBytes,
  productId,
  productBytes,
}: {
  currentSubscription: UserSubscription | null;
  currentPlanBytes: number;
  productId: string;
  productBytes: number;
}): ChangePlanType => {
  if (!currentSubscription || currentSubscription.type === 'free') return 'upgrade';
  if (currentSubscription.type === 'lifetime') return 'expandStorage';
  if (currentSubscription.productId === productId) return 'changeTerm';
  if (productBytes > currentPlanBytes) return 'upgrade';
  if (productBytes < currentPlanBytes) return 'downgrade';
  return 'changePlan';
};

const getPlanRank = (planName?: string): number | undefined => (planName ? PLAN_RANKS[planName] : undefined);

const isHigherProduct = (
  product: { planName?: string; bytes: number },
  currentProduct: { planName?: string; bytes: number } | undefined,
  currentPlanBytes: number,
): boolean => {
  const productRank = getPlanRank(product.planName);
  const currentRank = getPlanRank(currentProduct?.planName);
  if (productRank !== undefined && currentRank !== undefined) return productRank > currentRank;
  return product.bytes > (currentProduct?.bytes ?? currentPlanBytes);
};

const getPlanName = (storagePlan: StoragePlan | null, limit?: number) => {
  if (storagePlan?.simpleName) return storagePlan?.simpleName;
  if (limit) return bytesToString(limit, false);
  return FreeStoragePlan.simpleName;
};
const getCurrentUsage = (usage: UsageResponseV2 | null) => {
  return usage?.total ?? -1;
};

const getRenewalPeriod = (interval?: RenewalPeriod): DisplayPrice['interval'] | null => {
  if (!interval) return null;

  const mapping: { [key: string]: DisplayPrice['interval'] } = {
    monthly: 'month',
    annually: 'year',
    biennially: 'year',
    triennially: 'year',
    lifetime: 'lifetime',
  };
  return mapping[interval.toLowerCase()] ?? null;
};

const YEARS_BY_RENEWAL_PERIOD: Partial<Record<RenewalPeriod, number>> = {
  [RenewalPeriod.Annually]: 1,
  [RenewalPeriod.Biennially]: 2,
  [RenewalPeriod.Triennially]: 3,
};

const getPlanInfo = (storagePlan: StoragePlan | null) => {
  if (!storagePlan) return t('views.account.tabs.billing.cancelSubscriptionModal.infoBox.free');

  const formatAmount = (amount: number) =>
    `${formatPrice(amount)} ${moneyService.getCurrencySymbol(storagePlan.currency)}`;
  const perMonth = `${formatAmount(storagePlan.monthlyPrice)}/${t('views.account.tabs.billing.cancelSubscriptionModal.infoBox.month')}`;

  if (storagePlan.commitment?.enabled) {
    return `${perMonth} · ${t('views.account.tabs.billing.cancelSubscriptionModal.infoBox.commitment')}`;
  }

  const years = YEARS_BY_RENEWAL_PERIOD[storagePlan.renewalPeriod];
  if (!years) return perMonth;

  const period =
    years === 1
      ? t('views.account.tabs.billing.cancelSubscriptionModal.infoBox.year')
      : t('views.account.tabs.billing.cancelSubscriptionModal.infoBox.years', { count: years });

  return `${formatAmount(storagePlan.price)}/${period}`;
};

export {
  determineSubscriptionChangeType,
  displayAmount,
  getCurrentUsage,
  getPlanInfo,
  getPlanName,
  getProductPlanAction,
  isHigherProduct,
  getRenewalPeriod,
  isSamePlan,
};
