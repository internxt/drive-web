import { render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { PriceWithTax } from '@internxt/sdk/dist/payments/types';
import { TranslationProvider } from 'app/i18n/provider/TranslationProvider';
import enJson from 'app/i18n/locales/en.json';
import { CheckoutTerm } from '../utils';
import { CheckoutProductCard } from './CheckoutProductCard';

vi.mock('app/theme/ThemeProvider', () => ({ useThemeContext: () => ({ checkoutTheme: 'light' }) }));

const YEARLY_PLAN: PriceWithTax = {
  price: {
    id: 'price_3_years',
    bytes: 1024 ** 4,
    decimalAmount: 199.99,
    amount: 19999,
    currency: 'eur',
    interval: 'year',
    type: UserType.Individual,
    product: 'prod_essential',
    planName: 'essential',
  },
  taxes: { tax: 0, decimalTax: 0, amountWithTax: 19999, decimalAmountWithTax: 199.99 },
};

const MONTHLY_PLAN: PriceWithTax = {
  price: { ...YEARLY_PLAN.price, id: 'price_monthly', interval: 'month', decimalAmount: 9.99, amount: 999 },
  taxes: { tax: 0, decimalTax: 0, amountWithTax: 999, decimalAmountWithTax: 9.99 },
};

const THREE_YEARS_TERM: CheckoutTerm = {
  priceId: 'price_3_years',
  interval: 'year',
  intervalCount: 3,
  hasCommitment: false,
  amount: 199.99,
  currency: 'eur',
  isDisabled: false,
};

const MONTHLY_WITH_COMMITMENT_TERM: CheckoutTerm = {
  priceId: 'price_monthly',
  interval: 'month',
  intervalCount: 1,
  hasCommitment: true,
  amount: 9.99,
  currency: 'eur',
  isDisabled: false,
};

const renderCard = (selectedPlan: PriceWithTax, selectedTerm?: CheckoutTerm) => {
  void i18next.init({ lng: 'en', resources: { en: { translation: enJson } }, initAsync: false });

  render(
    <I18nextProvider i18n={i18next}>
      <TranslationProvider>
        <CheckoutProductCard
          selectedPlan={selectedPlan}
          showCouponCode={false}
          onRemoveAppliedCouponCode={vi.fn()}
          onCouponInputChange={vi.fn()}
          selectedTerm={selectedTerm}
        />
      </TranslationProvider>
    </I18nextProvider>,
  );
};

describe('Checkout summary of the plan being bought', () => {
  test('When the plan is billed every few years, then the summary says how many years it covers', () => {
    renderCard(YEARLY_PLAN, THREE_YEARS_TERM);

    expect(screen.getByText((text) => text.endsWith(' 3 years') && !text.startsWith('Billed'))).toBeInTheDocument();
    expect(screen.getByText('Billed every 3 years')).toBeInTheDocument();
  });

  test('When the monthly term with a commitment is chosen, then the summary calls it monthly and mentions the commitment', () => {
    renderCard(MONTHLY_PLAN, MONTHLY_WITH_COMMITMENT_TERM);

    expect(screen.getByText('Essential Monthly')).toBeInTheDocument();
    expect(screen.getByText('Billed every month, 12-month commitment')).toBeInTheDocument();
  });

  test('When a single price is bought from a link without choosing a term, then the summary keeps the annual texts', () => {
    renderCard(YEARLY_PLAN);

    expect(screen.getByText(/annual$/)).toBeInTheDocument();
    expect(screen.getByText('Billed annually')).toBeInTheDocument();
  });

  test('When a monthly price is bought from a link without choosing a term, then the summary keeps calling it annual', () => {
    renderCard(MONTHLY_PLAN);

    expect(screen.getByText(/annual$/)).toBeInTheDocument();
    expect(screen.getByText('Billed monthly')).toBeInTheDocument();
  });
});
