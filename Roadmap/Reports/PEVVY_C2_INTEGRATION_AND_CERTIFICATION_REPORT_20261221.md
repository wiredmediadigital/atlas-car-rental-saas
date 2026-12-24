# PEVVY C2 Account Closure Integration and Certification

**Execution date:** 2026-12-21

**Disposition:** **INTEGRATED AND CERTIFIED LOCALLY / IN GITHUB — STAGING DEPLOYMENT AND ACCOUNT-CLOSURE ACTIVATION NOT AUTHORIZED**

## Candidate identity and ancestry

- Repository: `wiredmediadigital/atlas-car-rental-saas`
- Candidate worktree / branch: `E:\pevvy-c2-integration` / `integration/c2-account-closure`
- Exact candidate: `00a03c81ac2565f8363d1beee1282e151c090bde`
- Candidate base: deployed C1 source `2c4def5666582f2edd61794f0aa58e9091ddb796`
- Account-closure lineage reviewed: `08d0adfb640bc9cd5dea7065b833c6461c695f81`
- Master integration snapshot reconciled: local `integration/master-roadmap` at `213008b88c8447845655f89550d2a56c3f2c7d5f` (pre-existing dirty docs) and `origin/integration/master-roadmap` at `bec81a356642aa16529443cc6834f0a0a4a9e1d2`; the C1 and master lineages share merge base `5e4d1d36e62e7a415ea7521abc3c6caf58141635`.
- Integration commits: `1912c39` (environment notice contract and tests), `b7d4a87` (manual staging workflow), and `00a03c8` (fail-closed environment/project validation and staging URL pin).
- Candidate is a narrow C1-based cherry-pick of the two applicable account-closure commits followed by the scoped fail-closed correction. It does not merge the older master branch over C1.
- The primary master worktree remains separate and dirty as found. No existing changes there were reset, stashed, or overwritten.

## Implemented C2 scope

The account-closure notice handler now validates an explicit `CLOSURE_NOTICE_ENVIRONMENT` and verifies that it matches the function's exact Supabase project before it reads pending notices or sends email. Missing, blank, unknown, malformed, or cross-project configuration is refused with a generic response and category-only log. Request data cannot choose the environment. Staging and production project identities are mapped explicitly.

The staging GitHub workflow remains `workflow_dispatch` only. It rejects a non-staging project URL and pins the Functions URL to `https://yeklucfthspvejlkffln.supabase.co/functions/v1`. Its destructive purge input remains false by default; no workflow was run. The production workflow was not changed.

Changed candidate files:

1. `.github/workflows/account-closure-staging.yml`
2. `scripts/test-baseline.json`
3. `supabase/functions/_shared/closure-notice.ts`
4. `supabase/functions/account-closure-notice/index.ts`
5. `supabase/tests/closure-notice-environment.test.ts`

No migration, generated database type, frontend, production workflow, deployed Edge Function, secret, schedule, or purge operation was changed or activated. Migration inventory remains 216; C2 adds zero migrations.

## Inventory reconciliation

C1's recorded inventory was 303 test files / 6,219 tests / 216 migrations. The C2 lineage adds the existing closure environment isolation test file with 11 tests. The final candidate baseline is 304 files / 6,230 tests / 216 migration files. GitHub Verify reconciled all 304 files and 6,230 tests, with no skipped or missing test file. The 216-migration inventory has ordered-name SHA-256 `9d7e924c2bb0deaee12bfc54cfe78a4cef15f49e2a06348b2663c150625f6d20`.

## Certification evidence

The exact candidate ran GitHub Verify run [50827545982](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/50827545982), conclusion **success**. All required workflow jobs passed:

- Static analysis: formatting, whitespace, ESLint, and TypeScript passed.
- Canonical suite: six shards; 304/304 files and 6,230/6,230 tests reconciled.
- Native PostgreSQL: full replay of 216 migrations; 8 concurrency files and 69 tests passed.
- Guarded staging build: passed, 222 files, artifact SHA-256 `f281a748b0c0a9b00e61fbb8ae9723493d8985382d1c11d3fee136184a79faf3`.
- Final certification gate: passed.

Additional local evidence on the same source content: the closure environment suite passed 11/11; TypeScript passed; ESLint had 0 errors and 17 warnings (the warnings are existing React refresh/compiler notices outside the changed files); changed-file Prettier and `git diff --check` passed. A local guarded build passed with 222 files and SHA-256 `4266363cec4c9df997ba701502ff9bbf1317c18a5ff21cacfa1db73036dd51a3`. Its checksum differs from the Ubuntu CI artifact; cross-platform byte equivalence was not established. The CI artifact is the recorded certification artifact.

Two local full-suite attempts were not certification evidence: one hit a Windows temp-volume `ENOSPC`, and a subsequent single-process run hit PGlite/worker memory errors. The repository's six-shard GitHub Verify run on the exact final candidate completed the full inventory and is the passing canonical evidence; the memory-heavy terms test also passed 28/28 in an isolated local run.

## Security and lifecycle review

Two independent specialist reviews examined the integrated behavior. They found the notice handler's configuration boundary fail-closed, generic in logs/responses, the staging endpoint URL pinned, and the staging workflow manual-only; the production workflow remained untouched. A stale explanatory comment was corrected before the final candidate. Review scope was source/workflow inspection and tests, not live function deployment or invocation.

Safeguard status:

- Environment and exact project match: **implemented and covered by tests**.
- Manual-only staging workflow and exact staging Functions URL: **implemented and covered by tests**.
- Production-target refusal: **existing guard preserved; no production workflow invoked**.
- Purge: **not enabled or run**; staging workflow input remains default false and requires a deliberate manual choice.
- Staging schedules: **no C2 activation**; this candidate does not enable a schedule.
- `app` schema exposure, RLS, tenant authorization, billing and audit boundaries: **no database or exposure changes**; all 216 migrations replayed in CI.
- Credentials: **no live secret configuration or credential changes**; no service-role key was added to source or frontend.
- Account closure, function deployment, purge and schedule activation: **not performed**.

## Current staging and owner acceptance

The C2 branch is a separate integration candidate. It was pushed only to `origin/integration/c2-account-closure` to run Verify. No staging branch, staging database, deployed function, closure schedule, or financial record was changed. C1 remains deployed at its previously verified source and its authenticated owner UAT remains outstanding. No C2 owner acceptance is claimed.

The high-severity Stripe billing-webhook failures remain a separate remediation package. Historical HTTP 500s, retry state, exact failing RPC, and Stripe-to-Pevvy projection consistency are unresolved. No historical event was replayed and no billing mutation occurred.

## Remaining deployment prerequisites

1. Separate owner authorization for C2 staging deployment and any activation. This directive does not grant it.
2. Before a future notice-function deployment, set and verify the staging-only `CLOSURE_NOTICE_ENVIRONMENT=staging` configuration through the approved release process; this release did not configure live secrets.
3. Reconfirm recovery, isolation, writer, deployment, and restoration gates for that future release window. The C1 release evidence does not automatically authorize a C2 release.
4. C1 authenticated owner UAT and actual database-backed PDF review remain pending.
5. Billing-webhook remediation requires its own bounded root-cause evidence and separate implementation/deployment authorization.

No separate Deno runtime check was available in this Windows environment. The changed entrypoint was source-reviewed; the environment validator and workflow guards ran in focused/canonical tests, and exact-candidate GitHub Verify static/type checks passed. This is not evidence of a deployed runtime invocation.

## Next authorized work

C1 owner UAT may proceed independently on the deployed C1 staging source using [the focused guide](PEVVY_C1_OWNER_UAT_GUIDE_20261221.md). Do not deploy C2 over that environment during the UAT. The next technical package after this certification is a separately authorized C2 deployment decision; no other feature package, billing fix, account-closure operation, or Marketing/Broker work is activated here.
