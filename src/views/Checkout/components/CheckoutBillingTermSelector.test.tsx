import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { TranslationProvider } from 'app/i18n/provider/TranslationProvider';
import enJson from 'app/i18n/locales/en.json';
import { BillingTerm } from '../utils';
import { CheckoutBillingTermSelector } from './CheckoutBillingTermSelector';

const term = (overrides: Partial<BillingTerm>): BillingTerm => ({
  priceId: 'price',
  interval: 'year',
  intervalCount: 1,
  hasCommitment: false,
  amount: 0,
  currency: 'eur',
  isDisabled: false,
  ...overrides,
  amountWithDiscount: overrides.amountWithDiscount ?? overrides.amount ?? 0,
});

const TERMS = [
  term({ priceId: 'price_monthly', interval: 'month', hasCommitment: true, amount: 9.99, monthlyAmount: 9.99 }),
  term({ priceId: 'price_3_years', intervalCount: 3, amount: 199.99, monthlyAmount: 199.99 / 36 }),
  term({ priceId: 'price_lifetime', interval: 'lifetime', amount: 299 }),
];

const renderSelector = (terms: BillingTerm[] = TERMS, notice?: string) => {
  void i18next.init({ lng: 'en', resources: { en: { translation: enJson } }, initAsync: false });
  const onBillingTermSelected = vi.fn();

  render(
    <I18nextProvider i18n={i18next}>
      <TranslationProvider>
        <CheckoutBillingTermSelector
          terms={terms}
          selectedPriceId="price_3_years"
          notice={notice}
          onBillingTermSelected={onBillingTermSelected}
        />
      </TranslationProvider>
    </I18nextProvider>,
  );

  return { onBillingTermSelected };
};

describe('Billing term selector in the checkout', () => {
  test('When the terms are shown, then each one has its name, total and price per month', () => {
    renderSelector();

    expect(screen.getByRole('radiogroup', { name: 'Choose your billing period' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Monthly €9.99' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^Triennial\s*€199\.99\s*·\s*€5\.55\/month$/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Lifetime €299' })).not.toBeChecked();
    expect(screen.queryByText(/Billed every|One-time payment/)).not.toBeInTheDocument();
  });

  test('When the terms last one, two or three years, then they are called annual, biennial and triennial', () => {
    renderSelector([
      term({ priceId: 'price_1_year', amount: 99.99, monthlyAmount: 99.99 / 12 }),
      term({ priceId: 'price_2_years', intervalCount: 2, amount: 149.99, monthlyAmount: 149.99 / 24 }),
      TERMS[1],
    ]);

    expect(screen.getByRole('radio', { name: /^Annual/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^Biennial/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^Triennial/ })).toBeInTheDocument();
  });

  test('When a coupon is applied, then each term shows its total and price per month with the discount', () => {
    renderSelector([
      { ...TERMS[0], amountWithDiscount: 7.99 },
      { ...TERMS[1], amountWithDiscount: 0 },
      { ...TERMS[2], amountWithDiscount: 239.2 },
    ]);

    expect(screen.getByRole('radio', { name: 'Monthly €7.99' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^Triennial\s*€0\s*·\s*€0\/month$/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Lifetime €239.20' })).toBeInTheDocument();
  });

  test('When the user picks another term, then that price is selected', () => {
    const { onBillingTermSelected } = renderSelector();

    fireEvent.click(screen.getByRole('radio', { name: /Lifetime/ }));

    expect(onBillingTermSelected).toHaveBeenCalledWith('price_lifetime');
  });

  test('When lifetime cannot be bought yet, then it is disabled and the reason is explained', () => {
    const { onBillingTermSelected } = renderSelector([TERMS[0], { ...TERMS[2], isDisabled: true }]);

    const lifetimeOption = screen.getByRole('radio', { name: /Lifetime/ });
    expect(lifetimeOption).toBeDisabled();
    fireEvent.click(lifetimeOption);
    expect(onBillingTermSelected).not.toHaveBeenCalled();
    expect(screen.getByText(/once your subscription can be cancelled/)).toBeInTheDocument();
  });

  test('When the screen explains why the terms are blocked, then only that explanation is shown', () => {
    renderSelector([TERMS[0], { ...TERMS[2], isDisabled: true }], 'Your plan has a 12-month commitment.');

    expect(screen.getByText('Your plan has a 12-month commitment.')).toBeInTheDocument();
    expect(screen.queryByText(i18next.t('checkout.billingTermSelector.lifetimeBlocked'))).not.toBeInTheDocument();
  });
});
