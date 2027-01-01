import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  outputDir: '/tmp/playwright',
  workers: 1, // the files share one server and its data
  use: { ...devices['Pixel 7'], baseURL: 'http://localhost:5173' },
  webServer: [
    {
      command: 'node ../server/tests/e2e-server.ts',
      url: 'http://localhost:3000/api/health',
      env: { DB_PATH: '/tmp/e2e.db' }, // invented, and emptied at each start
    },
    {
      command: 'npx vite --port 5173 --strictPort',
      url: 'http://localhost:5173',
      env: { VITE_API_URL: 'http://localhost:3000' },
    },
    {
      command: 'node ../server/tests/e2e-layout.ts && npm run layout',
      url: 'http://localhost:5174',
      env: { HOUSE_PLANS: '/tmp/e2e-plans', DB_PATH: '/tmp/e2e.db' }, // invented, never the real ones
    },
  ],
});
