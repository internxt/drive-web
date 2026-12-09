import { describe, expect, test, vi } from 'vitest';
import { getPlanTitle } from './getPlanTitle';

const TRANSLATIONS: Record<string, string> = {
  'preferences.account.plans.planFeaturesList.premium.title': 'Premium',
  'preferences.account.plans.planFeaturesList.default.bytesTitle': '{{bytes}} plan',
};

const translate = vi.fn((key: string, options?: { bytes?: string }) =>
  (TRANSLATIONS[key] ?? key).replace('{{bytes}}', options?.bytes ?? ''),
);

describe('Plan title in the checkout', () => {
  test('When the plan has a name with a title, then that title is used', () => {
    expect(getPlanTitle('premium', '2TB', translate)).toBe('Premium');
  });

  test('When the plan name has no title, then the plan is titled with its storage', () => {
    expect(getPlanTitle('unknown', '2TB', translate)).toBe('2TB plan');
  });

  test('When the plan has no name, then it is titled with its storage without looking up a title for it', () => {
    translate.mockClear();

    expect(getPlanTitle(null, '3TB', translate)).toBe('3TB plan');
    expect(translate).not.toHaveBeenCalledWith('preferences.account.plans.planFeaturesList.null.title');
  });
});
