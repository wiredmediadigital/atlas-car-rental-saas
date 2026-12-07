# Marketing M1.4A-R1 GitHub CI Report

Date: 2026-12-07
Scope: workflow inspection and CI handover status; no remote CI execution.

## Evidence classification

- VERIFIED READ-ONLY: .github/workflows/verify.yml contents and local branch/ref state.
- LOCAL-ONLY: prior test, lint, typecheck, and build evidence.
- UNVERIFIED: any GitHub run result, hosted runner result, or final remote artifact.
- BLOCKED: remote CI handover because the M1 ref was not safely pushable.
- NOT AUTHORIZED: branch push, draft PR creation, manual dispatch, or CI rerun.

## Workflow inspected

Workflow name: Verify.
File: .github/workflows/verify.yml.
Triggers:

- pull_request branches: main.
- push branches: main.
- workflow_dispatch.

The job runs on ubuntu-latest with Node 22 and npm ci, then formatting, lint, typecheck, npx vitest run --maxWorkers=2, and npm run build. Permissions are contents:read. No deploy, database, Hostinger, or production operation appears in the workflow.

A stacked PR whose base is M0 would not match the automatic pull_request branches: main filter. Manual dispatch may be possible, but it was not attempted because the M1 branch is not remote and the remote-write safety gate is blocked.

## CI result

No GitHub Actions run exists for M1.4A-R1 in the available evidence.

- Run ID: none.
- Run URL: none.
- Tested remote SHA: none.
- Runner result: none.
- Executed complete test inventory: none.
- Passing/failed/skipped CI counts: none.
- CI artifact: none.

It is therefore incorrect to claim complete CI acceptance or a CI-validated release artifact.

## Local evidence carried forward

- Historical M1.2A default run: 170 completed files, 3,277 passing tests, 0 assertion failures, and 15 worker-start infrastructure errors.
- M1.4A final scoped local regression: 20 files and 258 tests passed with one thread worker.
- Supplemental focused regression: 3 files and 106 tests passed; it overlaps the scoped run and is not additive.
- Focused ESLint passed.
- Local production build passed.

All of these are LOCAL-ONLY and do not substitute for independent GitHub CI.

## Verdict

BLOCKED / NOT RUN. Do not dispatch, push, or alter the workflow until deployment-safety evidence and authorization exist.

