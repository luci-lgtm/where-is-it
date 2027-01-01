import { defineConfig } from 'vitest/config';

export default defineConfig({
  cacheDir: '/tmp/vitest',
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
