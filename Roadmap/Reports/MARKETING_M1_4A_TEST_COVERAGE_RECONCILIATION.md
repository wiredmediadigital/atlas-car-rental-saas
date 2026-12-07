# Marketing M1.4A Test Coverage Reconciliation

Date: 2026-12-07

## Coverage state

| Evidence | Result |
|---|---|
| Historical M1.2A default run | 170 completed files / 3,277 passing tests / 0 assertion failures / 15 worker-start errors |
| M1.4A provider RED test | Failed as expected before the guard correction: homepage heading absent, `Restoring your session` present |
| M1.4A provider GREEN test | 1 file / 1 test passed with session restoration held open |
| Final scoped regression | 20 files / 257 tests passed / 0 failures using one thread worker |
| Focused ESLint | Passed for changed source/test files |
| Independent GitHub CI | Not run; feature push blocked |

No test was removed, skipped, weakened, or counted twice. The scoped run does not establish complete repository coverage.

## Verdict

**PARTIAL.** The verified provider defect has a regression test and local green evidence, but complete independent regression remains unavailable until the deployment-risk gate permits CI execution.

