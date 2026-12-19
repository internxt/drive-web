import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ProductPriceWithTaxes } from '@internxt/sdk/dist/payments/types';
import { Commitment, UserSubscription, UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import errorService from 'services/error.service';
import { checkoutService } from '../services';
import { useProductBillingTerms } from './useProductBillingTerms';

const { mockPlanState } = vi.hoisted(() => ({
  mockPlanState: {
    individualSubscription: null as UserSubscription | null,
    individualPlan: null as { commitment: Commitment } | null,
  },
}));

vi.mock('app/store/hooks', () => ({
  useAppSelector: (selector: (state: { plan: typeof mockPlanState }) => unknown) => selector({ plan: mockPlanState }),
}));

const ONE_TERABYTE = 1099511627776;

const price = (overrides: Partial<ProductPriceWithTaxes>): ProductPriceWithTaxes => ({
  id: 'price',
  productId: 'prod_essential',
  planName: 'essential',
  type: 'recurring',
  bytes: ONE_TERABYTE,
  interval: 'year',
  commitmentPlan: false,
  currency: 'eur',
  tax: 0,
  ...overrides,
});

const LIFETIME = price({
  id: 'price_lifetime',
  type: 'one_time',
  interval: 'lifetime',
  amount: 299,
  tax: 62.79,
  amountWithTax: 361.79,
});
const THREE_YEARS = price({
  id: 'price_3_years',
  interval: 'year',
  intervalCount: 3,
  amount: 199.99,
  tax: 42,
  amountWithTax: 241.99,
});
const MONTHLY = price({
  id: 'price_monthly',
  interval: 'month',
  intervalCount: 1,
  amount: 19.99,
  tax: 4.2,
  amountWithTax: 24.19,
  commitmentPlan: true,
});
const ONE_YEAR = price({ id: 'price_1_year', interval: 'year', intervalCount: 1, amount: 89.99 });

const ESSENTIAL_PRICES = [LIFETIME, THREE_YEARS, MONTHLY, ONE_YEAR];
const THREE_YEARS_WITH_COUPON = { ...THREE_YEARS, tax: 33.6, amountWithTax: 193.59 };
const ESSENTIAL_PRICES_WITH_COUPON = [LIFETIME, THREE_YEARS_WITH_COUPON, MONTHLY, ONE_YEAR];

interface BillingTermsProps {
  productId: string | null;
  currency?: string;
  country?: string;
  promoCodeName?: string;
  isPromoCodeResolved: boolean;
  selectedPriceId?: string;
  onlyPriceId?: string;
  onCouponPricesError?: (error: unknown) => void;
}

const DEFAULT_PROPS: BillingTermsProps = {
  productId: 'prod_essential',
  currency: 'eur',
  country: 'ES',
  isPromoCodeResolved: true,
};

const renderTerms = (props: Partial<BillingTermsProps> = {}) =>
  renderHook((hookProps: BillingTermsProps) => useProductBillingTerms(hookProps), {
    initialProps: { ...DEFAULT_PROPS, ...props },
  });

describe('Billing terms of a product in the checkout', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPlanState.individualSubscription = { type: 'free' };
    mockPlanState.individualPlan = null;
  });

  test('When the prices load, then the terms go from the shortest to lifetime and the cheapest per month is preselected', async () => {
    vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

    const { result } = renderTerms();

    await waitFor(() => expect(result.current.billingTerms).toBeDefined());
    expect(result.current.billingTerms?.map((term) => term.priceId)).toStrictEqual([
      'price_monthly',
      'price_1_year',
      'price_3_years',
      'price_lifetime',
    ]);
    expect(result.current.defaultTerm?.priceId).toBe('price_3_years');
  });

  test('When the user has a lifetime plan, then every term can be bought, subscriptions included', async () => {
    mockPlanState.individualSubscription = { type: 'lifetime', productId: 'prod_premium' };
    vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

    const { result } = renderTerms();

    await waitFor(() => expect(result.current.billingTerms).toBeDefined());
    expect(result.current.billingTerms?.map((term) => term.priceId)).toStrictEqual([
      'price_monthly',
      'price_1_year',
      'price_3_years',
      'price_lifetime',
    ]);
    expect(result.current.billingTerms?.some((term) => term.isDisabled)).toBe(false);
  });

  test('When a subscriber is still in their commitment period, then lifetime is shown but cannot be bought', async () => {
    mockPlanState.individualSubscription = { type: 'subscription', productId: 'prod_essential' } as UserSubscription;
    mockPlanState.individualPlan = { commitment: { enabled: true, isElegibleForCancellation: false } };
    vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

    const { result } = renderTerms();

    await waitFor(() => expect(result.current.billingTerms).toBeDefined());
    const lifetimeTerm = result.current.billingTerms?.find((term) => term.interval === 'lifetime');
    expect(lifetimeTerm?.isDisabled).toBe(true);
    expect(result.current.billingTerms?.filter((term) => term.isDisabled)).toHaveLength(1);
  });

  test('When a subscriber can already cancel their commitment, then lifetime can be bought', async () => {
    mockPlanState.individualSubscription = { type: 'subscription', productId: 'prod_essential' } as UserSubscription;
    mockPlanState.individualPlan = { commitment: { enabled: true, isElegibleForCancellation: true } };
    vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

    const { result } = renderTerms();

    await waitFor(() => expect(result.current.billingTerms).toBeDefined());
    expect(result.current.billingTerms?.some((term) => term.isDisabled)).toBe(false);
  });

  test('When the checkout opens, then the prices are asked in the buyer currency in lower case and with their country', async () => {
    const getProductPricesSpy = vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

    renderTerms({ currency: 'BRL', country: 'BR' });

    await waitFor(() =>
      expect(getProductPricesSpy).toHaveBeenCalledWith({
        productId: 'prod_essential',
        currency: 'brl',
        country: 'BR',
        promoCodeName: undefined,
      }),
    );
  });

  test('When the currency is not known yet, then the prices are not requested', () => {
    const getProductPricesSpy = vi.spyOn(checkoutService, 'getProductPrices');

    const { result } = renderTerms({ currency: undefined });

    expect(getProductPricesSpy).not.toHaveBeenCalled();
    expect(result.current.billingTerms).toBeUndefined();
  });

  describe('Checkout opened for one price of the product', () => {
    test('When the checkout is opened for the lifetime of the product, then only lifetime is offered and it is selected', async () => {
      mockPlanState.individualSubscription = {
        type: 'subscription',
        productId: 'prod_essential',
      } as UserSubscription;
      vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

      const { result } = renderTerms({ onlyPriceId: 'price_lifetime' });

      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());
      expect(result.current.billingTerms?.map((term) => term.priceId)).toStrictEqual(['price_lifetime']);
      expect(result.current.selectedPlan?.price.id).toBe('price_lifetime');
    });

    test('When the checkout is opened for a price that the product does not have, then the product is unavailable', async () => {
      vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

      const { result } = renderTerms({ onlyPriceId: 'price_of_another_product' });

      await waitFor(() => expect(result.current.isProductUnavailable).toBe(true));
      expect(result.current.selectedPlan).toBeUndefined();
    });
  });

  describe('Plan being bought', () => {
    test('When no term has been chosen, then the default term is bought with its price, tax and total in cents', async () => {
      vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

      const { result } = renderTerms();

      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());
      expect(result.current.selectedPlan).toStrictEqual({
        price: {
          id: 'price_3_years',
          product: 'prod_essential',
          planName: 'essential',
          type: UserType.Individual,
          bytes: ONE_TERABYTE,
          interval: 'year',
          currency: 'eur',
          amount: 19999,
          decimalAmount: 199.99,
        },
        taxes: { tax: 4200, decimalTax: 42, amountWithTax: 24199, decimalAmountWithTax: 241.99 },
      });
    });

    test('When the user chooses another term, then that term is bought without asking for the prices again', async () => {
      const getProductPricesSpy = vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);
      const { result, rerender } = renderTerms();
      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());

      rerender({ ...DEFAULT_PROPS, selectedPriceId: 'price_monthly' });

      expect(result.current.selectedPlan?.price).toMatchObject({
        id: 'price_monthly',
        interval: 'month',
        amount: 1999,
      });
      expect(result.current.selectedPlan?.taxes).toStrictEqual({
        tax: 420,
        decimalTax: 4.2,
        amountWithTax: 2419,
        decimalAmountWithTax: 24.19,
      });
      expect(getProductPricesSpy).toHaveBeenCalledTimes(1);
    });

    test('When a lifetime term is chosen, then a lifetime plan is bought', async () => {
      vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);
      const { result, rerender } = renderTerms();
      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());

      rerender({ ...DEFAULT_PROPS, selectedPriceId: 'price_lifetime' });

      expect(result.current.selectedPlan?.price).toMatchObject({
        id: 'price_lifetime',
        interval: 'lifetime',
        amount: 29900,
      });
    });

    test('When a lifetime user chooses a subscription, then they are told it replaces their lifetime plan', async () => {
      mockPlanState.individualSubscription = { type: 'lifetime', productId: 'prod_premium' };
      vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

      const { result } = renderTerms({ selectedPriceId: 'price_1_year' });

      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());
      expect(result.current.replacesLifetimePlan).toBe(true);
    });

    test('When a lifetime user chooses another lifetime, then nothing is replaced', async () => {
      mockPlanState.individualSubscription = { type: 'lifetime', productId: 'prod_premium' };
      vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

      const { result } = renderTerms({ selectedPriceId: 'price_lifetime' });

      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());
      expect(result.current.replacesLifetimePlan).toBe(false);
    });

    test('When a user without lifetime chooses a subscription, then nothing is replaced', async () => {
      vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

      const { result } = renderTerms({ selectedPriceId: 'price_1_year' });

      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());
      expect(result.current.replacesLifetimePlan).toBe(false);
    });

    test('When the coupon of the link is still being checked, then no plan is offered yet', async () => {
      vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES);

      const { result } = renderTerms({ isPromoCodeResolved: false });

      await waitFor(() => expect(result.current.billingTerms).toBeDefined());
      expect(result.current.selectedPlan).toBeUndefined();
    });

    test('When the coupon of the link is accepted, then the plan is offered once the prices with the coupon arrive', async () => {
      let resolveCouponPrices: (prices: ProductPriceWithTaxes[]) => void = () => undefined;
      vi.spyOn(checkoutService, 'getProductPrices')
        .mockResolvedValueOnce(ESSENTIAL_PRICES)
        .mockReturnValueOnce(new Promise((resolve) => (resolveCouponPrices = resolve)));
      const { result, rerender } = renderTerms({ isPromoCodeResolved: false });
      await waitFor(() => expect(result.current.billingTerms).toBeDefined());

      rerender({ ...DEFAULT_PROPS, promoCodeName: 'DISCOUNT20', isPromoCodeResolved: true });

      expect(result.current.selectedPlan).toBeUndefined();
      await act(async () => resolveCouponPrices(ESSENTIAL_PRICES_WITH_COUPON));
      expect(result.current.selectedPlan?.taxes.decimalAmountWithTax).toBe(193.59);
    });

    test('When a coupon is applied, then the prices are asked again with it and the plan shows the discounted total', async () => {
      const getProductPricesSpy = vi
        .spyOn(checkoutService, 'getProductPrices')
        .mockResolvedValueOnce(ESSENTIAL_PRICES)
        .mockResolvedValueOnce(ESSENTIAL_PRICES_WITH_COUPON);
      const { result, rerender } = renderTerms();
      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());

      rerender({ ...DEFAULT_PROPS, promoCodeName: 'DISCOUNT20' });

      await waitFor(() => expect(result.current.selectedPlan?.taxes.decimalAmountWithTax).toBe(193.59));
      expect(getProductPricesSpy).toHaveBeenLastCalledWith({
        productId: 'prod_essential',
        currency: 'eur',
        country: 'ES',
        promoCodeName: 'DISCOUNT20',
      });
    });

    test('When a coupon is applied, then each term shows its price with the coupon and the summary keeps the full price to discount', async () => {
      vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue(ESSENTIAL_PRICES_WITH_COUPON);

      const { result } = renderTerms({ promoCodeName: 'DISCOUNT20', selectedPriceId: 'price_3_years' });

      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());
      const threeYears = result.current.billingTerms?.find((term) => term.priceId === 'price_3_years');
      const oneYear = result.current.billingTerms?.find((term) => term.priceId === 'price_1_year');
      expect(threeYears?.amountWithDiscount).toBe(159.99);
      expect(oneYear?.amountWithDiscount).toBe(89.99);
      expect(result.current.selectedPlan?.price.decimalAmount).toBe(199.99);
    });

    test('When the prices with a new coupon are still loading, then the plan keeps the previous prices', async () => {
      vi.spyOn(checkoutService, 'getProductPrices')
        .mockResolvedValueOnce(ESSENTIAL_PRICES)
        .mockReturnValueOnce(new Promise(() => undefined));
      const { result, rerender } = renderTerms();
      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());

      rerender({ ...DEFAULT_PROPS, promoCodeName: 'DISCOUNT20' });

      expect(result.current.selectedPlan?.taxes.decimalAmountWithTax).toBe(241.99);
    });

    test('When the coupon is removed before its prices arrive, then the late prices with the coupon are ignored', async () => {
      let resolveCouponPrices: (prices: ProductPriceWithTaxes[]) => void = () => undefined;
      vi.spyOn(checkoutService, 'getProductPrices')
        .mockResolvedValueOnce(ESSENTIAL_PRICES)
        .mockReturnValueOnce(new Promise((resolve) => (resolveCouponPrices = resolve)))
        .mockResolvedValueOnce(ESSENTIAL_PRICES);
      const { result, rerender } = renderTerms();
      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());
      rerender({ ...DEFAULT_PROPS, promoCodeName: 'DISCOUNT20' });
      rerender({ ...DEFAULT_PROPS, promoCodeName: undefined });

      await act(async () => resolveCouponPrices(ESSENTIAL_PRICES_WITH_COUPON));

      expect(result.current.selectedPlan?.taxes.decimalAmountWithTax).toBe(241.99);
    });

    test('When a coupon applied in the checkout is removed, then the prices without it come back without asking again', async () => {
      const getProductPricesSpy = vi
        .spyOn(checkoutService, 'getProductPrices')
        .mockResolvedValueOnce(ESSENTIAL_PRICES)
        .mockResolvedValueOnce(ESSENTIAL_PRICES_WITH_COUPON)
        .mockRejectedValue(new Error('Network error'));
      const { result, rerender } = renderTerms();
      await waitFor(() => expect(result.current.selectedPlan?.taxes.decimalAmountWithTax).toBe(241.99));
      rerender({ ...DEFAULT_PROPS, promoCodeName: 'DISCOUNT20' });
      await waitFor(() => expect(result.current.selectedPlan?.taxes.decimalAmountWithTax).toBe(193.59));

      rerender({ ...DEFAULT_PROPS, promoCodeName: undefined });

      await waitFor(() => expect(result.current.selectedPlan?.taxes.decimalAmountWithTax).toBe(241.99));
      expect(getProductPricesSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('Product that cannot be bought', () => {
    test('When the prices cannot be loaded, then the product is unavailable and the error is reported', async () => {
      vi.spyOn(checkoutService, 'getProductPrices').mockRejectedValue(new Error('Not found'));
      const reportErrorSpy = vi.spyOn(errorService, 'reportError').mockImplementation(() => undefined);
      const onCouponPricesError = vi.fn();

      const { result } = renderTerms({ onCouponPricesError });

      await waitFor(() => expect(result.current.isProductUnavailable).toBe(true));
      expect(result.current.selectedPlan).toBeUndefined();
      expect(reportErrorSpy).toHaveBeenCalled();
      expect(onCouponPricesError).not.toHaveBeenCalled();
    });

    test('When the product has no price that can be bought, then the product is unavailable', async () => {
      vi.spyOn(checkoutService, 'getProductPrices').mockResolvedValue([
        price({ id: 'price_without_amount', amount: undefined }),
      ]);

      const { result } = renderTerms();

      await waitFor(() => expect(result.current.isProductUnavailable).toBe(true));
    });

    test('When the plan is already shown and asking the prices with a coupon fails, then the plan is kept and the caller is told so it can drop the coupon', async () => {
      const refreshError = new Error('Network error');
      vi.spyOn(checkoutService, 'getProductPrices')
        .mockResolvedValueOnce(ESSENTIAL_PRICES)
        .mockRejectedValueOnce(refreshError);
      const reportErrorSpy = vi.spyOn(errorService, 'reportError').mockImplementation(() => undefined);
      const onCouponPricesError = vi.fn();
      const { result, rerender } = renderTerms({ onCouponPricesError });
      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());

      rerender({ ...DEFAULT_PROPS, onCouponPricesError, promoCodeName: 'DISCOUNT20' });

      await waitFor(() => expect(onCouponPricesError).toHaveBeenCalledWith(refreshError));
      expect(reportErrorSpy).toHaveBeenCalled();
      expect(result.current.isProductUnavailable).toBe(false);
      expect(result.current.selectedPlan?.price.id).toBe('price_3_years');
    });

    test('When the plan is already shown and asking the prices without a coupon fails, then the caller is not told to drop a coupon', async () => {
      vi.spyOn(checkoutService, 'getProductPrices')
        .mockResolvedValueOnce(ESSENTIAL_PRICES_WITH_COUPON)
        .mockRejectedValueOnce(new Error('Network error'));
      const reportErrorSpy = vi.spyOn(errorService, 'reportError').mockImplementation(() => undefined);
      const onCouponPricesError = vi.fn();
      const { result, rerender } = renderTerms({ onCouponPricesError, promoCodeName: 'DISCOUNT20' });
      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());

      rerender({ ...DEFAULT_PROPS, onCouponPricesError, promoCodeName: undefined });

      await waitFor(() => expect(reportErrorSpy).toHaveBeenCalled());
      expect(onCouponPricesError).not.toHaveBeenCalled();
      expect(result.current.isProductUnavailable).toBe(false);
    });
  });
});
