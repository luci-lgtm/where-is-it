import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  outputDir: '/tmp/playwright',
  workers: 1, // the files share one server and its data
  use: { ...devices['Pixel 7'], baseURL: 'http://localhost:5173' },
  webServer: [
    { command: 'node ../server/tests/e2e-server.ts', url: 'http://localhost:3000/api/health' },
    {
      command: 'npx vite --port 5173 --strictPort',
      url: 'http://localhost:5173',
      env: { VITE_API_URL: 'http://localhost:3000' },
    },
  ],
});
