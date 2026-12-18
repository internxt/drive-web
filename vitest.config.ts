import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import svgr from 'vite-plugin-svgr';
import { defineConfig } from 'vitest/config';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react(), nodePolyfills(), svgr()],
  server: {
    warmup: {
      clientFiles: ['src/**/*.{ts,tsx}'],
    },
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
    include: ['@internxt/sdk/dist/shared/types/userSettings'],
    exclude: ['openpgp'],
    esbuildOptions: {
      define: {
        global: 'globalThis',
      },
    },
  },
  test: {
    clearMocks: true,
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
          testTimeout: 30000,
          retry: 3,
          globals: true,
          setupFiles: resolve(__dirname, 'src/setupTests.ts'),
          include: ['src/**/*.test.{ts,tsx,js,jsx}', 'test/unit/**/*.test.{ts,tsx,js,jsx}'],
          exclude: ['node_modules', 'dist', 'src/**/*.node.test.ts'],
          browser: {
            provider: playwright(),
            enabled: true,
            headless: true,
            fileParallelism: false,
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
