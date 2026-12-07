# Marketing M1.2A Regression Remediation Report

Date: 2026-12-06

## Result

Status: **PARTIAL — infrastructure recovery demonstrated; clean default full regression not established**.

The twelve previously affected suites were executed individually with a deterministic single-fork command:

`node node_modules/vitest/vitest.mjs run --reporter=default --pool=forks --maxWorkers=1 --no-file-parallelism <suite>`

Eleven suites passed and one suite, `help-search.test.tsx`, failed before executing tests because the fork worker timed out. The same suite was then run with a single thread worker and passed all 15 tests:

`node node_modules/vitest/vitest.mjs run --reporter=default --pool=threads --maxWorkers=1 --no-file-parallelism src/features/help/help-search.test.tsx`

Summary: 12/12 affected suites executed; 11 pass and 1 infrastructure failure in forks; 246 assertions passed in the eleven passing suites; 0 assertion failures; the differential thread run passed 15/15.

## Interpretation

The failure is a worker-start/resource condition, not an application assertion failure. During validation, CPU average was approximately 91%, free physical memory approximately 6.2 GB of 32.7 GB, and many Node processes were present. No process was terminated and no source remediation was made because the differential worker mode recovered the failed suite.

## Full regression gate

The repository `npm run verify` command completed its format, lint, and typecheck stages, then completed 170 test files with 3,277 passing tests and zero assertion failures. Vitest reported 15 worker-start infrastructure errors under the default parallel fork pool, so the command did not establish a clean full regression gate. The separate `npm run build` command then completed successfully.

The four assertion failures from the earlier baseline rerun were stale test contracts, not application regressions: the sitemap test now recognizes the intentional root URL and three placeholder hosts, and the setup-check test now recognizes the intentional `/help` rewrite to the noindex `spa.html` shell. The focused reconciliation passed 3 files and 78 tests.

No production code was changed for the worker condition. A repeatable low-parallelism test command is available for staging validation if separately authorized.
