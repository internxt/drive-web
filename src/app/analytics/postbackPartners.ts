import type { PostbackPartnersConfig } from '@internxt/analytics';
import envService from 'services/env.service';

export function getPostbackPartners(): PostbackPartnersConfig {
  return {
    S42MF2: {
      couponCode: 'TFA',
      postbackUrl: envService.getVariable('postbackUrlS42mf2'),
      cpaAmountByPriceId: {
        price_1U6Ev3FAOdcgaBMQHxOAmWPO: 180,
        price_1T1xQtFAOdcgaBMQ1r2JnHsE: 180,
        price_1UAwSbFAOdcgaBMQkJhPExCz: 180,
        price_1TRoAJFAOdcgaBMQveT6cebN: 80,
        price_1UZCCZFAOdcgaBMQO9bKb6I9: 80,
        price_1UAsSAFAOdcgaBMQNF0j8UfV: 80,
        price_1UKYnMFAOdcgaBMQ09GLzJhJ: 80,
        price_1UKYjUFAOdcgaBMQ7ZdV42BA: 19,
      },
      params: { transaction_id: 'affiliateClickId', amount: 'cpaAmount' },
    },
  };
}
