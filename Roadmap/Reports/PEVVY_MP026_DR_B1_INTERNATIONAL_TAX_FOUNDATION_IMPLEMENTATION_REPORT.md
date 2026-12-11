# PEVVY MP-026 DR-B1 — International Tax Foundation Implementation Report

**Execution date:** 2026-12-11  
**Worktree:** `E:\pevvy-master-integration`  
**Branch:** `integration/master-roadmap`  
**Result:** **PASS — local B1 implementation and certification; staging deployment BLOCKED pending separate authorization**

## 1. Executive result

MP026-DR-B1 was executed within the authorized Core Product boundary. The local candidate now has an agency-owned tax definition model, exact ppm rate precision, immutable version history, controlled configuration RPCs, a tax-component snapshot table, reversal snapshot propagation, and an agency tax configuration interface.

The existing one-rate rental/invoice/settlement semantics were preserved. New rental creation is explicitly stopped when multiple active taxes or a rate that cannot be represented by the legacy basis-point path is configured. This prevents silent tax selection or precision loss before DR-B2 adds charge-level tax selection.

No hosted staging migration, push, frontend deployment, Edge Function deployment, Hostinger change, production access, Marketing change or WP8 action occurred.

## 2. Authorization and strict boundaries

The work followed the owner-approved MP026-DR-B1 directive. It was limited to local schema/migration development, tax configuration UI/API, backward-compatible integration, automated verification, disposable PostgreSQL verification, documentation and local commits.

The following were not changed: historical rental/payment/allocation/invoice/credit records, settlement logic, cancellation/no-show calculations, Products & Fees, public Optional Products, branch taxation, document compliance redesign, Marketing files/branches, Hostinger configuration and production.

## 3. Baseline and preflight

Preflight was performed in `E:\pevvy-master-integration` before source edits:

- Starting branch: `integration/master-roadmap`.
- Starting worktree: clean.
- Approved staging application ancestor: `22bffd9f0442e710d432e3f114d71da941415266`.
- Approved Supabase project: `yeklucfthspvejlkffln`.
- No unexpected source divergence was present.
- Marketing worktrees were inspected only for concurrent activity and were preserved untouched.

The expected documentation-only continuation had already advanced the local branch beyond the previously recorded checkpoint; no reset, rebase, branch switch or discard was performed.

## 4. Existing source inspection

The implementation was based on the existing contracts in:

- `supabase/migrations/20260813090100_tenancy.sql` and `20260813090600_rls.sql` for agency ownership and settings access;
- `supabase/migrations/20260815100000_rental_operations.sql` and `20261203100300_upfront_estimated_distance.sql` for rental line/tax arithmetic;
- `supabase/migrations/20261126130000_rental_charge_integrity.sql` for committed-line immutability and reversals;
- `supabase/migrations/20261203100000_rental_invoicing.sql` for immutable invoice snapshots;
- `supabase/migrations/20261206100400_mp026_authoritative_invoice_settlement.sql` for authoritative document settlement;
- `src/features/rentals/components/ContractTermsSection.tsx`, `src/features/workspace/api.ts` and `src/types/database.ts` for the existing settings UI/API/type contracts.

No existing agency tax catalogue or multi-tax charge-selection path existed. The legacy `organization_settings.tax_rate_bps` and `tax_label` fields remain compatibility fields for existing one-rate flows; new configuration is managed through the B1 tax definitions.

## 5. Owner-approved design decisions applied

- Taxes are centralized at agency level.
- Zero, one or multiple tax definitions are supported.
- Rates use exact fixed-scale integer precision.
- Independent taxes are represented; compound taxes remain deferred.
- Each definition can carry its own registration identifier.
- Future charge-level applicability is supported by the snapshot contract.
- Cancellation/no-show integration remains a DR-B2 concern.
- Existing ordinary-charge selection and historical financial semantics remain unchanged.
- No second financial ledger was introduced.

## 6. Schema implementation

Migration `20261211100000_mp026_dr_b1_international_tax_foundation.sql` adds:

- `public.organization_taxes`: stable agency-owned tax identity, code, archive state and ownership metadata;
- `public.organization_tax_versions`: append-only version rows with name, exact rate, registration identifier and effective interval;
- `public.rental_line_item_tax_snapshots`: future immutable per-charge component attribution, including the applied definition and calculated base/amount.

The tax identity and version tables have tenant keys and uniqueness constraints. Version rows are never overwritten by the update RPC; updates close the current version and append the next version.

## 7. Precision and rounding

The authoritative database scale is `rate_ppm bigint`, where `9.975%` is `99750`. The primitive `app.tax_component_minor(base_minor, rate_ppm)` performs decimal PostgreSQL numeric arithmetic and rounds half away from zero. Negative values are deterministic for reversal calculations.

The UI parser in `src/features/taxes/precision.ts` avoids binary floating point and accepts up to four decimal percentage places, preserving the B1 requirement of at least three. The old basis-point path is not used to represent an exact non-divisible ppm rate.

## 8. Configuration management interface

`src/features/taxes/components/TaxConfigurationPanel.tsx` is mounted in the existing Settings → Contract section. Administrators can add, version-update and archive definitions. The UI displays the exact rate, code, registration identifier and current version.

Configuration writes use the security-definer RPCs:

- `public.organization_tax_create`;
- `public.organization_tax_update`;
- `public.organization_tax_archive`;
- `public.organization_tax_list` for the tenant-scoped read model.

Each write checks administrator role and `app.billing_require_write`, and locks the agency row to serialize version creation.

## 9. Versioning and historical truth

Existing settings are metadata-seeded into a clearly labelled `legacy` definition for every agency settings row, including an explicit zero-rate compatibility definition where the legacy rate is zero. This backfill changes configuration metadata only; it does not rewrite rental, payment, invoice or credit records and does not claim a historical legal classification that was not recorded. New agency settings rows receive the same compatibility definition through an initialization trigger.

Version updates preserve the prior rate/name/registration identifier and create a new effective version. Archiving is non-destructive. Future posted lines can persist the applied definition rather than reading mutable current configuration.

## 10. Calculation primitives

The single authoritative B1 arithmetic primitive is `app.tax_component_minor`. There is no second JavaScript financial calculation engine. The frontend only parses and formats a user-entered configuration rate; live financial calculations remain in the existing database/rental contracts until DR-B2.

## 11. Snapshot infrastructure

`public.rental_line_item_tax_snapshots` is nullable by design at the conceptual level: absence of a row means a legacy line did not record component attribution, not that a historical component was invented. Future B2 lines can record multiple independent components with the exact applied rate, registration identifier, taxable base and tax amount.

An after-insert trigger copies and sign-mirrors snapshot components when a line is reversed. Legacy reversals have no snapshot rows and remain unchanged.

## 12. Backward compatibility and safety boundary

Existing rental/invoice/payment/settlement calculations were not rewritten. New rentals pass through `app.guard_legacy_tax_configuration`:

- zero active taxes remains compatible;
- one ppm rate divisible by 100 remains compatible with the existing bps path;
- multiple active taxes stop with an explicit DR-B2 message;
- one exact rate not representable in bps stops with an explicit precision message.

This prevents the old workflow from silently choosing one tax or rounding a configured exact rate.

## 13. Ordinary rental transactions

No ordinary charge tax-selection integration was claimed in B1. Existing one-rate rentals continue using their frozen `tax_rate_bps`/`tax_label` semantics. The new guard is deliberately placed at new-rental creation, where it prevents unsupported multi-tax configuration from entering the legacy transaction path.

DR-B2 remains responsible for selecting independent taxes per charge and wiring those selections into ordinary, cancellation and no-show paths.

## 14. Cancellation and no-show

No cancellation/no-show financial calculation was changed. Existing cancellation/no-show behavior remains the current compatibility contract. The B1 snapshot and configuration primitives provide the future common contract, but no tax is silently applied to cancellation or no-show fees.

## 15. Invoices, credit notes and settlement

No invoice PDF, invoice ledger, credit-note or settlement calculation was redesigned. Existing authoritative document settlement remains intact. B1 only creates the future tax component storage contract; document tax compliance remains deferred to DR-B3.

## 16. Security model

Configuration mutations are security-definer functions with a fixed `search_path`, administrator authorization, agency write-state enforcement and agency-row locking. Anonymous execution is revoked. Direct authenticated table write grants are revoked for the new configuration/snapshot tables.

## 17. RLS, grants and tenant isolation

The new tables have RLS enabled and no direct authenticated write policies. The list RPC first checks `app.is_org_member`; mutation RPCs check `app.has_min_role` and `app.billing_require_write`. Composite tenant keys prevent a tax definition or version from being associated with another agency’s identity. Snapshot tenant isolation derives through the referenced rental line item and its RLS-protected agency relationship; snapshots intentionally do not duplicate an organization key.

## 18. Migration safety

The migration is forward-only and additive. It has no destructive DDL, no historical financial backfill, no ledger duplication and no data reallocation. Existing configuration metadata is seeded as a zero/legacy compatibility definition without changing financial records; new agencies are initialized by the same metadata-only trigger.

## 19. Automated regression evidence

The new focused suite is `supabase/tests/mp026-dr-b1-tax-foundation.test.ts`:

- exact `9.975%` representation and decimal rounding: PASS;
- positive and negative component arithmetic: PASS;
- immutable version append/update behavior: PASS;
- multiple-tax DR-B2 stop boundary: PASS;
- anonymous RPC denial: PASS.

Focused verification after the final source corrections: **8 files / 247 tests PASS**, including the B1 suite, rental suite, permission matrix, account-closure purge/runner, analytics security, billing gating, booking-lead purge and customer-communications coverage.

## 20. Canonical regression baseline

The final canonical run completed **264 files / 5,496 tests PASS**. The intentional growth of one test file and three tests was recorded in `scripts/test-baseline.json`; `node scripts/check-test-files-ran.mjs` then passed with all 264 files and 5,496 tests accounted for.

## 21. Real PostgreSQL concurrency verification

The established disposable PostgreSQL harness was run with independent sessions after the migration was added:

- 5 concurrency files PASS;
- 26 tests PASS;
- invoice numbering, payment allocation, payments, rental creation and MP-026 invoice lifecycle all passed;
- disposable PostgreSQL was stopped and removed by the harness.

This validates that the additive migration chain remains compatible with the real PostgreSQL concurrency environment. It does not claim a DR-B2 multi-tax transaction race, because that path is intentionally not implemented in B1.

## 22. TypeScript and lint

- `npx tsc --noEmit`: PASS.
- Targeted ESLint for changed TypeScript files: PASS, 0 errors.
- Existing repository-wide warning baseline was not reclassified as B1 defects.

## 23. Formatting and whitespace

- Prettier check for changed TypeScript/test files: PASS.
- `git diff --check`: PASS.

## 24. Guarded build

`npm run build:staging` was invoked after the source commit. The guard refused to build because this local process did not contain the required approved staging URL and publishable browser key (`approved-staging-url-required`, `browser-publishable-key-required`). No bypass, synthetic credential, staging deployment or hosted action was used.

The previously recorded guarded build evidence for the accepted MP-026 application candidate remains historical evidence only and does not certify this new B1 candidate.

## 25. Independent review and assumptions

No separate independent reviewer was available in this execution. The implementation was self-reviewed against the existing rental integrity, settings RLS, invoice settlement and migration replay contracts, and the automated security, closure, concurrency and regression evidence above was rerun. This is a qualification, not an independent-review PASS. The main assumption is that DR-B2 will use the new snapshot table for charge-level application and will not infer new tax components from legacy rows. No jurisdiction, compound-tax or historical legal classification was assumed.

## 26. Candidate, ancestry and worktree

Local source candidate commits: `4600b791360926aaa484a61f504583b0306639a3` (`feat: add MP-026 international tax foundation`), `b464faf` (`fix: close tax foundation security boundaries`) and `0c5a7f4` (`test: record DR-B1 regression coverage`).

- Source candidate `HEAD`: `0c5a7f47b06a094f1209a4da36424bfd302bce2f`.
- Documentation after the source candidate is documentation-only; the live final
  `HEAD` is recorded by the execution checkpoint and final handoff below.
- `origin/staging`: `22bffd9f0442e710d432e3f114d71da941415266`.
- Source candidate ahead/behind: `7/0` from the staging baseline.
- Candidate ancestry check: PASS; staging baseline is an ancestor.
- Worktree at final documentation `HEAD`: clean.
- No push was performed.

## 27. Limitations and deferred work

The following remain explicitly outside B1:

- charge-level selection in ordinary rental, cancellation and no-show transactions;
- compound-tax ordering and jurisdiction rules;
- branch-specific tax jurisdictions;
- Products & Fees and customer-facing Optional Products;
- invoice/credit-note tax breakdown and document compliance;
- hosted Supabase migration, staging deployment and owner visual acceptance;
- production, Marketing and WP8.

## 28. Deployment readiness and stop state

**Local B1 technical result: PASS.** The migration and application candidate are locally certified to the evidence above.

**Staging deployment result: BLOCKED / NOT AUTHORIZED.** The migration must not be applied to the approved Supabase project, and the frontend must not be pushed or deployed, until a separate owner directive supplies deployment authorization and the required staging credentials/evidence. Production remains unauthorized, Marketing remains on hold and WP8 remains gated.

Required implementation report path:

`E:\pevvy-master-integration\Roadmap\Reports\PEVVY_MP026_DR_B1_INTERNATIONAL_TAX_FOUNDATION_IMPLEMENTATION_REPORT.md`
