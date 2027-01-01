import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  outputDir: '/tmp/playwright',
  use: { ...devices['Pixel 7'], baseURL: 'http://localhost:5173' },
});
