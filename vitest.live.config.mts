// Config for live network tests (excluded from default run).
// Use with: npm run test:live
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: '.',
  test: {
    root: '.',
    include: ['tests/live/**/*.test.ts'],
    environment: 'node',
  },
});
