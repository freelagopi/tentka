import { defineConfig, devices } from '@playwright/test';

const E2E_API_PORT = process.env.E2E_API_PORT || '5055';
const E2E_WEB_PORT = process.env.E2E_WEB_PORT || '5174';
const E2E_MONGO_URI =
  process.env.E2E_MONGO_URI || 'mongodb://127.0.0.1:27018/tentkart_e2e?replicaSet=rs0';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${E2E_WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium-desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'chromium-tablet',
      use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } },
    },
    {
      name: 'chromium-mobile',
      use: { ...devices['Pixel 7'], viewport: { width: 375, height: 812 } },
    },
  ],
  webServer: [
    {
      command: 'npm run dev --workspace=@tentkart/server',
      url: `http://127.0.0.1:${E2E_API_PORT}/api/v1/health/ready`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        PORT: E2E_API_PORT,
        CORS_ORIGIN: `http://127.0.0.1:${E2E_WEB_PORT},http://localhost:${E2E_WEB_PORT}`,
        MONGO_URI: E2E_MONGO_URI,
        ALLOW_STANDALONE_MONGO_FALLBACK: 'false',
      },
    },
    {
      command: `npm run dev --workspace=@tentkart/client -- --port ${E2E_WEB_PORT}`,
      url: `http://127.0.0.1:${E2E_WEB_PORT}/`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: {
        ...process.env,
        VITE_PORT: E2E_WEB_PORT,
        VITE_API_PROXY_TARGET: `http://127.0.0.1:${E2E_API_PORT}`,
      },
    },
  ],
});
