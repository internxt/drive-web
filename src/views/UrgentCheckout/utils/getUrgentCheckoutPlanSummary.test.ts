import { CouponCodeData } from '@internxt/sdk/dist/drive/payments/types/types';
import { PriceWithTax } from '@internxt/sdk/dist/payments/types';
import { Translate } from 'app/i18n/types';
import { describe, expect, it } from 'vitest';
import { getUrgentCheckoutPlanSummary } from './getUrgentCheckoutPlanSummary';

const BYTES_IN_5TB = 5497558138880;

const translateMock = ((key: string, props?: Record<string, unknown>) => {
  const translations: Record<string, string> = {
    'preferences.account.plans.planFeaturesList.ultimate.title': 'Ultimate',
    'checkout.productCard.renewalTitle.month': 'annual',
    'checkout.productCard.billed.month': 'Billed monthly',
  };

  return translations[key] ?? `${key}${props ? JSON.stringify(props) : ''}`;
}) as unknown as Translate;

const getPlan = (
  decimalAmount: number,
  decimalAmountWithTax: number,
  decimalTax = 0,
  planName: string | null = 'ultimate',
): PriceWithTax =>
  ({
    price: {
      id: 'price_id',
      planName,
      bytes: BYTES_IN_5TB,
      currency: 'usd',
      decimalAmount,
      interval: 'month',
    },
    taxes: {
      tax: Math.round(decimalTax * 100),
      decimalTax,
      amountWithTax: Math.round(decimalAmountWithTax * 100),
      decimalAmountWithTax,
    },
  }) as unknown as PriceWithTax;

const percentOffCoupon: CouponCodeData = {
  percentOff: 94,
  amountOff: undefined,
  codeId: 'code_id',
  codeName: 'OFFER94',
};

describe('Building the urgent checkout summary', () => {
  it('When a percentage coupon is applied, then the discounted price, tax and total are the ones charged by the backend', () => {
    const summary = getUrgentCheckoutPlanSummary(getPlan(29.99, 2.18, 0.38), translateMock, percentOffCoupon);

    expect(summary.storage).toBe('5TB');
    expect(summary.planLabel).toBe('Ultimate — annual');
    expect(summary.billedLabel).toBe('Billed monthly');
    expect(summary.currencySymbol).toBe('$');
    expect(summary.normalAmount).toBe('29.99');
    expect(summary.discountedAmount).toBe('1.80');
    expect(summary.taxAmount).toBe('0.38');
    expect(summary.totalAmount).toBe('2.18');
    expect(summary.savingsAmount).toBe('28.19');
    expect(summary.discountPercent).toBe(94);
    expect(summary.hasIntroPrice).toBe(true);
    expect(summary.isRecurring).toBe(true);
  });

  it('When the applied coupon is one of the hidden affiliate codes, then the summary exposes no discount', () => {
    const hiddenCoupon: CouponCodeData = { ...percentOffCoupon, codeName: 'AFFIOFFER' };

    const summary = getUrgentCheckoutPlanSummary(getPlan(29.99, 2.18, 0.38), translateMock, hiddenCoupon);

    expect(summary.discountPercent).toBeUndefined();
    expect(summary.hasIntroPrice).toBe(true);
    expect(summary.discountedAmount).toBe('1.80');
    expect(summary.totalAmount).toBe('2.18');
  });

  it('When no coupon is applied, then there is no discount and no savings', () => {
    const summary = getUrgentCheckoutPlanSummary(getPlan(29.99, 36.29, 6.3), translateMock);

    expect(summary.discountPercent).toBeUndefined();
    expect(summary.hasIntroPrice).toBe(false);
    expect(summary.discountedAmount).toBe('29.99');
    expect(summary.savingsAmount).toBe('0');
    expect(summary.taxAmount).toBe('6.30');
  });

  it('When the coupon has a fixed amount off, then the discount percentage is derived from the amounts', () => {
    const amountOffCoupon: CouponCodeData = {
      percentOff: undefined,
      amountOff: 1500,
      codeId: 'code_id',
      codeName: 'OFFER15',
    };

    const summary = getUrgentCheckoutPlanSummary(getPlan(30, 15), translateMock, amountOffCoupon);

    expect(summary.discountedAmount).toBe('15');
    expect(summary.discountPercent).toBe(50);
  });

  it('When the currency has no symbol mapped, then the summary exposes an empty symbol', () => {
    const plan = getPlan(29.99, 2.18, 0.38);
    const planInUnknownCurrency = { ...plan, price: { ...plan.price, currency: 'xyz' } };

    const summary = getUrgentCheckoutPlanSummary(planInUnknownCurrency, translateMock);

    expect(summary.currencySymbol).toBe('');
  });

  it('When the plan costs nothing, then there is no discount percentage', () => {
    const summary = getUrgentCheckoutPlanSummary(getPlan(0, 0), translateMock);

    expect(summary.discountPercent).toBeUndefined();
    expect(summary.savingsAmount).toBe('0');
  });

  it('When the price does not grant any plan, then the plan is named after its storage', () => {
    const summary = getUrgentCheckoutPlanSummary(getPlan(29.99, 36.29, 6.3, null), translateMock);

    expect(summary.planLabel).toBe(
      'preferences.account.plans.planFeaturesList.default.bytesTitle{"bytes":"5TB"} — annual',
    );
  });

  it('When the plan name has no translation, then the plan is named after its storage', () => {
    const summary = getUrgentCheckoutPlanSummary(getPlan(29.99, 36.29, 6.3, 'business-standard'), translateMock);

    expect(summary.planLabel).toBe(
      'preferences.account.plans.planFeaturesList.default.bytesTitle{"bytes":"5TB"} — annual',
    );
  });
});
