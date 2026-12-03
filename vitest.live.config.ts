import { defineConfig } from 'vitest/config';

/**
 * Checks against the real Caltrans and NWS feeds. Run with `npm run test:live`.
 * Kept out of `npm test` so a feed outage never blocks a merge; a scheduled
 * workflow runs it nightly instead.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests-live/**/*.live.test.ts'],
    testTimeout: 30_000,
    retry: 2,
  },
});
