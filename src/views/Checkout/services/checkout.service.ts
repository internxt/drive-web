import { CouponCodeData, CreatedSubscriptionData } from '@internxt/sdk/dist/drive/payments/types/types';
import { Checkout } from '@internxt/sdk/dist/payments';
import axios from 'axios';
import { SdkFactory } from 'app/core/factory/sdk';
import {
  AvailableProduct,
  CreateCustomerPayload,
  CreateCustomerWithoutAccountPayload,
  CreatedCustomer,
  CreatePaymentIntentPayload,
  CreateSubscriptionPayload,
  GetAvailableProductsPayload,
  GetPriceByIdPayload,
  GetProductPricesPayload,
  PaymentIntent,
  PriceWithTax,
  ProductPriceWithTaxes,
} from '@internxt/sdk/dist/payments/types';
import { StripeElementLocale, StripeElementsOptionsMode } from '@stripe/stripe-js';
import envService from 'services/env.service';
import errorService from 'services/error.service';
import { bytesToString } from 'app/drive/services/size.service';
import userService from 'services/user.service';
import encryptedStorageService from 'services/encrypted-storage.service';
import { CurrencyCode, PlanInterval, PaymentMethod } from '../types';

const BORDER_SHADOW = 'rgb(0 102 255)';
const UPI_MAX_DECIMAL_AMOUNT = 99000;
const PIX_MAX_DECIMAL_AMOUNT = 14600;

const PAYMENT_METHOD_LIMITS: Partial<
  Record<CurrencyCode, Partial<Record<PlanInterval, Partial<Record<PaymentMethod, number>>>>>
> = {
  inr: {
    [PlanInterval.LIFETIME]: { upi: UPI_MAX_DECIMAL_AMOUNT },
  },
  brl: {
    [PlanInterval.LIFETIME]: { pix: PIX_MAX_DECIMAL_AMOUNT },
  },
};

const PAYMENT_METHODS: Record<CurrencyCode, Record<PlanInterval, PaymentMethod[]>> = {
  eur: {
    [PlanInterval.MONTH]: ['card', 'paypal'],
    [PlanInterval.LIFETIME]: ['card', 'paypal', 'klarna'],
    [PlanInterval.YEAR]: ['card', 'paypal'],
  },
  usd: {
    [PlanInterval.MONTH]: ['card', 'paypal'],
    [PlanInterval.LIFETIME]: ['card', 'paypal'],
    [PlanInterval.YEAR]: ['card', 'paypal'],
  },
  inr: {
    [PlanInterval.MONTH]: ['card', 'upi'],
    [PlanInterval.LIFETIME]: ['card', 'upi'],
    [PlanInterval.YEAR]: ['card', 'upi'],
  },
  brl: {
    [PlanInterval.MONTH]: ['card', 'pix'],
    [PlanInterval.LIFETIME]: ['card', 'pix'],
    [PlanInterval.YEAR]: ['card', 'pix'],
  },
};

const getPaymentMethods = (plan: PriceWithTax): PaymentMethod[] => {
  const currency = plan.price?.currency as CurrencyCode;
  const interval = plan.price?.interval as PlanInterval;

  const methods = PAYMENT_METHODS[currency]?.[interval] ?? ['card'];
  const limits = PAYMENT_METHOD_LIMITS[currency]?.[interval];

  if (!limits) return methods;

  const amount = plan.taxes?.decimalAmountWithTax ?? plan.price?.decimalAmount ?? 0;
  const allowed = methods.filter((method) => {
    const max = limits[method];
    return max === undefined || amount < max;
  });

  return allowed.length > 0 ? allowed : ['card'];
};

const fetchPromotionCodeByName = async (priceId: string, promotionCodeName: string): Promise<CouponCodeData> => {
  const paymentClient = await SdkFactory.getNewApiInstance().createPaymentsClient();

  return paymentClient.fetchPromotionCodeByName(priceId, promotionCodeName);
};

export type CreateCheckoutCustomerPayload = Pick<
  CreateCustomerPayload,
  'country' | 'captchaToken' | 'companyVatId' | 'metadata'
> &
  Partial<Pick<CreateCustomerPayload, 'customerName' | 'postalCode'>>;

const createCustomer = async ({
  customerName,
  country,
  postalCode,
  captchaToken,
  companyVatId,
  metadata,
}: CreateCheckoutCustomerPayload): Promise<{
  customerId: string;
  token: string;
}> => {
  const checkoutClient = await SdkFactory.getNewApiInstance().createCheckoutClient();
  return checkoutClient.createCustomer({
    customerName,
    country,
    postalCode,
    captchaToken,
    companyVatId,
    metadata,
  });
};

const createCustomerWithoutAccount = async (payload: CreateCustomerWithoutAccountPayload): Promise<CreatedCustomer> => {
  const checkoutClient = SdkFactory.getNewApiInstance().createCheckoutClientWithoutSession();
  return checkoutClient.createCustomerWithoutAccount(payload);
};

const getPriceById = async ({
  priceId,
  promoCodeName,
  userAddress,
  currency,
  postalCode,
  country,
}: GetPriceByIdPayload): Promise<PriceWithTax> => {
  const checkoutClient = await SdkFactory.getNewApiInstance().createCheckoutClient();
  return checkoutClient.getPriceById({
    priceId,
    userAddress,
    promoCodeName,
    currency,
    postalCode,
    country,
  });
};

const getAvailableProducts = async (payload: GetAvailableProductsPayload): Promise<AvailableProduct[]> => {
  const checkoutClient = await SdkFactory.getNewApiInstance().createCheckoutClient();
  return checkoutClient.getAvailableProducts(payload);
};

const getProductPrices = async (payload: GetProductPricesPayload): Promise<ProductPriceWithTaxes[]> => {
  const checkoutClient = await SdkFactory.getNewApiInstance().createCheckoutClient();
  return checkoutClient.getProductPrices(payload);
};

export interface CheckoutClientOptions {
  withoutSession?: boolean;
}

const getCheckoutClient = async (options?: CheckoutClientOptions): Promise<Checkout> =>
  options?.withoutSession
    ? SdkFactory.getNewApiInstance().createCheckoutClientWithoutSession()
    : SdkFactory.getNewApiInstance().createCheckoutClient();

const createSubscription = async (
  { customerId, priceId, token, currency, captchaToken, promoCodeId, gclid }: CreateSubscriptionPayload,
  options?: CheckoutClientOptions,
): Promise<CreatedSubscriptionData> => {
  const checkoutClient = await getCheckoutClient(options);
  return checkoutClient.createSubscription({
    customerId,
    priceId,
    token,
    currency,
    captchaToken,
    promoCodeId,
    gclid,
  });
};

export const createPaymentIntent = async (
  { customerId, priceId, token, currency, captchaToken, promoCodeId, gclid }: CreatePaymentIntentPayload,
  options?: CheckoutClientOptions,
): Promise<PaymentIntent> => {
  const checkoutClient = await getCheckoutClient(options);
  return checkoutClient.createPaymentIntent({
    customerId,
    priceId,
    token,
    currency,
    captchaToken,
    promoCodeId,
    gclid,
  });
};

const checkoutSetupIntent = async (customerId: string) => {
  try {
    const newToken = encryptedStorageService.getToken();

    if (!newToken) {
      throw new Error('No authentication token available');
    }
    const PAYMENTS_API_URL = envService.getVariable('payments');
    const response = await axios.post<{ clientSecret: string }>(
      `${PAYMENTS_API_URL}/setup-intent`,
      {
        customerId,
      },
      {
        headers: {
          Authorization: `Bearer ${newToken}`,
          'Content-Type': 'application/json',
        },
      },
    );

    return response.data;
  } catch (error) {
    errorService.reportError(error);
    throw new Error('Error creating subscription with trial');
  }
};

const loadStripeElements = async (
  theme: {
    stripeTheme: 'flat' | 'night';
    backgroundColor: string;
    textColor: string;
    borderColor: string;
    borderInputColor: string;
    labelTextColor: string;
    placeholderTextColor: string;
  },
  plan: PriceWithTax,
  locale: StripeElementLocale = 'auto',
): Promise<StripeElementsOptionsMode> => {
  const {
    stripeTheme,
    backgroundColor,
    textColor,
    borderColor,
    borderInputColor,
    labelTextColor,
    placeholderTextColor,
  } = theme;

  return {
    locale,
    appearance: {
      labels: 'above',
      variables: {
        spacingAccordionItem: '8px',
        colorPrimary: textColor,
        colorBackground: backgroundColor,
        colorText: textColor,
        colorTextSecondary: labelTextColor,
        colorTextPlaceholder: placeholderTextColor,
      },
      theme: stripeTheme,
      rules: {
        '.AccordionItem:hover': {
          color: textColor,
        },
        '.Block': {
          backgroundColor: backgroundColor,
        },
        '.BlockDivider': {
          backgroundColor: borderColor,
        },
        '.BlockAction': {
          color: labelTextColor,
        },
        '.TermsText': {
          color: textColor,
        },
        '.AccordionItem': {
          borderRadius: '16px',
          borderColor: borderColor,
          border: '1px solid',
          backgroundColor: backgroundColor,
        },
        '.Input': {
          backgroundColor: `${backgroundColor}`,
          borderRadius: '0.375rem',
          color: textColor,
          border: `1px solid ${borderInputColor}`,
        },
        '.Input:focus': {
          backgroundColor: `${backgroundColor}`,
          // borderColor: borderInputColor,
          boxShadow: `0px 0px 4px ${BORDER_SHADOW}`,
          border: `0.5px solid ${BORDER_SHADOW}`,
        },
        '.Input::selection': {
          backgroundColor: `${backgroundColor}`,
          // borderColor: borderInputColor,
          border: `0.5px solid ${BORDER_SHADOW}`,
        },
        '.Label': {
          color: labelTextColor,
          fontSize: '0.875rem',
        },
        '.RedirectText': {
          color: textColor,
        },
      },
    },
    mode: plan.price?.interval === 'lifetime' ? 'payment' : 'subscription',
    amount: plan.taxes?.amountWithTax,
    currency: plan.price?.currency,
    payment_method_types: getPaymentMethods(plan),
  };
};

const trackIncompleteCheckout = async (selectedPlan: PriceWithTax | undefined, price?: number): Promise<void> => {
  try {
    if (!selectedPlan?.price?.id) return;
    const priceId = selectedPlan.price.id;
    const planName = bytesToString(selectedPlan.price.bytes) + ' ' + selectedPlan.price.interval;
    const currentParams = new URLSearchParams(globalThis.location.search);
    currentParams.set('planId', priceId);
    const hostname = envService.getVariable('hostname');
    const completeCheckoutUrl = `${hostname}/checkout?${currentParams.toString()}`;
    await userService.sendIncompleteCheckout(completeCheckoutUrl, planName, price);
  } catch (error) {
    errorService.reportError(error);
  }
};

const checkoutService = {
  fetchPromotionCodeByName,
  createCustomer,
  createCustomerWithoutAccount,
  createPaymentIntent,
  getPriceById,
  getAvailableProducts,
  getProductPrices,
  createSubscription,
  loadStripeElements,
  checkoutSetupIntent,
  trackIncompleteCheckout,
};

export default checkoutService;
