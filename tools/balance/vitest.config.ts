import { defineConfig } from 'vitest/config';

/** The balance sweep: `npx vitest run --config tools/balance/vitest.config.ts` (slow; not part of the tests). */
export default defineConfig({
  test: { include: ['tools/balance/*.sweep.ts'], testTimeout: 3_600_000, pool: 'forks' },
});
