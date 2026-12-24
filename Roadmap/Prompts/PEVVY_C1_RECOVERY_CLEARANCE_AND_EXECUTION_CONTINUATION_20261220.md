# PEVVY — C1 Recovery Clearance and Final Execution Continuation

Owner recovery confirmation and release continuation directive, received 2026-12-21.

## Recovery clearance

The owner personally acts as designated recovery operator. Seven completed physical backups were observed in Supabase Dashboard; latest 2026-12-20 07:29:15 UTC. In-place restore is available but destructive to subsequent changes. Restore to New Project is available under the current subscription and its setup screen is accessible. One prior restoration is listed, outcome not independently established. The owner supplied estimated incremental cost of $9.68/month compute and $0 disk, no subscription upgrade indicated. New project compute matches the existing project; disk is 1.5x. Restore can proceed with Spend Cap enabled, with an expected disk warning.

No restore, project creation, spending, subscription upgrade or Spend Cap change is authorized. The owner selects the backup and initiates a separately named staging recovery project only if recovery is needed and expenditure is separately authorized. A separate-project database restore does not restore Storage objects/settings, Edge Functions, Auth configuration/API keys, extensions/settings or read replicas. This recovery option is not an exercised procedure or complete application-environment backup. Any recovery target stays isolated until its security configuration and function authorization are verified. Never restore the vulnerable pre-C1 invoice-number function automatically. Production is excluded.

## Authorized C1 candidate

- Staging project: `yeklucfthspvejlkffln`
- Release worktree: `E:\pevvy-followon`
- Branch: `integration/invoice-hardening`
- Expected staging baseline: `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`
- Certified candidate: `2c4def5666582f2edd61794f0aa58e9091ddb796`
- Migration: `20261231100000_invoice_number_authorization.sql`
- Migration SHA-256: `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`
- Certification run `50575306232`: 11/11 gates, 303 test files, 6,219 tests, 216 candidate migrations; three changed paths; no frontend or Edge Function changes.

Do not modify the candidate or repeat full certification absent a material discrepancy. The migration path checksum and file checksum are distinct and reconciled in the release report.

## Execution boundaries

Keep Data API enabled until the fresh pre-isolation controls pass. Then request owner disablement and saved confirmation; independently verify. Perform a new runtime drain longer than 400 seconds with interval database activity/transaction checks. Do not reuse the historical 431-second drain. Edge Function invocation logs are unavailable and runtime inactivity cannot be independently claimed.

Apply only the one authorized migration after verifying project identity, 215 applied/one pending, exact candidate and checksum, backup suitability, no competing release, current external writer/Stripe conditions, database activity, function/grant state, public-only schema exposure and Auth restrictions. Verify authorization predicates and no unrelated changes. Only then non-force fast-forward `origin/staging` to the exact candidate and verify Hostinger and served assets. Restore Data API to enabled with only `public` exposed; keep `app` and `graphql_public` unexposed and signup/anonymous sign-in disabled. No Edge Function deployment.

## Fresh preflight observation (2026-12-21 03:32–03:39 UTC)

Project-scoped live checks observed Data API enabled with `public` only exposed; public request reached expected anonymous 42501 denial, while `app` and `graphql_public` received PGRST106. Auth settings report signup disabled and anonymous sign-in disabled. Linked migrations: 215 applied through `20261230100000`, exactly one pending C1 migration, no remote-only/divergent entries. Exact source and migration hashes match. Current backup CLI inventory still reports seven completed physical backups, latest `2026-12-20T07:29:15.370Z`, PITR disabled. Read-only DB activity snapshot: zero other active sessions and zero idle transactions. `pg_cron` and `pg_net` absent; repository production scheduler is cron `17 3 * * *`, while the staging workflow is `workflow_dispatch` only. GitHub staging workflow query showed no in-progress run. Current authenticated Stripe delivery/retry state and external direct/service-role writer state are not accessible independently from this environment. No API isolation, migration, push or deployment has occurred.

## Remaining owner-operated pre-isolation check

Before Data API isolation, provide one current confirmation covering:

1. Stripe remains test mode; its delivery surface shows no pending/retrying deliveries; no payment test is active.
2. No external Hostinger cron or other scheduler writes staging, and no direct PostgreSQL/service-role Storage writer is active.
3. Current Hostinger project still targets this repository's `staging` branch, automatic deployment remains enabled, and staging recovery controls are available.

These are fresh operational facts, not previously settled commercial decisions. The owner’s recovery confirmation above is accepted; do not ask for it again absent discrepancy.

## Stop and recovery rules

Stop before migration on any mismatch, competing writer, missing owner confirmation, unsuitable recovery state, failed isolation, or inability to verify exact inventory. If blocked after Data API disablement, promptly provide a safe owner restoration instruction; do not leave staging disabled. If migration succeeds but frontend compatibility is not verified, maintain isolation. Frontend rollback is not database rollback. No destructive rollback, history repair, unauthorized recovery, production access, expenditure or C2 activation.
