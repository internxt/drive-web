import { GiftIcon, TagIcon } from '@phosphor-icons/react';
import { describe, expect, it } from 'vitest';
import { UrgentCheckoutVariant } from '../constants';
import { getUrgentCheckoutAppearance, URGENT_CHECKOUT_VARIANT_APPEARANCE } from './getUrgentCheckoutAppearance';

describe('Resolving the urgent checkout appearance', () => {
  it.each(Object.values(UrgentCheckoutVariant))(
    'When the %s variant is rendered, then it has an appearance',
    (variant) => {
      expect(getUrgentCheckoutAppearance(variant)).toBe(URGENT_CHECKOUT_VARIANT_APPEARANCE[variant]);
    },
  );

  it.each([UrgentCheckoutVariant.Mainstream, UrgentCheckoutVariant.Adult])(
    'When the %s variant is rendered, then it keeps the shared appearance and no decorations',
    (variant) => {
      const appearance = getUrgentCheckoutAppearance(variant);

      expect(appearance.copyNamespace).toBeUndefined();
      expect(appearance.hasChristmasDecorations).toBe(false);
      expect(appearance.offerPointIcon).toBe(TagIcon);
      expect(appearance.submitButtonIcon).toBeUndefined();
    },
  );

  it('When the christmas variant is rendered, then it brings its own copy, colors and decorations', () => {
    const appearance = getUrgentCheckoutAppearance(UrgentCheckoutVariant.Christmas);
    const defaultAppearance = getUrgentCheckoutAppearance(UrgentCheckoutVariant.Mainstream);

    expect(appearance.copyNamespace).toBe('christmas');
    expect(appearance.hasChristmasDecorations).toBe(true);
    expect(appearance.offerPointIcon).toBe(GiftIcon);
    expect(appearance.submitButtonIcon).toBe(GiftIcon);
    expect(appearance.accentTextClassName).not.toBe(defaultAppearance.accentTextClassName);
    expect(appearance.headerIconClassName).not.toBe(defaultAppearance.headerIconClassName);
    expect(appearance.submitButtonClassName).not.toBe(defaultAppearance.submitButtonClassName);
    expect(appearance.pageBackgroundClassName).not.toBe(defaultAppearance.pageBackgroundClassName);
  });
});
