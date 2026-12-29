import { test as base } from '@playwright/test';

const TRACKER_HOST_SUFFIXES = [
  'googletagmanager.com',
  'google-analytics.com',
  'analytics.google.com',
  'doubleclick.net',
  'facebook.net',
  'facebook.com',
  'newrelic.com',
  'nr-data.net',
];
const RECAPTCHA_HOSTS = new Set(['www.google.com', 'www.gstatic.com']);
const RECAPTCHA_PATH_PREFIX = '/recaptcha/';

const isTracker = ({ hostname }: URL) =>
  TRACKER_HOST_SUFFIXES.some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`));
const isRecaptcha = ({ hostname, pathname }: URL) =>
  RECAPTCHA_HOSTS.has(hostname) && pathname.startsWith(RECAPTCHA_PATH_PREFIX);

const stubRecaptcha = () => {
  Object.defineProperty(globalThis, 'grecaptcha', {
    value: {
      ready: (callback: () => void) => callback(),
      execute: async () => 'e2e-captcha-token',
    },
    writable: true,
    configurable: true,
  });
};

/**
 * Analytics and reCAPTCHA scripts are loaded by index.html on every page: blocking them keeps the
 * tests from depending on, and reporting to, those services, and saves their download on each test.
 */
export const test = base.extend<{ blockThirdPartyScripts: void }>({
  blockThirdPartyScripts: [
    async ({ context }, use) => {
      await context.route(
        (url) => isTracker(url) || isRecaptcha(url),
        (route) => route.abort(),
      );
      await context.addInitScript(stubRecaptcha);
      await use();
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
