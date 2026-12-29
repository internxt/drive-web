import { CouponCodeData } from '@internxt/sdk/dist/drive/payments/types/types';
import { PriceWithTax } from '@internxt/sdk/dist/payments/types';
import { Stripe } from '@stripe/stripe-js';
import { Translate } from 'app/i18n/types';

export enum Currency {
  'eur' = '€',
  'usd' = '$',
  'inr' = '₹',
  'brl' = 'R$',
}

export type AuthMethodTypes = 'signUp' | 'signIn' | 'userIsSignedIn';

export type ErrorType = 'auth' | 'stripe' | 'coupon';

export type PartialErrorState = Partial<Record<ErrorType, string>>;

export type CurrencyCode = keyof typeof Currency;

export type PaymentMethod = 'card' | 'paypal' | 'klarna' | 'upi' | 'pix';

export interface CreatePaymentIntentPayload {
  customerId: string;
  priceId: string;
  token: string;
  currency: string;
  captchaToken: string;
  promoCodeId?: string;
  gclid?: string;
}

export interface ProcessPurchasePayload {
  customerId: string;
  priceId: string;
  token: string;
  currency: string;
  confirmationTokenId?: string;
  captchaToken: string;
  confirmPayment: Stripe['confirmPayment'];
  confirmSetupIntent: Stripe['confirmSetup'];
  translate: Translate;
  currentSelectedPlan: PriceWithTax;
  couponCodeData?: CouponCodeData;
  isFirstPurchase?: boolean;
  isPasswordlessSignUp?: boolean;
  gclid?: string;
}

export interface UseUserPaymentPayload {
  customerId: string;
  priceId: string;
  token: string;
  currency: string;
  selectedPlan: PriceWithTax;
  confirmationTokenId?: string;
  confirmPayment: Stripe['confirmPayment'];
  confirmSetupIntent: Stripe['confirmSetup'];
  gclidStored: string | null;
  captchaToken: string;
  translate: Translate;
  couponCodeData?: CouponCodeData;
  isFirstPurchase?: boolean;
  isPasswordlessSignUp?: boolean;
}

export enum PlanInterval {
  MONTH = 'month',
  YEAR = 'year',
  LIFETIME = 'lifetime',
}

export enum InvoiceStatus {
  PAID = 'paid',
}

export enum PaymentType {
  FIAT = 'fiat',
}

export type { UserInfoProps, CheckoutViewManager } from './checkout.types';
