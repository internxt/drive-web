import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import i18next from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { UserSubscription, UserType } from '@internxt/sdk/dist/drive/payments/types/types';
import { ProductPrice } from '@internxt/sdk/dist/payments/types';
import { AppView } from 'app/core/types';
import { TranslationProvider } from 'app/i18n/provider/TranslationProvider';
import enJson from 'app/i18n/locales/en.json';
import navigationService from 'services/navigation.service';
import errorService from 'services/error.service';
import { mockSdkFactory } from 'testUtils/sdk.mock';
import ProductPlansSection from './ProductPlansSection';

const TB = 1024 ** 4;

const { mockState } = vi.hoisted(() => ({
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
}: {
  country?: string;
  failing?: boolean;
  products?: { id: string; name: string }[];
  pricesByProduct?: Record<string, Omit<ProductPrice, 'currency'>[]>;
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
    createCheckoutClient: { getAvailableProducts },
    createLocationClient: { getUserLocation: vi.fn().mockResolvedValue({ location: country, ip: '' }) },
  });

  return { getAvailableProducts };
};

const setCurrentPlan = (individualSubscription: UserSubscription, planLimit: number) => {
  mockState.plan = {
    individualSubscription,
    planLimit,
    individualPlan: null,
    usageDetails: null,
  };
};

const renderSection = () => {
  const onClosePreferences = vi.fn();
  void i18next.init({ lng: 'en', resources: { en: { translation: enJson } }, initAsync: false });

  render(
    <I18nextProvider i18n={i18next}>
      <TranslationProvider>
        <ProductPlansSection onClosePreferences={onClosePreferences} />
      </TranslationProvider>
    </I18nextProvider>,
  );

  return { onClosePreferences };
};

const selectPlan = async (planName: string) => {
  const [planOption] = await screen.findAllByText(planName);
  fireEvent.click(planOption);
};

const actionButton = (name: string) => screen.getByRole('button', { name });

describe('Plans in Preferences, one card per plan', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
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
    fireEvent.click(actionButton('Change billing period'));

    expect(navigationService.push).toHaveBeenCalledWith(AppView.Checkout, {
      productId: 'prod_essential',
      currency: 'eur',
    });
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
