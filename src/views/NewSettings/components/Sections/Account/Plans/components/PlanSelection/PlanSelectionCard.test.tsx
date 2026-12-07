import { render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import PlanSelectionCard from './PlanSelectionCard';

vi.mock('i18next', () => ({
  keyFromSelector: vi.fn(),
  t: (key: string) =>
    ({
      'preferences.account.plans.types.essential': 'Essential',
      'preferences.account.plans.types.free': 'Free',
    })[key] ?? key,
}));

const renderPlanSelectionCard = (planName: string | null | undefined, capacity: string) =>
  render(
    <PlanSelectionCard
      planName={planName}
      capacity={capacity}
      currency="€"
      amount="9.99"
      billing="/month"
      isSelected={false}
      onClick={vi.fn()}
    />,
  );

describe('Plan option in the plans list', () => {
  test('When the price grants a plan, then the option is labelled with that plan name', () => {
    renderPlanSelectionCard('essential', '1TB');

    expect(screen.getByText('Essential')).toBeInTheDocument();
  });

  test('When the price only gives storage, then the option is labelled with its storage', () => {
    renderPlanSelectionCard(null, '2TB');

    expect(screen.getAllByText('2TB')).toHaveLength(2);
  });

  test('When the option is the free plan, then it is labelled as Free', () => {
    renderPlanSelectionCard('free', '1GB');

    expect(screen.getByText('Free')).toBeInTheDocument();
  });
});
