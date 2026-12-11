import { useEffect, useMemo, useState } from 'react';
import { ProductPriceWithTaxes } from '@internxt/sdk/dist/payments/types';
import { useAppSelector } from 'app/store/hooks';
import errorService from 'services/error.service';
import { checkoutService } from '../services';
import {
  BillingTerm,
  getCheapestMonthlyBillingTerm,
  getBillingTermLengthInMonths,
  isLifetimePrice,
  toBillingTerm,
  toPriceWithTax,
} from '../utils';

interface LoadedPrices {
  promoCodeName?: string;
  prices: ProductPriceWithTaxes[];
}

interface UseProductBillingTermsProps {
  productId: string | null;
  currency?: string;
  country?: string;
  promoCodeName?: string;
  isPromoCodeResolved: boolean;
  selectedPriceId?: string;
  onPricesRefreshError?: (error: unknown) => void;
}

/**
 * Loads the billing terms of a product that the user can buy:
 * - a lifetime user can only buy lifetime, which adds storage to what they already have;
 * - a subscriber still in their commitment period sees lifetime disabled until they can cancel.
 * The default term is the cheapest per month, the same price the plan cards show as "From".
 * If asking the prices again fails once they were shown (for example with a new coupon), the previous prices are kept
 * and `onPricesRefreshError` is called, so the caller can undo the change that asked for them.
 */
export const useProductBillingTerms = ({
  productId,
  currency,
  country,
  promoCodeName,
  isPromoCodeResolved,
  selectedPriceId,
  onPricesRefreshError,
}: UseProductBillingTermsProps) => {
  const [loadedPrices, setLoadedPrices] = useState<LoadedPrices>();
  const [hasFailedToLoad, setHasFailedToLoad] = useState(false);
  const [hasOfferedPlan, setHasOfferedPlan] = useState(false);
  const subscription = useAppSelector((state) => state.plan.individualSubscription);
  const commitment = useAppSelector((state) => state.plan.individualPlan?.commitment);

  useEffect(() => {
    if (!productId || !currency) return;

    let isLatestRequest = true;
    const hasLoadedPrices = loadedPrices !== undefined;
    checkoutService
      .getProductPrices({ productId, currency: currency.toLowerCase(), country, promoCodeName })
      .then((prices) => {
        if (isLatestRequest) setLoadedPrices({ promoCodeName, prices });
      })
      .catch((error) => {
        if (!isLatestRequest) return;
        errorService.reportError(errorService.castError(error));
        if (hasLoadedPrices) {
          onPricesRefreshError?.(error);
          return;
        }
        setHasFailedToLoad(true);
      });

    return () => {
      isLatestRequest = false;
    };
  }, [productId, currency, country, promoCodeName]);

  const billingTerms = useMemo(() => {
    if (!loadedPrices) return undefined;

    const isLifetimeUser = subscription?.type === 'lifetime';
    const hasActiveCommitment =
      subscription?.type === 'subscription' && !!commitment?.enabled && !commitment.isElegibleForCancellation;

    return loadedPrices.prices
      .filter((price) => !isLifetimeUser || isLifetimePrice(price))
      .map((price) => toBillingTerm(price, hasActiveCommitment))
      .filter((term): term is BillingTerm => term !== undefined)
      .sort((a, b) => getBillingTermLengthInMonths(a) - getBillingTermLengthInMonths(b));
  }, [loadedPrices, subscription, commitment]);

  const purchasableTerms = billingTerms?.filter((term) => !term.isDisabled) ?? [];
  const defaultTerm = getCheapestMonthlyBillingTerm(purchasableTerms) ?? purchasableTerms[0];
  const selectedTerm = purchasableTerms.find((term) => term.priceId === selectedPriceId) ?? defaultTerm;

  const arePricesForCurrentCoupon = loadedPrices?.promoCodeName === promoCodeName;
  const canOfferPlan = isPromoCodeResolved && (arePricesForCurrentCoupon || hasOfferedPlan);
  const selectedPrice = loadedPrices?.prices.find((price) => price.id === selectedTerm?.priceId);
  const selectedPlan = useMemo(
    () => (canOfferPlan && selectedPrice && selectedTerm ? toPriceWithTax(selectedPrice, selectedTerm) : undefined),
    [canOfferPlan, selectedPrice, selectedTerm],
  );

  useEffect(() => {
    if (selectedPlan) setHasOfferedPlan(true);
  }, [selectedPlan]);

  const isProductUnavailable = loadedPrices ? purchasableTerms.length === 0 : hasFailedToLoad;

  return { billingTerms, defaultTerm, selectedPlan, isProductUnavailable };
};
