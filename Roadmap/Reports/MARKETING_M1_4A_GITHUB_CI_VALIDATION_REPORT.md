# Marketing M1.4A GitHub CI Validation Report

Date: 2026-12-07

## Result

**BLOCKED — NO REMOTE CI RUN.**

The feature branch was not pushed because deployment-risk preflight could not establish that Hostinger excludes the feature branch and stacked draft PR from external builds. Therefore there is no GitHub Actions run ID, URL, runner result, or independent CI regression result.

## Workflow reviewed

`.github/workflows/verify.yml` is active and runs formatting, lint, typecheck, `npx vitest run --maxWorkers=2`, and build. Its automatic triggers are pull requests targeting `main`, pushes to `main`, and manual dispatch. It contains no deployment step. The stacked PR base required by the unmerged M0 PR would not automatically trigger this workflow.

## Local evidence carried forward

- Historical M1.2A default run: 170 completed test files, 3,277 passing tests, 0 assertion failures, 15 worker-start infrastructure errors.
- M1.4A final scoped regression: 20 files and 258 tests passed with a single thread worker after the local corrections.
- Supplemental focused regression: 3 files and 106 tests passed; this overlaps the final scoped run and is not added to its totals.
- Focused ESLint for the correction: passed.
- Fresh local production build: passed.

These local results do not substitute for independent GitHub CI.

## Required next action

After Hostinger branch/PR-preview behavior is explicitly verified and separately authorized, push the exact feature ref, create the stacked draft PR targeting M0, manually dispatch `Verify` on the feature ref if required, and record the run ID, URL, commit SHA, full inventory, and artifact output.

