import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, Mock, test, vi } from 'vitest';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { UserSubscription, UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { ProductPrice, ProductPriceWithTaxes } from '@internxt/sdk/dist/payments/types';
import { AppView } from 'app/core/types';
import { TranslationProvider } from 'app/i18n/provider/TranslationProvider';
import enJson from 'app/i18n/locales/en.json';
import navigationService from 'services/navigation.service';
import errorService from 'services/error.service';
import notificationsService, { ToastType } from 'app/notifications/services/notifications.service';
import { mockSdkFactory } from 'testUtils/sdk.mock';
import { paymentService } from 'views/Checkout/services';
import ProductPlansSection from './ProductPlansSection';

const TB = 1024 ** 4;

const { mockState, mockPollVersionLimits, mockRefreshPlan } = vi.hoisted(() => ({
  mockPollVersionLimits: vi.fn(),
  mockRefreshPlan: vi.fn(),
  mockState: {
    plan: {} as Record<string, unknown>,
    fileVersions: { limits: null },
  },
}));

vi.mock('react-redux', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-redux')>()),
  useSelector: (selector: (state: typeof mockState) => unknown) => selector(mockState),
}));
vi.mock('app/store/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('app/store/hooks')>()),
  useAppDispatch: () => vi.fn(),
}));
vi.mock('views/NewSettings/hooks/useVersionLimitsPolling', () => ({
  useVersionLimitsPolling: () => mockPollVersionLimits,
}));
vi.mock('views/NewSettings/hooks/useSubscriptionChangePolling', () => ({
  useSubscriptionChangePolling: () => mockRefreshPlan,
}));
vi.mock('../../Workspace/Billing/CancelSubscriptionDialog', () => ({
  default: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <div>Cancel subscription dialog</div> : null),
}));

const PRODUCTS = [
  { id: 'prod_premium', name: 'Premium' },
  { id: 'prod_essential', name: 'Essential' },
  { id: 'prod_ultimate', name: 'Ultimate' },
];

const subscriptionPrice = (
  productId: string,
  planName: string,
  bytes: number,
  amount: number,
  interval: 'month' | 'year',
  intervalCount = 1,
): Omit<ProductPrice, 'currency'> => ({
  id: `price_${planName}_${interval}_${intervalCount}`,
  productId,
  planName,
  type: 'recurring',
  bytes,
  interval,
  intervalCount,
  commitmentPlan: interval === 'month',
  amount,
});

const lifetimePrice = (productId: string, planName: string, bytes: number, amount: number) => ({
  id: `price_${planName}_lifetime`,
  productId,
  planName,
  type: 'one_time' as const,
  bytes,
  interval: 'lifetime' as const,
  commitmentPlan: false,
  amount,
});

const PRICES_BY_PRODUCT: Record<string, Omit<ProductPrice, 'currency'>[]> = {
  prod_essential: [
    subscriptionPrice('prod_essential', 'essential', TB, 9.99, 'month'),
    subscriptionPrice('prod_essential', 'essential', TB, 89.99, 'year'),
    subscriptionPrice('prod_essential', 'essential', TB, 199.99, 'year', 3),
    lifetimePrice('prod_essential', 'essential', TB, 99),
  ],
  prod_premium: [
    subscriptionPrice('prod_premium', 'premium', 2 * TB, 12.99, 'month'),
    lifetimePrice('prod_premium', 'premium', 2 * TB, 199),
  ],
  prod_ultimate: [subscriptionPrice('prod_ultimate', 'ultimate', 3 * TB, 239.76, 'year', 2)],
};

const mockCatalog = ({
  country = 'ES',
  failing = false,
  products = PRODUCTS,
  pricesByProduct = PRICES_BY_PRODUCT,
  getProductPrices = vi.fn(),
  updateSubscriptionPrice = vi.fn(),
}: {
  country?: string;
  failing?: boolean;
  products?: { id: string; name: string }[];
  pricesByProduct?: Record<string, Omit<ProductPrice, 'currency'>[]>;
  getProductPrices?: Mock;
  updateSubscriptionPrice?: Mock;
} = {}) => {
  const getAvailableProducts = failing
    ? vi.fn().mockRejectedValue(new Error('Payments unavailable'))
    : vi.fn(async ({ currency }: { currency: string }) =>
        products.map((product) => ({
          ...product,
          prices: pricesByProduct[product.id].map((price) => ({ ...price, currency })),
        })),
      );

  mockSdkFactory({
    createCheckoutClient: { getAvailableProducts, getProductPrices },
    createPaymentsClient: { updateSubscriptionPrice },
    createLocationClient: { getUserLocation: vi.fn().mockResolvedValue({ location: country, ip: '' }) },
  });

  return { getAvailableProducts };
};

const setCurrentPlan = (
  individualSubscription: UserSubscription,
  planLimit: number,
  {
    scheduledCancellation = false,
    usage = 0,
    commitment = { enabled: false },
    isTaxEnabled = false,
  }: {
    scheduledCancellation?: boolean;
    usage?: number;
    commitment?: Record<string, unknown>;
    isTaxEnabled?: boolean;
  } = {},
) => {
  mockState.plan = {
    individualSubscription,
    planLimit,
    individualPlan: {
      commitment,
      cancellation: { scheduled: scheduledCancellation },
      tax: { enabled: isTaxEnabled },
    },
    usageDetails: { total: usage },
  };
};

const renderSection = () => {
  const onClosePreferences = vi.fn();
  void i18next.init({ lng: 'en', resources: { en: { translation: enJson } }, initAsync: false });

  const section = () => (
    <I18nextProvider i18n={i18next}>
      <TranslationProvider>
        <ProductPlansSection onClosePreferences={onClosePreferences} />
      </TranslationProvider>
    </I18nextProvider>
  );
  const { container, rerender } = render(section());

  return { container, onClosePreferences, rerender: () => rerender(section()) };
};

const selectPlan = async (planName: string) => {
  const [planOption] = await screen.findAllByText(planName);
  fireEvent.click(planOption);
};

const actionButton = (name: string) => screen.getByRole('button', { name });

const dialogText = (key: string, values?: Record<string, string>) =>
  i18next.t(`preferences.account.plans.changePlanDialog.${key}`, values);

const payTodayButton = (price: string) =>
  dialogText('payToday', {
    price: `${price}${i18next.t('views.account.tabs.billing.cancelSubscriptionModal.options.endNow.confirmationModal.plusTaxes')}`,
  });

const termOption = (key: string, values?: Record<string, number>) =>
  new RegExp(`^${i18next.t(`checkout.billingTermSelector.${key}`, values)}`);

describe('Plans in Preferences, one card per plan', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPollVersionLimits.mockClear();
    vi.spyOn(navigationService, 'push').mockImplementation(() => undefined);
    vi.spyOn(errorService, 'reportError').mockImplementation(() => undefined);
    setCurrentPlan({ type: 'free' }, 10 * 1024 ** 3);
  });

  test('When the plans load, then each one shows its lowest monthly price among its subscriptions', async () => {
    mockCatalog();
    renderSection();

    expect(await screen.findByText('From €5.55/month')).toBeInTheDocument();
    expect(screen.getByText('From €12.99/month')).toBeInTheDocument();
    expect(screen.getByText('From €9.99/month')).toBeInTheDocument();
  });

  test('When the plans load, then they are listed from the smallest to the largest storage', async () => {
    mockCatalog();
    renderSection();

    await screen.findByText('From €5.55/month');
    const optionTexts = screen.getAllByText(/^From /).map((option) => option.textContent);
    expect(optionTexts).toStrictEqual(['From €5.55/month', 'From €12.99/month', 'From €9.99/month']);
  });

  test('When the user is in Brazil, then prices are requested and shown in reais', async () => {
    const { getAvailableProducts } = mockCatalog({ country: 'BR' });
    renderSection();

    expect(await screen.findByText('From R$12.99/month')).toBeInTheDocument();
    expect(getAvailableProducts).toHaveBeenCalledWith({ userType: UserType.Individual, currency: 'brl' });
  });

  test('When a free user upgrades to a plan, then the checkout opens for that plan in their currency', async () => {
    mockCatalog({ country: 'US' });
    const { onClosePreferences } = renderSection();

    await selectPlan('Premium');
    fireEvent.click(actionButton('Upgrade'));

    expect(onClosePreferences).toHaveBeenCalled();
    expect(navigationService.push).toHaveBeenCalledWith(AppView.Checkout, {
      productId: 'prod_premium',
      currency: 'usd',
    });
  });

  test('When the user is subscribed to a plan, then it is marked as current and offers to change the billing period', async () => {
    mockCatalog();
    setCurrentPlan({ type: 'subscription', productId: 'prod_essential' } as UserSubscription, TB);
    renderSection();

    await screen.findAllByText('From €5.55/month');
    expect(screen.getAllByText('Current').length).toBeGreaterThan(0);
    expect(actionButton('Change billing period')).toBeInTheDocument();
  });

  test('When a subscriber looks at other plans, then larger ones offer an upgrade and smaller ones a downgrade', async () => {
    mockCatalog();
    setCurrentPlan({ type: 'subscription', productId: 'prod_premium' } as UserSubscription, 2 * TB);
    renderSection();

    await selectPlan('Ultimate');
    expect(actionButton('Upgrade')).toBeInTheDocument();

    await selectPlan('Essential');
    expect(actionButton('Downgrade')).toBeInTheDocument();
  });

  test('When a subscriber has an old plan with the same storage as a new one, then that plan offers to change plan', async () => {
    mockCatalog();
    setCurrentPlan({ type: 'subscription', productId: 'prod_old_2tb' } as UserSubscription, 2 * TB);
    renderSection();

    await selectPlan('Premium');

    expect(actionButton('Change plan')).toBeInTheDocument();
    expect(screen.queryByText('Current')).not.toBeInTheDocument();
  });

  test('When the user has a lifetime plan, then every plan offers to add storage', async () => {
    mockCatalog();
    setCurrentPlan({ type: 'lifetime', productId: 'prod_premium' }, 2 * TB);
    renderSection();

    await selectPlan('Essential');
    expect(actionButton('Add storage')).toBeInTheDocument();

    await selectPlan('Premium');
    expect(actionButton('Add storage')).toBeInTheDocument();
  });

  test('When a subscriber chooses the free plan, then the cancel subscription dialog opens', async () => {
    mockCatalog();
    setCurrentPlan({ type: 'subscription', productId: 'prod_essential' } as UserSubscription, TB);
    renderSection();

    await selectPlan('Free');
    fireEvent.click(actionButton('Downgrade'));

    expect(screen.getByText('Cancel subscription dialog')).toBeInTheDocument();
  });

  test('When the user has a lifetime plan, then each plan shows the price of its lifetime instead of a monthly price', async () => {
    mockCatalog();
    setCurrentPlan({ type: 'lifetime', productId: 'prod_premium' }, 2 * TB);
    renderSection();

    expect(await screen.findByText('€99 one-time payment')).toBeInTheDocument();
    expect(screen.getAllByText('€199 one-time payment').length).toBeGreaterThan(0);
    expect(screen.queryByText(/^From /)).not.toBeInTheDocument();
  });

  test('When the user has a lifetime plan, then plans that cannot be bought as a lifetime are not offered', async () => {
    mockCatalog();
    setCurrentPlan({ type: 'lifetime', productId: 'prod_premium' }, 2 * TB);
    renderSection();

    await screen.findByText('€99 one-time payment');
    expect(screen.getAllByText('Premium').length).toBeGreaterThan(0);
    expect(screen.queryByText('Ultimate')).not.toBeInTheDocument();
  });

  test('When the user has a lifetime plan and no plan can be bought as a lifetime, then only the free plan is shown', async () => {
    mockCatalog({
      products: [{ id: 'prod_ultimate', name: 'Ultimate' }],
      pricesByProduct: { prod_ultimate: PRICES_BY_PRODUCT.prod_ultimate },
    });
    setCurrentPlan({ type: 'lifetime', productId: 'prod_premium' }, 2 * TB);
    renderSection();

    expect((await screen.findAllByText('Free forever')).length).toBeGreaterThan(0);
    expect(screen.queryByText(enJson.preferences.account.plans.loadError)).not.toBeInTheDocument();
    expect(screen.queryByText('Ultimate')).not.toBeInTheDocument();
  });

  test('When a plan can only be bought as a lifetime, then it is not offered to users without a lifetime plan', async () => {
    mockCatalog({
      products: [
        { id: 'prod_essential', name: 'Essential' },
        { id: 'prod_lifetime_only', name: 'Lifetime only' },
      ],
      pricesByProduct: {
        prod_essential: PRICES_BY_PRODUCT.prod_essential,
        prod_lifetime_only: [lifetimePrice('prod_lifetime_only', 'lifetimeOnly', 5 * TB, 499)],
      },
    });
    renderSection();

    await screen.findByText('From €5.55/month');
    expect(screen.queryByText('5TB')).not.toBeInTheDocument();
  });

  test('When the plans cannot be loaded, then a message says so, no plan can be chosen and the error is reported', async () => {
    mockCatalog({ failing: true });
    setCurrentPlan({ type: 'subscription', productId: 'prod_essential' } as UserSubscription, TB);
    renderSection();

    expect(await screen.findByText(enJson.preferences.account.plans.loadError)).toBeInTheDocument();
    expect(screen.queryByText('Free forever')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Downgrade' })).not.toBeInTheDocument();
    expect(errorService.reportError).toHaveBeenCalled();
  });

  test('When a plan has no name, then it is titled with its storage', async () => {
    const unnamedPrice = { ...subscriptionPrice('prod_unnamed', 'unnamed', 4 * TB, 15, 'month'), planName: null };
    mockCatalog({
      products: [{ id: 'prod_unnamed', name: 'Unnamed' }],
      pricesByProduct: { prod_unnamed: [unnamedPrice as unknown as Omit<ProductPrice, 'currency'>] },
    });
    renderSection();

    await screen.findByText('From €15/month');
    expect(screen.getAllByText('4TB').length).toBeGreaterThan(0);
    expect(screen.queryByText(/preferences\.account/)).not.toBeInTheDocument();
  });
});

describe('Changing the plan of a subscriber', () => {
  const ESSENTIAL_PRICES_WITH_TAXES = [
    { ...PRICES_BY_PRODUCT.prod_essential[0], currency: 'usd', tax: 2.1, amountWithTax: 12.09 },
    { ...PRICES_BY_PRODUCT.prod_essential[1], currency: 'usd', tax: 18.9, amountWithTax: 108.89 },
    { ...PRICES_BY_PRODUCT.prod_essential[2], currency: 'usd', tax: 42, amountWithTax: 241.99 },
    { ...PRICES_BY_PRODUCT.prod_essential[3], currency: 'usd', tax: 20.79, amountWithTax: 119.79 },
  ];

  const YEARLY_ESSENTIAL_SUBSCRIBER = {
    type: 'subscription',
    productId: 'prod_essential',
    priceId: 'price_essential_year_1',
    currency: 'usd',
  } as UserSubscription;

  const mockPlanChange = ({
    updateResult = { request3DSecure: false, clientSecret: '' },
    updateError,
    bankConfirmation = { paymentIntent: { status: 'succeeded' } },
  }: {
    updateResult?: { request3DSecure: boolean; clientSecret: string };
    updateError?: Error;
    bankConfirmation?: { error?: { message: string }; paymentIntent?: { status: string } };
  } = {}) => {
    const getProductPrices = vi.fn().mockResolvedValue(ESSENTIAL_PRICES_WITH_TAXES);
    const updateSubscriptionPrice = updateError
      ? vi.fn().mockRejectedValue(updateError)
      : vi.fn().mockResolvedValue({ userSubscription: YEARLY_ESSENTIAL_SUBSCRIBER, ...updateResult });
    const handleNextAction = vi.fn().mockResolvedValue(bankConfirmation);
    mockCatalog({ getProductPrices, updateSubscriptionPrice });
    vi.spyOn(paymentService, 'getStripe').mockResolvedValue({ handleNextAction } as never);
    return { getProductPrices, updateSubscriptionPrice, handleNextAction };
  };

  const openChangePlanDialog = async () => {
    fireEvent.click(await screen.findByRole('button', { name: i18next.t('preferences.account.plans.changeTerm') }));
    return screen.findByRole('dialog');
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockPollVersionLimits.mockReset().mockResolvedValue(undefined);
    mockRefreshPlan.mockReset().mockResolvedValue(undefined);
    vi.spyOn(navigationService, 'push').mockImplementation(() => undefined);
    vi.spyOn(errorService, 'reportError').mockImplementation(() => undefined);
    vi.spyOn(notificationsService, 'show').mockImplementation(() => 'toast');
    setCurrentPlan(YEARLY_ESSENTIAL_SUBSCRIBER, TB);
  });

  test('When a subscriber clicks their plan, then the terms of that plan are shown with taxes in the currency of their subscription and none is chosen', async () => {
    const { getProductPrices } = mockPlanChange();
    renderSection();

    await openChangePlanDialog();

    expect(await screen.findByRole('radio', { name: termOption('monthly') })).toBeInTheDocument();
    expect(getProductPrices).toHaveBeenCalledWith(
      expect.objectContaining({ productId: 'prod_essential', currency: 'usd' }),
    );
    expect(
      screen.getAllByRole('radio').filter((option) => option.getAttribute('aria-checked') === 'true'),
    ).toHaveLength(0);
    expect(screen.getByRole('button', { name: dialogText('changePlan') })).toBeDisabled();
  });

  test('When a subscriber opens the dialog, then it is shown over Preferences instead of inside it', async () => {
    mockPlanChange();
    const { container } = renderSection();

    const dialog = await openChangePlanDialog();

    expect(container).not.toContainElement(dialog);
  });

  test('When the dialog shows the term the user already pays, then it is marked as the current plan and cannot be chosen', async () => {
    mockPlanChange();
    renderSection();
    await openChangePlanDialog();

    const currentTerm = await screen.findByRole('radio', { name: termOption('years', { count: 1 }) });

    expect(currentTerm).toHaveTextContent(i18next.t('checkout.billingTermSelector.currentPlan'));
    expect(currentTerm).toBeDisabled();
  });

  test('When the user chooses the monthly term, then the dialog says it comes with a 12-month commitment', async () => {
    mockPlanChange();
    renderSection();
    await openChangePlanDialog();

    fireEvent.click(await screen.findByRole('radio', { name: termOption('monthly') }));

    expect(screen.getByText(dialogText('commitment'))).toBeInTheDocument();
  });

  test('When the user chooses a term, then the button says how much is charged today and that taxes are added', async () => {
    mockPlanChange();
    renderSection();
    await openChangePlanDialog();

    fireEvent.click(await screen.findByRole('radio', { name: termOption('years', { count: 3 }) }));

    expect(screen.getByRole('button', { name: payTodayButton('$199.99') })).toBeEnabled();
  });

  test('When the user confirms and the payment goes through, then the plan is changed, a success message is shown and the dialog closes', async () => {
    const { updateSubscriptionPrice } = mockPlanChange();
    renderSection();
    await openChangePlanDialog();

    fireEvent.click(await screen.findByRole('radio', { name: termOption('years', { count: 3 }) }));
    fireEvent.click(screen.getByRole('button', { name: payTodayButton('$199.99') }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(updateSubscriptionPrice).toHaveBeenCalledWith({
      priceId: 'price_essential_year_3',
      couponCode: undefined,
      userType: UserType.Individual,
    });
    expect(notificationsService.show).toHaveBeenCalledWith({
      text: dialogText('success'),
      type: ToastType.Success,
    });
    expect(mockPollVersionLimits).toHaveBeenCalled();
    expect(mockRefreshPlan).toHaveBeenCalled();
  });

  test('When refreshing the plan features fails after a change, then the error is reported and the change still succeeds', async () => {
    mockPlanChange();
    mockPollVersionLimits.mockRejectedValueOnce(new Error('Version limits unavailable'));
    renderSection();
    await openChangePlanDialog();

    fireEvent.click(await screen.findByRole('radio', { name: termOption('years', { count: 3 }) }));
    fireEvent.click(screen.getByRole('button', { name: payTodayButton('$199.99') }));

    await waitFor(() =>
      expect(errorService.reportError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Version limits unavailable' }),
      ),
    );
    expect(notificationsService.show).toHaveBeenCalledWith({ text: dialogText('success'), type: ToastType.Success });
  });

  test('When the chosen term becomes the current plan while the dialog is open, then it can no longer be confirmed', async () => {
    const { updateSubscriptionPrice } = mockPlanChange();
    const { rerender } = renderSection();
    await openChangePlanDialog();
    fireEvent.click(await screen.findByRole('radio', { name: termOption('years', { count: 3 }) }));

    setCurrentPlan({ ...YEARLY_ESSENTIAL_SUBSCRIBER, priceId: 'price_essential_year_3' } as UserSubscription, TB);
    rerender();

    expect(screen.getByRole('radio', { name: termOption('years', { count: 3 }) })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    const confirmButton = screen.getByRole('button', { name: dialogText('changePlan') });
    expect(confirmButton).toBeDisabled();
    fireEvent.click(confirmButton);
    expect(updateSubscriptionPrice).not.toHaveBeenCalled();
  });

  test('When the bank asks to confirm the payment, then the user confirms it with the bank and the change is completed', async () => {
    const { handleNextAction } = mockPlanChange({
      updateResult: { request3DSecure: true, clientSecret: 'pi_secret' },
    });
    renderSection();
    await openChangePlanDialog();

    fireEvent.click(await screen.findByRole('radio', { name: termOption('years', { count: 3 }) }));
    fireEvent.click(screen.getByRole('button', { name: payTodayButton('$199.99') }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(handleNextAction).toHaveBeenCalledWith({ clientSecret: 'pi_secret' });
  });

  test('When the card is declined, then the reason is shown in the dialog and the user can try again', async () => {
    mockPlanChange({ updateError: new Error('Your card was declined.') });
    renderSection();
    await openChangePlanDialog();

    fireEvent.click(await screen.findByRole('radio', { name: termOption('years', { count: 3 }) }));
    fireEvent.click(screen.getByRole('button', { name: payTodayButton('$199.99') }));

    expect(await screen.findByText('Your card was declined.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: payTodayButton('$199.99') })).toBeEnabled();
  });

  test('When the user does not confirm the payment with the bank, then the reason is shown in the dialog', async () => {
    mockPlanChange({
      updateResult: { request3DSecure: true, clientSecret: 'pi_secret' },
      bankConfirmation: { error: { message: 'Authentication failed.' } },
    });
    renderSection();
    await openChangePlanDialog();

    fireEvent.click(await screen.findByRole('radio', { name: termOption('years', { count: 3 }) }));
    fireEvent.click(screen.getByRole('button', { name: payTodayButton('$199.99') }));

    expect(await screen.findByText('Authentication failed.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  test('When the user had a scheduled cancellation, then the dialog warns that changing plan undoes it', async () => {
    mockPlanChange();
    setCurrentPlan(YEARLY_ESSENTIAL_SUBSCRIBER, TB, { scheduledCancellation: true });
    renderSection();

    await openChangePlanDialog();

    expect(await screen.findByText(dialogText('scheduledCancellation'))).toBeInTheDocument();
  });

  test('When the user had a scheduled cancellation and chooses lifetime, then only the lifetime notice is shown', async () => {
    mockPlanChange();
    setCurrentPlan(YEARLY_ESSENTIAL_SUBSCRIBER, TB, { scheduledCancellation: true });
    renderSection();
    await openChangePlanDialog();

    fireEvent.click(await screen.findByRole('radio', { name: termOption('lifetime') }));

    expect(screen.getByText(dialogText('lifetime'))).toBeInTheDocument();
    expect(screen.queryByText(dialogText('scheduledCancellation'))).not.toBeInTheDocument();
  });

  test('When the user chooses lifetime, then they are told the subscription is cancelled with no refund and can continue to the checkout for that lifetime', async () => {
    mockPlanChange();
    const { onClosePreferences } = renderSection();
    await openChangePlanDialog();

    fireEvent.click(await screen.findByRole('radio', { name: termOption('lifetime') }));
    expect(screen.getByText(dialogText('lifetime'))).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: dialogText('continueToCheckout') }));

    expect(onClosePreferences).toHaveBeenCalled();
    expect(navigationService.push).toHaveBeenCalledWith(AppView.Checkout, {
      productId: 'prod_essential',
      planId: 'price_essential_lifetime',
      currency: 'usd',
    });
  });

  test('When the user uses more storage than the plan they chose, then the dialog warns about it', async () => {
    mockPlanChange();
    setCurrentPlan(
      {
        ...YEARLY_ESSENTIAL_SUBSCRIBER,
        productId: 'prod_premium',
        priceId: 'price_premium_month_1',
      } as UserSubscription,
      2 * TB,
      { usage: 1.5 * TB },
    );
    renderSection();

    await selectPlan('Essential');
    fireEvent.click(await screen.findByRole('button', { name: i18next.t('preferences.account.plans.downgrade') }));
    await screen.findByRole('dialog');

    expect(
      await screen.findByText(dialogText('storageExceeded', { usage: '1.5TB', capacity: '1TB' })),
    ).toBeInTheDocument();
  });

  describe('During the annual commitment', () => {
    const MONTHLY_COMMITMENT_SUBSCRIBER = {
      ...YEARLY_ESSENTIAL_SUBSCRIBER,
      priceId: 'price_essential_month_1',
    } as UserSubscription;

    const COMMITMENT_ENDING_ON_30_SEP_2027 = {
      enabled: true,
      isElegibleForCancellation: false,
      remainingMonths: 9,
      cancellationDate: '2027-09-30T12:00:00.000Z',
      earlyCancellationFee: 89.91,
    };

    test('When the subscriber is past the first month of the commitment, then every term is disabled, lifetime included, and the dialog asks to cancel before it renews or to pay the early cancellation fee', async () => {
      mockPlanChange();
      setCurrentPlan(MONTHLY_COMMITMENT_SUBSCRIBER, TB, { commitment: COMMITMENT_ENDING_ON_30_SEP_2027 });
      renderSection();

      await openChangePlanDialog();

      expect(await screen.findByRole('radio', { name: termOption('lifetime') })).toBeDisabled();
      expect(screen.getAllByRole('radio').filter((option) => !option.hasAttribute('disabled'))).toHaveLength(0);
      expect(
        screen.getByText(dialogText('commitmentLockedWithFee', { endDate: '30 Sep 2027', fee: '$89.91' })),
      ).toBeInTheDocument();
    });

    test('When the prices of the plan cannot be loaded, then the dialog still says until when the commitment lasts', async () => {
      const { getProductPrices } = mockPlanChange();
      getProductPrices.mockRejectedValue(new Error('Payments unavailable'));
      setCurrentPlan(MONTHLY_COMMITMENT_SUBSCRIBER, TB, { commitment: COMMITMENT_ENDING_ON_30_SEP_2027 });
      renderSection();

      await openChangePlanDialog();

      expect(await screen.findByText(dialogText('unavailable'))).toBeInTheDocument();
      expect(
        screen.getByText(dialogText('commitmentLockedWithFee', { endDate: '30 Sep 2027', fee: '$89.91' })),
      ).toBeInTheDocument();
    });

    test('When the early cancellation fee has more than two decimals, then it is rounded to the cent that is charged', async () => {
      mockPlanChange();
      setCurrentPlan(MONTHLY_COMMITMENT_SUBSCRIBER, TB, {
        commitment: { ...COMMITMENT_ENDING_ON_30_SEP_2027, earlyCancellationFee: 9.949 },
      });
      renderSection();

      await openChangePlanDialog();

      expect(
        await screen.findByText(dialogText('commitmentLockedWithFee', { endDate: '30 Sep 2027', fee: '$9.95' })),
      ).toBeInTheDocument();
    });

    test('When taxes apply to the subscriber, then the early cancellation fee says that taxes are added', async () => {
      mockPlanChange();
      setCurrentPlan(MONTHLY_COMMITMENT_SUBSCRIBER, TB, {
        commitment: COMMITMENT_ENDING_ON_30_SEP_2027,
        isTaxEnabled: true,
      });
      renderSection();

      await openChangePlanDialog();

      const plusTaxes = i18next.t(
        'views.account.tabs.billing.cancelSubscriptionModal.options.endNow.confirmationModal.plusTaxes',
      );
      expect(
        await screen.findByText(
          dialogText('commitmentLockedWithFee', { endDate: '30 Sep 2027', fee: `$89.91${plusTaxes}` }),
        ),
      ).toBeInTheDocument();
    });

    test('When that subscriber chooses to cancel the subscription, then the existing cancellation flow opens', async () => {
      mockPlanChange();
      setCurrentPlan(MONTHLY_COMMITMENT_SUBSCRIBER, TB, { commitment: COMMITMENT_ENDING_ON_30_SEP_2027 });
      renderSection();
      await openChangePlanDialog();

      fireEvent.click(await screen.findByRole('button', { name: dialogText('cancelSubscription') }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByText('Cancel subscription dialog')).toBeInTheDocument();
    });

    test('When the commitment is in its last month, then the dialog asks to cancel before it renews and offers no early cancellation fee', async () => {
      mockPlanChange();
      setCurrentPlan(MONTHLY_COMMITMENT_SUBSCRIBER, TB, {
        commitment: { ...COMMITMENT_ENDING_ON_30_SEP_2027, remainingMonths: 1, earlyCancellationFee: undefined },
      });
      renderSection();

      await openChangePlanDialog();

      expect(await screen.findByText(dialogText('commitmentLocked', { endDate: '30 Sep 2027' }))).toBeInTheDocument();
      expect(screen.getByRole('button', { name: dialogText('cancelSubscription') })).toBeInTheDocument();
    });

    test('When the subscriber already cancelled and the commitment is ending, then the dialog says when the subscription ends and still offers to end the commitment early', async () => {
      mockPlanChange();
      setCurrentPlan(MONTHLY_COMMITMENT_SUBSCRIBER, TB, {
        commitment: COMMITMENT_ENDING_ON_30_SEP_2027,
        scheduledCancellation: true,
      });
      renderSection();
      await openChangePlanDialog();

      expect(
        await screen.findByText(dialogText('commitmentEndingWithFee', { endDate: '30 Sep 2027', fee: '$89.91' })),
      ).toBeInTheDocument();
      expect(screen.queryByText(dialogText('scheduledCancellation'))).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: dialogText('endCommitmentEarly') }));

      expect(screen.getByText('Cancel subscription dialog')).toBeInTheDocument();
    });

    test('When the subscriber already cancelled and the commitment is in its last month, then the dialog only says when the subscription ends', async () => {
      mockPlanChange();
      setCurrentPlan(MONTHLY_COMMITMENT_SUBSCRIBER, TB, {
        commitment: { ...COMMITMENT_ENDING_ON_30_SEP_2027, remainingMonths: 1, earlyCancellationFee: undefined },
        scheduledCancellation: true,
      });
      renderSection();

      await openChangePlanDialog();

      expect(await screen.findByText(dialogText('commitmentEnding', { endDate: '30 Sep 2027' }))).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: dialogText('endCommitmentEarly') })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: dialogText('cancelSubscription') })).not.toBeInTheDocument();
    });

    test('When the subscriber is in the first month of the commitment, then they can change plan as any subscriber', async () => {
      mockPlanChange();
      setCurrentPlan(MONTHLY_COMMITMENT_SUBSCRIBER, TB, {
        commitment: { ...COMMITMENT_ENDING_ON_30_SEP_2027, remainingMonths: 12, isElegibleForCancellation: true },
      });
      renderSection();
      await openChangePlanDialog();

      fireEvent.click(await screen.findByRole('radio', { name: termOption('years', { count: 3 }) }));

      expect(screen.getByRole('button', { name: payTodayButton('$199.99') })).toBeEnabled();
      expect(screen.queryByRole('button', { name: dialogText('cancelSubscription') })).not.toBeInTheDocument();
    });
  });
});

describe('Changing the plan of a lifetime user', () => {
  const LIFETIME_PREMIUM_USER = { type: 'lifetime', productId: 'prod_premium' } as UserSubscription;

  const PRICES_WITH_TAXES_BY_PRODUCT: Record<string, ProductPriceWithTaxes[]> = {
    prod_essential: [
      { ...PRICES_BY_PRODUCT.prod_essential[0], currency: 'eur', tax: 2.1, amountWithTax: 12.09 },
      { ...PRICES_BY_PRODUCT.prod_essential[3], currency: 'eur', tax: 20.79, amountWithTax: 119.79 },
    ],
    prod_ultimate: [
      {
        ...lifetimePrice('prod_ultimate', 'ultimate', 3 * TB, 299),
        currency: 'eur',
        tax: 62.79,
        amountWithTax: 361.79,
      },
    ],
  };

  const mockLifetimeCatalog = () => {
    const getProductPrices = vi.fn(
      async ({ productId }: { productId: string }) => PRICES_WITH_TAXES_BY_PRODUCT[productId],
    );
    mockCatalog({
      getProductPrices,
      pricesByProduct: {
        ...PRICES_BY_PRODUCT,
        prod_ultimate: [...PRICES_BY_PRODUCT.prod_ultimate, lifetimePrice('prod_ultimate', 'ultimate', 3 * TB, 299)],
      },
    });
    return { getProductPrices };
  };

  const openExpandStorageDialog = async (planName: string) => {
    await selectPlan(planName);
    fireEvent.click(actionButton(i18next.t('preferences.account.plans.expandStorage')));
    return screen.findByRole('dialog');
  };

  const chooseBillingTerm = async (key: string) =>
    fireEvent.click(await screen.findByRole('radio', { name: termOption(key) }));

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(navigationService, 'push').mockImplementation(() => undefined);
    vi.spyOn(errorService, 'reportError').mockImplementation(() => undefined);
    setCurrentPlan(LIFETIME_PREMIUM_USER, 2 * TB);
  });

  test('When a lifetime user clicks a plan, then every term of the plan is offered in their currency, with none chosen yet', async () => {
    const { getProductPrices } = mockLifetimeCatalog();
    renderSection();

    await openExpandStorageDialog('Essential');

    expect(await screen.findByRole('radio', { name: termOption('monthly') })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: termOption('lifetime') })).not.toBeChecked();
    expect(getProductPrices).toHaveBeenCalledWith(
      expect.objectContaining({ productId: 'prod_essential', currency: 'eur' }),
    );
    expect(screen.getByRole('button', { name: dialogText('continueToCheckout') })).toBeDisabled();
  });

  test('When the lifetime user chooses the lifetime of a higher plan, then the dialog says its features come with the storage', async () => {
    mockLifetimeCatalog();
    renderSection();
    await openExpandStorageDialog('Ultimate');

    await chooseBillingTerm('lifetime');

    expect(
      await screen.findByText(dialogText('expandWithFeatures', { plan: 'Ultimate', capacity: '3TB' })),
    ).toBeInTheDocument();
  });

  test('When the lifetime user chooses the lifetime of a lower plan, then the dialog says only the storage is added', async () => {
    mockLifetimeCatalog();
    renderSection();
    await openExpandStorageDialog('Essential');

    await chooseBillingTerm('lifetime');

    expect(await screen.findByText(dialogText('expandStorageOnly', { capacity: '1TB' }))).toBeInTheDocument();
    expect(screen.queryByText(i18next.t('checkout.billingTermSelector.lifetimeReplaced'))).not.toBeInTheDocument();
  });

  test('When the lifetime user chooses the lifetime of their same plan, then the dialog says only the storage is added', async () => {
    mockLifetimeCatalog();
    setCurrentPlan({ type: 'lifetime', productId: 'prod_essential' } as UserSubscription, TB);
    renderSection();
    await openExpandStorageDialog('Essential');

    await chooseBillingTerm('lifetime');

    expect(await screen.findByText(dialogText('expandStorageOnly', { capacity: '1TB' }))).toBeInTheDocument();
  });

  test('When a lifetime user still has data of an old commitment, then the dialog ignores it and lets them buy', async () => {
    mockLifetimeCatalog();
    setCurrentPlan(LIFETIME_PREMIUM_USER, 2 * TB, {
      commitment: { enabled: true, isElegibleForCancellation: false, remainingMonths: 9, earlyCancellationFee: 89.91 },
      scheduledCancellation: true,
    });
    renderSection();
    await openExpandStorageDialog('Essential');

    await chooseBillingTerm('lifetime');

    expect(screen.getByRole('button', { name: dialogText('continueToCheckout') })).toBeEnabled();
    expect(screen.queryByText(dialogText('scheduledCancellation'))).not.toBeInTheDocument();
  });

  test('When the lifetime of the user is no longer sold, then plans with more storage than theirs bring their features', async () => {
    mockLifetimeCatalog();
    setCurrentPlan({ type: 'lifetime', productId: 'prod_retired_lifetime' } as UserSubscription, 2 * TB);
    renderSection();
    await openExpandStorageDialog('Ultimate');

    await chooseBillingTerm('lifetime');

    expect(
      await screen.findByText(dialogText('expandWithFeatures', { plan: 'Ultimate', capacity: '3TB' })),
    ).toBeInTheDocument();
  });

  test('When the lifetime user continues with a lifetime, then the checkout opens with only that price in their currency', async () => {
    mockLifetimeCatalog();
    const { onClosePreferences } = renderSection();
    await openExpandStorageDialog('Essential');
    await chooseBillingTerm('lifetime');

    fireEvent.click(screen.getByRole('button', { name: dialogText('continueToCheckout') }));

    expect(onClosePreferences).toHaveBeenCalled();
    expect(navigationService.push).toHaveBeenCalledWith(AppView.Checkout, {
      productId: 'prod_essential',
      planId: 'price_essential_lifetime',
      currency: 'eur',
    });
  });

  test('When the lifetime user chooses a subscription, then they are warned that they will lose their lifetime plan and its storage', async () => {
    mockLifetimeCatalog();
    renderSection();
    await openExpandStorageDialog('Essential');

    await chooseBillingTerm('monthly');

    expect(await screen.findByText(i18next.t('checkout.billingTermSelector.lifetimeReplaced'))).toBeInTheDocument();
    expect(screen.queryByText(dialogText('expandStorageOnly', { capacity: '1TB' }))).not.toBeInTheDocument();
  });

  test('When the lifetime user chooses a subscription with less storage than they use, then they are warned about it too', async () => {
    mockLifetimeCatalog();
    setCurrentPlan(LIFETIME_PREMIUM_USER, 2 * TB, { usage: 1.5 * TB });
    renderSection();
    await openExpandStorageDialog('Essential');

    await chooseBillingTerm('monthly');

    expect(
      await screen.findByText(dialogText('storageExceeded', { usage: '1.5TB', capacity: '1TB' })),
    ).toBeInTheDocument();
  });

  test('When the lifetime user continues with a subscription, then the checkout opens with only that price in their currency', async () => {
    mockLifetimeCatalog();
    const { onClosePreferences } = renderSection();
    await openExpandStorageDialog('Essential');
    await chooseBillingTerm('monthly');

    fireEvent.click(screen.getByRole('button', { name: dialogText('continueToCheckout') }));

    expect(onClosePreferences).toHaveBeenCalled();
    expect(navigationService.push).toHaveBeenCalledWith(AppView.Checkout, {
      productId: 'prod_essential',
      planId: 'price_essential_month_1',
      currency: 'eur',
    });
  });
});
