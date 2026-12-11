import { render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { DisplayPrice, UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { PlanSelectionComponent } from './PlanSelectionComponent';

vi.mock('i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('i18next')>()),
  keyFromSelector: vi.fn(),
  t: (key: string) => key,
}));

const price = (overrides: Partial<DisplayPrice>): DisplayPrice => ({
  id: 'price',
  bytes: 1099511627776,
  interval: 'month',
  amount: 999,
  currency: 'eur',
  userType: UserType.Individual,
  ...overrides,
});

const FREE_PLAN = price({ id: 'free', bytes: 1073741824, amount: 0, currency: 'Free forever', planName: 'free' });

const renderPlans = (pricesToRender: DisplayPrice[]) =>
  render(
    <PlanSelectionComponent
      pricesToRender={pricesToRender}
      priceSelected={pricesToRender[0]}
      freePlanData={FREE_PLAN}
      showFreePriceCard
      isFreePlan={false}
      isCurrentSubscriptionPlan={() => false}
      translate={(key: string) => (key === 'preferences.account.plans.month' ? 'Month' : key)}
      onPriceSelected={vi.fn()}
    />,
  );

describe('Prices in the plans list', () => {
  test('When the price is monthly, then it shows the amount, the currency and the period', () => {
    renderPlans([price({ id: 'monthly', amount: 999, interval: 'month' })]);

    expect(screen.getByText('9.99 € month')).toBeInTheDocument();
  });

  test('When the amount has no cents, then the decimals are hidden', () => {
    renderPlans([price({ id: 'yearly', amount: 12000, interval: 'year', currency: 'usd' })]);

    expect(screen.getByText('120 $ month')).toBeInTheDocument();
  });

  test('When the price is lifetime, then no period is shown', () => {
    renderPlans([price({ id: 'lifetime', amount: 29900, interval: 'lifetime' })]);

    expect(screen.getByText('299 €')).toBeInTheDocument();
  });

  test('When the free plan is shown, then its card shows the free plan text', () => {
    renderPlans([price({ id: 'monthly' })]);

    expect(screen.getByText('Free forever')).toBeInTheDocument();
  });
});
