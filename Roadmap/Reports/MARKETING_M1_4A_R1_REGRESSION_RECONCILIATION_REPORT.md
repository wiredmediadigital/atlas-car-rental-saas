# Marketing M1.4A-R1 Regression Reconciliation Report

Date: 2026-12-07
Scope: reconcile prior local evidence without rerunning resource-intensive tests.

## Evidence classification

- VERIFIED READ-ONLY: source/documentation revision relationship and existing report contents.
- LOCAL-ONLY: all test, lint, typecheck, and build results listed below.
- PARTIAL: scoped local coverage and historical recovery.
- BLOCKED: complete independent regression acceptance.
- UNVERIFIED: final remote CI coverage.
- NOT AUTHORIZED: new remote execution, deployment, or hosted validation.

## Reconciled evidence

| Evidence | Result | Classification |
|---|---|---|
| Historical M1.2A default run | 170 completed test files; 3,277 passing tests; 0 assertion failures; 15 worker-start infrastructure errors | LOCAL-ONLY; PARTIAL |
| Provider RED test | Homepage heading absent and Restoring your session present before the narrow guard correction | LOCAL-ONLY |
| Provider GREEN test | One file / one test passed with session restoration held open | LOCAL-ONLY |
| Final scoped regression | 20 files / 258 tests / 0 failures with one thread worker | LOCAL-ONLY |
| Supplemental focused regression | 3 files / 106 tests / 0 failures; overlaps the scoped run | LOCAL-ONLY; not additive |
| Focused ESLint | Passed for changed source/test files | LOCAL-ONLY |
| Production build | Passed before documentation-only handover HEAD 0d64429 | LOCAL-ONLY |
| GitHub Verify | No remote run | BLOCKED / NOT RUN |

No test was removed, weakened, or counted twice in the carried-forward evidence. The 15 worker-start errors remain an infrastructure limitation in the historical default run; the scoped single-thread result does not convert the repository-wide gate to PASS.

## Revision reconciliation

The locally validated application/source correction is commit 1990e50. Documentation commits c0f6cf1, c43691b, f0a8b748, and 0d64429 follow that source revision. The current documentation-only HEAD does not change application code or invalidate the earlier local artifact; it also has not been independently CI-validated.

## Verdict

PARTIAL — complete regression acceptance is not established. A clean complete remote or equivalently reconciled repository-wide run remains required.

