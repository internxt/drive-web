import { render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import PlanCard from './PlanCard';

const translations: Record<string, string | string[]> = {
  'preferences.account.plans.types.premium': 'Premium',
  'preferences.account.plans.types.ultimate': 'Ultimate',
  'preferences.account.plans.planFeaturesList.premium.features': ['2TB of encrypted cloud storage', 'Meet'],
  'preferences.account.plans.planFeaturesList.ultimate.features': ['3TB of encrypted cloud storage', 'Mail'],
  'preferences.account.plans.planFeaturesList.default.features': ['Generic storage feature', 'Encrypted VPN'],
};

vi.mock('i18next', () => ({
  keyFromSelector: vi.fn(),
  t: (key: string) => translations[key] ?? key,
}));

vi.mock('app/i18n/provider/TranslationProvider', () => ({
  useTranslationContext: () => ({
    translateList: (key: string) => translations[key] ?? key,
  }),
}));

const renderPlanCard = (planName: string | null | undefined, capacity: string) =>
  render(
    <PlanCard
      planName={planName}
      capacity={capacity}
      currency="€"
      price="9.99"
      onClick={vi.fn()}
      changePlanType="upgrade"
      isLoading={false}
      disableActionButton={false}
    />,
  );

describe('Plan details card', () => {
  test('When the price grants a plan, then the card shows that plan name and its features', () => {
    renderPlanCard('premium', '2TB');

    expect(screen.getByText('Premium')).toBeInTheDocument();
    expect(screen.getByText('2TB of encrypted cloud storage')).toBeInTheDocument();
    expect(screen.getByText('Meet')).toBeInTheDocument();
  });

  test('When the price only gives storage, then the card is named after its storage and shows the generic features', () => {
    renderPlanCard(null, '2TB');

    expect(screen.getByText('2TB')).toBeInTheDocument();
    expect(screen.queryByText('Premium')).not.toBeInTheDocument();
    expect(screen.getByText('Generic storage feature')).toBeInTheDocument();
  });

  test('When the plan name has no translation, then the card is named after its storage and shows the generic features', () => {
    renderPlanCard('business-standard', '2TB');

    expect(screen.getByText('2TB')).toBeInTheDocument();
    expect(screen.getByText('Generic storage feature')).toBeInTheDocument();
  });

  test('When the plan is Ultimate, then no upcoming features section is shown', () => {
    renderPlanCard('ultimate', '3TB');

    expect(screen.getByText('Mail')).toBeInTheDocument();
    expect(screen.queryByText('preferences.account.plans.planFeaturesList.comingSoon')).not.toBeInTheDocument();
  });
});
