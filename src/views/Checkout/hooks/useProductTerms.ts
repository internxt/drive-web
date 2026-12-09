import { useEffect, useMemo, useState } from 'react';
import { ProductPriceWithTaxes } from '@internxt/sdk/dist/payments/types';
import { useAppSelector } from 'app/store/hooks';
import errorService from 'services/error.service';
import { checkoutService } from '../services';
import {
  CheckoutTerm,
  getCheapestMonthlyTerm,
  getTermLengthInMonths,
  isLifetimePrice,
  toCheckoutTerm,
  toPriceWithTax,
} from '../utils';

interface LoadedPrices {
  promoCodeName?: string;
  prices: ProductPriceWithTaxes[];
}

interface UseProductTermsProps {
  productId: string | null;
  currency?: string;
  country?: string;
  promoCodeName?: string;
  isPromoCodeResolved: boolean;
  selectedPriceId?: string;
  onlyPriceId?: string;
}

/**
 * Loads the billing terms of a product that the user can buy:
 * - a lifetime user can only buy lifetime, which adds storage to what they already have;
 * - a subscriber still in their commitment period sees lifetime disabled until they can cancel.
 * The default term is the cheapest per month, the same price the plan cards show as "From".
 */
export const useProductTerms = ({
  productId,
  currency,
  country,
  promoCodeName,
  isPromoCodeResolved,
  selectedPriceId,
  onlyPriceId,
}: UseProductTermsProps) => {
  const [loadedPrices, setLoadedPrices] = useState<LoadedPrices>();
  const [hasFailedToLoad, setHasFailedToLoad] = useState(false);
  const [hasOfferedPlan, setHasOfferedPlan] = useState(false);
  const subscription = useAppSelector((state) => state.plan.individualSubscription);
  const commitment = useAppSelector((state) => state.plan.individualPlan?.commitment);

  useEffect(() => {
    if (!productId || !currency) return;

    let isLatestRequest = true;
    checkoutService
      .getProductPrices({ productId, currency: currency.toLowerCase(), country, promoCodeName })
      .then((prices) => {
        if (isLatestRequest) setLoadedPrices({ promoCodeName, prices });
      })
      .catch((error) => {
        if (!isLatestRequest) return;
        errorService.reportError(errorService.castError(error));
        setHasFailedToLoad(true);
      });

    return () => {
      isLatestRequest = false;
    };
  }, [productId, currency, country, promoCodeName]);

  const productTerms = useMemo(() => {
    if (!loadedPrices) return undefined;

    const isLifetimeUser = subscription?.type === 'lifetime';
    const hasActiveCommitment =
      subscription?.type === 'subscription' && !!commitment?.enabled && !commitment.isElegibleForCancellation;

    return loadedPrices.prices
      .filter((price) => !onlyPriceId || price.id === onlyPriceId)
      .filter((price) => !isLifetimeUser || isLifetimePrice(price))
      .map((price) => toCheckoutTerm(price, hasActiveCommitment))
      .filter((term): term is CheckoutTerm => term !== undefined)
      .sort((a, b) => getTermLengthInMonths(a) - getTermLengthInMonths(b));
  }, [loadedPrices, subscription, commitment, onlyPriceId]);

  const purchasableTerms = productTerms?.filter((term) => !term.isDisabled) ?? [];
  const defaultTerm = getCheapestMonthlyTerm(purchasableTerms) ?? purchasableTerms[0];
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

  return { productTerms, defaultTerm, selectedPlan, isProductUnavailable };
};
