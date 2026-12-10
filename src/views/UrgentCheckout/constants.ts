import AdultCreativeImage from 'assets/images/urgent-checkout/adult.webp';
import MainstreamCreativeImage from 'assets/images/urgent-checkout/family.webp';

export enum UrgentCheckoutVariant {
  Mainstream = 'mainstream',
  Adult = 'adult',
  Christmas = 'christmas',
}

export const URGENT_CHECKOUT_VARIANT_IMAGE: Record<UrgentCheckoutVariant, string> = {
  [UrgentCheckoutVariant.Mainstream]: MainstreamCreativeImage,
  [UrgentCheckoutVariant.Adult]: AdultCreativeImage,
  [UrgentCheckoutVariant.Christmas]: MainstreamCreativeImage,
};

export const DEFAULT_URGENT_CHECKOUT_VARIANT = UrgentCheckoutVariant.Mainstream;

export const getUrgentCheckoutVariant = (variant: string | null): UrgentCheckoutVariant => {
  const isKnownVariant = Object.values(UrgentCheckoutVariant).includes(variant as UrgentCheckoutVariant);

  return isKnownVariant ? (variant as UrgentCheckoutVariant) : DEFAULT_URGENT_CHECKOUT_VARIANT;
};

export const OFFER_COUNTDOWN_DURATION_MS = 60 * 60 * 1000;

export const OFFER_COUNTDOWN_STORAGE_KEY = 'urgentCheckoutOfferDeadline';
