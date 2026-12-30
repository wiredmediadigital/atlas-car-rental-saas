import { defineConfig } from 'vitest/config'

/**
 * The concurrency suite is deliberately NOT part of `npm run test`.
 *
 * It needs Docker, stands up a real PostgreSQL and replays every migration in
 * `supabase/migrations/` into it — 263 at the time of writing, and the figure
 * is derived from the directory rather than fixed here — which takes some
 * minutes before the first assertion runs.
 * Putting that in the canonical chain would make every run slow and would make
 * the chain fail on a machine without Docker — neither of which is the same
 * thing as a test failure.
 *
 * It runs as `npm run test:concurrency`, and its results are recorded as
 * evidence in their own right. `scripts/check-test-files-ran.mjs` globs only
 * src, supabase/tests and supabase/functions/tests, so nothing here disturbs
 * the every-file-ran gate or the recorded baseline.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['concurrency/**/*.concurrency.test.ts'],
    // One container, shared. Parallel files would each want their own.
    fileParallelism: false,
    maxWorkers: 1,
    // Container start plus a full migration replay, with room to spare.
    hookTimeout: 600_000,
    testTimeout: 120_000,
    reporters: ['default'],
  },
})
