import { describe, it, expect, test, vi } from 'vitest';
import {
  determineSubscriptionChangeType,
  displayAmount,
  getCurrentUsage,
  getPlanInfo,
  getPlanName,
  getRenewalPeriod,
  isHigherProduct,
  isSamePlan,
} from './planUtils';
import { DisplayPrice, RenewalPeriod, UserSubscription } from '@internxt/sdk/dist/drive/payments/types/types';
import { UsageResponseV2 } from '@internxt/sdk/dist/drive/storage/types';

vi.mock('i18next', () => ({
  t: vi.fn((key: string) => key),
}));

vi.mock('app/drive/services/size.service', () => ({
  bytesToString: vi.fn((bytes: number) => `${bytes}B`),
}));

describe('planUtils', () => {
  describe('displayAmount', () => {
    it('should convert cents to currency with custom decimal points', () => {
      expect(displayAmount(1999)).toBe('19.99');
      expect(displayAmount(1999, 0)).toBe('20');
    });
  });

  describe('getCurrentUsage', () => {
    it('should return total usage or -1 when null', () => {
      expect(getCurrentUsage({ total: 500000 } as UsageResponseV2)).toBe(500000);
      expect(getCurrentUsage(null)).toBe(-1);
    });
  });

  describe('getRenewalPeriod', () => {
    it('should map renewal periods correctly', () => {
      expect(getRenewalPeriod(RenewalPeriod.Monthly)).toBe('month');
      expect(getRenewalPeriod(RenewalPeriod.Annually)).toBe('year');
      expect(getRenewalPeriod(RenewalPeriod.Lifetime)).toBe('lifetime');
      expect(getRenewalPeriod()).toBe(null);
    });
  });

  describe('getPlanName', () => {
    it('should return plan name from different sources', () => {
      expect(getPlanName({ simpleName: '200 GB' } as any)).toBe('200 GB');
      expect(getPlanName(null, 1024)).toBe('1024B');
      expect(getPlanName(null)).toBe('1GB');
    });
  });

  describe('getPlanInfo', () => {
    it('should format plan info for different intervals', () => {
      const annualPlan = { price: 49.99, currency: 'eur', renewalPeriod: RenewalPeriod.Annually } as any;
      expect(getPlanInfo(annualPlan)).toContain('49.99');

      const monthlyPlan = { monthlyPrice: 9.99, currency: 'usd', renewalPeriod: RenewalPeriod.Monthly } as any;
      expect(getPlanInfo(monthlyPlan)).toContain('9.99');

      expect(getPlanInfo(null)).toBe('views.account.tabs.billing.cancelSubscriptionModal.infoBox.free');
    });

    it('When the price has cents that floating point cannot represent exactly, then the exact price is shown', () => {
      const monthlyPlan = { monthlyPrice: 19.99, currency: 'eur', renewalPeriod: RenewalPeriod.Monthly } as any;
      const annualPlan = { price: 4.35, currency: 'eur', renewalPeriod: RenewalPeriod.Annually } as any;

      expect(getPlanInfo(monthlyPlan)).toContain('19.99 ');
      expect(getPlanInfo(annualPlan)).toContain('4.35 ');
    });
  });

  describe('determineSubscriptionChangeType', () => {
    it('should return "free" for free to free', () => {
      const result = determineSubscriptionChangeType({
        priceSelected: {} as DisplayPrice,
        currentUserSubscription: { type: 'free' } as UserSubscription,
        planLimit: 0,
        isFreePriceSelected: true,
        currentPlanRenewalInterval: null,
        prices: [],
      });
      expect(result).toBe('free');
    });

    it('should return "upgrade" when selecting larger storage', () => {
      const result = determineSubscriptionChangeType({
        priceSelected: { interval: 'month', bytes: 200 * 1024 ** 3 } as DisplayPrice,
        currentUserSubscription: { type: 'subscription' } as UserSubscription,
        planLimit: 100 * 1024 ** 3,
        isFreePriceSelected: false,
        currentPlanRenewalInterval: 'month',
        prices: [],
      });
      expect(result).toBe('upgrade');
    });

    it('should return "downgrade" when selecting smaller storage', () => {
      const result = determineSubscriptionChangeType({
        priceSelected: { interval: 'month', bytes: 100 * 1024 ** 3 } as DisplayPrice,
        currentUserSubscription: { type: 'subscription' } as UserSubscription,
        planLimit: 200 * 1024 ** 3,
        isFreePriceSelected: false,
        currentPlanRenewalInterval: 'month',
        prices: [],
      });
      expect(result).toBe('downgrade');
    });

    it('should return "upgrade" when switching from month to year with same storage', () => {
      const result = determineSubscriptionChangeType({
        priceSelected: { interval: 'year', bytes: 100 * 1024 ** 3 } as DisplayPrice,
        currentUserSubscription: { type: 'subscription' } as UserSubscription,
        planLimit: 100 * 1024 ** 3,
        isFreePriceSelected: false,
        currentPlanRenewalInterval: 'month',
        prices: [],
      });
      expect(result).toBe('upgrade');
    });

    it('should return "manageBilling" when same storage and interval', () => {
      const result = determineSubscriptionChangeType({
        priceSelected: { interval: 'month', bytes: 100 * 1024 ** 3 } as DisplayPrice,
        currentUserSubscription: { type: 'subscription' } as UserSubscription,
        planLimit: 100 * 1024 ** 3,
        isFreePriceSelected: false,
        currentPlanRenewalInterval: 'month',
        prices: [],
      });
      expect(result).toBe('manageBilling');
    });

    it('should return "upgrade" for lifetime to larger lifetime', () => {
      const result = determineSubscriptionChangeType({
        priceSelected: { interval: 'lifetime', bytes: 500 * 1024 ** 3 } as DisplayPrice,
        currentUserSubscription: { type: 'lifetime' } as UserSubscription,
        planLimit: 200 * 1024 ** 3,
        isFreePriceSelected: false,
        currentPlanRenewalInterval: 'lifetime',
        prices: [],
      });
      expect(result).toBe('upgrade');
    });
  });

  describe('Current plan', () => {
    const premiumYearly = {
      id: 'premium-yearly',
      productId: 'premium-product',
      tierId: 'premium-tier',
      planName: 'premium',
      interval: 'year',
    } as DisplayPrice;
    const untieredYearly = {
      id: 'untiered-yearly',
      productId: 'premium-product',
      tierId: null,
      planName: null,
      interval: 'year',
    } as DisplayPrice;
    const premiumLifetime = {
      id: 'premium-lifetime',
      productId: 'premium-lifetime-product',
      tierId: 'premium-lifetime-tier',
      planName: 'premium',
      interval: 'lifetime',
    } as DisplayPrice;

    const yearlySubscription = (tierId?: string | null) =>
      ({ type: 'subscription', productId: 'premium-product', interval: 'year', tierId }) as UserSubscription;

    test('When the user subscribed to a product without a plan, then the price of that product that grants a plan is not their current plan', () => {
      expect(isSamePlan(premiumYearly, yearlySubscription(null))).toBe(false);
      expect(isSamePlan(untieredYearly, yearlySubscription(null))).toBe(true);
    });

    test('When the user has a plan, then only the price with the same product, plan and interval is their current plan', () => {
      expect(isSamePlan(premiumYearly, yearlySubscription('premium-tier'))).toBe(true);
      expect(isSamePlan(untieredYearly, yearlySubscription('premium-tier'))).toBe(false);
      expect(isSamePlan({ ...premiumYearly, interval: 'month' }, yearlySubscription('premium-tier'))).toBe(false);
    });

    test('When the user has a lifetime plan, then the lifetime price of that product and plan is their current plan', () => {
      const lifetime = {
        type: 'lifetime',
        productId: 'premium-lifetime-product',
        tierId: 'premium-lifetime-tier',
      } as UserSubscription;

      expect(isSamePlan(premiumLifetime, lifetime)).toBe(true);
      expect(isSamePlan({ ...premiumLifetime, tierId: null }, lifetime)).toBe(false);
    });

    test('When the subscription does not say which plan the user has, then the current plan is matched by product and interval', () => {
      expect(isSamePlan(premiumYearly, yearlySubscription(undefined))).toBe(true);
      expect(isSamePlan(untieredYearly, yearlySubscription(undefined))).toBe(true);
    });

    test('When the user is on the free plan, then no paid price is their current plan', () => {
      expect(isSamePlan(premiumYearly, { type: 'free' })).toBe(false);
    });
  });

  describe('Changing plan', () => {
    const TB = 1024 ** 4;
    const essential = { id: 'essential', tierId: 'essential-tier', planName: 'essential', bytes: TB, interval: 'year' };
    const premium = { id: 'premium', tierId: 'premium-tier', planName: 'premium', bytes: 2 * TB, interval: 'year' };
    const ultimate = { id: 'ultimate', tierId: 'ultimate-tier', planName: 'ultimate', bytes: 5 * TB, interval: 'year' };
    const premiumLifetime = {
      id: 'premium-lifetime',
      tierId: 'premium-lifetime-tier',
      planName: 'premium',
      bytes: 2 * TB,
      interval: 'lifetime',
    };
    const listedPrices = [essential, premium, ultimate, premiumLifetime] as DisplayPrice[];

    const changeTo = (priceSelected: object, currentUserSubscription: UserSubscription, planLimit: number) =>
      determineSubscriptionChangeType({
        priceSelected: priceSelected as DisplayPrice,
        currentUserSubscription,
        planLimit,
        isFreePriceSelected: false,
        currentPlanRenewalInterval: 'year',
        prices: listedPrices,
      });

    const yearlyWithTier = (tierId?: string | null) =>
      ({ type: 'subscription', productId: 'any-product', interval: 'year', tierId }) as UserSubscription;

    test('When a user without a plan has 2TB, then every plan is an upgrade, even one with less storage', () => {
      expect(changeTo(essential, yearlyWithTier(null), 2 * TB)).toBe('upgrade');
      expect(changeTo(premium, yearlyWithTier(null), 2 * TB)).toBe('upgrade');
      expect(changeTo(ultimate, yearlyWithTier(null), 2 * TB)).toBe('upgrade');
    });

    test('When a Premium user looks at the other plans, then Essential is a downgrade and Ultimate an upgrade', () => {
      expect(changeTo(essential, yearlyWithTier('premium-tier'), 2 * TB)).toBe('downgrade');
      expect(changeTo(ultimate, yearlyWithTier('premium-tier'), 2 * TB)).toBe('upgrade');
    });

    test('When a Premium user looks at Premium with the same interval, then they can manage their billing', () => {
      expect(changeTo(premium, yearlyWithTier('premium-tier'), 2 * TB)).toBe('manageBilling');
    });

    test('When a yearly Premium user looks at the lifetime Premium, then it is an upgrade', () => {
      expect(changeTo(premiumLifetime, yearlyWithTier('premium-tier'), 2 * TB)).toBe('upgrade');
    });

    test('When a free user looks at a paid plan, then it is an upgrade', () => {
      expect(changeTo(essential, { type: 'free' }, 1024 ** 3)).toBe('upgrade');
    });

    test('When a lifetime user looks at another lifetime, then it is an upgrade', () => {
      const lifetime = { type: 'lifetime', tierId: 'premium-lifetime-tier' } as UserSubscription;

      expect(changeTo({ ...essential, interval: 'lifetime' }, lifetime, 2 * TB)).toBe('upgrade');
    });

    test('When the current plan cannot be found among the prices, then plans are compared by storage', () => {
      expect(changeTo(essential, yearlyWithTier('retired-tier'), 2 * TB)).toBe('downgrade');
      expect(changeTo(essential, yearlyWithTier(undefined), 2 * TB)).toBe('downgrade');
    });

    test('When the current plan has no known name, then plans are compared by storage', () => {
      const unnamedPlan = { id: 'unnamed', tierId: 'unnamed-tier', planName: null, bytes: 2 * TB, interval: 'year' };
      const prices = [essential, unnamedPlan] as DisplayPrice[];

      const result = determineSubscriptionChangeType({
        priceSelected: essential as DisplayPrice,
        currentUserSubscription: yearlyWithTier('unnamed-tier'),
        planLimit: 2 * TB,
        isFreePriceSelected: false,
        currentPlanRenewalInterval: 'year',
        prices,
      });

      expect(result).toBe('downgrade');
    });

    test('When a Premium user looks at a plan with an unknown name and more storage, then it is an upgrade', () => {
      const unknownPlan = {
        id: 'unknown',
        tierId: 'unknown-tier',
        planName: 'unknown',
        bytes: 5 * TB,
        interval: 'year',
      };

      const result = determineSubscriptionChangeType({
        priceSelected: unknownPlan as DisplayPrice,
        currentUserSubscription: yearlyWithTier('premium-tier'),
        planLimit: 2 * TB,
        isFreePriceSelected: false,
        currentPlanRenewalInterval: 'year',
        prices: [premium, unknownPlan] as DisplayPrice[],
      });

      expect(result).toBe('upgrade');
    });

    test('When a Premium user looks at a price without a plan and more storage, then it is a downgrade', () => {
      const storageOnly = { id: 'storage-only', tierId: null, planName: null, bytes: 5 * TB, interval: 'year' };

      const result = determineSubscriptionChangeType({
        priceSelected: storageOnly as DisplayPrice,
        currentUserSubscription: yearlyWithTier('premium-tier'),
        planLimit: 2 * TB,
        isFreePriceSelected: false,
        currentPlanRenewalInterval: 'year',
        prices: [premium, storageOnly] as DisplayPrice[],
      });

      expect(result).toBe('downgrade');
    });
  });

  describe('Comparing the plan of two products', () => {
    const ONE_TB = 1099511627776;

    test('When both products have a known plan, then the higher plan wins even with less storage', () => {
      const ultimate = { planName: 'ultimate', bytes: ONE_TB };
      const premium = { planName: 'premium', bytes: 5 * ONE_TB };

      expect(isHigherProduct(ultimate, premium, 5 * ONE_TB)).toBe(true);
      expect(isHigherProduct(premium, ultimate, ONE_TB)).toBe(false);
    });

    test('When both products have the same plan, then it is not higher', () => {
      const premium = { planName: 'premium', bytes: 2 * ONE_TB };

      expect(isHigherProduct(premium, { planName: 'premium', bytes: ONE_TB }, ONE_TB)).toBe(false);
    });

    test('When one of the plans is unknown, then the storage of both products is compared', () => {
      const premium = { planName: 'premium', bytes: 2 * ONE_TB };

      expect(isHigherProduct(premium, { planName: 'legacy', bytes: ONE_TB }, 10 * ONE_TB)).toBe(true);
      expect(isHigherProduct(premium, { planName: 'legacy', bytes: 3 * ONE_TB }, ONE_TB)).toBe(false);
    });

    test('When the current product is not in the catalog, then the storage of the current plan is used', () => {
      const premium = { planName: 'premium', bytes: 2 * ONE_TB };

      expect(isHigherProduct(premium, undefined, ONE_TB)).toBe(true);
      expect(isHigherProduct(premium, undefined, 4 * ONE_TB)).toBe(false);
    });
  });
});
