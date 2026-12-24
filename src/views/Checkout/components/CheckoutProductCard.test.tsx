import { render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { CouponCodeData, UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { PriceWithTax } from '@internxt/sdk/dist/payments/types';
import { TranslationProvider } from 'app/i18n/provider/TranslationProvider';
import enJson from 'app/i18n/locales/en.json';
import { BillingTerm } from '../utils';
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

const THREE_YEARS_TERM: BillingTerm = {
  priceId: 'price_3_years',
  interval: 'year',
  intervalCount: 3,
  hasCommitment: false,
  amount: 199.99,
  amountWithDiscount: 199.99,
  currency: 'eur',
  isDisabled: false,
};

const MONTHLY_WITH_COMMITMENT_TERM: BillingTerm = {
  priceId: 'price_monthly',
  interval: 'month',
  intervalCount: 1,
  hasCommitment: true,
  amount: 9.99,
  amountWithDiscount: 9.99,
  currency: 'eur',
  isDisabled: false,
};

const MONTHLY_TERM: BillingTerm = { ...MONTHLY_WITH_COMMITMENT_TERM, hasCommitment: false };

const ANNUAL_BILLED_MONTHLY_NOTICE = /^Annual plan, billed at/;

const renderCard = (selectedPlan: PriceWithTax, selectedTerm?: BillingTerm, couponCodeData?: CouponCodeData) => {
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
          couponCodeData={couponCodeData}
        />
      </TranslationProvider>
    </I18nextProvider>,
  );
};

describe('Checkout summary of the plan being bought', () => {
  test('When a coupon is applied, then the summary shows the price, taxes and total charged by the backend', () => {
    const monthlyWithCoupon: PriceWithTax = {
      ...MONTHLY_PLAN,
      taxes: { tax: 63, decimalTax: 0.63, amountWithTax: 363, decimalAmountWithTax: 3.63 },
    };

    renderCard(monthlyWithCoupon, MONTHLY_TERM, { codeId: 'promo', codeName: '70OFF', percentOff: 70 });

    expect(screen.getByText('€3')).toBeInTheDocument();
    expect(screen.getByText('€0.63')).toBeInTheDocument();
    expect(screen.getByText('€3.63')).toBeInTheDocument();
    expect(screen.queryByText('€2.99')).not.toBeInTheDocument();
  });

  test('When the plan is billed every few years, then the summary names the term and says how often it is billed', () => {
    renderCard(YEARLY_PLAN, THREE_YEARS_TERM);

    expect(screen.getByText((text) => text.endsWith(' Triennial'))).toBeInTheDocument();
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

  test('When the monthly term without commitment is chosen, then the summary does not present it as an annual plan', () => {
    renderCard(MONTHLY_PLAN, MONTHLY_TERM);

    expect(screen.getByText('Billed every month')).toBeInTheDocument();
    expect(screen.queryByText(ANNUAL_BILLED_MONTHLY_NOTICE)).not.toBeInTheDocument();
  });

  test('When the monthly term with a commitment is chosen, then the summary explains it is an annual plan billed monthly', () => {
    renderCard(MONTHLY_PLAN, MONTHLY_WITH_COMMITMENT_TERM);

    expect(screen.getByText(ANNUAL_BILLED_MONTHLY_NOTICE)).toBeInTheDocument();
  });

  test('When a monthly price is bought from a link without choosing a term, then the summary still explains it is an annual plan billed monthly', () => {
    renderCard(MONTHLY_PLAN);

    expect(screen.getByText(ANNUAL_BILLED_MONTHLY_NOTICE)).toBeInTheDocument();
  });
});
