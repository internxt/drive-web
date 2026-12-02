import { Translate } from 'app/i18n/types';

export const getPlanTitle = (planName: string | null | undefined, storage: string, translate: Translate): string => {
  const planTitleKey = `preferences.account.plans.planFeaturesList.${planName}.title`;
  const planTitle = translate(planTitleKey);

  return planTitle === planTitleKey
    ? translate('preferences.account.plans.planFeaturesList.default.bytesTitle', { bytes: storage })
    : planTitle;
};
