import { renderHook, waitFor } from '@testing-library/react';
import { act } from 'react-dom/test-utils';
import { describe, test, expect, vi } from 'vitest';
import { usePromotionalCode } from './usePromotionalCode';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import { checkoutService } from '../services';

vi.mock('app/i18n/provider/TranslationProvider', () => ({
  useTranslationContext: vi.fn().mockReturnValue({
    translate: vi.fn().mockImplementation((key: string) => key),
  }),
}));

const mockPromoCodeData = {
  codeId: 'promo_123',
  amountOff: undefined,
  percentOff: 20,
  codeName: 'DISCOUNT20',
};

describe('Promotional Codes Custom Hook', () => {
  describe('Fetching a promotional code', () => {
    test('When there is an initial promo code name, then it is fetched directly', async () => {
      const initialCouponCode = 'INITIAL_COUPON_CODE';
      vi.spyOn(checkoutService, 'fetchPromotionCodeByName').mockResolvedValue({
        ...mockPromoCodeData,
        codeName: initialCouponCode,
      });
      const props = {
        priceId: 'price_123',
        promoCodeName: initialCouponCode,
      };

      const { result } = renderHook(() => usePromotionalCode(props));

      await waitFor(() => {
        expect(result.current.promoCodeData).toEqual({
          ...mockPromoCodeData,
          codeName: initialCouponCode,
        });
      });
    });

    test('When there is no initial promo code name, then it is resolved from the first render', () => {
      const props = {
        priceId: 'price_123',
        promoCodeName: null,
      };

      const { result } = renderHook(() => usePromotionalCode(props));

      expect(result.current.isInitialPromoCodeResolved).toBe(true);
    });

    test('When the initial promo code is fetched successfully, then it is marked as resolved', async () => {
      const initialCouponCode = 'INITIAL_COUPON_CODE';
      vi.spyOn(checkoutService, 'fetchPromotionCodeByName').mockResolvedValue({
        ...mockPromoCodeData,
        codeName: initialCouponCode,
      });
      const props = {
        priceId: 'price_123',
        promoCodeName: initialCouponCode,
      };

      const { result } = renderHook(() => usePromotionalCode(props));

      await waitFor(() => {
        expect(result.current.isInitialPromoCodeResolved).toBe(true);
      });
    });

    test('When the initial promo code fetch fails, then it is marked as resolved and the error is stored', async () => {
      const initialCouponCode = 'INVALID_COUPON_CODE';
      const error = Object.assign(new Error('Promo code not found'), { status: 404 });
      vi.spyOn(checkoutService, 'fetchPromotionCodeByName').mockRejectedValue(error);
      const props = {
        priceId: 'price_123',
        promoCodeName: initialCouponCode,
      };

      const { result } = renderHook(() => usePromotionalCode(props));

      await waitFor(() => {
        expect(result.current.isInitialPromoCodeResolved).toBe(true);
      });

      expect(result.current.couponError).toBe('Promo code not found');
      expect(result.current.promoCodeData).toBeUndefined();
    });

    test('When fetching a promotional code, then promo code data is saved', async () => {
      vi.spyOn(checkoutService, 'fetchPromotionCodeByName').mockResolvedValue(mockPromoCodeData);
      const props = {
        priceId: 'price_123',
        promoCodeName: null,
      };

      const { result } = renderHook(() => usePromotionalCode(props));

      await act(async () => {
        await result.current.fetchPromotionCode({ priceId: 'price_123', promotionCode: 'DISCOUNT10' });
      });

      expect(result.current.promoCodeData).toEqual({
        codeId: 'promo_123',
        codeName: 'DISCOUNT10',
        amountOff: undefined,
        percentOff: 20,
      });
    });
  });

  describe('Removing coupon code data', () => {
    test('When removing coupon code, then promotional code is removed', async () => {
      vi.spyOn(checkoutService, 'fetchPromotionCodeByName').mockResolvedValue(mockPromoCodeData);
      const props = {
        priceId: 'price_123',
        promoCodeName: null,
      };

      const { result } = renderHook(() => usePromotionalCode(props));

      await act(async () => {
        await result.current.fetchPromotionCode({ priceId: 'price_123', promotionCode: 'DISCOUNT10' });
      });

      act(() => {
        result.current.removeCouponCode();
      });

      expect(result.current.promoCodeData).toBeUndefined();
      expect(result.current.couponError).toBeNull();
    });
  });

  describe('On promo code error', () => {
    test('When promo code is not found, then an error indicating so is thrown', () => {
      const props = { priceId: 'price_123', promoCodeName: null };
      const { result } = renderHook(() => usePromotionalCode(props));
      const error = Object.assign(new Error('Promo code not found'), { status: 404 });

      act(() => {
        result.current.onPromoCodeError(error);
      });

      expect(result.current.couponError).toBe('Promo code not found');
      expect(result.current.promoCodeData).toBeUndefined();
    });

    test('When there is a bad request while fetching the coupon code, then an error indicating so is thrown', () => {
      const props = { priceId: 'price_123', promoCodeName: null };
      const { result } = renderHook(() => usePromotionalCode(props));
      const error = Object.assign(new Error('Invalid request'), { status: 400 });

      act(() => {
        result.current.onPromoCodeError(error);
      });

      expect(result.current.couponError).toBe('Invalid request');
    });

    test('When it is a random error, then a general error indicating so is thrown', () => {
      const props = { priceId: 'price_123', promoCodeName: null };
      const { result } = renderHook(() => usePromotionalCode(props));
      const error = new Error('Unknown error');

      act(() => {
        result.current.onPromoCodeError(error);
      });

      expect(result.current.couponError).toBe('notificationMessages.errorApplyingCoupon');
    });

    test('When an error occurs and we want to show a notification, then a toast notification is shown', () => {
      const props = { priceId: 'price_123', promoCodeName: null };
      const { result } = renderHook(() => usePromotionalCode(props));
      const error = new Error('Error applying coupon');
      const notificationsServiceSpy = vi.spyOn(notificationsService, 'show');

      act(() => {
        result.current.onPromoCodeError(error, true);
      });

      expect(notificationsServiceSpy).toHaveBeenCalledWith({
        text: 'notificationMessages.errorApplyingCoupon',
        type: ToastType.Error,
      });
    });
  });

  describe('Coupon when the billing term is chosen in the checkout', () => {
    test('When the price is not known yet, then the coupon waits for it before being checked', async () => {
      const fetchPromotionCodeSpy = vi
        .spyOn(checkoutService, 'fetchPromotionCodeByName')
        .mockResolvedValue(mockPromoCodeData);

      const { result, rerender } = renderHook((props) => usePromotionalCode(props), {
        initialProps: { priceId: null as string | null, promoCodeName: 'DISCOUNT20' },
      });

      expect(fetchPromotionCodeSpy).not.toHaveBeenCalled();
      expect(result.current.isInitialPromoCodeResolved).toBe(false);

      rerender({ priceId: 'price_3_years', promoCodeName: 'DISCOUNT20' });

      await waitFor(() => expect(result.current.isInitialPromoCodeResolved).toBe(true));
      expect(fetchPromotionCodeSpy).toHaveBeenCalledWith('price_3_years', 'DISCOUNT20');
    });

    test('When the user changes the term, then the applied coupon is checked again for the new price', async () => {
      const fetchPromotionCodeSpy = vi
        .spyOn(checkoutService, 'fetchPromotionCodeByName')
        .mockResolvedValue(mockPromoCodeData);

      const { result, rerender } = renderHook((props) => usePromotionalCode(props), {
        initialProps: { priceId: 'price_3_years' as string | null, promoCodeName: 'DISCOUNT20' },
      });
      await waitFor(() => expect(result.current.promoCodeData).toBeDefined());

      rerender({ priceId: 'price_monthly', promoCodeName: 'DISCOUNT20' });

      await waitFor(() => expect(fetchPromotionCodeSpy).toHaveBeenCalledWith('price_monthly', 'DISCOUNT20'));
    });

    test('When the coupon does not apply to the new term, then it is removed and the error is shown', async () => {
      vi.spyOn(checkoutService, 'fetchPromotionCodeByName')
        .mockResolvedValueOnce(mockPromoCodeData)
        .mockRejectedValueOnce(new Error('Coupon not valid for this price'));

      const { result, rerender } = renderHook((props) => usePromotionalCode(props), {
        initialProps: { priceId: 'price_3_years' as string | null, promoCodeName: 'DISCOUNT20' },
      });
      await waitFor(() => expect(result.current.promoCodeData).toBeDefined());

      rerender({ priceId: 'price_monthly', promoCodeName: 'DISCOUNT20' });

      await waitFor(() => expect(result.current.promoCodeData).toBeUndefined());
      expect(result.current.couponError).toBe('notificationMessages.errorApplyingCoupon');
    });

    test('When the user removed the coupon and then changes the term, then the coupon is not applied again', async () => {
      const fetchPromotionCodeSpy = vi
        .spyOn(checkoutService, 'fetchPromotionCodeByName')
        .mockResolvedValue(mockPromoCodeData);

      const { result, rerender } = renderHook((props) => usePromotionalCode(props), {
        initialProps: { priceId: 'price_3_years' as string | null, promoCodeName: 'DISCOUNT20' },
      });
      await waitFor(() => expect(result.current.promoCodeData).toBeDefined());

      act(() => result.current.removeCouponCode());
      rerender({ priceId: 'price_monthly', promoCodeName: 'DISCOUNT20' });

      expect(fetchPromotionCodeSpy).toHaveBeenCalledTimes(1);
      expect(result.current.promoCodeData).toBeUndefined();
    });

    test('When the term changes before the previous coupon check ends, then only the check for the latest term counts', async () => {
      let rejectFirstCheck: (error: Error) => void = () => undefined;
      vi.spyOn(checkoutService, 'fetchPromotionCodeByName').mockImplementation((priceId) =>
        priceId === 'price_3_years'
          ? new Promise((_, reject) => {
              rejectFirstCheck = reject;
            })
          : Promise.resolve(mockPromoCodeData),
      );

      const { result, rerender } = renderHook((props) => usePromotionalCode(props), {
        initialProps: { priceId: 'price_3_years' as string | null, promoCodeName: 'DISCOUNT20' },
      });
      rerender({ priceId: 'price_monthly', promoCodeName: 'DISCOUNT20' });
      await waitFor(() => expect(result.current.promoCodeData).toBeDefined());

      await act(async () => rejectFirstCheck(new Error('Coupon not valid for this price')));

      expect(result.current.promoCodeData).toBeDefined();
      expect(result.current.couponError).toBeNull();
    });
  });
});
