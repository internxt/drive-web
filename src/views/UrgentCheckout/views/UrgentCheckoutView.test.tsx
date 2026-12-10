import { CouponCodeData } from '@internxt/sdk/dist/drive/payments/types/types';
import { PriceWithTax } from '@internxt/sdk/dist/payments/types';
import { act, fireEvent, render, screen } from '@testing-library/react';
import enTranslations from 'app/i18n/locales/en.json';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import UrgentCheckoutView from './UrgentCheckoutView';
import { CheckoutViewManager } from 'views/Checkout/types/checkout.types';
import { UrgentCheckoutVariant } from '../constants';
import { AuthMethodTypes } from 'views/Checkout/types';

vi.mock('@stripe/react-stripe-js', () => ({
  useStripe: () => ({}),
  useElements: () => ({ getElement: () => null }),
  PaymentElement: () => <div data-testid="payment-element" />,
}));

const translate = (key: string, props?: Record<string, unknown>) => {
  const value = key.split('.').reduce<unknown>((accumulator, part) => accumulator?.[part], enTranslations);

  if (typeof value !== 'string' && typeof props?.defaultValue === 'string') {
    return props.defaultValue;
  }

  if (typeof value !== 'string') {
    throw new Error(`Missing translation for "${key}"`);
  }

  return value.replace(/{{(\w+)}}/g, (_, placeholder) => String(props?.[placeholder] ?? ''));
};

vi.mock('app/i18n/provider/TranslationProvider', () => ({
  useTranslationContext: () => ({ translate, translateList: () => [] }),
}));

vi.mock('../components/ChristmasLights', () => ({ ChristmasLights: () => <div>christmas lights</div> }));

vi.mock('../components/ChristmasSnowfall', () => ({ ChristmasSnowfall: () => <div>christmas snowfall</div> }));

vi.mock('../components/ChristmasSnowDrift', () => ({ ChristmasSnowDrift: () => <div>christmas snow drift</div> }));

interface RenderOptions {
  authMethod?: AuthMethodTypes;
  authError?: string;
  plan?: PriceWithTax;
  withoutCoupon?: boolean;
  isPasswordlessSignUp?: boolean;
  pendingAccountSetupEmail?: string;
}

const selectedPlan = {
  price: {
    id: 'price_id',
    planName: 'ultimate',
    bytes: 5497558138880,
    currency: 'usd',
    decimalAmount: 29.99,
    amount: 2999,
    interval: 'month',
  },
  taxes: { amountWithTax: 218, decimalAmountWithTax: 2.18 },
} as unknown as PriceWithTax;

const lifetimePlan = {
  price: {
    id: 'price_id',
    planName: 'ultimate',
    bytes: 5497558138880,
    currency: 'usd',
    decimalAmount: 299.99,
    amount: 29999,
    interval: 'lifetime',
  },
  taxes: { amountWithTax: 2180, decimalAmountWithTax: 21.8 },
} as unknown as PriceWithTax;

const yearlyPlan = {
  price: {
    id: 'price_id',
    planName: 'ultimate',
    bytes: 5497558138880,
    currency: 'usd',
    decimalAmount: 119.99,
    amount: 11999,
    interval: 'year',
  },
  taxes: { amountWithTax: 872, decimalAmountWithTax: 8.72 },
} as unknown as PriceWithTax;

const couponCodeData = { percentOff: 94, codeId: 'code_id', codeName: 'OFFER94' } as CouponCodeData;

const checkoutViewManager = {
  onLogOut: vi.fn(),
  onCheckoutButtonClicked: vi.fn(),
  handleAuthMethodChange: vi.fn(),
} as unknown as CheckoutViewManager;

const CREATIVE_IMAGE_ALT = 'Internxt Drive on a laptop and a phone';

const renderUrgentCheckout = (
  variant = UrgentCheckoutVariant.Mainstream,
  {
    authMethod = 'signUp',
    authError,
    plan = selectedPlan,
    withoutCoupon,
    isPasswordlessSignUp = authMethod === 'signUp',
    pendingAccountSetupEmail,
  }: RenderOptions = {},
) =>
  render(
    <UrgentCheckoutView
      userInfo={{ name: 'Test User', avatar: null, email: 'test@internxt.com' }}
      variant={variant}
      userAuthComponentRef={null}
      checkoutViewVariables={{
        isPaying: false,
        authMethod,
        authError,
        couponCodeData: withoutCoupon ? undefined : couponCodeData,
        currentSelectedPlan: plan,
        isPasswordlessSignUp,
        pendingAccountSetupEmail,
      }}
      checkoutViewManager={checkoutViewManager}
    />,
  );

describe('urgent checkout view', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
  });

  it('When the page loads, then the selling points and the offer copy are shown', () => {
    renderUrgentCheckout();

    expect(screen.getByText('94% OFF — Limited-time exclusive offer')).toBeTruthy();
    expect(screen.getByText('Get 5TB of private cloud storage for just $1.79 for your first month.')).toBeTruthy();
    expect(screen.getByText('Only you can access your files')).toBeTruthy();
    expect(screen.getByText('More than cloud storage')).toBeTruthy();
    expect(screen.getByText('Privacy tools included, depending on your plan.')).toBeTruthy();
    expect(screen.getByText('Audited by Securitum')).toBeTruthy();
  });

  it('When the plan is yearly, then the headline frames the price as the first year', () => {
    renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { plan: yearlyPlan });

    expect(screen.getByText('Get 5TB of private cloud storage for just $7.19 for your first year.')).toBeTruthy();
  });

  it('When the plan is lifetime, then the headline states a single payment instead of a first month', () => {
    renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { plan: lifetimePlan });

    expect(screen.getByText('Get 5TB of private cloud storage forever for a single payment of $17.98.')).toBeTruthy();
    expect(screen.queryByText(/for your first month/)).toBeNull();
    expect(screen.queryByText(/for your first year/)).toBeNull();
  });

  it('When the page loads, then the countdown starts from one hour and is framed around the discount', () => {
    renderUrgentCheckout();

    expect(screen.getByText('Your exclusive 94% OFF offer expires in:')).toBeTruthy();
    expect(screen.getByText('01')).toBeTruthy();
    expect(screen.getAllByText('00')).toHaveLength(2);
  });

  it('When a coupon is applied, then the summary shows the discount, the taxes and the total', () => {
    renderUrgentCheckout();

    expect(screen.getByText('94% OFF applied')).toBeTruthy();
    expect(screen.getByText('$29.99')).toBeTruthy();
    expect(screen.getByText('$1.79')).toBeTruthy();
    expect(screen.getByText('$0.39')).toBeTruthy();
    expect(screen.getByText('$2.18')).toBeTruthy();
  });

  it('When the page loads, then the payment element, the call to action and the guarantee are shown', () => {
    renderUrgentCheckout();

    expect(screen.getByTestId('payment-element')).toBeTruthy();
    expect(screen.getByText('Get subscription plan')).toBeTruthy();
    expect(screen.getByText('30-day money-back guarantee')).toBeTruthy();
    expect(screen.getByText('Try it risk-free.')).toBeTruthy();
  });

  it('When the plan is a subscription with an intro price, then the billing disclosure states both prices', () => {
    renderUrgentCheckout();

    expect(screen.getByText('$1.79 for your first month, then $29.99 every month. Cancel anytime.')).toBeTruthy();
    expect(screen.queryByText('What you buy stays yours')).toBeNull();
  });

  it('When the subscription has no intro price, then the billing disclosure only states the recurring price', () => {
    renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { withoutCoupon: true });

    expect(screen.getByText('$29.99 every month. Cancel anytime.')).toBeTruthy();
  });

  it('When the plan is lifetime, then the ownership notice is shown and there is no billing disclosure', () => {
    renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { plan: lifetimePlan });

    expect(screen.getByText('Get Lifetime plan')).toBeTruthy();
    expect(screen.getByText('What you buy stays yours')).toBeTruthy();
    expect(screen.getByText(/Your purchased Lifetime storage won't be reduced by future plan changes/)).toBeTruthy();
    expect(screen.getByText('Single payment — No recurring fees.')).toBeTruthy();
    expect(screen.queryByText(/Cancel anytime/)).toBeNull();
  });

  it.each([
    [UrgentCheckoutVariant.Adult, 'adult'],
    [UrgentCheckoutVariant.Mainstream, 'family'],
  ])('When the %s creative variant is requested, then its image is the one rendered', (variant, expectedImage) => {
    const { container } = renderUrgentCheckout(variant);

    expect(container.querySelector(`img[alt="${CREATIVE_IMAGE_ALT}"]`)?.getAttribute('src')).toContain(expectedImage);
  });

  describe('The christmas variant', () => {
    const renderChristmasUrgentCheckout = (options: RenderOptions = {}) =>
      renderUrgentCheckout(UrgentCheckoutVariant.Christmas, options);

    it('When the christmas variant is requested, then the offer is told as a christmas gift', () => {
      renderChristmasUrgentCheckout();

      expect(screen.getByText('Christmas offer — 94% OFF for a limited time')).toBeTruthy();
      expect(screen.getByText('94% OFF — our Christmas gift to you')).toBeTruthy();
      expect(screen.getByText(/Give privacy this Christmas/)).toBeTruthy();
      expect(screen.getByText(/The best gift for you/)).toBeTruthy();
      expect(screen.getByText('Your Christmas memories, protected')).toBeTruthy();
      expect(screen.getByText('Your Christmas 94% OFF offer expires in:')).toBeTruthy();
      expect(screen.getByText('Get your Christmas gift')).toBeTruthy();
      expect(screen.getByText('Try it risk-free, even as a gift.')).toBeTruthy();
    });

    it('When the christmas variant has no discount, then the christmas copy still frames the offer', () => {
      renderChristmasUrgentCheckout({ withoutCoupon: true });

      expect(screen.getByText('Christmas offer — for a limited time')).toBeTruthy();
      expect(screen.getByText('A Christmas gift — before the holidays are over')).toBeTruthy();
      expect(screen.getByText('Your Christmas offer expires in:')).toBeTruthy();
    });

    it('When the plan is lifetime, then the christmas call to action is still a gift', () => {
      renderChristmasUrgentCheckout({ plan: lifetimePlan });

      expect(screen.getByText('Get your Christmas gift')).toBeTruthy();
      expect(screen.getByText('What you buy stays yours')).toBeTruthy();
    });

    it('When the christmas variant is requested, then the copy it does not rewrite is the shared one', () => {
      renderChristmasUrgentCheckout();

      expect(screen.getByText('Only you can access your files')).toBeTruthy();
      expect(screen.getByText('More than cloud storage')).toBeTruthy();
      expect(screen.getByText('30-day money-back guarantee')).toBeTruthy();
      expect(screen.getByText('94% OFF applied')).toBeTruthy();
    });

    it('When the christmas variant is requested, then the christmas decorations are added', () => {
      renderChristmasUrgentCheckout();

      expect(screen.getByText('christmas lights')).toBeTruthy();
      expect(screen.getByText('christmas snowfall')).toBeTruthy();
      expect(screen.getByText('christmas snow drift')).toBeTruthy();
      expect(screen.getByText('A Christmas gift')).toBeTruthy();
      expect(screen.getByText('Your Christmas memories, only yours')).toBeTruthy();
    });

    it('When another variant is requested, then neither the christmas copy nor its decorations are rendered', () => {
      renderUrgentCheckout();

      expect(screen.queryByText('christmas lights')).toBeNull();
      expect(screen.queryByText('christmas snowfall')).toBeNull();
      expect(screen.queryByText('christmas snow drift')).toBeNull();
      expect(screen.queryByText('A Christmas gift')).toBeNull();
      expect(screen.queryByText(/Christmas/)).toBeNull();
    });
  });

  describe('Signing up and logging in', () => {
    const renderSignedInUrgentCheckout = async () => {
      await act(async () => {
        renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { authMethod: 'userIsSignedIn' });
      });
    };

    it.each<[AuthMethodTypes, string, string]>([
      ['signUp', 'Already have an account?', 'Log in'],
      ['signIn', 'Don’t have an account?', 'Create account'],
    ])(
      'When the visitor is on %s, then its copy and the link to the other method are shown',
      (authMethod, question, link) => {
        renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { authMethod });

        expect(screen.getByPlaceholderText('you@email.com')).toBeTruthy();
        expect(screen.getByText(question)).toBeTruthy();
        expect(screen.getByText(link)).toBeTruthy();
        expect(screen.getByText('Your files are encrypted and private.')).toBeTruthy();
      },
    );

    it('When a new buyer is creating an account, then only the email is asked for', () => {
      renderUrgentCheckout();

      expect(screen.getByPlaceholderText('you@email.com')).toBeTruthy();
      expect(screen.queryByPlaceholderText('Password')).toBeNull();
      expect(screen.queryByText('Create a password')).toBeNull();
    });

    it('When a new buyer submits with only their email, then the checkout receives no password', async () => {
      renderUrgentCheckout();

      fireEvent.change(screen.getByPlaceholderText('you@email.com'), { target: { value: 'buyer@internxt.com' } });
      await act(async () => {
        fireEvent.click(screen.getByText('Get subscription plan'));
      });

      expect(checkoutViewManager.onCheckoutButtonClicked).toHaveBeenCalledWith(
        { email: 'buyer@internxt.com' },
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
    });

    it('When the new buyer submits without an email, then the email error is shown and linked to the field', async () => {
      renderUrgentCheckout();

      await act(async () => {
        fireEvent.click(screen.getByText('Get subscription plan'));
      });

      const email = screen.getByPlaceholderText('you@email.com');
      expect(screen.getByText('Email must not be empty')).toBeTruthy();
      expect(email.getAttribute('aria-invalid')).toBe('true');
      expect(email.getAttribute('aria-describedby')).toBe('emailError');
    });

    it('When the buyer logs in without a password, then the password error is shown and linked to the field', async () => {
      renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { authMethod: 'signIn' });

      fireEvent.change(screen.getByPlaceholderText('you@email.com'), { target: { value: 'buyer@internxt.com' } });
      await act(async () => {
        fireEvent.click(screen.getByText('Get subscription plan'));
      });

      const password = screen.getByPlaceholderText('Password');
      expect(screen.getByText('Password must not be empty')).toBeTruthy();
      expect(password.getAttribute('aria-invalid')).toBe('true');
      expect(password.getAttribute('aria-describedby')).toBe('passwordError');
    });

    it('When the buyer logs in with a password longer than 50 characters, then the length error is shown', async () => {
      renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { authMethod: 'signIn' });

      fireEvent.change(screen.getByPlaceholderText('you@email.com'), { target: { value: 'buyer@internxt.com' } });
      fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'a'.repeat(51) } });
      await act(async () => {
        fireEvent.click(screen.getByText('Get subscription plan'));
      });

      expect(screen.getByText('The password can have a maximum of 50 characters')).toBeTruthy();
    });

    it('When Enter is pressed, then it is blocked on the inputs but not on the resend button', () => {
      renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { pendingAccountSetupEmail: 'buyer@internxt.com' });

      expect(fireEvent.keyDown(screen.getByPlaceholderText('you@email.com'), { key: 'Enter' })).toBe(false);
      expect(fireEvent.keyDown(screen.getByText('Resend email'), { key: 'Enter' })).toBe(true);
    });

    it('When the buyer chooses to log in, then the password is asked for', () => {
      renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { authMethod: 'signIn' });

      expect(screen.getByText('Your password')).toBeTruthy();
      expect(screen.getByPlaceholderText('Password')).toBeTruthy();
    });

    it('When the purchased account is still waiting to be set up, then the buyer is told to check their email', () => {
      renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { pendingAccountSetupEmail: 'buyer@internxt.com' });

      expect(
        screen.getByText(
          'buyer@internxt.com already has a paid plan waiting to be set up. ' +
            'Check your email to finish setting up your account.',
        ),
      ).toBeTruthy();
      expect(screen.getByRole('status').textContent).toContain('buyer@internxt.com');
      expect(screen.getByText('Resend email')).toBeTruthy();
    });

    it('When the buyer switches to logging in, then the pending setup notice is not shown', () => {
      renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, {
        authMethod: 'signIn',
        pendingAccountSetupEmail: 'buyer@internxt.com',
      });

      expect(screen.queryByText(/buyer@internxt.com already has a paid plan waiting to be set up/)).toBeNull();
      expect(screen.queryByText('Resend email')).toBeNull();
    });

    it.each<[AuthMethodTypes, string, AuthMethodTypes]>([
      ['signUp', 'Log in', 'signIn'],
      ['signIn', 'Create account', 'signUp'],
    ])('When the visitor on %s clicks the link, then the auth method changes', (authMethod, link, expected) => {
      renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { authMethod });

      fireEvent.click(screen.getByText(link));

      expect(checkoutViewManager.handleAuthMethodChange).toHaveBeenCalledWith(expected);
    });

    it('When the auth method is switched, then the credentials already typed are cleared', () => {
      renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { authMethod: 'signIn' });
      const email = screen.getByPlaceholderText('you@email.com') as HTMLInputElement;
      const password = screen.getByPlaceholderText('Password') as HTMLInputElement;

      fireEvent.change(email, { target: { value: 'test@internxt.com' } });
      fireEvent.change(password, { target: { value: 'a-password' } });
      fireEvent.click(screen.getByText('Create account'));

      expect(email.value).toBe('');
      expect(password.value).toBe('');
    });

    it('When the password visibility is toggled, then the password stops being masked', () => {
      renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { authMethod: 'signIn' });
      const password = screen.getByPlaceholderText('Password') as HTMLInputElement;

      expect(password.type).toBe('password');

      fireEvent.click(screen.getByLabelText('Show or hide password'));

      expect(password.type).toBe('text');
    });

    it('When authentication fails, then the error returned by the checkout is shown', () => {
      renderUrgentCheckout(UrgentCheckoutVariant.Mainstream, { authError: 'Wrong credentials' });

      expect(screen.getByText('Wrong credentials')).toBeTruthy();
    });

    it('When the user is already signed in, then their account is shown instead of the credentials form', async () => {
      await renderSignedInUrgentCheckout();

      expect(screen.getByText('Test User')).toBeTruthy();
      expect(screen.getByText('test@internxt.com')).toBeTruthy();
      expect(screen.queryByPlaceholderText('you@email.com')).toBeNull();
    });

    it('When the signed in user logs out, then the checkout is asked to log them out', async () => {
      await renderSignedInUrgentCheckout();

      fireEvent.click(screen.getByText('Log out'));

      expect(checkoutViewManager.onLogOut).toHaveBeenCalled();
    });
  });
});
