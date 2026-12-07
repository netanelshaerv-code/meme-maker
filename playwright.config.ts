import { defineConfig } from '@playwright/test';

const device = {
  channel: 'msedge',
  viewport: { width: 390, height: 844 },
  hasTouch: true,
} as const;

export default defineConfig({
  testDir: 'e2e',
  use: { ...device, baseURL: 'http://localhost:5199' },
  webServer: [
    { command: 'npm run dev', url: 'http://localhost:5199', reuseExistingServer: true },
    { command: 'npm run build && npm run preview', url: 'http://localhost:5200', reuseExistingServer: false, timeout: 120_000 },
  ],
  projects: [
    { name: 'default', testIgnore: /pwa\.spec\.ts/ },
    {
      name: 'pwa',
      testMatch: /pwa\.spec\.ts/,
      use: { ...device, baseURL: 'http://localhost:5200' },
    },
  ],
});
