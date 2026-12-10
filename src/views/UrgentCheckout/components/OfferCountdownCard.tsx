import { UrgentCheckoutAppearance } from '../utils/getUrgentCheckoutAppearance';
import { useOfferCountdown } from '../hooks/useOfferCountdown';
import { useUrgentCheckoutCopy } from '../hooks/useUrgentCheckoutCopy';

interface OfferCountdownCardProps {
  storage: string;
  priceLabel: string;
  appearance: UrgentCheckoutAppearance;
  discountPercent?: number;
}

const CountdownUnit = ({ value, className }: { value: string; className: string }) => (
  <div className={`flex min-w-[64px] items-center justify-center rounded-xl border px-4 py-2 ${className}`}>
    <p className="text-3xl font-bold tabular-nums text-white">{value}</p>
  </div>
);

export const OfferCountdownCard = ({
  storage,
  priceLabel,
  appearance,
  discountPercent,
}: OfferCountdownCardProps): JSX.Element => {
  const translateCopy = useUrgentCheckoutCopy(appearance);
  const { hours, minutes, seconds } = useOfferCountdown();
  const CountdownIcon = appearance.countdownIcon;

  const title = discountPercent
    ? translateCopy('urgentCheckout.countdown.title', { percent: discountPercent })
    : translateCopy('urgentCheckout.countdown.titleNoDiscount');

  return (
    <section className={`flex flex-col items-center gap-4 rounded-2xl border p-5 ${appearance.accentSurfaceClassName}`}>
      <div className="flex flex-row items-center gap-2">
        <CountdownIcon size={24} className={`shrink-0 ${appearance.accentTextClassName}`} />
        <p className="text-center text-base font-medium text-white">{title}</p>
      </div>
      <div className="flex flex-row items-center gap-3" aria-live="off">
        <CountdownUnit value={hours} className={appearance.accentStrongSurfaceClassName} />
        <span className={`text-2xl font-bold ${appearance.accentTextClassName}`}>:</span>
        <CountdownUnit value={minutes} className={appearance.accentStrongSurfaceClassName} />
        <span className={`text-2xl font-bold ${appearance.accentTextClassName}`}>:</span>
        <CountdownUnit value={seconds} className={appearance.accentStrongSurfaceClassName} />
      </div>
      <p className={`text-center text-sm ${appearance.accentMutedTextClassName}`}>
        {translateCopy('urgentCheckout.countdown.footer', { storage, price: priceLabel })}
      </p>
    </section>
  );
};
