import { beforeAll, describe, expect, test } from 'vitest';
import i18next from 'i18next';
import { RenewalPeriod } from '@internxt/sdk/dist/drive/payments/types/types';
import enJson from 'app/i18n/locales/en.json';
import { getStoragePlan } from 'testUtils/fixtures/plan.fixtures';
import { getPlanInfo, getRenewalPeriod } from './planUtils';
import { formatPlanPaymentInterval } from './suscriptionUtils';

beforeAll(async () => {
  await i18next.init({ lng: 'en', resources: { en: { translation: enJson } } });
});

describe('Price of the current plan shown in Settings', () => {
  test('When the plan is billed every month, then it shows the price per month', () => {
    const plan = getStoragePlan({ renewalPeriod: RenewalPeriod.Monthly, price: 9.99, monthlyPrice: 9.99 });

    expect(getPlanInfo(plan)).toBe('9.99 €/month');
  });

  test('When the plan is billed every year, then it shows the price per year', () => {
    const plan = getStoragePlan({ renewalPeriod: RenewalPeriod.Annually, price: 99.99, monthlyPrice: 8.33 });

    expect(getPlanInfo(plan)).toBe('99.99 €/year');
  });

  test('When the plan is billed every 2 years, then it shows the price for the 2 years', () => {
    const plan = getStoragePlan({
      renewalPeriod: RenewalPeriod.Biennially,
      price: 149.99,
      monthlyPrice: 6.24,
    });

    expect(getPlanInfo(plan)).toBe('149.99 €/2 years');
  });

  test('When the plan is billed every 3 years, then it shows the price for the 3 years', () => {
    const plan = getStoragePlan({
      renewalPeriod: RenewalPeriod.Triennially,
      price: 189.99,
      monthlyPrice: 5.27,
    });

    expect(getPlanInfo(plan)).toBe('189.99 €/3 years');
  });

  test('When the plan is paid monthly with a 12-month commitment, then it shows the price per month and the commitment', () => {
    const plan = getStoragePlan({
      renewalPeriod: RenewalPeriod.Annually,
      price: 9.99,
      monthlyPrice: 9.99,
      commitment: { enabled: true },
    });

    expect(getPlanInfo(plan)).toBe('9.99 €/month · 12-month commitment');
  });

  test('When the plan has no name for its billing interval, then the period still comes from how it is billed', () => {
    const plan = getStoragePlan({
      renewalPeriod: RenewalPeriod.Annually,
      paymentInterval: null as unknown as RenewalPeriod,
      price: 99.99,
      monthlyPrice: 8.33,
    });

    expect(getPlanInfo(plan)).toBe('99.99 €/year');
  });

  test('When the user cancels a plan billed every 2 years, then the cancel dialog shows the same price for the 2 years', () => {
    const plan = getStoragePlan({
      renewalPeriod: RenewalPeriod.Biennially,
      price: 149.99,
      monthlyPrice: 6.24,
    });

    expect(formatPlanPaymentInterval(plan)).toBe('149.99 €/2 years');
  });

  test('When the user has no paid plan, then it shows the free plan', () => {
    expect(getPlanInfo(null)).toBe('Free');
  });

  test('When the plan is billed every few years, then the plans list treats it as a yearly plan', () => {
    expect(getRenewalPeriod(RenewalPeriod.Biennially)).toBe('year');
    expect(getRenewalPeriod(RenewalPeriod.Triennially)).toBe('year');
  });
});
