export const useCheckoutQueryParams = () => {
  const params = new URLSearchParams(globalThis.location.search);

  return {
    planId: params.get('planId'),
    promotionCode: params.get('couponCode'),
    currency: params.get('currency'),
    paramMobileToken: params.get('mobileToken'),
    gclid: params.get('gclid') ?? '',
    irclickid: params.get('irclickid'),
    utmMedium: params.get('utm_medium'),
    utmSource: params.get('utm_source'),
    affiliateClickId: params.get('aff_click_id'),
    subId: params.get('subid'),
  };
};
