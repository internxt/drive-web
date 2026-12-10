import { PriceWithTax } from '@internxt/sdk/dist/payments/types';
import { StripeElementsOptionsMode } from '@stripe/stripe-js';
import { useEffect, useMemo, useState } from 'react';
import { checkoutService } from 'views/Checkout/services';

type StripeAppearance = StripeElementsOptionsMode['appearance'];

export const URGENT_CHECKOUT_THEME_STYLES = {
  stripeTheme: 'night',
  backgroundColor: '#0D1422',
  textColor: '#FFFFFF',
  borderColor: '#202D45',
  borderInputColor: '#2F3F5C',
  labelTextColor: '#A7B4C8',
  placeholderTextColor: '#5F6E86',
} as const;

export const useUrgentStripeAppearance = (
  stripeElementsOptions: StripeElementsOptionsMode | undefined,
  price?: PriceWithTax,
): StripeElementsOptionsMode | undefined => {
  const [appearance, setAppearance] = useState<StripeAppearance>();

  useEffect(() => {
    if (!price) {
      return;
    }

    checkoutService
      .loadStripeElements(URGENT_CHECKOUT_THEME_STYLES, price)
      .then((urgentElementsOptions) => setAppearance(urgentElementsOptions.appearance));
  }, [price?.price?.id]);

  return useMemo(() => {
    if (!stripeElementsOptions || !appearance) {
      return undefined;
    }

    return { ...stripeElementsOptions, appearance };
  }, [stripeElementsOptions, appearance]);
};
