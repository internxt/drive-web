import { describe, test, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useProducts } from './useProducts';
import { checkoutService } from '../services';
import errorService from 'services/error.service';
import { PriceWithTax } from '@internxt/sdk/dist/payments/types';
import { UserType } from '@internxt/sdk/dist/drive/payments/types/types';

describe('Products custom hook', () => {
  const mockTranslate = vi.fn((key: string) => key);

  const mockPriceWithTax: PriceWithTax = {
    price: {
      id: 'price_123',
      bytes: 1099511627776,
      decimalAmount: 10,
      product: 'prod_1234',
      currency: 'eur',
      amount: 10,
      interval: 'year',
      type: UserType.Individual,
    },
    taxes: {
      amountWithTax: 1210,
      decimalTax: 12.1,
      tax: 210,
      decimalAmountWithTax: 12.1,
    },
  };

  describe('Initial state', () => {
    test('When the hook is initialized without a plan Id, then nothing happens', () => {
      const props = {
        planId: null,
        promotionCode: undefined,
        currency: 'eur',
        translate: mockTranslate,
      };
      const getPriceByIdSpy = vi.spyOn(checkoutService, 'getPriceById');

      renderHook(() => useProducts(props));

      expect(getPriceByIdSpy).not.toHaveBeenCalled();
    });

    test('When the hook is initialized with a plan Id, then the selected plan is fetched', async () => {
      const priceByIdSpy = vi.spyOn(checkoutService, 'getPriceById').mockResolvedValue(mockPriceWithTax);
      const props = {
        planId: 'price_123',
        promotionCode: undefined,
        currency: 'eur',
        userAddress: '1.1.1.1',
        translate: mockTranslate,
      };

      renderHook(() => useProducts(props));

      await waitFor(() => {
        expect(priceByIdSpy).toHaveBeenCalledWith({
          priceId: 'price_123',
          userAddress: '1.1.1.1',
          currency: 'eur',
          promoCodeName: undefined,
          postalCode: undefined,
          country: undefined,
        });
      });
    });

    test('When the hook is initialized with plan Id and promotional code, then we fetch the plan and the promotional code', async () => {
      const getPriceByIdSpy = vi.spyOn(checkoutService, 'getPriceById').mockResolvedValue(mockPriceWithTax);

      const props = {
        planId: 'price_123',
        promotionCode: 'SUMMER20',
        currency: 'eur',
        userAddress: '1.1.1.1',
        translate: mockTranslate,
      };

      renderHook(() => useProducts(props));

      await waitFor(() => {
        expect(getPriceByIdSpy).toHaveBeenCalled();
      });
    });

    test('When the promotional code is not resolved yet, then the plan is not fetched', () => {
      const getPriceByIdSpy = vi.spyOn(checkoutService, 'getPriceById').mockResolvedValue(mockPriceWithTax);
      const props = {
        planId: 'price_123',
        promotionCode: undefined,
        currency: 'eur',
        userAddress: '1.1.1.1',
        isPromoCodeResolved: false,
        translate: mockTranslate,
      };

      renderHook(() => useProducts(props));

      expect(getPriceByIdSpy).not.toHaveBeenCalled();
    });

    test('When the promotional code is resolved, then the plan is fetched once with the promo code', async () => {
      const getPriceByIdSpy = vi.spyOn(checkoutService, 'getPriceById').mockResolvedValue(mockPriceWithTax);
      const props = {
        planId: 'price_123',
        promotionCode: undefined as string | undefined,
        currency: 'eur',
        userAddress: '1.1.1.1',
        isPromoCodeResolved: false,
        translate: mockTranslate,
      };

      const { rerender } = renderHook((hookProps: typeof props) => useProducts(hookProps), {
        initialProps: props,
      });

      expect(getPriceByIdSpy).not.toHaveBeenCalled();

      rerender({ ...props, promotionCode: 'SUMMER20', isPromoCodeResolved: true });

      await waitFor(() => {
        expect(getPriceByIdSpy).toHaveBeenCalledTimes(1);
      });

      expect(getPriceByIdSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          priceId: 'price_123',
          promoCodeName: 'SUMMER20',
        }),
      );
    });
  });

  describe('Fetching the selected plan', () => {
    test('When fetching a plan, then the fetched data is saved', async () => {
      vi.spyOn(checkoutService, 'getPriceById').mockResolvedValue(mockPriceWithTax);
      const props = {
        planId: null,
        promotionCode: undefined,
        currency: 'eur',
        translate: mockTranslate,
      };

      const { result } = renderHook(() => useProducts(props));

      await act(async () => {
        await result.current.fetchSelectedPlan({ priceId: 'price_123', currency: 'eur' });
      });

      expect(result.current.selectedPlan).toEqual(mockPriceWithTax);
    });

    test('When fetching a plan using the mobile token, then the amount is set to 0', async () => {
      vi.spyOn(checkoutService, 'getPriceById').mockResolvedValue(mockPriceWithTax);
      const props = {
        planId: null,
        promotionCode: undefined,
        currency: 'eur',
        translate: mockTranslate,
      };

      const { result } = renderHook(() => useProducts(props));

      await act(async () => {
        await result.current.fetchSelectedPlan({ priceId: 'price_123', currency: 'eur', mobileToken: 'mobile_token' });
      });

      expect((result.current.selectedPlan as any)?.amount).toBe(0);
      expect((result.current.selectedPlan as any)?.decimalAmount).toBe(0);
    });

    test('When fetching a plan without currency, then eur is used as default', async () => {
      vi.spyOn(checkoutService, 'getPriceById').mockResolvedValue(mockPriceWithTax);
      const props = {
        planId: null,
        promotionCode: undefined,
        translate: mockTranslate,
      };

      const { result } = renderHook(() => useProducts(props));

      await act(async () => {
        await result.current.fetchSelectedPlan({ priceId: 'price_123' });
      });

      expect(checkoutService.getPriceById).toHaveBeenCalledWith(
        expect.objectContaining({
          currency: 'eur',
        }),
      );
    });
  });

  describe('Hook return values', () => {
    test('When the hook is initialized, then it should return the expected values', () => {
      const props = {
        planId: null,
        promotionCode: undefined,
        currency: 'eur',
        translate: mockTranslate,
      };

      const { result } = renderHook(() => useProducts(props));

      expect(result.current).toHaveProperty('selectedPlan');
      expect(result.current).toHaveProperty('fetchSelectedPlan');
      expect(typeof result.current.fetchSelectedPlan).toBe('function');
    });
  });

  describe('Changing the billing term', () => {
    test('When the plan changes, then the new plan is fetched', async () => {
      const priceByIdSpy = vi.spyOn(checkoutService, 'getPriceById').mockResolvedValue(mockPriceWithTax);
      const props = {
        planId: 'price_123' as string | null,
        currency: 'eur',
        userAddress: '1.1.1.1',
        translate: mockTranslate,
      };

      const { rerender } = renderHook((hookProps) => useProducts(hookProps), { initialProps: props });
      await waitFor(() => expect(priceByIdSpy).toHaveBeenCalledWith(expect.objectContaining({ priceId: 'price_123' })));

      rerender({ ...props, planId: 'price_456' });

      await waitFor(() => expect(priceByIdSpy).toHaveBeenCalledWith(expect.objectContaining({ priceId: 'price_456' })));
    });
    test('When the plan changes before the previous one arrives, then the latest plan is the one shown', async () => {
      let resolveFirstPlan: (plan: PriceWithTax) => void = () => undefined;
      const latestPlan = { ...mockPriceWithTax, price: { ...mockPriceWithTax.price, id: 'price_456' } };
      vi.spyOn(checkoutService, 'getPriceById').mockImplementation(({ priceId }) =>
        priceId === 'price_123'
          ? new Promise<PriceWithTax>((resolve) => {
              resolveFirstPlan = resolve;
            })
          : Promise.resolve(latestPlan),
      );
      const props = {
        planId: 'price_123' as string | null,
        currency: 'eur',
        userAddress: '1.1.1.1',
        translate: mockTranslate,
      };

      const { result, rerender } = renderHook((hookProps) => useProducts(hookProps), { initialProps: props });
      rerender({ ...props, planId: 'price_456' });
      await waitFor(() => expect(result.current.selectedPlan?.price.id).toBe('price_456'));

      await act(async () => resolveFirstPlan(mockPriceWithTax));

      expect(result.current.selectedPlan?.price.id).toBe('price_456');
    });
  });

  describe('Plan that cannot be loaded', () => {
    test('When the plan cannot be loaded, then it is marked as unavailable and the error is reported', async () => {
      vi.spyOn(checkoutService, 'getPriceById').mockRejectedValue(new Error('No such price'));
      const reportErrorSpy = vi.spyOn(errorService, 'reportError').mockImplementation(() => undefined);
      const props = {
        planId: 'price_unknown',
        currency: 'eur',
        userAddress: '1.1.1.1',
        translate: mockTranslate,
      };

      const { result } = renderHook(() => useProducts(props));

      await waitFor(() => expect(result.current.isPlanUnavailable).toBe(true));
      expect(reportErrorSpy).toHaveBeenCalled();
      expect(result.current.selectedPlan).toBeUndefined();
    });

    test('When the plan is already shown and refreshing it fails, then the checkout keeps the plan and reports the error', async () => {
      vi.spyOn(checkoutService, 'getPriceById')
        .mockResolvedValueOnce(mockPriceWithTax)
        .mockRejectedValueOnce(new Error('Network error'));
      const reportErrorSpy = vi.spyOn(errorService, 'reportError').mockImplementation(() => undefined);
      const props = {
        planId: 'price_123',
        currency: 'eur',
        userAddress: '1.1.1.1',
        country: 'ES',
        translate: mockTranslate,
      };

      const { result, rerender } = renderHook((hookProps) => useProducts(hookProps), { initialProps: props });
      await waitFor(() => expect(result.current.selectedPlan).toBeDefined());

      rerender({ ...props, country: 'FR' });

      await waitFor(() => expect(reportErrorSpy).toHaveBeenCalled());
      expect(result.current.isPlanUnavailable).toBe(false);
      expect(result.current.selectedPlan?.price.id).toBe('price_123');
    });
  });
});
