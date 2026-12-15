export function checkIsProduction(mode: string | undefined, nodeEnv: string | undefined): boolean {
  const runtimeMode = (mode ?? '').toLowerCase();
  const reactNodeEnv = (nodeEnv ?? '').toLowerCase();

  const nonProdValues = new Set(['staging', 'development']);

  if (nonProdValues.has(runtimeMode) || nonProdValues.has(reactNodeEnv)) {
    return false;
  }

  return runtimeMode === 'production' || reactNodeEnv === 'production';
}

function isProduction(): boolean {
  return checkIsProduction(import.meta.env.MODE, import.meta.env.REACT_APP_NODE_ENV);
}

/**
 * Whether this deployment shows what is not released yet, so the team can try it with the real services.
 */
function isPreview(): boolean {
  return getVariable('preview') === 'true';
}

const envService = {
  isProduction,
  isPreview,
  getVariable,
};
const variableList = {
  secret: 'REACT_APP_CRYPTO_SECRET',
  nodeEnv: 'NODE_ENV',
  mode: 'MODE',
  debug: 'REACT_APP_DEBUG',
  generateSourceMap: 'GENERATE_SOURCEMAP',
  hostname: 'REACT_APP_HOSTNAME',
  websiteUrl: 'REACT_APP_WEBSITE_URL',
  baseUrl: 'REACT_APP_BASE_URL',
  stripePublicKey: 'REACT_APP_STRIPE_PK',
  stripeTestPublicKey: 'REACT_APP_STRIPE_TEST_PK',
  newApi: 'REACT_APP_DRIVE_NEW_API_URL',
  payments: 'REACT_APP_PAYMENTS_API_URL',
  location: 'REACT_APP_LOCATION_API_URL',
  storjBridge: 'REACT_APP_STORJ_BRIDGE',
  segmentKey: 'REACT_APP_SEGMENT_KEY',
  intercomProviderKey: 'REACT_APP_INTERCOM_PROVIDER_KEY',
  recaptchaV3: 'REACT_APP_RECAPTCHA_V3',
  turnstileSiteKey: 'REACT_APP_TURNSTILE_SITE_KEY',
  turnstileEnabled: 'REACT_APP_TURNSTILE_ENABLED',
  sendCookiesOnAuthRequests: 'REACT_APP_SEND_COOKIES_ON_AUTH_REQUESTS',
  shareLinksDomain: 'REACT_APP_SHARE_LINKS_DOMAIN',
  proxy: 'REACT_APP_PROXY',
  dontUseProxy: 'REACT_APP_DONT_USE_PROXY',
  fbId: 'REACT_APP_META_PIXEL',
  gaId: 'REACT_APP_GA_ID',
  gaConversionTag: 'REACT_APP_GA_CONVERSION_TAG',
  gaBlogId: 'REACT_APP_GA_BLOG_ID',
  errorReportingKey: 'REACT_APP_ANALYTICS_ERROR_REPORTING_WRITE_KEY',
  cdpDataPlane: 'REACT_APP_CDP_DATA_PLANE',
  vpnId: 'REACT_APP_VPN_ID',
  impactApiUrl: 'REACT_APP_IMPACT_API',
  dontRedirect: 'REACT_APP_DONT_REDIRECT',
  celloProductId: 'REACT_APP_CELLO_PRODUCT_ID',
  celloAssetsUrl: 'REACT_APP_CELLO_ASSETS_URL',
  maxPreviewableFileSize: 'REACT_APP_MAX_PREVIEWABLE_FILE_SIZE_IN_BYTES',
  preview: 'REACT_APP_PREVIEW',
};

function getVariable(variable: keyof typeof variableList): string {
  const envKey = variableList[variable];
  if (!envKey) {
    throw new Error(`Unknown variable name: "${variable}"`);
  }
  const value = import.meta.env[envKey];
  return value;
}

export default envService;
