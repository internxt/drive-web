import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalStorageItem } from 'app/core/types';
import { trackCheckoutCompleted } from './analytics.service';

const mocks = vi.hoisted(() => ({
  localStorageGet: vi.fn(),
  localStorageRemoveItem: vi.fn(),
  getUser: vi.fn(),
  sendPurchaseEvents: vi.fn(),
  isProduction: vi.fn(),
  notificationsShow: vi.fn(),
}));

vi.mock('services/local-storage.service', () => ({
  default: { get: mocks.localStorageGet, removeItem: mocks.localStorageRemoveItem },
}));
vi.mock('services/encrypted-storage.service', () => ({ default: { getUser: mocks.getUser } }));
vi.mock('services/env.service', () => ({
  default: { isProduction: mocks.isProduction, getVariable: vi.fn() },
}));
vi.mock('@internxt/analytics', () => ({ sendPurchaseEvents: mocks.sendPurchaseEvents }));
vi.mock('app/notifications/services/notifications.service', () => ({
  default: { show: mocks.notificationsShow },
  ToastType: { Error: 'error' },
}));
vi.mock('views/Checkout/services', () => ({ paymentService: { getStripe: vi.fn() } }));

const LOGGED_IN_BUYER = { uuid: 'user_123', email: 'buyer@internxt.com' };
const translate = (key: string) => key;

const PURCHASE_DATA: Partial<Record<string, string>> = {
  [LocalStorageItem.IsFirstPurchase]: 'true',
  [LocalStorageItem.SubscriptionID]: 'sub_123',
  [LocalStorageItem.AmountPaid]: '9.99',
  [LocalStorageItem.PriceId]: 'price_1U6Ev3FAOdcgaBMQHxOAmWPO',
  [LocalStorageItem.CouponCode]: 'TFA',
};

const givenStoredData = (data: Partial<Record<string, string>>) => {
  mocks.localStorageGet.mockImplementation((key) => data[key] ?? null);
};

describe('Purchase tracking', () => {
  beforeEach(() => {
    mocks.isProduction.mockReturnValue(true);
    mocks.getUser.mockResolvedValue(LOGGED_IN_BUYER);
    mocks.sendPurchaseEvents.mockResolvedValue(undefined);
    givenStoredData(PURCHASE_DATA);
  });

  it('When a logged-in buyer completes the checkout, then the purchase is sent to the trackers with their account', async () => {
    await trackCheckoutCompleted(translate);

    expect(mocks.sendPurchaseEvents).toHaveBeenCalledExactlyOnceWith({
      id: LOGGED_IN_BUYER.uuid,
      email: LOGGED_IN_BUYER.email,
    });
  });

  it('When a buyer without an account completes the checkout, then the purchase is sent with the customer they just created', async () => {
    mocks.getUser.mockResolvedValue(undefined);
    givenStoredData({
      ...PURCHASE_DATA,
      [LocalStorageItem.CheckoutCustomerId]: 'cus_123',
      [LocalStorageItem.CheckoutAccountSetupEmail]: 'new.buyer@internxt.com',
    });

    await trackCheckoutCompleted(translate);

    expect(mocks.sendPurchaseEvents).toHaveBeenCalledExactlyOnceWith({
      id: 'cus_123',
      email: 'new.buyer@internxt.com',
    });
  });

  it('When there is no buyer to attribute the purchase to, then the trackers are told so', async () => {
    mocks.getUser.mockResolvedValue(undefined);

    await trackCheckoutCompleted(translate);

    expect(mocks.sendPurchaseEvents).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('When tracking outside production, then nothing is sent to the trackers', async () => {
    mocks.isProduction.mockReturnValue(false);

    await trackCheckoutCompleted(translate);

    expect(mocks.sendPurchaseEvents).not.toHaveBeenCalled();
  });

  it('When the trackers fail, then the rest of the checkout is not affected', async () => {
    mocks.sendPurchaseEvents.mockRejectedValue(new Error('Network error'));

    await expect(trackCheckoutCompleted(translate)).resolves.toBeUndefined();
    expect(mocks.notificationsShow).not.toHaveBeenCalled();
  });

  it('When the checkout has been tracked, then the payment data is cleared so it is only reported once', async () => {
    await trackCheckoutCompleted(translate);

    expect(mocks.localStorageRemoveItem).toHaveBeenCalledWith(LocalStorageItem.SubscriptionID);
    expect(mocks.localStorageRemoveItem).toHaveBeenCalledWith(LocalStorageItem.AmountPaid);
  });
});
