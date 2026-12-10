import {
  CodeIcon,
  FolderSimpleIcon,
  GlobeHemisphereWestIcon,
  Icon,
  InfinityIcon,
  LockIcon,
  ShieldCheckIcon,
  SquaresFourIcon,
} from '@phosphor-icons/react';
import { UrgentCheckoutAppearance } from '../utils/getUrgentCheckoutAppearance';
import { useUrgentCheckoutCopy } from '../hooks/useUrgentCheckoutCopy';
import { UrgentCheckoutPlanSummary } from '../utils/getUrgentCheckoutPlanSummary';
import { ChristmasGiftBadge } from './ChristmasGiftBadge';

interface UrgentCheckoutHeroProps {
  planSummary: UrgentCheckoutPlanSummary;
  appearance: UrgentCheckoutAppearance;
  creativeImage: string;
}

interface SellingPointProps {
  icon: Icon;
  title: string;
  description: string;
  appearance: UrgentCheckoutAppearance;
}

const SellingPoint = ({ icon: PointIcon, title, description, appearance }: SellingPointProps) => (
  <li className="flex flex-row items-start gap-4">
    <div
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border
        ${appearance.accentSurfaceClassName} ${appearance.accentTextClassName}`}
    >
      <PointIcon size={24} />
    </div>
    <div className="flex flex-col gap-1">
      <p className="text-lg font-semibold text-white">{title}</p>
      <p className="text-base leading-snug text-slate-20">{description}</p>
    </div>
  </li>
);

const FooterBadge = ({
  icon: BadgeIcon,
  label,
  iconClassName,
}: {
  icon: Icon;
  label: string;
  iconClassName: string;
}) => (
  <div className="flex flex-row items-center gap-2 rounded-xl border border-navy-20 bg-navy-60 px-4 py-3">
    <BadgeIcon size={20} className={`shrink-0 ${iconClassName}`} />
    <p className="text-xs leading-tight text-slate-20">{label}</p>
  </div>
);

export const UrgentCheckoutHero = ({
  planSummary,
  appearance,
  creativeImage,
}: UrgentCheckoutHeroProps): JSX.Element => {
  const translateCopy = useUrgentCheckoutCopy(appearance);
  const { storage, currencySymbol, discountedAmount, discountPercent, interval } = planSummary;
  const OfferPillIcon = appearance.offerPillIcon;

  const priceLabel = `${currencySymbol}${discountedAmount}`;

  const offerPillLabel = discountPercent
    ? translateCopy('urgentCheckout.hero.offerPill', { percent: discountPercent })
    : translateCopy('urgentCheckout.hero.offerPillNoDiscount');

  const offerPointTitle = discountPercent
    ? translateCopy('urgentCheckout.hero.points.offer.title', { percent: discountPercent })
    : translateCopy('urgentCheckout.hero.points.offer.titleNoDiscount');

  const subtitleKey = `urgentCheckout.hero.subtitle.${interval}`;

  return (
    <section className="flex w-full flex-col gap-8">
      <div
        className={`flex w-fit flex-row items-center gap-2 rounded-full border px-5 py-2
          ${appearance.offerPillClassName}`}
      >
        {OfferPillIcon && <OfferPillIcon size={18} weight="fill" className="shrink-0" />}
        <p className="text-sm font-semibold">{offerPillLabel}</p>
      </div>

      <div className="flex flex-col gap-4">
        <h1 className="text-4xl font-bold leading-tight text-white sm:text-5xl">
          {translateCopy('urgentCheckout.hero.title')}{' '}
          <span className={appearance.titleHighlightClassName}>
            {translateCopy('urgentCheckout.hero.titleHighlight')}
          </span>
        </h1>
        <p className="text-xl leading-snug text-slate-10">
          {translateCopy(subtitleKey, { storage, price: priceLabel })}
        </p>
      </div>

      <ul className="flex flex-col gap-6">
        <SellingPoint
          icon={LockIcon}
          appearance={appearance}
          title={translateCopy('urgentCheckout.hero.points.privacy.title')}
          description={translateCopy('urgentCheckout.hero.points.privacy.description')}
        />
        <SellingPoint
          icon={FolderSimpleIcon}
          appearance={appearance}
          title={translateCopy('urgentCheckout.hero.points.storage.title')}
          description={translateCopy('urgentCheckout.hero.points.storage.description')}
        />
        <SellingPoint
          icon={SquaresFourIcon}
          appearance={appearance}
          title={translateCopy('urgentCheckout.hero.points.suite.title')}
          description={translateCopy('urgentCheckout.hero.points.suite.description')}
        />
        <SellingPoint
          icon={appearance.offerPointIcon}
          appearance={appearance}
          title={offerPointTitle}
          description={translateCopy('urgentCheckout.hero.points.offer.description', { storage, price: priceLabel })}
        />
      </ul>

      <div className="relative">
        <img
          src={creativeImage}
          alt={translateCopy('urgentCheckout.hero.imageAlt')}
          className="w-full rounded-2xl border border-navy-20 object-cover"
          loading="eager"
        />
        {appearance.hasChristmasDecorations && (
          <ChristmasGiftBadge
            label={translateCopy('urgentCheckout.christmas.imageBadge')}
            className="absolute left-4 top-4"
          />
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <FooterBadge
          icon={GlobeHemisphereWestIcon}
          iconClassName={appearance.accentTextClassName}
          label={translateCopy('urgentCheckout.hero.badges.basedInEu')}
        />
        <FooterBadge
          icon={CodeIcon}
          iconClassName={appearance.accentTextClassName}
          label={translateCopy('urgentCheckout.hero.badges.openSource')}
        />
        <FooterBadge
          icon={ShieldCheckIcon}
          iconClassName={appearance.accentTextClassName}
          label={translateCopy('urgentCheckout.hero.badges.audited')}
        />
        <FooterBadge
          icon={InfinityIcon}
          iconClassName={appearance.accentTextClassName}
          label={translateCopy('urgentCheckout.hero.badges.privacyPriority')}
        />
      </div>
    </section>
  );
};
