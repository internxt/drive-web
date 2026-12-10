import { GiftIcon, HourglassIcon, Icon, TagIcon, TimerIcon, TreeEvergreenIcon } from '@phosphor-icons/react';
import { UrgentCheckoutVariant } from '../constants';

export interface UrgentCheckoutAppearance {
  copyNamespace?: string;
  pageBackgroundClassName: string;
  headerIconClassName: string;
  accentTextClassName: string;
  accentMutedTextClassName: string;
  accentSurfaceClassName: string;
  accentStrongSurfaceClassName: string;
  offerPillClassName: string;
  titleHighlightClassName: string;
  submitButtonClassName: string;
  offerPointIcon: Icon;
  countdownIcon: Icon;
  offerPillIcon?: Icon;
  submitButtonIcon?: Icon;
  hasChristmasDecorations: boolean;
}

const DEFAULT_URGENT_CHECKOUT_APPEARANCE: UrgentCheckoutAppearance = {
  pageBackgroundClassName:
    'bg-[image:radial-gradient(120%_80%_at_80%_0%,theme(colors.azure.25/18%)_0%,transparent_60%),linear-gradient(180deg,theme(colors.navy.80)_0%,theme(colors.navy.100)_100%)]',
  headerIconClassName: 'text-white',
  accentTextClassName: 'text-azure-20',
  accentMutedTextClassName: 'text-azure-10',
  accentSurfaceClassName: 'border-azure-40 bg-navy-50',
  accentStrongSurfaceClassName: 'border-azure-30 bg-navy-30',
  offerPillClassName: 'border-azure-40 bg-navy-50 text-azure-20',
  titleHighlightClassName: 'text-azure-20',
  submitButtonClassName: 'bg-primary hover:bg-primary-dark',
  offerPointIcon: TagIcon,
  countdownIcon: TimerIcon,
  hasChristmasDecorations: false,
};

const CHRISTMAS_URGENT_CHECKOUT_APPEARANCE: UrgentCheckoutAppearance = {
  ...DEFAULT_URGENT_CHECKOUT_APPEARANCE,
  copyNamespace: 'christmas',
  pageBackgroundClassName:
    'bg-[image:radial-gradient(90%_60%_at_12%_0%,theme(colors.crimson.30/20%)_0%,transparent_55%),radial-gradient(90%_60%_at_88%_0%,theme(colors.emerald.15/16%)_0%,transparent_55%),linear-gradient(180deg,theme(colors.navy.80)_0%,theme(colors.navy.100)_100%)]',
  headerIconClassName: 'text-gold-10',
  accentTextClassName: 'text-gold-10',
  accentMutedTextClassName: 'text-gold-20',
  accentSurfaceClassName: 'border-gold-40 bg-gold-60',
  accentStrongSurfaceClassName: 'border-gold-30 bg-gold-50',
  offerPillClassName: 'border-crimson-10 bg-crimson-30 text-white',
  titleHighlightClassName: 'text-gold-10',
  submitButtonClassName: 'bg-crimson-30 hover:bg-crimson-40',
  offerPointIcon: GiftIcon,
  countdownIcon: HourglassIcon,
  offerPillIcon: TreeEvergreenIcon,
  submitButtonIcon: GiftIcon,
  hasChristmasDecorations: true,
};

export const URGENT_CHECKOUT_VARIANT_APPEARANCE: Record<UrgentCheckoutVariant, UrgentCheckoutAppearance> = {
  [UrgentCheckoutVariant.Mainstream]: DEFAULT_URGENT_CHECKOUT_APPEARANCE,
  [UrgentCheckoutVariant.Adult]: DEFAULT_URGENT_CHECKOUT_APPEARANCE,
  [UrgentCheckoutVariant.Christmas]: CHRISTMAS_URGENT_CHECKOUT_APPEARANCE,
};

export const getUrgentCheckoutAppearance = (variant: UrgentCheckoutVariant): UrgentCheckoutAppearance =>
  URGENT_CHECKOUT_VARIANT_APPEARANCE[variant] ?? DEFAULT_URGENT_CHECKOUT_APPEARANCE;
