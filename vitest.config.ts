import { realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import svgr from 'vite-plugin-svgr';
import { defineConfig } from 'vitest/config';

// Vite resolves files to their real path, which on Windows has an uppercase drive letter. A root taken from a
// lowercase working directory (d:\...) would not match it, and mocks of relative imports would not apply.
const __dirname = realpathSync.native(dirname(fileURLToPath(import.meta.url)));

const VITEST_COMMANDS = new Set(['run', 'watch', 'dev']);

// A positional argument filters the test files, unless it is the command or the value of the flag before it.
const hasFileFilters = process.argv.slice(2).some((arg, index, args) => {
  const previous = args[index - 1];
  const isFlagValue = previous?.startsWith('-') && !previous.includes('=');
  return !arg.startsWith('-') && !VITEST_COMMANDS.has(arg) && !isFlagValue;
});

export default defineConfig({
  root: __dirname,
  plugins: [react(), nodePolyfills(), svgr()],
  server: {
    // Transforming every file up front keeps the whole suite stable in parallel, but slows down runs of a few files.
    warmup: hasFileFilters ? undefined : { clientFiles: ['src/**/*.{ts,tsx}'] },
  },
  resolve: {
    alias: {
      app: resolve(__dirname, './src/app'),
      components: resolve(__dirname, './src/components'),
      assets: resolve(__dirname, './src/assets'),
      use_cases: resolve(__dirname, './src/use_cases'),
      hooks: resolve(__dirname, './src/hooks'),
      services: resolve(__dirname, './src/services'),
      utils: resolve(__dirname, './src/utils'),
      views: resolve(__dirname, './src/views'),
      testUtils: resolve(__dirname, './src/testUtils'),
      crypto: 'crypto-browserify',
      stream: 'stream-browserify',
      path: 'path-browserify',
    },
  },
  optimizeDeps: {
    include: [
      '@internxt/sdk/dist/shared/types/userSettings',
      // Injected by the node polyfills plugin, so the scanner never sees them.
      'vite-plugin-node-polyfills/shims/buffer',
      'vite-plugin-node-polyfills/shims/global',
      'vite-plugin-node-polyfills/shims/process',
    ],
    // Scan every source file up front so a dependency found mid-run does not force a reload that breaks a test file.
    entries: ['src/**/*.{ts,tsx}', 'test/unit/**/*.test.{ts,tsx}'],
    exclude: ['openpgp'],
    esbuildOptions: {
      define: {
        global: 'globalThis',
      },
    },
  },
  test: {
    silent: 'passed-only',
    testTimeout: 30000,
    clearMocks: true,
    mockReset: true,
    restoreMocks: true,
    unstubGlobals: true,
    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'lcov'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{js,ts,jsx,tsx}'],
      exclude: [
        'src/app/drive/components/FileViewer/viewers/FileDocumentViewer/**',
        'src/**/*.test.{js,ts,jsx,tsx}',
        'test/unit/**/*.{js,ts,jsx,tsx}',
      ],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'browser',
          globals: true,
          setupFiles: resolve(__dirname, 'src/setupTests.ts'),
          include: ['src/**/*.test.{ts,tsx,js,jsx}', 'test/unit/**/*.test.{ts,tsx,js,jsx}'],
          exclude: ['node_modules', 'dist', 'src/**/*.node.test.ts'],
          browser: {
            provider: playwright(),
            enabled: true,
            headless: true,
            instances: [{ browser: 'chromium' }],
            screenshotFailures: false,
          },
          server: {
            deps: {
              inline: [/@internxt\/ui/, /@phosphor-icons\/react/, /@internxt\/sdk/, /react/],
            },
          },
          deps: {
            optimizer: {
              web: {
                include: ['@testing-library/react'],
                exclude: ['openpgp'],
              },
            },
          },
        },
      },
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.node.test.ts'],
        },
      },
    ],
  },
});
