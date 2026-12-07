# Marketing M1.2A Test Coverage Reconciliation

Date: 2026-12-06

## Inventory

- Historical M1.2 baseline: 171 test files and 3,601 passing tests, with 12 worker-start errors.
- M1.2A affected-suite recovery: 12 suites executed; 11 fork-mode passes and one fork worker timeout; the failed suite passed 15/15 with a single thread worker.
- Affected-suite passing assertions in the 11 fork-mode passes: 246.
- Affected-suite differential passing assertions: 15.
- Assertion failures observed in the affected-suite recovery: 0.
- Skipped tests observed in the affected-suite recovery: 0.
- Current default `npm run verify`: 170 completed test files, 3,277 passing tests, 0 assertion failures, and 15 Vitest worker-start infrastructure errors. The test command exited non-cleanly because of those infrastructure errors.
- Focused stale-contract reconciliation: 3 files and 78 tests passed after aligning expectations with the intentional root sitemap URL and `spa.html` help rewrite.

## Reconciliation verdict

**PARTIAL.** Coverage is materially exercised and the known worker issue has a deterministic recovery path, but the default full regression count cannot be marked complete while the parallel worker pool still reports infrastructure errors.

The recovery did not alter test selection, production behavior, authentication, billing, database, RLS, or deployment configuration.
