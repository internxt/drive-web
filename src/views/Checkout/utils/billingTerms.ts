import { PriceWithTax, ProductPrice, ProductPriceWithTaxes } from '@internxt/sdk/dist/payments/types';
import { UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { Translate } from 'app/i18n/types';

export interface BillingTerm {
  priceId: string;
  interval: 'month' | 'year' | 'lifetime';
  intervalCount: number;
  hasCommitment: boolean;
  amount: number;
  amountWithDiscount: number;
  currency: string;
  monthlyAmount?: number;
  isDisabled: boolean;
}

const MONTHS_PER_INTERVAL = { month: 1, year: 12 };

const toCents = (amount: number) => Math.round(amount * 100);

export const isLifetimePrice = (price: ProductPrice) => price.type === 'one_time' && price.interval === 'lifetime';

export const toBillingTerm = (price: ProductPriceWithTaxes, isLifetimeBlocked: boolean): BillingTerm | undefined => {
  if (price.amount === undefined) return undefined;

  const amountWithDiscount =
    price.amountWithTax === undefined ? price.amount : toCents(price.amountWithTax - price.tax) / 100;

  if (isLifetimePrice(price)) {
    return {
      priceId: price.id,
      interval: price.interval,
      intervalCount: 1,
      hasCommitment: false,
      amount: price.amount,
      amountWithDiscount,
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
    amountWithDiscount,
    currency: price.currency,
    monthlyAmount: price.amount / (MONTHS_PER_INTERVAL[price.interval] * intervalCount),
    isDisabled: false,
  };
};

export const getCheapestMonthlyBillingTerm = (terms: BillingTerm[]) =>
  terms.reduce<BillingTerm | undefined>((cheapest, term) => {
    if (term.monthlyAmount === undefined) return cheapest;
    if (cheapest?.monthlyAmount === undefined || term.monthlyAmount < cheapest.monthlyAmount) return term;
    return cheapest;
  }, undefined);

export const getBillingTermLengthInMonths = (term: BillingTerm) =>
  term.interval === 'lifetime' ? Infinity : MONTHS_PER_INTERVAL[term.interval] * term.intervalCount;

export const toPriceWithTax = (price: ProductPriceWithTaxes, term: BillingTerm): PriceWithTax => {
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

const YEARS_LABEL_KEYS: Record<number, string> = { 1: 'annual', 2: 'biennial', 3: 'triennial' };

export const getBillingTermLabel = (term: BillingTerm, translate: Translate) => {
  if (term.interval === 'lifetime') return translate('checkout.billingTermSelector.lifetime');
  if (term.interval === 'month') return translate('checkout.billingTermSelector.monthly');
  const yearsLabelKey = YEARS_LABEL_KEYS[term.intervalCount];
  if (yearsLabelKey) return translate(`checkout.billingTermSelector.${yearsLabelKey}`);
  return translate('checkout.billingTermSelector.years', { count: term.intervalCount });
};

export const getBillingTermDescription = (term: BillingTerm, translate: Translate) => {
  if (term.interval === 'lifetime') return translate('checkout.billingTermSelector.lifetimeDescription');
  if (term.interval === 'month') {
    return translate(
      term.hasCommitment
        ? 'checkout.billingTermSelector.monthlyCommitmentDescription'
        : 'checkout.billingTermSelector.monthlyDescription',
    );
  }
  return translate('checkout.billingTermSelector.yearsDescription', { count: term.intervalCount });
};
