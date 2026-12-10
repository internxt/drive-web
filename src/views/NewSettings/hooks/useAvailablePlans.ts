import { useEffect, useState } from 'react';
import { UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { ProductPrice } from '@internxt/sdk/dist/payments/types';
import { checkoutService, currencyService } from 'views/Checkout/services';
import errorService from 'services/error.service';
import { userLocation } from 'utils/userLocation';

export interface AvailablePlan {
  productId: string;
  planName?: string;
  bytes: number;
  currency: string;
  lowestMonthlyAmount?: number;
  lifetimeAmount?: number;
}

const MONTHS_PER_INTERVAL: Partial<Record<NonNullable<ProductPrice['interval']>, number>> = { month: 1, year: 12 };

const getMonthlyAmount = (price: ProductPrice): number | undefined => {
  const monthsPerInterval = price.interval && MONTHS_PER_INTERVAL[price.interval];
  if (price.type !== 'recurring' || price.amount === undefined || !monthsPerInterval) return undefined;

  return price.amount / (monthsPerInterval * (price.intervalCount ?? 1));
};

const getUserCurrency = async (): Promise<string> => {
  try {
    const { location } = await userLocation();
    return currencyService.getCurrencyForLocation(location).toLowerCase();
  } catch {
    return 'eur';
  }
};

const fetchAvailablePlans = async (): Promise<AvailablePlan[]> => {
  const currency = await getUserCurrency();
  const products = await checkoutService.getAvailableProducts({ userType: UserType.Individual, currency });

  const plans = products.map(({ id, prices }) => {
    const monthlyAmounts = prices.map(getMonthlyAmount).filter((amount) => amount !== undefined);

    return {
      productId: id,
      planName: prices.find((price) => price.planName)?.planName,
      bytes: prices.find((price) => price.bytes)?.bytes ?? 0,
      currency: prices[0]?.currency ?? currency,
      lowestMonthlyAmount: monthlyAmounts.length > 0 ? Math.min(...monthlyAmounts) : undefined,
      lifetimeAmount: prices.find((price) => price.type === 'one_time')?.amount,
    };
  });

  return plans.sort((a, b) => a.bytes - b.bytes);
};

export const useAvailablePlans = () => {
  const [availablePlans, setAvailablePlans] = useState<AvailablePlan[]>();

  useEffect(() => {
    fetchAvailablePlans()
      .then(setAvailablePlans)
      .catch((error) => {
        errorService.reportError(errorService.castError(error));
        setAvailablePlans([]);
      });
  }, []);

  return availablePlans;
};
