import { useTranslationContext } from 'app/i18n/provider/TranslationProvider';
import { Translate } from 'app/i18n/types';
import { useCallback } from 'react';
import { UrgentCheckoutAppearance } from '../utils/getUrgentCheckoutAppearance';

const URGENT_CHECKOUT_COPY_PREFIX = 'urgentCheckout.';

export const useUrgentCheckoutCopy = (appearance: UrgentCheckoutAppearance): Translate => {
  const { translate } = useTranslationContext();
  const { copyNamespace } = appearance;

  return useCallback(
    (key, props) => {
      if (!copyNamespace || !key.startsWith(URGENT_CHECKOUT_COPY_PREFIX)) {
        return translate(key, props);
      }

      const variantKey = key.replace(URGENT_CHECKOUT_COPY_PREFIX, `${URGENT_CHECKOUT_COPY_PREFIX}${copyNamespace}.`);

      return translate(variantKey, { ...props, defaultValue: translate(key, props) });
    },
    [translate, copyNamespace],
  );
};
