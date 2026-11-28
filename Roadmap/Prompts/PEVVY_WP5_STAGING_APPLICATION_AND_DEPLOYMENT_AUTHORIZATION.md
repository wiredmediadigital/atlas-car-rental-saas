# PEVVY — WP5 SECURITY DEPOSIT MANAGEMENT STAGING APPLICATION AND DEPLOYMENT AUTHORIZATION

*Archived verbatim. Received 2026-11-28.*

---

## 1. Owner authorization

I authorize the controlled application of the five reviewed WP5 Security Deposit Management migrations to hosted staging, followed by post-application verification and deployment of the verified WP5 frontend to staging.

The implementation and verification reports are accepted as the technical basis for this authorization.

This authorization does not constitute final WP5 owner acceptance.

Production remains strictly NO-GO.

Do not begin WP6.

## 2. Authorized environment

Worktree:

E:\pevvy-wp5-security-deposits

Feature branch:

feat/wp5-security-deposits

Verified staging base:

0c4b9f8557f5f1f25c4b802d07a1cb5eb35cd44b

Verified WP5 build source:

4cf1529

Authorized Supabase staging project:

yeklucfthspvejlkffln

Authorized staging application:

https://quantum-lavenderblush-buffalo-97.hostingersite.com

Repository:

wiredmediadigital/atlas-car-rental-saas

Deployment branch:

staging

Production project ysnumxtzcgzyabrghxwq, production website and main branch remain outside this authorization.

Preserve the primary worktree and all existing worktrees.

## 3. Correct the authorization documentation

Correct the migration numbering in the authorization package.

Migration 3 is charge integrity.

Migration 4 is financial reporting and rewrites the seven reporting functions.

Reconcile the data-impact and recovery sections with the actual migration contents.

Do not modify any migration solely to correct its description in documentation.

Capture the corrections in the final deployment closure report.

## 4. Exact authorized migrations

Apply only the following migrations, in filename order.

### Migration 1

20261129100000_security_deposit_transfers.sql

SHA-256:

63be9601d085fe1778f3e4e456254b449e60fb5c2cc6b84713f7a79fda00d03f

Size: 14,900 bytes.

### Migration 2

20261129100100_security_deposit_operations.sql

SHA-256:

96605fa5cf326af8de29958c893a9eb4573dbe3ad28599b7e0ba4bc81ae342ad

Size: 18,440 bytes.

### Migration 3

20261129100200_security_deposit_charge_integrity.sql

SHA-256:

1228834d46674d54bcc2e141560e42a9cbc698ad3ca5438e5e501a498c7d7350

Size: 6,653 bytes.

### Migration 4

20261129100300_security_deposit_reporting.sql

SHA-256:

d3de808865f405f70426f759d2c7c96466c25446cc295eda5a5cf16d068ee456

Size: 7,953 bytes.

### Migration 5

20261129100400_security_deposit_purge.sql

SHA-256:

40e424cb6b57cd96684abf47ad22ca8700760c1374e9a52dfe5741fea68ea6ac

Size: 3,117 bytes.

No other migration is authorized.

Do not modify any of the 148 previously applied migrations.

Do not change any authorized migration after checksum verification without obtaining new authorization.

## 5. Immediate pre-application verification

Before writing anything to hosted staging:

- Verify the linked project reference.
- Verify the remote staging and main branch references.
- Verify the current worktree and candidate source commit.
- Confirm all five migration checksums and file sizes.
- Confirm 153 local migrations and 148 hosted migrations.
- Confirm the five authorized migrations are the only pending migrations.
- Confirm no previously applied migration has changed.
- Confirm no seeds or role changes are pending.
- Repeat the read-only hosted preflight.
- Capture the latest business record counts and relevant financial totals.
- Confirm no ambiguous historical deposit records require reconciliation.
- Confirm all required database dependencies are present.
- Run the linked database push dry run.

The expected hosted baseline is five rentals, no deposit payments, no deposit requirements and no held-balance discrepancies.

If legitimate owner activity has changed the baseline, reconcile it explicitly.

Do not assume a changed baseline is harmless.

If project identity, checksums, migration ledger or material financial compatibility differs from the authorized package, stop.

## 6. Mandatory recovery preparation

Docker Desktop is now available.

Attempt a proper staging database backup using the approved staging connection and supported Supabase/PostgreSQL tooling.

Capture schema and data recovery evidence without exposing credentials.

Record:

- Backup location.
- File size.
- SHA-256 checksum.
- Timestamp.
- Backup scope.
- Command exit status.
- Known omissions.
- Restore-verification status.

Verify available Supabase platform recovery options where accessible.

Do not claim that a backup has been restore-tested unless a restore was actually performed.

Do not restore anything into hosted staging or production.

Independently capture the complete existing definitions of the seven reporting functions:

- report_business_summary
- report_financial_series
- report_fleet_performance
- report_rental_values
- report_customer_revenue
- organization_overview
- organization_financial_series

Capture all relevant overload signatures, owners, grants, security attributes, search paths and dependent view definitions.

Also capture the pre-application definitions of all other existing functions, triggers, policies and views affected by WP5.

This is mandatory because the reporting migration transforms live function definitions.

Capture the current migration ledger and relevant business-table baseline.

Keep recovery material outside Git and outside browser build directories.

If the database backup cannot be completed, do not silently substitute a JSON export and call it a backup. Report the limitation and stop for owner direction unless a usable platform recovery mechanism has been verified.

## 7. Apply the authorized migrations

After all pre-application gates pass:

```powershell
Set-Location 'E:\pevvy-wp5-security-deposits'
npx supabase db push --linked
npx supabase migration list --linked
npx supabase db push --linked --dry-run
```

Expected outcome:

- Migration application succeeds.
- 153 local migrations.
- 153 hosted migrations.
- Zero migration drift.
- No pending migrations.
- No seeds.
- No role changes.
- No business-record backfill.
- No payment reclassification.

If an unexpected warning, error or notice occurs, inspect the actual migration ledger and database state before proceeding.

Do not automatically rerun a partially completed migration operation.

Do not perform destructive rollback.

Do not delete applied migration history.

## 8. Hosted structural verification

Verify the actual hosted database after application.

Confirm:

- payments.deposit_transfer_id exists.
- payments.settles_line_item_id exists.
- Both columns are NULL on all pre-existing payment rows.
- rental_deposit_releases exists and is initially empty.
- Required foreign keys, indexes and constraints are valid.
- payments_guard_transfer_columns is enabled.
- payments_guard_transfer_void is enabled.
- rental_line_items_guard_deposit_reversal is enabled.
- All six deposit entry points are present with the intended signatures.
- Privileged functions have the correct SECURITY DEFINER boundaries.
- Search paths are fixed.
- Unauthorized public and anonymous execution is revoked.
- Tenant isolation and billing authorization remain enforced.
- Release authorization records cannot be directly mutated by browser roles.
- All seven reporting functions correctly distinguish internal transfers from external cash.
- customer_payment_ledger exposes the transfer association.
- rental_deposit_overview is present and tenant-isolated.
- organization_purge_tables includes rental_deposit_releases.
- Existing rental, charge, payment, contract, amendment and maintenance data is preserved.

Verify the deposit position for every existing rental.

Reconcile the pre-application and post-application business counts and financial totals.

Do not treat the presence of a function name or column alone as proof that its security or financial behavior is correct.

## 9. Hosted behavioral verification

Perform controlled hosted verification using isolated, rollback-only fixtures wherever possible.

Exercise the actual authorized application roles rather than relying exclusively on the PostgreSQL owner or service-role bypass.

Verify:

- Zero-deposit rentals.
- Required but uncollected deposits.
- Partial and full collections.
- Deposit deduction against an eligible charge.
- Rental outstanding balance reduction.
- Per-charge deduction ceiling.
- Tax and original charge preservation.
- Actual refund versus internal transfer classification.
- Pending refund authorization.
- Reserved funds unavailable for unrelated deductions or refunds.
- Cancellation of pending authorization.
- Recording the actual refund.
- Linked-payment reversal.
- Independent void of either transfer leg refused.
- Charge reversal refused while a linked deduction remains effective.
- Charge reversal succeeds after authorized deduction reversal.
- Staff collection permitted.
- Unauthorized staff deductions and refund operations refused.
- Cross-tenant access refused.
- Billing entitlement enforced.
- Counterfeit transfer association refused.
- Agency-level unsettled deposit visibility.
- Correct organization-level cash reporting.
- Existing WP1–WP4 financial and operational compatibility.

Verify that rollback-only test fixtures leave no persistent business records.

Do not repeat destructive concurrency races against existing hosted acceptance records.

The independent PostgreSQL verification already passed 8 scenarios and 27 assertions and should be preserved as evidence.

## 10. Staging frontend deployment

Only after hosted migration application and verification pass, publish the WP5 frontend.

The verified local artifact was built from 4cf1529 with:

- 200 artifact files.
- Guarded build exit 0.
- Manifest SHA-256:

e0591428041cf22ff91f8b7a27ebec8b3716631991925d49590026d62c58d427

- No production references.
- No private credentials.

Verify that the candidate source and build inputs remain unchanged.

If any build input changes, generate a fresh guarded staging artifact and record its source commit and full manifest checksum.

Do not reuse a stale artifact.

Use the approved staging browser publishable key and staging Supabase URL.

Do not weaken or bypass the existing build guard.

Publish only the reviewed WP5 changes to origin/staging through a safe fast-forward or reviewed integration.

Do not force-push.

Do not push or modify main.

Do not change Hostinger configuration or deployment bindings unnecessarily.

Do not deploy unrelated Edge Functions.

## 11. Verify the actual Hostinger deployment

Verify the live staging application at:

https://quantum-lavenderblush-buffalo-97.hostingersite.com

Hostinger rebuilds the frontend, so its asset hashes need not match the local build.

Verify actual release attribution using:

- Live index document.
- Referenced JavaScript and CSS assets.
- Reachable asset graph.
- WP5-specific release strings and functionality.
- Staging Supabase project reference.
- Absence of production project references.
- Absence of private credentials.
- Correct SPA route behavior.
- Asset content types.

Do not accept HTTP 200 alone as evidence of successful deployment.

The existing SPA fallback can return index.html for missing assets.

Confirm the live frontend is the WP5 release and not the previous hardening release.

## 12. Browser and responsive verification

No actual visual verification has yet been performed.

The four layout-contract tests are useful but are not browser evidence.

Where an authenticated browser session is available, inspect the Financials tab and the new deposit workflows at representative desktop, tablet and mobile widths.

Verify:

- Deposit figures remain readable.
- No horizontal page overflow.
- Long amounts are not misleadingly clipped.
- Long authorization reasons wrap correctly.
- Dialogs fit mobile screens.
- Controls remain accessible.
- Error messages remain readable.
- Existing Financials cards remain usable.
- Unauthorized controls are not presented to staff.

Capture actual screenshots where possible to:

E:\pevvy-car-rental-saas-main\Roadmap\Reports\Screenshots\SecurityDepositManagement

Do not fabricate screenshots or claim visual verification based on jsdom.

If authenticated browser access is unavailable, state that explicitly and retain these checks for owner manual acceptance.

Do not block an otherwise successful staging deployment solely because owner-authenticated browser access is unavailable.

## 13. Preserve accepted architecture decisions

Do not introduce a duplicate deposit ledger.

Preserve the atomic linked-payment architecture.

Preserve the distinction between:

- Required deposit.
- External collections.
- Internal deposit applications.
- Actual refunds.
- Held deposit liability.
- Authorized but unpaid refunds.
- Available uncommitted funds.

Retain refund authorization as an available workflow without introducing an unnecessary mandatory approval step where an authorized direct refund is already supported.

Keep general per-charge payment allocation under WP7.

Keep revenue recognition and profitability reporting decisions under WP8.

Record the requirement that future payment aggregates must distinguish internal deposit transfers from external cash movements.

Do not expand WP5 into WP7 or WP8.

## 14. Prepare owner acceptance

Update the existing WP5 acceptance plan to reflect the actual deployed interface.

Provide exact navigation instructions and identify the existing agency-level deposit visibility entry point.

Use a new staging rental for deposit acceptance.

Do not modify existing accepted rental records unnecessarily.

Provide the ten owner acceptance scenarios, including:

1. No deposit required.
2. Partial and full deposit collection.
3. No erroneous recollection after refund.
4. Deposit application to charges.
5. Refund authorization and cancellation.
6. Actual refund recording.
7. Deduction and charge reversal sequence.
8. Staff and manager permissions.
9. Agency-level unsettled deposit visibility.
10. Responsive appearance.

Clarify expected financial figures and distinguish the intermediate and final outstanding balances when reversing a deduction and subsequently reversing its charge.

Do not mark owner acceptance as passed before the owner performs it.

## 15. Mandatory reports and roadmap updates

Create:

E:\pevvy-car-rental-saas-main\Roadmap\Reports\PEVVY_SECURITY_DEPOSIT_MANAGEMENT_STAGING_DEPLOYMENT_CLOSURE.md

Update the existing WP5 implementation, verification, migration authorization and acceptance plan reports.

Update the canonical:

- MASTER_ROADMAP.md
- FEATURE_TRACKER.md
- ARCHITECTURE_DECISIONS.md
- PRODUCTION_RELEASE_MANIFEST.md
- PRODUCTION_RELEASE_CHECKLIST.md
- Acceptance register.
- Current development state and handoff records.

Archive this complete authorization prompt to:

E:\pevvy-car-rental-saas-main\Roadmap\Prompts\PEVVY_WP5_STAGING_APPLICATION_AND_DEPLOYMENT_AUTHORIZATION.md

For every mandatory deliverable, provide:

- Absolute file path.
- Physical existence confirmation.
- File size.
- Last modified timestamp.
- Full SHA-256 checksum.

Preserve historical reports as historical evidence.

Clearly distinguish pre-application, post-application and owner-acceptance states.

## 16. Completion boundary

Complete all authorized migration application, hosted verification and staging deployment activities in one execution.

Do not stop for another approval between successful migration verification and the authorized staging deployment.

Stop after presenting the deployed WP5 release and owner acceptance instructions.

WP5 status at that point:

IMPLEMENTED — DEPLOYED TO STAGING — AWAITING OWNER ACCEPTANCE.

Do not mark WP5 completed and accepted until the owner confirms the acceptance results.

Do not begin WP6.

Do not access production.

Do not modify main.

Production remains NO-GO.

Proceed now.
