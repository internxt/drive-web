import { CheckIcon } from '@phosphor-icons/react';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import { UrgentCheckoutPlanSummary } from '../utils/getUrgentCheckoutPlanSummary';

interface UrgentCheckoutOrderSummaryProps {
  planSummary: UrgentCheckoutPlanSummary;
}

const SummaryRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex flex-row items-center justify-between">
    <p className="text-base text-slate-20">{label}</p>
    <p className="text-base font-medium text-white">{value}</p>
  </div>
);

export const UrgentCheckoutOrderSummary = ({ planSummary }: UrgentCheckoutOrderSummaryProps): JSX.Element => {
  const { translate } = useTranslationContext();
  const {
    planLabel,
    billedLabel,
    currencySymbol,
    discountedAmount,
    normalAmount,
    taxAmount,
    totalAmount,
    savingsAmount,
    discountPercent,
  } = planSummary;

  const hasDiscount = Boolean(discountPercent);
  const hasTaxes = Number(taxAmount) > 0;

  return (
    <div className="flex flex-col gap-4">
      {hasDiscount && (
        <div className="flex w-fit flex-row items-center gap-1.5 rounded-full border border-emerald-20 bg-emerald-30 px-3 py-1.5">
          <CheckIcon size={16} weight="bold" className="text-emerald-10" />
          <p className="text-sm font-semibold text-emerald-10">
            {translate('urgentCheckout.summary.discountApplied', { percent: discountPercent })}
          </p>
        </div>
      )}

      <div className="flex flex-row items-start justify-between gap-4">
        <p className="text-2xl font-bold text-white">{planLabel}</p>
        {hasDiscount && (
          <p className="pt-1 text-lg text-slate-30 line-through">
            {currencySymbol}
            {normalAmount}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <SummaryRow label={billedLabel} value={`${currencySymbol}${discountedAmount}`} />
        {hasTaxes && (
          <SummaryRow
            label={translate('urgentCheckout.summary.estimatedTax')}
            value={`${currencySymbol}${taxAmount}`}
          />
        )}
        {hasDiscount && (
          <div className="flex flex-row items-center justify-between">
            <p className="text-base font-medium text-emerald-10">
              {translate('checkout.productCard.saving', { percent: discountPercent })}
            </p>
            <p className="text-base font-medium text-emerald-10">
              -{currencySymbol}
              {savingsAmount}
            </p>
          </div>
        )}
      </div>

      <div className="border-t border-navy-20" />

      <div className="flex flex-row items-center justify-between">
        <p className="text-3xl font-bold text-white">{translate('checkout.productCard.total')}</p>
        <p className="text-3xl font-bold text-white">
          {currencySymbol}
          {totalAmount}
        </p>
      </div>
    </div>
  );
};
