import { LockKeyIcon } from '@phosphor-icons/react';
import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';

export const UrgentCheckoutLifetimeNotice = (): JSX.Element => {
  const { translate } = useTranslationContext();

  return (
    <div className="flex flex-row items-start gap-3 rounded-xl border border-emerald-20 bg-emerald-30 p-4">
      <LockKeyIcon size={24} weight="fill" className="shrink-0 text-emerald-10" />
      <div className="flex flex-col gap-1">
        <p className="text-base font-semibold text-emerald-10">{translate('urgentCheckout.lifetimeNotice.title')}</p>
        <p className="text-sm leading-snug text-slate-20">{translate('urgentCheckout.lifetimeNotice.description')}</p>
        <p className="text-sm leading-snug text-slate-20">{translate('urgentCheckout.lifetimeNotice.singlePayment')}</p>
      </div>
    </div>
  );
};
