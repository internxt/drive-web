import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { TranslationProvider } from 'app/i18n/provider/TranslationProvider';
import enJson from 'app/i18n/locales/en.json';
import { CheckoutTerm } from '../utils';
import { CheckoutTermSelector } from './CheckoutTermSelector';

const term = (overrides: Partial<CheckoutTerm>): CheckoutTerm => ({
  priceId: 'price',
  interval: 'year',
  intervalCount: 1,
  hasCommitment: false,
  amount: 0,
  currency: 'eur',
  isDisabled: false,
  ...overrides,
});

const TERMS = [
  term({ priceId: 'price_monthly', interval: 'month', hasCommitment: true, amount: 9.99, monthlyAmount: 9.99 }),
  term({ priceId: 'price_3_years', intervalCount: 3, amount: 199.99, monthlyAmount: 199.99 / 36 }),
  term({ priceId: 'price_lifetime', interval: 'lifetime', amount: 299 }),
];

const renderSelector = (terms: CheckoutTerm[] = TERMS) => {
  void i18next.init({ lng: 'en', resources: { en: { translation: enJson } }, initAsync: false });
  const onTermSelected = vi.fn();

  render(
    <I18nextProvider i18n={i18next}>
      <TranslationProvider>
        <CheckoutTermSelector terms={terms} selectedPriceId="price_3_years" onTermSelected={onTermSelected} />
      </TranslationProvider>
    </I18nextProvider>,
  );

  return { onTermSelected };
};

describe('Billing term selector in the checkout', () => {
  test('When the terms are shown, then each one has its length, total and price per month', () => {
    renderSelector();

    expect(screen.getByRole('radiogroup', { name: 'Choose your billing period' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Monthly.*12-month commitment.*€9\.99/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /3 years.*Billed every 3 years.*€199\.99.*€5\.55\/month/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Lifetime.*One-time payment.*€299/ })).not.toBeChecked();
  });

  test('When the user picks another term, then that price is selected', () => {
    const { onTermSelected } = renderSelector();

    fireEvent.click(screen.getByRole('radio', { name: /Lifetime/ }));

    expect(onTermSelected).toHaveBeenCalledWith('price_lifetime');
  });

  test('When lifetime cannot be bought yet, then it is disabled and the reason is explained', () => {
    const { onTermSelected } = renderSelector([TERMS[0], { ...TERMS[2], isDisabled: true }]);

    const lifetimeOption = screen.getByRole('radio', { name: /Lifetime/ });
    expect(lifetimeOption).toBeDisabled();
    fireEvent.click(lifetimeOption);
    expect(onTermSelected).not.toHaveBeenCalled();
    expect(screen.getByText(/once your subscription can be cancelled/)).toBeInTheDocument();
  });
});
