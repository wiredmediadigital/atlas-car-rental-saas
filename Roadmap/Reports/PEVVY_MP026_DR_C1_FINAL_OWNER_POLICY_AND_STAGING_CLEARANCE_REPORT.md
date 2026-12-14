# MP026 DR-C1 Final Owner Policy and Staging Clearance

**Verdict: BLOCKED — SPECIFIC RELEASE-CRITICAL REQUIREMENTS REMAIN**

## Executive status

The owner approved the restricted staging policies for historical invoices with unavailable tax attribution and for signed or zero-net financial lines. Those decisions are accepted as bounded staging UAT qualifications. They do not waive the remaining staging impact, maintenance-window, restoration, hosted UAT, or owner acceptance gates.

This report records completed repository and migration preflight, the prepared owner-run SQL requested for staging impact counts, repository maintenance-control findings, and the exact dashboard evidence still needed. No staging SQL was run and no hosted records or controls were changed.

## Candidate and repository state

- Worktree: `E:\pevvy-master-integration`
- Branch: `integration/master-roadmap`
- Documentation HEAD: `15bed6175d020bb6ca2015dcae0674d584cf7ad6`
- Certified source candidate: `b464391448b91ac77fdb64ee7519801af2627109`
- Approved staging Git baseline: `22bffd9f0442e710d432e3f114d71da941415266`
- Git relationship: 24 commits ahead, 0 behind at preflight
- Worktree: clean at preflight
- Supabase project reference: `yeklucfthspvejlkffln`
- Marketing checkout: not modified. Separate Marketing worktree state has not been independently inspected for this directive.

The source candidate includes C1 implementation and follow-up review commits. Existing certification is retained for that source. No source changes were made in this clearance continuation.

## Approved policies

### Historical prior credits with unavailable tax attribution

Preserve issued invoices, credits, payment and settlement history. Do not create a tax split from totals, infer zero tax, or use current rates. Further credit or replacement is refused when attribution cannot be proven. The owner approved this temporary restriction for restricted staging UAT. Reconciliation requires original evidence and a separately authorized auditable process.

### Signed, discount, negative and zero-net lines

Exact full and residual corrections remain allowed when the original financial facts support them. Positive-line partial allocation remains supported under C1. A partial correction that requires unsupported negative, discount or zero-net allocation remains refused. No discount redistribution or arbitrary signed-line rule is introduced. This is a temporary staging UAT qualification.

## Staging impact assessment

The approved staging project was verified by local project reference and the linked read-only migration-list command. The aggregate financial classification query has been prepared for the owner to run in Supabase SQL Editor. It was not run by this agent. Therefore counts, amounts, overlapping cohorts, and confirmed affected populations are **PENDING OWNER RESULT**.

The accompanying query classifies only issued invoice snapshots and linked issued credit notes. It uses C1's explicit `tax_attribution` marker, issued credit totals, invoice snapshot lines, line amounts, tax-selection marker, and tax components. It separately aggregates payment activity for rentals with an unattributed remaining balance. Output excludes document, customer and rental identifiers.

Limitations to note when interpreting the results:

- Pre-migration hosted snapshots may not contain every C1 field.
- This is screening against historical facts and cannot prove every post-migration RPC outcome.
- Snapshot discount representation may not have a universal `is_discount` flag. Reconcile the SQL discount count with the actual local snapshot schema before treating it as exhaustive.
- Signed and zero-net cohorts can overlap with prior-credit cohorts.
- Payment-purpose totals do not establish customer-credit allocation balances or prove that no duplicate customer credit exists.
- The query uses the currently deployed schema. If a referenced column is absent, stop and return the SQL error and schema evidence. Do not improvise a hosted schema change.

**Required owner action:** Execute the attached read-only script in the approved staging SQL Editor and return only its four aggregate result sets and any SQL error. Do not include row-level exports.

## Migration preflight

The Supabase CLI linked to `yeklucfthspvejlkffln` returned the expected six local versions with blank remote versions. The earlier migration history shown by the same read-only command matched local and remote through the pre-C1 baseline. Git staging remained at `22bffd9f0442e710d432e3f114d71da941415266`.

Pending migrations, in order:

1. `20261211100000_mp026_dr_b1_international_tax_foundation.sql`
2. `20261211110000_mp026_dr_b2_charge_tax_integration.sql`
3. `20261211120000_mp026_dr_b3_tax_document_integration.sql`
4. `20261212130000_mp026_dr_b3_r1_financial_integrity.sql`
5. `20261212140000_mp026_tax_clearance.sql`
6. `20261212150000_mp026_dr_c1_credit_allocation.sql`

No migration was applied. Recheck history and checksums immediately before any separately authorized deployment.

## Maintenance-window repository investigation

Repository evidence shows per-operation financial authorization and billing gates, but no single global staging write-suspension switch was established.

- C1 credit RPC and legacy credit/void paths call `app.billing_may_write` and role checks in `supabase/migrations/20261212150000_mp026_dr_c1_credit_allocation.sql`.
- Booking-lead conversion checks staff role and `app.billing_may_write` in `supabase/migrations/20261211120000_mp026_dr_b3_tax_document_integration.sql`.
- Taxed rental creation and charge mutation have organization role and billing gates in `supabase/migrations/20261211110000_mp026_dr_b2_charge_tax_integration.sql`.
- Financial insert policies and selected payment/void RPC boundaries use `app.billing_may_write`, including `supabase/migrations/20261206100100_financial_void_write_boundary.sql`, `supabase/migrations/20261206100200_financial_write_boundary_closure.sql`, and B3-R1.
- The `public_booking_enabled` organization setting controls whether public booking is offered. It was not established as a complete write barrier for already submitted requests, lead conversion, or direct API calls.
- I did not find evidence of an environment-wide maintenance gate that rejects all financial and public booking writes, nor a stale-client version gate that invalidates old browser sessions.

This is a targeted repository search, not a complete proof that every write path has been enumerated. It does establish that existing billing checks are subscription/organization authorization checks, not a documented global deployment lock.

**Maintenance blocker:** Before migration, the operator must have a verified staging-wide control at the database/API enforcement boundary that blocks direct authenticated financial writes, public booking submission, lead conversion, and stale-client RPC writes. A UI maintenance page alone cannot enforce that boundary.

**Smallest proposed solution:** use a temporary, server-enforced staging write gate checked by every relevant public write RPC and RLS insert/update policy, with explicit narrow allowlisting only for the migration operator's required read checks. Add a client/build version check for stale clients as a secondary barrier. Enumerate and test all write entry points before implementation. This subsystem is not implemented or activated. Owner authorization is required before making this cross-cutting operational change.

## Backup and restoration readiness

No staging dashboard backup or recovery controls were inspected in this task. Backup existence, retention, PITR, restoration mechanism, operator permissions, named recovery operator, and prior restore testing are **UNVERIFIED**, not established as unavailable.

Owner dashboard evidence checklist:

1. Show the approved project reference and the database backup page.
2. Record latest backup timestamp/type and retention window.
3. State whether PITR is enabled, its recoverable time range, and point granularity.
4. Identify available restore actions and whether restore replaces this project or creates a separate project.
5. Provide evidence of any prior restore test with date, target, operator and validation result. A backup listing is not restore-test evidence.
6. Identify the role/permission needed to initiate and approve restoration and the named recovery operator.
7. Identify current frontend recovery commit/build and how it can be promoted without force.
8. State database migration recovery limitations, including whether recovery means point-in-time restore or forward repair and what happens to writes after the restore point.
9. Confirm whether a separate owner authorization is required for creating a backup or running a disposable restore exercise.

No backup was created and no restoration was attempted.

## Retained technical certification

For source candidate `b464391448b91ac77fdb64ee7519801af2627109`, the accepted DR-C1 report records:

- Canonical regression: 267 files, 5,526 tests passed; test-file integrity passed.
- PostgreSQL concurrency: 6 files, 28 tests passed.
- Disposable PostgreSQL migration replay: 196 migrations; exercised historical preservation and C1 flows passed.
- Credit-note PDF suite: 27 tests passed.
- TypeScript passed.
- ESLint passed with zero errors and 14 existing warnings.
- Formatting and Git whitespace checks passed.
- Guarded staging build passed: 211 files, artifact SHA-256 `ef52942fd2b53fc67bbca6c5d8eafa6fadf5bf23f0acd44bb8d4fa898fec2aaa`.
- Static independent review addressed identified P1 findings. It was not hosted runtime certification.

Supported positive-line allocation, successive credits, exact residual replacement, historic tax preservation, settlement separation, cancellation/no-show integration, and targeted UI/PDF cases remain covered by that evidence.

## Other clearance qualifications

| Area                                                       | Current disposition                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Historical unattributed tax                                | Approved restricted staging qualification. Staging cohort count awaits owner SQL result.                                                                                                                                                                                                                     |
| Signed, negative, discount and zero-net partial allocation | Approved restricted staging qualification. Population count awaits owner SQL result.                                                                                                                                                                                                                         |
| Archived default tax behavior                              | Previously recorded qualification. Retain as UAT check and inspect archived configuration behavior during staging.                                                                                                                                                                                           |
| Ordinary add-charge retry identity                         | Known limitation. Verify retry behavior in UAT; not waived by the two financial policy approvals.                                                                                                                                                                                                            |
| Duplicate reversal                                         | Actionable error mapping implemented and locally tested. Confirm displayed behavior in authenticated UAT.                                                                                                                                                                                                    |
| Public quotation and booking conversion                    | Existing local evidence retained. Hosted public and authenticated conversion checks remain required.                                                                                                                                                                                                         |
| Aggregate exports                                          | Broader hosted reconciliation against posted credits not established. Remains UAT requirement.                                                                                                                                                                                                               |
| Historical documents                                       | Local snapshot and PDF checks retained. Hosted legacy samples require privacy-safe owner inspection.                                                                                                                                                                                                         |
| Browser retry and recovery                                 | Local retry, recovered-issued-note and panel checks retained. Authenticated hosted network-loss test remains required.                                                                                                                                                                                       |
| Security                                                   | Prior targeted negative tests and static review retained. The trigger-depth actor-null exception is a bounded defense-in-depth concern; account deletion and direct mutation behavior have local regression coverage. Future privileged triggers must not be treated as proven safe solely by trigger depth. |
| Independent review                                         | Targeted static review of amended source; not independent runtime or hosted certification.                                                                                                                                                                                                                   |
| Staging migration, deployment and manual acceptance        | Not performed and still require subsequent authorization.                                                                                                                                                                                                                                                    |

## Deployment preparation inputs

This report does not authorize deployment. Before requesting the separate deployment authorization:

1. Owner returns the four SQL aggregate result sets and dashboard backup/recovery evidence.
2. Name the maintenance operator and recovery operator. Verify an effective staging-wide write gate, stale-client handling, and the recovery route before scheduling.
3. Agree a maintenance window. Suspend writes, verify the gate against authenticated RPC, public booking, conversion, payment, deposit, credit and direct API paths.
4. Capture an approved backup and verify its identity and timestamp. If restore capability is a release requirement, obtain separate authorization for a controlled restore test to a disposable target.
5. Reconfirm project, staging Git SHA, migration order and no drift. Apply migrations only after separate deployment authorization.
6. Verify database grants, RLS, function definitions, historical counts, invoice/credit totals, payment allocations, customer balances and deposits before frontend promotion.
7. Promote the approved frontend without force. Verify Hostinger deployment completion, served artifact/source provenance, cache refresh, approved project, title, and `noindex, nofollow, noarchive` before reopening writes.
8. Complete authenticated owner UAT below. Keep writes blocked on any mismatch. A frontend rollback does not reverse migration or financial postings.

## Owner UAT checklist

Use synthetic staging records only after deployment authorization. Capture screenshots or result identifiers without customer personal information.

1. Configure multiple agency taxes, including 9.975%, and confirm active/archived selection rules.
2. Create a rental with selectively taxed base charges. Add one taxable and one explicitly untaxed charge.
3. Apply taxable and untaxed cancellation fees, then a taxable and untaxed no-show fee. Verify the original reversal facts and new fee tax versions.
4. Convert a booking lead and verify the selected tax identities and resulting rental.
5. Review Rental Financials, a multi-tax agreement and invoice. Confirm line/component names, rates, registration and totals.
6. Issue a full-line credit, then partial credits on supported positive lines. Verify each tax component and exact final residual.
7. Replace an invoice after an allocated partial. Confirm a single live invoice, no duplicate offset, preserved payments and customer credit.
8. Change current tax configuration and verify old issued invoices/credits retain their original versions.
9. Verify historical unattributed credit refusal with an approved synthetic legacy case. Confirm clear reconciliation explanation and no posting.
10. Verify signed/zero-net partial refusal and exact whole/residual correction only where the original attribution supports it.
11. Verify payment settlement, payment allocation, deposit separation, exports, PDF and browser retry/recovery.
12. Verify unauthenticated, staff, manager and cross-tenant access expectations.

## Consolidated owner actions

1. Run the attached read-only SQL script in the approved staging Supabase SQL Editor and return only aggregate results for sections 01–04 plus errors.
2. Provide the Supabase dashboard backup/PITR/restore evidence listed above, including named recovery operator and prior restoration test evidence.
3. Identify who can configure and verify an effective staging write gate at the database/API boundary. Approve the narrowly scoped temporary gate investigation and implementation if no existing control is available.
4. After those results are reviewed, issue separate authorization for controlled staging deployment. That authorization must include the maintenance window, backup/recovery conditions and named operators.

## Mandatory stop

No hosted financial records were queried by this report author, no migration was applied, and no write gate, backup, restoration, deployment or push was performed. Marketing remains ON HOLD, Terminal 2 remains ON HOLD, WP8 remains GATED, production remains UNAUTHORIZED, DR-C2 remains scheduled compliance work, and DR-D remains deferred until the taxation release checkpoint.

**Await owner-provided staging aggregate results and dashboard recovery evidence.**
## Addendum — owner evidence and operational blocker resolution

### Owner financial assessment

The owner confirms the staging project contains synthetic demonstration data. The owner-run aggregate assessment returned 34 issued invoices and 23 issued credits. Of 34 invoices, 20 had credits and all 20 were fully credited or credit-exhausted. Their aggregate issued credit amount was 744080 minor units, with zero remaining creditable amount in that unattributed cohort. This does not establish zero outstanding payment balances.

The signed/line screen reported 12 negative-line invoices, zero zero-net lines, zero discount-flagged lines, 34 invoices with incomplete or nonreconciling line facts, and 12 potentially restricted invoices with remaining creditable balances. The screen is conservative: missing selection metadata and non-reconciling line sums were combined, so these results do not establish that all 12 are genuine signed-component allocation cases. The query did not provide currency-stratified balances or line-level evidence. Do not aggregate minor units across currencies.

The approved restriction governs partial line allocation when signed/discount/zero-net facts cannot be attributed. It does not block ordinary rental creation or charges, exact whole-document credits, or replacement when the remaining original facts are attributable. The 12 flagged invoices require currency-separated classification before UAT scope is confirmed. The count alone is a bounded functional restriction, not proof of a financial integrity defect. Financial integrity remains fail-closed because unsupported allocation is rejected.

Query 04 returned no rows for the historical unattributed-credit cohort with remaining creditable balance. It did not cover the signed-line cohort. The attached standalone query adds per-currency issued balances, prior credits, remaining creditable amount, negative-line counts, tax metadata gaps, genuine net/tax reconciliation failures and payment/deposit aggregates for the signed/partial restriction population.

### Prior restoration evidence search

Searched repository documentation and all locally available Git refs/log messages and paths for `pevvy-staging-restore-validation`, `20261123`, restore validation, backup restoration, disaster recovery and recovery certification. No supporting report describing successful restoration, database integrity validation or an exercised recovery procedure was recovered. The dashboard's removed-project entry is not evidence of success. Exact dashboard project record: `pevvy-staging-restore-validation`, 2026-11-23 02:03:49 UTC, status REMOVED. Related but non-equivalent repository references are `Roadmap/Handoff/WORKTREE_AND_BRANCH_INVENTORY.md` and `Roadmap/Reports/PEVVY_MAINTENANCE_REMEDIATION_RELEASE_CLOSURE.md`, which mention a separate branch; they do not certify the removed project restoration.

### Recovery recommendation

For synthetic staging, recommend scheduled daily physical backups, no paid PITR, and explicit owner acceptance that data written after the selected recovery point may be lost. Dashboard evidence shows seven daily backups for Dec 6–12, latest observed Dec 12 07:29:32 UTC, standard restore controls, beta restore-to-new-project, and storage objects excluded. Reconfirm a current recovery point before deployment. This remains a proposed policy until owner explicitly accepts the data-loss window and storage limitation.

Name a recovery operator who has project-level permission to inspect backups and initiate restore, plus a second authorized approver if Supabase requires it. Operator must verify project reference, selected recovery timestamp, target project, database integrity checks, application compatibility, and explicit disposition of Storage objects. Prefer restore to a separately named staging recovery project, validate there, then decide on cutover. Do not overwrite the active project without separate authorization. No restore test evidence was recovered, so previous restoration validation is UNVERIFIED.

### Temporary write protection

No existing single global maintenance switch was found. Existing `app.billing_may_write(organization_id)` is an agency billing/closure gate, not a staging-wide migration lock. `public_booking_enabled` and withdrawal of published vehicles can reduce new public submissions but do not revoke existing sessions, stop conversion or all direct API writes. Frontend maintenance messaging is insufficient.

Options considered:

1. Frontend maintenance page or ask staff to stop. Low effort, inadequate. Existing sessions and direct APIs remain writable.
2. Disable public booking settings/unpublish inventory plus subscription write restrictions. Partial only. Does not reliably block all writes, conversion, service-role jobs, or stale authenticated clients.
3. Temporarily revoke API role table/function privileges or disable the staging API at project/network boundary. Broad and potentially blocks migration/verification access. Requires Supabase owner-level control; verify service-role/background paths and restoration of exact grants. High operational risk.
4. Temporary database-level global write gate. Recommended if no existing platform-wide API freeze is available. Add a narrowly scoped maintenance flag checked by every mutating public RPC and relevant RLS policy, including anonymous booking, authenticated rental/financial writes, lead conversion and stale clients. Scheduled/service-role writers must be enumerated and gated too. Migration operator uses a separately controlled database connection and read-only verification; gate must not create an application bypass.

Minimum implementation scope if option 4 is selected: forward-only migration adding a single staging gate and helper, guard all public mutation RPCs and INSERT/UPDATE/DELETE RLS policies, enumerate Edge Functions and scheduled jobs with DB credentials, and a tested operator runbook. Tests must prove anonymous booking, authenticated old sessions, conversion, rental amendments, invoice/credit, payment/deposit, background jobs and direct API writes fail while gated; reads and operator migration path remain available; reversal restores prior behavior. This is not implemented or authorized.

Activation procedure: announce window, verify fresh backup, activate the gate through an approved operator path, test representative writes fail at database/API boundary using both stale authenticated session and anonymous request, inspect job queues and stop writers, then apply migrations and deploy under separate authorization. Verify schema/grants/financial aggregates and smoke tests before reopening. Reversal disables only the gate after compatibility checks. If migrations have applied, do not attempt schema rollback casually. A failed post-migration check keeps writes gated and requires forward repair or separately approved restore.

### Remaining blockers and owner decisions

- Return the new standalone SQL results, grouped by currency. Required to distinguish actual signed tax facts from missing legacy metadata among the 12.
- Name a recovery operator and approve the proposed synthetic-data loss window, backup-only recovery, beta restore-to-new-project limitation, and lack of recovered prior restore certification.
- Select/authorize a temporary global write-gate approach and name its operator. Application/database implementation requires separate owner authorization and targeted security, RLS, RPC, anonymous-path and stale-session tests.
- Provide a current backup timestamp before scheduling.
- Separate staging deployment authorization remains required after these gates. No migration, deployment, backup, restore or write control was performed here.

**Verdict: BLOCKED — signed-line cohort classification, effective write protection and explicit recovery risk acceptance remain outstanding.**

## Final financial assessment — owner results received 2026-12-13

### Signed-line population and impact

The owner-provided supplemental USD assessment found six issued invoices with negative lines and remaining creditable balances. These are the six actual negative-line records in the previously broader 12-record candidate population. The other six records in that earlier screen are not established as signed-line invoices by these results and require no signed-line conclusion absent further facts.

For the six records, the owner reports zero prior credits, 151000 minor units remaining and original gross, 18500 tax, 132500 derived net. There are no zero-net lines. All six lack tax-selection or line metadata, all six have negative lines without recorded tax components, and all six have positive lines missing tax selection. Net reconciliation failures are zero. Two tax-component reconciliation flags remain. Because negative-line components are absent, the flags cannot be called confirmed financial inconsistency from these aggregate facts. They may reflect missing legacy metadata, but the underlying snapshots must be reviewed through the approved read-only assessment before making that determination. No tax component may be invented.

The certified C1 planner allows whole-document or residual correction only where original attribution is established. For these six records, absent component facts mean a full gross credit/replacement cannot be represented as an exactly attributed tax correction under the supported contract. The approved policy allows full or residual corrections only where attribution is complete. Therefore the current C1 path does not establish those operations as available for this cohort. The explicit temporary restriction is partial allocation when signed lines cannot be attributed. A full correction that would also conceal unknown tax attribution remains blocked by financial integrity. This is a cohort-specific limitation, not a general block on rentals, charges, credits, or replacement for fully attributed documents. Do not label the two flags resolved.

The earlier 12-count was a broad candidate screen. The six actual negative-line invoices are a subset. The other six are not shown to have negative lines, but may remain in the broad incomplete-metadata cohort. Their correction eligibility depends on exact per-document facts. The owner aggregate results do not establish full attribution for them.

### Payment and deposit activity

Owner results for the six-invoice signed cohort are USD only: rental-charge inbound 10 rows / 216600 minor units (2 voided); rental-charge outbound 3 / 41600 (none voided); deposit inbound 2 / 40000 (none voided); deposit outbound 7 / 55000 (2 voided). Total 22 rows, 4 voided and 18 non-voided. These raw aggregates include voided rows. They are not settlement balances, debt, refund exposure or deposit balances. No complete settlement reconciliation is claimed.

### Recovery policy proposed, not approved

For synthetic staging, use scheduled physical backups without paid PITR, with explicit acceptance of loss of synthetic writes after the selected backup point. Reconfirm the latest backup immediately before the window. The owner-reported dashboard shows seven daily backups Dec 6–12, latest observed Dec 12 07:29:32 UTC, standard restore controls, beta restore-to-new-project and exclusion of Storage API objects. These are owner-provided snapshots, not a fresh dashboard check.

Prior restore validation evidence for project `pevvy-staging-restore-validation` (recorded Nov 23 2026 02:03:49 UTC, now REMOVED) could not be recovered from repository documents or locally available Git history. The dashboard record does not prove restoration success or integrity testing. No new restoration is recommended unless the named operator cannot verify the restore workflow and recovery target from current dashboard controls. Any exercise requires separate authorization.

Required operator: a named Supabase project owner/admin with permission to inspect backup history, initiate restore-to-new-project, inspect project settings and authorize cutover. Name a second approver if the account requires it. The operator must validate restored schema, migration history, sampled aggregate invariants, authentication/API health, and the Storage-object disposition. Production recovery requirements remain separate and cannot inherit these staging concessions.

### Minimum staging write isolation

No repository-wide switch or verified Hostinger/Supabase control that suspends every staging write was established. `app.billing_may_write` gates agency subscription/closure eligibility, not a deployment freeze. `public_booking_enabled`/unpublishing can reduce new public discovery but do not reliably stop already-open submissions, authenticated sessions, lead conversion, payment/deposit RPCs, service-role calls, or scheduled writers.

Recommended minimum is a temporary infrastructure-level staging isolation window if Supabase offers a project API pause/disable control that blocks both anon and authenticated Data API and RPC traffic while leaving the database migration connection available. Before relying on it, verify in project settings that the control blocks both roles and all edge/background paths, identify whether it blocks dashboard SQL/migrations, and test from a stale authenticated session and anonymous request. Procedure: stop scheduled writers; enable isolation; verify representative public booking, lead conversion, rental amendment, invoice/credit, payment and deposit writes all fail while reads and the operator migration path behave as expected; perform separately authorized migration/deploy; run verification; restore normal API access; repeat smoke tests. Reverse by restoring the recorded prior setting. If no such project-wide control exists, the minimum effective alternative is a forward-only database maintenance gate covering all mutating RPCs and RLS writes plus enumerated Edge Functions/jobs, with an operator-only migration connection. It needs targeted role, anonymous, stale-token, service-role/job and rollback/reopen certification. Neither option has been activated or certified. Owner must confirm actual Supabase control availability before choosing.

### Final verdict and owner decisions

**BLOCKED — specific release-critical requirements remain.** Owner must resolve the two component-tax flags through privacy-safe aggregate/classification output, confirm the other six broad-screen records, name recovery operator and explicitly accept backup-only synthetic data loss and Storage exclusion, and verify/authorize effective staging-wide write isolation. Separate deployment authorization remains mandatory. Source candidate remains `b464391448b91ac77fdb64ee7519801af2627109`; no application changes were made. Six migrations remain pending. No hosted mutation, migration, backup, restore, push or deployment occurred.

## Final staging clearance continuation — 2026-12-13

This continuation supersedes the earlier temporary-gate proposal where current Supabase infrastructure controls provide the described isolation. It does not supersede any source certification, owner approval boundary, or separate deployment authorization. Evidence was limited to the approved source checkout, committed reports and current public platform documentation. Supabase and Hostinger project dashboards were not accessed. No hosted SQL was run and no setting, backup, restore, migration, deployment, or application source was changed.

### Targeted financial classification

The owner-provided supplemental assessment classifies six USD invoices as having actual negative lines and remaining creditable balance (151000 minor units total; original tax 18500; no prior credits). Their positive lines lack tax-selection facts, negative lines lack recorded tax components, and the cohort has zero net-sum reconciliation failures. Two tax-component reconciliation flags remain unresolved. Because original component facts are incomplete, the aggregate result cannot distinguish an actual tax-component mismatch from absent historical component metadata. Neither flag is cleared or called a confirmed financial defect. The six completed owner-executed financial assessment queries and returned results remain preserved in the preceding report sections; no completed query was repeated.

The earlier 12-invoice result was a broader screen for signed or incomplete/non-reconciling line facts. The six other records are not established as negative-line invoices by available results. Their per-invoice currency, line facts, credit history, remaining amount, component reconciliation, and correction eligibility are not available in committed evidence. The standalone targeted query in `PEVVY_MP026_DR_C1_STAGING_FINANCIAL_IMPACT_READ_ONLY_SQL.md` returns privacy-tokenized classifications for the whole screened cohort without customer, rental, document-number, or raw UUID fields. It is prepared for owner execution only; no hosted evidence is claimed until the owner returns its result and SQL errors, if any.

Do not reconstruct tax components, infer zero tax, apply current rates to issued documents, alter historical invoices or credits, or post a correction to clear either flag. Where original immutable facts cannot establish tax attribution, further credit/replacement remains refused under the approved temporary policy.

### Exact historical credit and replacement restrictions

- Never issue more than the invoice's remaining creditable gross. An exhausted invoice has no further credit or replacement path.
- A prior issued credit whose `credit_tax_document.tax_attribution` is absent or not `line_allocated` is historically unattributed. Refuse further credit or replacement unless original evidence establishes an auditable tax attribution; the owner-approved restriction does not permit guessing or treating totals as a tax split.
- Partial line allocation requires positive original lines, unique original line IDs, recorded tax selection, original line net equal to invoice gross less tax, and valid immutable component facts whose tax totals reconcile to the invoice. Specify selected original line net amounts for partial multi-tax credits; do not prorate gross across multiple tax components.
- Negative, zero-net, discount, missing-line, or otherwise signed/incomplete snapshots do not qualify for partial line allocation when the required original facts are absent. Exact full-document or residual correction is available only when the original tax attribution is established from immutable source facts. This is a historical cohort restriction, not a block on ordinary rental creation, new charges, or fully attributed C1 corrections.
- Issued invoices and credits remain immutable. Any eligible replacement follows the certified credit/replacement transaction and its existing idempotency, payment-preservation, single-live-invoice, and no-duplicate-offset rules. This continuation does not authorize any financial posting.

### Synthetic staging recovery policy — proposed, not approved

Existing owner-provided dashboard evidence reports seven daily physical backups dated Dec 6–12, 2026, with the latest observed at 2026-12-12 07:29:32 UTC, standard restore controls, beta restore-to-new-project, and exclusion of Storage API objects. These are historical owner-reported observations, not a fresh dashboard verification. No paid PITR is included in the proposed policy. No successful prior restoration validation evidence was recovered; the removed-project record `pevvy-staging-restore-validation` does not establish a successful restore.

For synthetic staging only, use scheduled daily physical backups and accept that writes after the selected backup point may be lost. Before a deployment window, the named recovery operator must confirm the current backup timestamp, project reference, available restore target and permissions. Prefer restore-to-new-project, then validate migration history, schema, sampled financial invariants, Auth/API health, and explicitly decide how excluded Storage objects are restored or discarded. Do not overwrite active staging or run a restore exercise without separate authorization. Name a Supabase project owner/admin with backup-inspection and restore initiation rights, and a second approver where the account requires it. The owner must explicitly accept backup-only recovery, the synthetic-data loss window, Storage exclusion, and the lack of verified prior restore evidence. Production recovery needs its own backup/PITR, object-storage, operator, restore-test, RPO/RTO, and approval policy; none of these staging concessions apply to production.

### Minimum reversible staging write isolation

Repository inspection confirms the browser application uses Supabase client/Data API calls; public booking is an Edge Function that writes through the database RPC, and the locally present Edge Functions use Supabase clients for database operations. The source contains no direct Postgres client in those functions. Local migrations state that `pg_cron` and `pg_net` are deliberately not installed. However, the live Edge Function inventory, externally configured schedulers, direct database credentials, and current Supabase/Hostinger settings were not inspected, so hosted drift must be ruled out before relying on this control.

Supabase documents a reversible project-level **Enable Data API** setting. With the Data API disabled, generated REST endpoints stop responding regardless of grants or RLS; the frontend normally uses that Data API, and Postgres direct connections remain a distinct connection mode used for migrations. Therefore, after read-only inventory confirms no direct-database writer remains active, temporarily disabling the Data API is the smallest documented infrastructure control for anonymous/authenticated writes, stale browser sessions, database RPCs, public booking's database write, and service-role calls that use Supabase client/PostgREST. Edge Function endpoints and Auth are separate services: their database requests must be tested to fail closed, and any external/scheduled invocation must be paused or shown to have no mutating side effect during the window. Supabase Cron jobs, if any exist despite repository evidence, must be deactivated temporarily; a direct Postgres writer is not blocked by the Data API. See [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api#disable-the-data-api), [Postgres connection modes and migrations](https://supabase.com/docs/guides/database/connecting-to-postgres), [Edge Function authentication](https://supabase.com/docs/guides/functions/auth-headers), and [Supabase Cron job controls](https://supabase.com/docs/guides/cron/quickstart).

Hostinger's documented [Auto-deployment control](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/) only stops new Git-triggered deployments; it does not take a Node.js site offline. The repo evidence describes a static Vite frontend, so this is a deployment guard and not the write barrier. Keep the existing staging artifact in place; do not deploy a maintenance page as part of this procedure. Record the Hostinger branch, current auto-deployment state, artifact/commit, and rollback target. Turn off auto-deployment before any later authorized publication/deployment window and restore its prior state only after controlled verification.

Proposed operator sequence, subject to separate authorization:

1. Read-only verify the approved Supabase project, current Data API state, Edge Function inventory, `pg_cron`/`pg_net` extensions and jobs, external schedulers/webhooks, direct database writers, and existing client/runtime paths. Record every state to be restored. If a direct writer or scheduler cannot be enumerated, stop; Data API disable alone is insufficient.
2. Name the maintenance operator and window. Confirm the current backup and restore route under the separately approved recovery policy. Pause external scheduled invocations and any mutating direct-database job through their existing reversible controls; retain the prior values.
3. Disable **Enable Data API** for the approved staging project. Do not revoke grants, rotate keys, change RLS, or add an application maintenance subsystem.
4. Verify using a stale authenticated session and an anonymous client that Data API table writes and RPCs fail; verify the public-booking submission fails without persisting a lead; verify relevant Edge Functions/service-role paths fail closed at their database boundary; confirm no scheduled/direct writer changes state. Verify the migration operator still has read-only SQL access over its direct database connection. If any check fails, stop before migration and keep the system in its known state while escalating to the owner.
5. Apply migrations and deploy only after separate controlled staging deployment authorization. Keep external writers paused and Data API disabled through schema, grant, aggregate, source/artifact, and read-only verification.
6. Under the same named operator, re-enable the Data API only after checks pass; run approved synthetic authenticated and anonymous read/write smoke tests, including booking, conversion, rental, invoice/credit, payment and deposit paths. Resume scheduled writers and restore Hostinger auto-deployment only after their prior settings and behavior are verified. Record results and immediately re-isolate on a mismatch.

This is a proposed runbook, not an activation. If the dashboard does not expose the Data API control for this project, if a direct writer cannot be paused, or if any Edge Function side effect bypasses the Data API, stop and return for owner selection of a narrowly scoped alternative. A database maintenance subsystem is not justified on current evidence; use one only if these existing infrastructure controls prove insufficient.

### Remaining owner decisions and deployment gates

1. Execute the single targeted query in the approved staging SQL Editor and return only its privacy-tokenized rows and any SQL error. Classify the two tax flags and the other six broad-screen records from original immutable facts; do not change records.
2. Name the staging recovery operator and any second approver. Explicitly accept the proposed backup-only synthetic loss window, Storage exclusion, and unverified prior restore history; confirm a current backup before scheduling.
3. Name the maintenance operator and authorize a read-only check of current API, Edge Function, scheduler, direct-writer, and Hostinger deployment-control state. Separately authorize any temporary Data API/scheduler toggle required for the later deployment window.
4. Reconfirm the approved baseline `22bffd9f0442e710d432e3f114d71da941415266`, project `yeklucfthspvejlkffln`, the six pending migrations, the exact certified source candidate, and the Hostinger artifact/rollback target.
5. Issue separate controlled staging deployment authorization naming exact source SHA, documentation SHA, expected resulting staging SHA, project, migration set, window, operators, and synthetic UAT scope.

### Retained certification and verdict

No implementation, regression test, concurrency test, or build was repeated because no source drift was found and the certified evidence remains attached to source `b464391448b91ac77fdb64ee7519801af2627109`: 267 regression test files, 5,526 passing tests, 28 passing PostgreSQL concurrency tests, guarded staging build PASS, and six pending migrations. The six completed owner financial queries remain retained; the targeted query is a new follow-up only for the open classifications. This documentation continuation does not change the source candidate or its test claims.

**FINAL VERDICT: BLOCKED — NOT AUTHORIZED FOR STAGING DEPLOYMENT.** The two component-tax flags and other six cohort records still require owner query results; recovery risk acceptance and named recovery operator are missing; current infrastructure state and mutating writers must be verified; temporary isolation requires authorization and successful verification; hosted UAT and separate controlled deployment authorization remain outstanding. Terminal 2 stays ON HOLD. No hosted financial query, mutation, migration, backup, restore, push, deployment, production access, Marketing change, or WP8 activation occurred.

## Final owner policy acceptance and infrastructure verification — 2026-12-13

This section is the authoritative continuation and supersedes earlier statements in this report that the financial classification and synthetic staging recovery policy await owner acceptance. The owner explicitly approved the historical restrictions below and the synthetic staging recovery policy. This records those approvals as owner decisions; it does not grant deployment, infrastructure-change, migration, or production authorization.

### Owner-approved financial disposition

The owner accepted the targeted classification of 12 USD invoices. Six negative-line invoices total original gross 151000 minor units, original tax 18500, derived net 132500, zero prior credits, and remaining creditable gross 151000. The other six invoices have no negative lines and total gross 321600, tax 53600, derived net 268000, zero prior credits, and remaining creditable gross 321600. Combined totals are 12 invoices, gross 472600, tax 72100, net 400500, zero prior credits, and remaining gross 472600. All 12 carry `NO_PRIOR_CREDITS`, `NO_ZERO_NET_LINE`, `UNRESOLVED_INCOMPLETE_OR_INVALID_SOURCE_FACTS`, `POSITIVE_LINE_ALLOCATION_NOT_ESTABLISHED`, and `REVIEW_ORIGINAL_EVIDENCE_BEFORE_CREDIT_OR_REPLACEMENT`.

The two component-tax flags are gross 53000 / original tax 8000 / recorded component tax 0, and gross 63000 / original tax 10500 / recorded component tax 0. Neither is established as a calculation defect or reconciled. The owner accepts their staging disposition subject to bounded historical correction restrictions. These findings complete staging financial screening; do not rerun the completed seven queries or initiate another broad audit.

Preserve issued documents, payment records, settlement history and existing financial facts. For the affected 12 synthetic historical invoices, unsupported partial allocation is restricted; full credit or replacement is permitted only where original attribution is established from immutable evidence. Refuse unsupported corrections without posting financial mutations. Do not fabricate components, infer missing tax facts, apply current rates retrospectively, or modify historical documents. Include a representative correction refusal in hosted UAT. New documents remain subject to all certified financial-integrity requirements. This staging qualification is not production financial-compliance approval.

### Owner-approved synthetic staging recovery policy

The owner confirms staging contains exclusively synthetic testing and demonstration data and accepts scheduled daily physical backups, no paid PITR, possible loss of synthetic writes after the selected recovery point, and exclusion of Storage API objects from physical database backups. Previous successful restoration validation remains unverified. The owner will act as recovery and maintenance operator, subject to actual permission verification. This approval is not evidence that a current backup exists or that the owner has the required permissions.

Current live backup availability, latest timestamp, retention, restore targets and permissions were not accessible and remain **UNVERIFIED**. Earlier owner-reported evidence (seven daily backups Dec 6–12, latest observed 2026-12-12 07:29:32 UTC; restore-to-new-project described as beta) is historical and must not be represented as current. Before any later window, the operator must verify current backup timestamp/retention and recovery target, project identity, restore-to-separately-named-project availability, and required permissions; identify a second approver if required. No backup or restore was performed or authorized. Production recovery remains a separate requirement.

### Read-only Supabase findings

The linked project reference `yeklucfthspvejlkffln` matches the approved project and was used by read-only CLI inspection. Database query reports PostgreSQL 17.12. A read-only catalog query found `cron.job` absent, with `pg_cron` and `pg_net` extensions absent; no application jobs were present in `cron.job`. A concurrent-session snapshot showed internal platform services including PostgREST, pg_cron scheduler and pg_net workers; these process names are not evidence that the extensions or application jobs are installed. A point-in-time `pg_stat_activity` snapshot is not proof that dormant/external writers do not exist.

The deployed Edge Function inventory contains six active functions: `billing` (JWT verification on), `billing-webhook`, `team-invitations`, `customer-messages`, `pricing`, and `public-booking` (JWT verification off for the latter five). Local reviewed sources use Supabase clients/PostgREST for database access. They also show independent external effects: Stripe webhook processing, invitation and customer email, and public booking notices; customer-message and public-booking functions use service-role calls. Deployed bundle source/hash parity with the reviewed checkout was not established. Therefore this local source inspection does not prove the deployed functions have identical behavior. `account-closure` is absent from the staging inventory, but an active scheduled GitHub Actions account-closure workflow exists; its `SUPABASE_FUNCTIONS_URL` target was not inspected, so its staging applicability is unknown. Other external schedulers, webhook destinations/retries, direct PostgreSQL clients and dormant service-role writers remain **UNVERIFIED**. The linked CLI migration listing was read-only and showed exactly six local migrations pending after remote version `20261206100400`.

The current **Enable Data API** toggle/state and ability to change it, backup dashboard controls, account permissions, and second-approver requirement could not be inspected without dashboard access. No credentials were exposed and no hosted settings were changed. The Data API OFF control is the smallest documented reversible database API barrier: it blocks generated REST/RPC requests, including anonymous/authenticated clients, stale clients, and service-role Supabase-client/PostgREST calls. It does not itself stop Edge Function HTTP endpoints, Auth, Storage, direct PostgreSQL writers, external effects, or independent schedulers. Given the deployed function inventory, service-role paths, incomplete source parity and unknown scheduler targets, Data API OFF alone is **not yet verified as a complete effective write isolation**. Do not activate it until the remaining inventory and side-effect controls are established and separate temporary-isolation authorization is given.

### Read-only Hostinger findings

Hostinger account/dashboard access was unavailable. The approved URL `https://quantum-lavenderblush-buffalo-97.hostingersite.com/` could not be verified; PowerShell HTTPS access returned `Authentication failed`, and curl returned `SEC_E_NO_CREDENTIALS (0x8009030e)`. This was an environment credential diagnostic, not a sandbox initialization error. Website identity, connected repository/branch, current deployed commit/build, auto-deployment state, manual deploy path, rollback artifact, cache invalidation, and owner permissions are all **UNVERIFIED**. Do not treat “Redeploy current branch” as promotion of the certified artifact unless the dashboard proves it selects exact source `b464391448b91ac77fdb64ee7519801af2627109` or a matching artifact. Hostinger auto-deployment pause is only a deployment guard, not a runtime write barrier. No access bypass or setting change was attempted.

### Temporary isolation, deployment and reopening runbook — proposed only

The following is a controlled procedure for a future separately authorized window, not authorization to execute it:

1. **Preflight, read-only:** verify project reference and current source/baseline; verify current backup timestamp, retention, recovery target, operator permissions and second approver; record prior Data API and Hostinger deployment settings. Reconcile all six deployed function versions with reviewed source and classify every DB, Auth, Storage, Stripe/email and other external effect. Privately compare the GitHub workflow's `SUPABASE_FUNCTIONS_URL` project ref; do not disclose its value. Inspect Stripe test-mode endpoints/retry behavior, third-party schedulers and direct database writers. Stop if any staging writer/side effect cannot be identified and controlled.
2. **Isolation authorization:** obtain the named maintenance operator, approved window, and explicit temporary-change authorization. Pause only verified staging scheduled/webhook writers using their existing reversible controls, recording original states. Do not alter production-targeted writers.
3. **Activate:** turn off Supabase project **Enable Data API** for `yeklucfthspvejlkffln` only. Confirm the dashboard shows the intended project and disabled state. This is only a database API barrier; separately control or prove harmless all external Edge Function effects, Auth/Storage writes, schedulers and direct PostgreSQL writers. If no existing supported function pause/trigger control can contain an identified side effect, stop and return for authorization of the smallest scoped alternative; do not invent a permanent maintenance subsystem.
4. **Verify freeze:** test anonymous and stale authenticated REST table writes and RPCs fail; test public booking does not create a lead; test rental and financial RPCs fail closed; test service-role Edge Function database paths fail and no email/Stripe/external side effect escapes; verify Auth/Storage write scope separately; inspect before/after state and active writers. Confirm the migration operator's direct PostgreSQL path remains usable without performing a migration. Any unexpected success means stop; do not proceed.
5. **Controlled schema/artifact change:** only after separate deployment authorization, reconfirm baseline `22bffd9f0442e710d432e3f114d71da941415266`, certified source `b464391448b91ac77fdb64ee7519801af2627109`, exact six migrations and order. Pause Hostinger auto-deploy if enabled. Promote the exact certified frontend artifact/source without force using a dashboard-verified manual mechanism; “redeploy branch” is insufficient if it can select another commit. Apply authorized migrations in order, then verify schema, grants, RLS, historical invariants and served artifact/project identity while isolation remains in place. Frontend rollback alone is not database rollback.
6. **Controlled reopening/UAT:** reopen only after verification passes, with named operator observing requests. Keep scheduled writers and automatic deployment paused throughout UAT. Exercise synthetic authenticated and anonymous paths, public booking, rental/tax documents, credits including representative historical correction refusal, payment/deposit, PDFs and browser retry. Ordinary writers remain paused; stale clients remain subject to the Data API barrier until the explicit reopen, then re-test rejection/acceptance behavior. If UAT requires actual writes, allow only the explicitly authorized synthetic UAT window and monitor all state changes; do not claim global isolation during that window.
7. **Closeout:** after successful UAT and formal owner acceptance, restore recorded normal Data API, scheduler/webhook, and Hostinger auto-deploy settings one at a time; verify each. If any check fails, stop, preserve evidence, keep or reapply isolation only under the separately authorized operator procedure, and request owner direction. Do not restore/overwrite a database or infer that frontend rollback reverses schema changes.

### Consolidated owner dashboard actions and outstanding blockers

1. **Supabase Dashboard:** select project `yeklucfthspvejlkffln`; provide a redacted screenshot/value for project identity and project plan/region; Integrations → Data API: current Enable Data API value and confirmation the reversible control is available; Database → Backups: latest backup timestamp, schedule/retention, restore target options, PITR status (do not click restore); Project Settings → Team/Access: owner's role and specific backup-inspection/restore-initiation, project-settings and function permissions, plus whether a second approver is mandatory. Edge Functions → Functions: deployed version/hash and source/deployment provenance for the six functions, any pause control, and per-function DB/Auth/Storage/external effects. Provide read-only evidence that no unlisted scheduler or direct database writer exists, or identify its owner/control.
2. **GitHub Actions and integrations:** privately compare the active account-closure schedule's `SUPABASE_FUNCTIONS_URL` host project-ref with staging; provide only “staging / non-staging / unresolved”, not the URL or secrets. Verify any Stripe test-mode webhook targets/retries and other external scheduler sources without accessing production.
3. **Hostinger hPanel:** Websites → approved staging site → Advanced → Git: website identity, repo, branch and auto-deploy state. Deployments: current commit/build, exact manual mechanism to promote certified artifact, and rollback artifact/commit. Record cache purge mechanism and owner role. Also confirm served frontend points to project `yeklucfthspvejlkffln` and certified artifact; do not provide secrets.
4. The owner-approved recovery operator and financial policy are recorded, but live recovery permissions/current backup point, complete writer/function inventory, exact Hostinger promotion/rollback path, and a verified effective isolation remain operational blockers. Then obtain separate written temporary-isolation and controlled-deployment authorization. Six pending migrations, hosted UAT, and formal owner acceptance remain. No hosted setting, migration, backup, restoration, deployment or push was performed in this continuation.

### Retained certification and verdict

The certified application source remains `b464391448b91ac77fdb64ee7519801af2627109`; the approved remote staging baseline is `22bffd9f0442e710d432e3f114d71da941415266`; documentation HEAD before this update was `e5395140ca65f606d06069c1eb6ccfb29d9d9970`. Preserve B1/B2/B3/C1 and existing independent static-review qualifications, 267 regression files, 5,526 passing tests, 28 PostgreSQL concurrency tests, guarded staging build PASS, and six pending migrations. No tests or build were repeated and no source file changed.

**FINAL VERDICT: BLOCKED — NOT READY AND NOT AUTHORIZED FOR STAGING DEPLOYMENT.** Minimum remaining blockers: current backup/recovery target and operator permissions; complete staging writer and Edge Function side-effect inventory; Data API control state and effective freeze verification; Hostinger exact artifact promotion/rollback/cache evidence; separate temporary-isolation and controlled-deployment authorization; authorized migrations, schema/security/invariant checks, hosted UAT and formal owner acceptance. Terminal 2 remains ON HOLD; production remains UNAUTHORIZED; Marketing remains ON HOLD; WP8 remains GATED.

## Controlled staging deployment preflight — 2026-12-13

The new owner directive authorizes the controlled staging release, including reversible isolation, the six pending migrations and non-force source promotion. This preflight stopped before any hosted mutation because the available tools cannot operate the owner-only Data API/Hostinger controls or complete the last isolation checks. No setting, migration, push, deployment, backup, restore or production target was changed.

### Completed release checks

- Clean worktree, branch `integration/master-roadmap`, documentation HEAD `b245d6c2f32a2cc5b7719837810c39ac55939ba3`; certified application source `b464391448b91ac77fdb64ee7519801af2627109` is an ancestor of HEAD.
- Read-only `git ls-remote` confirms staging remains at `22bffd9f0442e710d432e3f114d71da941415266`. The baseline is an ancestor of the certified source, so promoting that exact source SHA is a fast-forward if the remote has not moved at push time.
- Linked project ref is `yeklucfthspvejlkffln`.
- `supabase migration list --linked` and `supabase db push --linked --dry-run --skip-vault` both confirm exactly these six pending migrations, in order: `20261211100000_mp026_dr_b1_international_tax_foundation`; `20261211110000_mp026_dr_b2_charge_tax_integration`; `20261211120000_mp026_dr_b3_tax_document_integration`; `20261212130000_mp026_dr_b3_r1_financial_integrity`; `20261212140000_mp026_tax_clearance`; `20261212150000_mp026_dr_c1_credit_allocation`. Dry-run succeeded without applying them, demonstrating the current CLI migration route.
- Read-only backup listing confirms seven completed physical backups for Dec 6–12, latest `2026-12-12T07:29:32.527Z`; PITR is off. This is the latest available point, not a backup made for this release. The previously owner-approved synthetic loss window and unverified earlier restoration remain accepted qualifications.
- Read-only download of the six active Edge Function bundles to a temporary directory: five match local source byte-for-byte. `billing` differs in its platform-state helper/error path. Its downloaded helper calls hosted `public.billing_report_platform_state_service`; read-only catalog inspection confirms that function is an invoker SQL wrapper delegating to `app.billing_report_platform_state`, with execute granted only to `service_role`. This is a known narrow staging divergence; no function was changed or redeployed.
- Downloaded function paths use Data API/PostgREST before financial writes or their related external effects. Public booking creates a lead before notices; customer messages queue/claim before email; team invitations perform their database action before delivery; billing checks database state before Stripe checkout/plan changes; webhook claims the event before processing. The active six contain no Storage mutation. No `pg_cron`/`pg_net` extension or application cron job was found. The active GitHub account-closure workflow's configured function URL resolves to a non-staging project and was not exposed; it is not a staging writer.
- A point-in-time read-only `pg_stat_activity` aggregate found zero active queries and zero open transactions among other database sessions. It found only idle platform sessions; this is not proof against dormant credentials, so recheck immediately before isolation.
- The approved staging URL returned HTTP 200 and the expected Pevvy title. The served HTML/JS does not embed a Supabase project reference or a certified commit marker. Its JS asset is `index-BEy_dtAU.js`, while the retained local staging artifact uses `index-Drec8qxi.js`; the current public artifact therefore does not identify the project. The local artifact manifest does identify `yeklucfthspvejlkffln`. Hostinger owner-reported current deployment remains the expected baseline `22bffd9f` on staging branch, but the served project reference still needs confirmation from the Hostinger build environment/deployment details.

### Isolation gap and one consolidated owner action set

Supabase Data API OFF is the primary reversible REST/RPC barrier, but its current ON state is known only from owner dashboard evidence and cannot be toggled through available tools. It does not block Auth or Storage APIs. Source inspection found `auth.signUp` and authenticated Auth account operations; the current `storage.objects` RLS inventory contains authenticated INSERT/UPDATE/DELETE policies across the application document/media buckets. These paths are independent of the Data API switch. Owner-controlled actions below are the smallest release-window controls identified; do not change JWT verification, public-booking configuration, table exposure or function grants.

1. In Supabase Dashboard, verify ref `yeklucfthspvejlkffln`. In **Integrations → Data API**, record current state, set **Enable Data API OFF**, and keep its original value for reopening. In **Authentication → Sign In / Providers**, turn **Allow new users to sign up OFF** for the window; if anonymous sign-ins are enabled, turn that off too. Preserve previous values so they can be restored after UAT. Existing users can still authenticate; this is not session revocation.
2. In **SQL Editor**, first verify the three exact policy names below do not already exist. Then add temporary restrictive policies for authenticated Storage object INSERT/UPDATE/DELETE; SELECT is not restricted. Existing service-role function inventory has no Storage write, and the only known account-closure service Storage writer is not deployed to staging and its workflow target is non-staging. Record and later remove only these named temporary policies:

   ```sql
   CREATE POLICY "mp026_staging_release_freeze_insert_20261213"
     ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (false);
   CREATE POLICY "mp026_staging_release_freeze_update_20261213"
     ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING (false) WITH CHECK (false);
   CREATE POLICY "mp026_staging_release_freeze_delete_20261213"
     ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING (false);
   ```

   The temporary authenticated policies do not constrain a service-role credential that bypasses RLS; no such active staging Storage writer was identified in the deployed six functions. Verify the resulting policy catalog before proceeding. After successful UAT, remove only these temporary policies with matching `DROP POLICY ... ON storage.objects` statements, then restore the prior signup/Data API settings. If any policy already exists or is changed by another operator, stop.
3. With writes isolated, verify anonymous and stale-authenticated table writes/RPCs fail; public booking cannot create a lead and sends no notification; billing, customer-message and invitation database-bound paths fail before Stripe/email effects; Storage INSERT/UPDATE/DELETE fails while reads remain available; and signup/anonymous-account creation is disabled as applicable. Confirm direct migration access via the previously successful dry-run and recheck there are no active application transactions. Keep public-booking JWT verification OFF and unchanged. If any assertion fails, do not migrate.
4. In Hostinger hPanel, verify **Websites → approved staging site → Advanced → Git** shows the approved repository and `staging` branch; **Deployments** shows current baseline and automatic deployment; **Environment variables** has `VITE_SUPABASE_URL` resolving to `yeklucfthspvejlkffln.supabase.co` (report the ref only, never keys); verify exact manual rollback/redeploy target and cache purge control. Current owner evidence confirms repository, branch, build settings and available rollback controls, but served-project identity is still missing. Do not push until the owner/operator confirms this ref and confirms no competing staging release is in progress.

The currently enabled toolset has no connected Supabase or Hostinger dashboard control session. Therefore I did not toggle Data API/Auth, execute temporary Storage policies, push or deploy. The release must stop here until the owner/operator completes and returns the redacted evidence/results above; this is an access/control limitation, not a missing financial decision or a request for broader assessment.

### Deferred release execution and owner UAT

After the isolation evidence passes, reconfirm the remote head is still `22bffd9f0442e710d432e3f114d71da941415266`, project ref, current backup and six migration list. Apply those migrations in the listed order; verify migration parity, schema, grants, RLS, financial invariants, and unchanged historical invoices/credits/payments/deposits. Then non-force push the exact certified source `b464391448b91ac77fdb64ee7519801af2627109` to `origin/staging`; allow the confirmed Hostinger automatic build and verify its deployment SHA, served artifact, staging project ref and cache. Keep external non-staging writers and public-booking JWT settings unchanged. Reopen Data API only for controlled synthetic smoke/UAT, with scheduled writers still suspended; restore prior Auth, Storage and Hostinger controls after successful verification. On any failure preserve evidence and keep isolation, with no destructive restore.

Manual owner UAT, synthetic records only:

1. Create/edit tax configurations, including one tax and multiple simultaneous taxes; verify rounding and selecting only intended rental charges for tax.
2. Enter cancellation and no-show fees with the applicable tax selection.
3. Review rental agreement and invoice tax names, rates, components and totals.
4. Issue full and partial credit notes; perform successive allocations and verify final minor-unit rounding and remaining gross/tax attribution.
5. Replace an eligible invoice and verify the source credit, single live replacement, payment preservation, and no duplicate balance.
6. Verify payments and deposits remain separate and unchanged by tax/credit operations.
7. Attempt representative unsupported historical correction; confirm it is refused without posting or changing any historical document/payment fact.

Do not mark taxation formally accepted until the owner completes and records this UAT. No deployment SHA exists yet. The source SHA remains `b464391448b91ac77fdb64ee7519801af2627109`; the remote staging SHA remains `22bffd9f0442e710d432e3f114d71da941415266`; current isolation state is unchanged (Data API ON per owner evidence; Auth/Storage controls not changed). The six migrations remain pending.

## Controlled taxation staging release execution — 2026-12-13

This later continuation supersedes the prior “stopped before isolation” and “no deployment SHA exists yet” status above. Owner authorized the release and reconfirmed Data API OFF, signup restriction, approved staging project URL, Hostinger auto-deploy, and exclusive release priority.

### Isolation controls and verification

After confirming no name collisions, three temporary restrictive policies were created on `storage.objects` and verified active for `authenticated`:

- `mp026_staging_release_freeze_insert_20261213` — INSERT `WITH CHECK (false)`.
- `mp026_staging_release_freeze_update_20261213` — UPDATE `USING (false) WITH CHECK (false)`.
- `mp026_staging_release_freeze_delete_20261213` — DELETE `USING (false)`.

The approved anonymous REST write probe returned `503/PGRST002` while Data API was disabled. A deliberately invalid/stale-shaped bearer was refused with `401/PGRST301`; a valid authenticated user JWT was not available to this runner. The owner-confirmed project-wide Data API OFF setting prevents authenticated, anonymous, and service-role PostgREST writes irrespective of RLS. The staging public-booking Edge Function was called with a synthetic, verified-nonexistent agency slug; it returned `503` at its database lookup, before lead creation or notification. No delivery or payment endpoint was called. An anonymous Storage upload returned `400` with RLS violation; the authenticated restrictive Storage policies were confirmed in `pg_policies`. `pg_stat_activity` showed zero active or open transactions. GitHub's scheduled account-closure workflow target is non-staging; no staging application cron job was found. Public-booking `verify_jwt=false` was preserved.

### Migrations and post-migration checks

All six pending migrations were applied in the approved order and `supabase migration list --linked` now reports zero pending. `db push --linked --skip-vault` completed with exit 0. Read-only checks verified the four tax/credit objects exist; organization tax tables and tax snapshot rows have RLS enabled, authenticated SELECT only and no direct anon/authenticated writes; `invoice_credit_allocations` is a `security_invoker` view over `rental_invoices`, whose RLS is enabled. Tax, rental, invoice-credit and conversion RPCs have no anon EXECUTE; intended authenticated/service-role grants and service-role-only helpers were verified. The rental-line insert policy requires authenticated staff, `billing_may_write`, and the certified tax-selection boundary. Temporary Storage policies remained active after migration.

Migration source inspection found the only executed historical backfill inserts legacy tax configuration metadata. No migration-level UPDATE/DELETE rewrites issued invoice, credit, payment or deposit rows; DML inside newly defined transaction functions is not run by migration installation. No owner financial assessment was repeated. The accepted owner classification and historical restrictions remain as recorded above.

### Source push and Hostinger artifact

Immediately before push, the worktree was clean and `origin/staging` was still `22bffd9f0442e710d432e3f114d71da941415266`. The exact certified source was pushed non-force:

`22bffd9..b464391 b464391448b91ac77fdb64ee7519801af2627109 -> staging`

`origin/staging` now resolves to `b464391448b91ac77fdb64ee7519801af2627109`. Hostinger auto-deployment produced a newly served asset `/assets/index-C6hjd2Ah.js`; cache-bypassing GET returned HTTP 200, title `Pevvy · Car Rental Management SaaS`, and a 211-file `staging-build-manifest.json` with project ref `yeklucfthspvejlkffln`. The HTML has `<meta name="robots" content="noindex, nofollow, noarchive">`; `robots.txt` disallows Googlebot and allows other agents, while the HTML meta applies `noindex` to crawlers. Hostinger dashboard deployment history was not available to this runner, so the exact dashboard-reported deployment commit/status and rollback record still require owner confirmation. The served manifest does not carry a commit SHA.

### Current state and required closeout

The temporary Storage policies remain active. Data API remains OFF per owner setting and live REST result. Signup and anonymous sign-in restrictions remain as confirmed by the owner. No authenticated product smoke test was run because the Data API is still OFF and no valid synthetic authenticated session is available. Do not remove the three policies until the owner completes synthetic UAT; no formal taxation acceptance is recorded. Current staging source is `b464391448b91ac77fdb64ee7519801af2627109`; all six migrations are applied; documentation remains local-only.

**Owner actions to continue:** (1) confirm in Hostinger Deployments that the successful build’s commit is exactly `b464391448b91ac77fdb64ee7519801af2627109`; (2) when ready for controlled authenticated smoke/UAT, set Data API ON in the approved project while leaving signup controls and the three Storage write policies in their recorded state; notify the runner so it can perform non-destructive read/smoke checks; (3) complete the manual UAT list above using synthetic records, including the historical correction refusal; (4) after successful UAT, remove only the three named Storage policies and restore prior Auth/Data API settings as the owner directs. Hostinger automatic deployment remains enabled. No production access, restoration, Marketing or WP8 action occurred.

## 2026-12-13 — final owner UAT remediation candidate

Owner UAT confirms the existing multiple-tax calculation, charge selection, document issuance, payments, successive credits, replacement attribution and deposit settlement scenarios listed in the owner directive. The remediation remains local and is not promoted.

Implemented locally: removed the obsolete customer-facing B1 boundary alert while retaining database compatibility guards; added field-level tax form validation and active/archived duplicate-code guidance; added an Archived taxes view and same-identity Restore action; compacted multi-tax selection and reset a submitted charge form to the normal tax defaults; displayed quote taxes as separate names, rates and amounts; used recorded rental balance for cancellation/no-show outstanding and customer-credit summaries; used no-show wording for no-show actions; and changed historical credit guidance to explain the full-only path and label the action explicitly.

The archived-tax Restore RPC is additive migration `20261213100000_mp026_restore_archived_tax.sql`. It only clears `archived_at` on the existing agency-owned tax row after administrator and billing-write checks. It does not edit tax versions, document snapshots or historic financial records. Stage the migration before promoting this UI, then verify authenticated authorization, same-tenant isolation and immutable version/snapshot counts.

### Historical invoice INV-00019 — unresolved eligibility gate

The certified C1 planner has a full-only branch for snapshots without usable line allocations. Source inspection shows that this branch permits an exact full remaining gross credit when there are no missing prior credits, without requiring the invoice snapshot to contain component-level original tax attribution. The owner-provided net/VAT/gross/payment aggregates do not prove that attribution. Accordingly, INV-00019 full-credit and replacement eligibility is **NOT VERIFIED** and must be refused pending original-document attribution review. No credit was issued. A server-side preview/posting guard and disposable-fixture atomicity regression are required before release; do not treat partial-allocation unavailability as sufficient protection.

The current execution context has no approved staging database credential; live INV-00019 snapshot eligibility and absence of the three named temporary Storage policies could not be queried. Those live-state checks remain unverified. No hosted action, source push, migration application or deployment was performed.

Taxation remains **BLOCKED / NOT FORMALLY ACCEPTED** until the historical credit gate and remaining owner UAT checks pass.

### Candidate verification

- Full Vitest run: **268/268 files, 5,533/5,533 tests passed**. The first canonical invocation reported only the deliberate test-baseline drift; after updating the recorded baseline from 267/5,526, `node scripts/check-test-files-ran.mjs` passed and confirmed all 268 files ran.
- TypeScript: **PASS**. Full ESLint: **0 errors, 14 existing warnings**; changed-file ESLint: **PASS**. Focused post-edit credit-panel and charge-reset suites: **25/25 passed**.
- Full formatting check remains **FAIL** on six unchanged files: `src/features/invoices/components/InvoiceCardList.tsx`, `src/pages/payments/OutstandingTab.tsx`, `supabase/tests/allocation-void-guard.test.ts`, `supabase/tests/financing.test.ts`, `supabase/tests/mp025-customer-deposit-reporting.test.ts`, and `concurrency/mp026-invoice-lifecycle.concurrency.test.ts`. Changed TypeScript files were formatted.
- Guarded staging build is **BLOCKED** because the local build environment lacks `approved-staging-url` and `browser-publishable-key`. No credentials were read or supplied to bypass the guard.
- No local authenticated browser session, hosted database credential, or deployment action was available. Manual hosted acceptance remains owner-controlled.

## 2026-12-13 — historical credit attribution remediation (local candidate)

The root cause was the certified full-only branch in `app.invoice_credit_plan`: where frozen line allocations were unavailable, it permitted a full residual credit based on invoice-level amounts without proving the original tax components. The new additive migration `20261213110000_mp026_historical_credit_tax_attribution_gate.sql` wraps the existing allocation planner and applies one eligibility check to preview, credit issuance triggers, and atomic invoice replacement. It accepts untaxed documents with no tax rate and taxed documents only when their frozen component facts are complete, valid against the original net, and sum to the issued tax. Aggregate invoice totals alone do not qualify. Existing line-allocation rules still control partial credits.

Unsupported historical partial credits remain refused when original line attribution is unavailable. Unsupported full credits and replacements fail with a financial-domain error when frozen component attribution is absent or inconsistent. A full credit remains eligible when the original frozen B1/B3 component document or sufficient frozen legacy component establishes tax code, name, original rate, base and tax. Versioned invoices continue to use their frozen versioned evidence. The migration does not backfill or rewrite historical records.

Read-only linked access was restored through the approved Supabase CLI session. Live INV-00019 has `subtotal_minor=46500`, `tax_minor=9300`, `total_minor=55800`, `tax_rate_bps=2000`, no `tax_document`, and no frozen line tax components. **INV-00019 is not eligible** for partial credit, full credit or replacement under the accepted policy. No credit was issued. The three temporary Storage freeze policy names were absent in the read-only policy query. The linked migration ledger confirms exactly two pending migrations, in order: `20261213100000_mp026_restore_archived_tax.sql`, then `20261213110000_mp026_historical_credit_tax_attribution_gate.sql`.

Disposable PGlite fixtures cover unsupported partial/full preview and issue refusal, unsupported replacement atomicity, supported frozen legacy full credit, versioned full/partial credits, successive allocation rounding, tenant isolation, and the replacement path after a prior partial credit. A disposable real PostgreSQL lifecycle fixture additionally checks full-credit preview/issuance and replacement refusal without document, credit or payment mutations. The owner-tested INV-00037 to INV-00038 financial scenario remains unchanged; no existing staging invoice was used as a test fixture.

Build, full-suite, PostgreSQL harness and final source SHA results are recorded below after completion. This candidate is local only; do not apply its two pending migrations, push or deploy without separate staging authorization. Taxation remains **NOT FORMALLY ACCEPTED** until owner verification. DR-D Optional Products remains next; Terminal 2 remains ON HOLD; production remains unauthorized.

### Final verification — local only

- Canonical suite: **PASS, 268/268 files, 5,537/5,537 tests** using a serial rerun after the first parallel invocation encountered four Vitest worker-start timeouts. The corrected `scripts/test-baseline.json` records 5,537 tests; `node scripts/check-test-files-ran.mjs` confirms every test file ran and the baseline is accounted for.
- Real PostgreSQL: **PASS**, full existing harness 28/28 tests; focused invoice lifecycle harness 4/4 tests, including aggregate-only historical full-credit preview/issuance/replacement refusal, atomic no-posting behavior, and unchanged rental-payment/deposit attribution.
- Disposable PGlite tax-document suite: **PASS, 19/19**. TypeScript and full ESLint pass; ESLint reports 14 existing warnings and 0 errors. Changed-file Prettier and `git diff --check` pass.
- Repository-wide `format:check` still reports five files outside this change. All six findings recorded at starting commit `09139ec562e647be438a0562776aa6b46d54a45d` were verified pre-existing; the in-scope PostgreSQL test file was formatted, leaving the other five untouched: `src/features/invoices/components/InvoiceCardList.tsx`, `src/pages/payments/OutstandingTab.tsx`, `supabase/tests/allocation-void-guard.test.ts`, `supabase/tests/financing.test.ts`, and `supabase/tests/mp025-customer-deposit-reporting.test.ts`.
- Guarded local staging build: **PASS**, 211 files, SHA-256 `50de1f6bd3b905ab6ac17c2eb6ef1511df2fa98791a48e4f1943283915da9f64`. Vite emitted an unresolved `%VITE_APP_NAME%` template warning and the existing large-chunk warning; the staging guard accepted and verified the artifact against project `yeklucfthspvejlkffln`.
- No authenticated staging browser session was available, so authenticated hosted browser UAT was not run. Read-only linked verification found INV-00019 ineligible and the three named temporary Storage policies absent. The only pending linked migrations are `20261213100000_mp026_restore_archived_tax.sql` followed by `20261213110000_mp026_historical_credit_tax_attribution_gate.sql`.

No hosted migration, push, deployment, staging record mutation or production access occurred. **Remaining blockers:** separate authorization to promote this remediation candidate, migration-first staging application and verification, then owner synthetic UAT and formal acceptance. Do not issue a credit against INV-00019. Preserve the successful owner-tested INV-00037 to INV-00038 scenario. Terminal 2 remains ON HOLD, production remains unauthorized, and DR-D Optional Products remains the next product phase.

## 2026-12-13 — authorized final taxation staging promotion

Owner authorized release candidate `7c1723975c8f19ef2c2d498331d60686db9375e3`. Preflight confirmed a clean worktree, exact candidate HEAD, approved linked project `yeklucfthspvejlkffln`, `origin/staging` at baseline `b464391448b91ac77fdb64ee7519801af2627109`, and the latest completed daily physical backup at `2026-12-13T07:29:25.983Z` (PITR remains off under the accepted synthetic-staging policy). The live database reported zero other active sessions and transactions. Existing staging frontend remained available during migration; the additive migrations preserve existing public RPC signatures, so no Data API outage or temporary Storage freeze was needed.

Exactly the two authorized migrations were applied in order and confirmed in the linked ledger:

1. `20261213100000_mp026_restore_archived_tax.sql`
2. `20261213110000_mp026_historical_credit_tax_attribution_gate.sql`

The post-migration dry run reports remote database up to date with zero pending migrations. Read-only catalog checks confirm the restore RPC and guarded planner/helper are installed; `authenticated` has intended execute access, `anon` does not; the planner remains SECURITY INVOKER; `rental_invoices` and `organization_taxes` retain RLS. The credit preview, credit-note insert trigger and replacement RPC route through the shared planner. No financial correction was issued.

Read-only invoice facts confirm INV-00019 has no frozen tax document/components (net 46,500; tax 9,300; gross 55,800). The shared planner refuses its full preview for missing original frozen tax components and refuses a partial preview because line allocation is unavailable. Replacement uses the same credit issuance/trigger gate and is therefore ineligible. The three temporary Storage freeze policies are absent; no temporary controls were introduced or changed. The unauthenticated Data API endpoint responds with 401, and no Auth settings were changed.

The owner-tested scenario remains unchanged after migration: INV-00037 and INV-00038 are issued at 41,343 minor units each; CRN-00024/25/26 are 5,499/5,499/30,345, totaling 41,343; the inbound rental payment remains 20,000 and authoritative balance due remains 21,343. The records were inspected only; none were recreated or modified.

The exact candidate was pushed non-force from the approved baseline: `b464391..7c17239`. `origin/staging` resolves to `7c1723975c8f19ef2c2d498331d60686db9375e3`. Hostinger automatic deployment produced a new 211-file artifact; cache-busted requests return HTTP 200, the manifest names project `yeklucfthspvejlkffln`, and the new Settings and RentalDetail chunks contain the archived-tax view and no-show fee presentation. HTML indexing metadata is `noindex, nofollow, noarchive`; `robots.txt` denies Googlebot and allows other agents. The served manifest content hash is `b3d7bec5e9b9e688314fc0b210ece5e184f669a0eba048d33cd86c42139e1651`. Hostinger response headers do not expose its dashboard-reported source commit; the remote staging ref is the exact candidate and the new artifact reflects the remediated UI.

### Owner UAT — still required for formal acceptance

Use synthetic staging data only. Do not recreate the certified INV-00037/38 scenario and do not issue a correction against INV-00019.

1. Open archived taxes; restore one definition and confirm its code/identity and prior invoice snapshots remain unchanged. Check active duplicate and archived duplicate guidance; submit an empty tax form and confirm field-level validation.
2. Verify per-charge tax selection, individual tax name/rate/amount quote display and default reset for the next Add charge form.
3. Verify cancellation/no-show labels and outstanding/customer-credit amounts against recorded settlement facts.
4. Preview INV-00019 partial and full correction and replacement eligibility; confirm refusal without issuance or financial postings. Use a separate disposable synthetic invoice for any permitted correction-path UAT.
5. Generate a rental agreement/PDF while Storage writes are unrestricted, then check invoice/payment/deposit presentation.

No Data API or Storage policy change was made during this promotion. Authenticated browser UAT was not run by this runner. Taxation remains **NOT FORMALLY ACCEPTED** pending owner UAT. Production remains unauthorized; Terminal 2 remains ON HOLD; DR-D Optional Products remains next.
