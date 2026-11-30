import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // server/: the Kiro server (SYS-12); live.test.ts skips itself unless KIRO_LIVE=1. scripts/: the test browser (D-307)
    include: ['src/**/*.test.{ts,tsx}', 'server/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
