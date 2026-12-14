import { useEffect, useMemo, useRef, useState } from 'react';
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
  onlyPriceId?: string;
  onCouponPricesError?: (error: unknown) => void;
}

/**
 * Loads the billing terms of a product that the user can buy:
 * - a lifetime user can only buy lifetime, which adds storage to what they already have;
 * - a subscriber still in their commitment period sees lifetime disabled until they can cancel.
 * The default term is the cheapest per month, the same price the plan cards show as "From".
 * Prices already loaded for a coupon (or for none) are reused, so removing a coupon applied in the checkout shows the
 * prices without it again with no new request.
 * If asking the prices with a new coupon fails once prices were shown, the previous prices are kept and
 * `onCouponPricesError` is called, so the caller can drop the coupon they do not include.
 */
export const useProductBillingTerms = ({
  productId,
  currency,
  country,
  promoCodeName,
  isPromoCodeResolved,
  selectedPriceId,
  onlyPriceId,
  onCouponPricesError,
}: UseProductBillingTermsProps) => {
  const [loadedPrices, setLoadedPrices] = useState<LoadedPrices>();
  const [hasFailedToLoad, setHasFailedToLoad] = useState(false);
  const [hasOfferedPlan, setHasOfferedPlan] = useState(false);
  const pricesByRequestRef = useRef(new Map<string, ProductPriceWithTaxes[]>());
  const subscription = useAppSelector((state) => state.plan.individualSubscription);
  const commitment = useAppSelector((state) => state.plan.individualPlan?.commitment);

  useEffect(() => {
    if (!productId || !currency) return;

    const requestKey = [productId, currency, country, promoCodeName].join('|');
    const cachedPrices = pricesByRequestRef.current.get(requestKey);
    if (cachedPrices) {
      setLoadedPrices({ promoCodeName, prices: cachedPrices });
      return;
    }

    let isLatestRequest = true;
    const hasLoadedPrices = loadedPrices !== undefined;
    checkoutService
      .getProductPrices({ productId, currency: currency.toLowerCase(), country, promoCodeName })
      .then((prices) => {
        pricesByRequestRef.current.set(requestKey, prices);
        if (isLatestRequest) setLoadedPrices({ promoCodeName, prices });
      })
      .catch((error) => {
        if (!isLatestRequest) return;
        errorService.reportError(errorService.castError(error));
        if (hasLoadedPrices) {
          if (promoCodeName) onCouponPricesError?.(error);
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
      .filter((price) => !onlyPriceId || price.id === onlyPriceId)
      .filter((price) => !isLifetimeUser || isLifetimePrice(price))
      .map((price) => toBillingTerm(price, hasActiveCommitment))
      .filter((term): term is BillingTerm => term !== undefined)
      .sort((a, b) => getBillingTermLengthInMonths(a) - getBillingTermLengthInMonths(b));
  }, [loadedPrices, subscription, commitment, onlyPriceId]);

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
