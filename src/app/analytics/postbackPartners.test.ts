import { describe, expect, it, vi } from 'vitest';
import { getPostbackPartners } from './postbackPartners';

const S42MF2_POSTBACK_URL = 'https://partner-postback.test/?nid=1134';

vi.mock('services/env.service', () => ({
  default: {
    getVariable: vi.fn((variable: string) => (variable === 'postbackUrlS42mf2' ? S42MF2_POSTBACK_URL : '')),
  },
}));

describe('Postback partners', () => {
  it('When the S42MF2 collaborator is configured, then its purchases are the ones paid with the TFA coupon', () => {
    expect(getPostbackPartners().S42MF2?.couponCode).toBe('TFA');
  });

  it('When the S42MF2 collaborator is reported, then it receives the click of its link as transaction id and the agreed amount', () => {
    expect(getPostbackPartners().S42MF2?.params).toEqual({ transaction_id: 'affiliateClickId', amount: 'cpaAmount' });
  });

  it('When the S42MF2 collaborator is configured, then its endpoint comes from its own environment variable', () => {
    expect(getPostbackPartners().S42MF2?.postbackUrl).toBe(S42MF2_POSTBACK_URL);
  });

  it('When the S42MF2 collaborator is configured, then every plan of its campaign has its agreed amount', () => {
    expect(getPostbackPartners().S42MF2?.cpaAmountByPriceId).toEqual({
      price_1U6Ev3FAOdcgaBMQHxOAmWPO: 180,
      price_1T1xQtFAOdcgaBMQ1r2JnHsE: 180,
      price_1UAwSbFAOdcgaBMQkJhPExCz: 180,
      price_1TRoAJFAOdcgaBMQveT6cebN: 80,
      price_1UZCCZFAOdcgaBMQO9bKb6I9: 80,
      price_1UAsSAFAOdcgaBMQNF0j8UfV: 80,
      price_1UKYnMFAOdcgaBMQ09GLzJhJ: 80,
      price_1UKYjUFAOdcgaBMQ7ZdV42BA: 19,
    });
  });
});
