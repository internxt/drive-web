import { PriceWithTax, ProductPrice, ProductPriceWithTaxes } from '@internxt/sdk/dist/payments/types';
import { UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { Translate } from 'app/i18n/types';

export interface CheckoutTerm {
  priceId: string;
  interval: 'month' | 'year' | 'lifetime';
  intervalCount: number;
  hasCommitment: boolean;
  amount: number;
  currency: string;
  monthlyAmount?: number;
  isDisabled: boolean;
}

const MONTHS_PER_INTERVAL = { month: 1, year: 12 };

export const isLifetimePrice = (price: ProductPrice) => price.type === 'one_time' && price.interval === 'lifetime';

export const toCheckoutTerm = (price: ProductPrice, isLifetimeBlocked: boolean): CheckoutTerm | undefined => {
  if (price.amount === undefined) return undefined;

  if (isLifetimePrice(price)) {
    return {
      priceId: price.id,
      interval: price.interval,
      intervalCount: 1,
      hasCommitment: false,
      amount: price.amount,
      currency: price.currency,
      isDisabled: isLifetimeBlocked,
    };
  }

  if (price.interval !== 'month' && price.interval !== 'year') return undefined;

  const intervalCount = price.intervalCount ?? 1;
  return {
    priceId: price.id,
    interval: price.interval,
    intervalCount,
    hasCommitment: price.commitmentPlan,
    amount: price.amount,
    currency: price.currency,
    monthlyAmount: price.amount / (MONTHS_PER_INTERVAL[price.interval] * intervalCount),
    isDisabled: false,
  };
};

export const getCheapestMonthlyTerm = (terms: CheckoutTerm[]) =>
  terms.reduce<CheckoutTerm | undefined>((cheapest, term) => {
    if (term.monthlyAmount === undefined) return cheapest;
    if (cheapest?.monthlyAmount === undefined || term.monthlyAmount < cheapest.monthlyAmount) return term;
    return cheapest;
  }, undefined);

export const getTermLengthInMonths = (term: CheckoutTerm) =>
  term.interval === 'lifetime' ? Infinity : MONTHS_PER_INTERVAL[term.interval] * term.intervalCount;

const toCents = (amount: number) => Math.round(amount * 100);

export const toPriceWithTax = (price: ProductPriceWithTaxes, term: CheckoutTerm): PriceWithTax => {
  const amountWithTax = price.amountWithTax ?? term.amount;

  return {
    price: {
      id: price.id,
      product: price.productId,
      planName: price.planName,
      type: UserType.Individual,
      bytes: price.bytes ?? 0,
      interval: term.interval,
      currency: price.currency,
      amount: toCents(term.amount),
      decimalAmount: term.amount,
    },
    taxes: {
      tax: toCents(price.tax),
      decimalTax: price.tax,
      amountWithTax: toCents(amountWithTax),
      decimalAmountWithTax: amountWithTax,
    },
  };
};

export const getTermLabel = (term: CheckoutTerm, translate: Translate) => {
  if (term.interval === 'lifetime') return translate('checkout.termSelector.lifetime');
  if (term.interval === 'month') return translate('checkout.termSelector.monthly');
  return translate('checkout.termSelector.years', { count: term.intervalCount });
};

export const getTermDescription = (term: CheckoutTerm, translate: Translate) => {
  if (term.interval === 'lifetime') return translate('checkout.termSelector.lifetimeDescription');
  if (term.interval === 'month') {
    return translate(
      term.hasCommitment
        ? 'checkout.termSelector.monthlyCommitmentDescription'
        : 'checkout.termSelector.monthlyDescription',
    );
  }
  return translate('checkout.termSelector.yearsDescription', { count: term.intervalCount });
};
