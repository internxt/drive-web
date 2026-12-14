import { useId } from 'react';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import { BillingTerm, getBillingTermDescription, getBillingTermLabel } from '../utils';
import { Currency } from '../types';
import { formatPrice } from '../utils/formatPrice';

interface CheckoutBillingTermSelectorProps {
  terms: BillingTerm[];
  selectedPriceId?: string;
  currentPriceId?: string;
  showAmountsWithTax?: boolean;
  notice?: string;
  onBillingTermSelected: (priceId: string) => void;
}

export const CheckoutBillingTermSelector = ({
  terms,
  selectedPriceId,
  currentPriceId,
  showAmountsWithTax = false,
  notice,
  onBillingTermSelected,
}: CheckoutBillingTermSelectorProps) => {
  const { translate } = useTranslationContext();
  const titleId = useId();
  const isLifetimeBlocked = terms.some((term) => term.isDisabled);
  const lifetimeFallbackMessage = isLifetimeBlocked
    ? translate('checkout.billingTermSelector.lifetimeBlocked')
    : undefined;
  const shownNotice = notice ?? lifetimeFallbackMessage;

  return (
    <div className="flex w-full flex-col space-y-3 rounded-2xl border border-gray-10 bg-surface p-5">
      <p id={titleId} className="text-lg font-semibold text-gray-100">
        {translate('checkout.billingTermSelector.title')}
      </p>
      <div role="radiogroup" aria-labelledby={titleId} className="flex flex-col space-y-2">
        {terms.map((term) => {
          const currencySymbol = Currency[term.currency];
          const isSelected = term.priceId === selectedPriceId;
          const isCurrentPlan = term.priceId === currentPriceId;
          const amount = showAmountsWithTax ? (term.amountWithTax ?? term.amount) : term.amount;
          const monthlyAmount = showAmountsWithTax
            ? (term.monthlyAmountWithTax ?? term.monthlyAmount)
            : term.monthlyAmount;
          const showMonthlyAmount = monthlyAmount !== undefined && term.interval !== 'month';

          return (
            <button
              key={term.priceId}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={term.isDisabled || isCurrentPlan}
              onClick={() => onBillingTermSelected(term.priceId)}
              className={`flex w-full flex-row items-center justify-between rounded-xl border-2 p-4 text-left ${
                isSelected ? 'border-primary bg-primary/3 dark:bg-primary/10' : 'border-gray-10 hover:bg-highlight/5'
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              <div className="flex flex-col">
                <span className="font-medium text-gray-100">
                  {getBillingTermLabel(term, translate)}
                  {isCurrentPlan && (
                    <span className="ml-2 rounded-md bg-gray-5 px-1.5 py-0.5 text-xs font-medium text-gray-60">
                      {translate('checkout.billingTermSelector.currentPlan')}
                    </span>
                  )}
                </span>
                <span className="text-sm text-gray-60">{getBillingTermDescription(term, translate)}</span>
              </div>
              <div className="flex flex-col items-end">
                <span className="font-semibold text-gray-100">
                  {currencySymbol}
                  {formatPrice(amount)}
                </span>
                {showMonthlyAmount && (
                  <span className="text-sm text-gray-60">
                    {translate('checkout.billingTermSelector.perMonth', {
                      price: `${currencySymbol}${formatPrice(monthlyAmount as number)}`,
                    })}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
      {shownNotice && <p className="text-sm text-gray-60">{shownNotice}</p>}
    </div>
  );
};
