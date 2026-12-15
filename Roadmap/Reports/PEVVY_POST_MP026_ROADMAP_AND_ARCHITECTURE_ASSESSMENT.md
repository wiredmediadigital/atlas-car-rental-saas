# PEVVY Post-MP-026 Roadmap and Architecture Assessment

**Assessment date:** 2026-12-11
**Overall result:** **PASS — read-only assessment complete; implementation remains unauthorized**
**Workstream:** Core Product
**Worktree:** `E:\pevvy-master-integration`
**Branch:** `integration/master-roadmap`
**Accepted staging application SHA:** `22bffd9f0442e710d432e3f114d71da941415266`
**Approved staging Supabase project:** `yeklucfthspvejlkffln`

This report records repository-backed architecture findings and documentation reconciliation only. No application source, migration, dependency, configuration, financial record, Marketing worktree, staging deployment or production system was changed.

## 1. Executive summary

MP-026 remains formally closed as **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**. The accepted financial architecture is preserved: `public.invoice_ledger.settled_minor` is document-attributable settlement, while rental-level receipt totals and customer credit remain separate.

The four deferred requirements are not equally mature:

| Requirement | Assessment | Recommended boundary |
|---|---|---|
| `MP026-DR-A` Customer Rental Eligibility & Do Not Rent | **Feasible, materially missing**. Driving-licence compliance exists, but rental eligibility/restriction state and server-side enforcement do not. | Separate Core Product package, aligned with WP9 Rental Exceptions or a separately authorized package. |
| `MP026-DR-B` Cancellation/no-show fee taxation | **Feasible, narrow extension**. Existing Contract terms already own agency tax rate/label; cancellation fees currently hard-code `is_taxable = false`. | Extend the existing Contract terms surface and fee posting path; no duplicate tax engine. |
| `MP026-DR-C` Credit-note tax breakdown/document compliance | **Partially supported, materially incomplete for partial/mixed credits**. Immutable invoice snapshots contain tax and line data, but credit-note creation stores an amount and the full original snapshot rather than an explicit credited-line allocation. | Separate financial-document package after owner decisions on line allocation and jurisdiction scope. |
| `MP026-DR-D` Agency Custom Charges & Extras Catalogue | **Conceptually reusable, catalogue layer missing**. Manual charges, taxability and many charge kinds exist; reusable agency catalogue, structured category snapshot and safe pricing-basis execution do not. | Phase 1 catalogue/manual selection; Phase 2 quotation/public booking only after separate authorization. |

The recommended next separately authorized implementation directive is **`MP026-DR-B`**, because it is the smallest financial extension, reuses the existing Contract terms UI and charge engine, and establishes the tax-policy boundary needed by later credit-note and catalogue acceptance. `MP026-DR-A` may proceed independently if operational risk controls are prioritized.

## 2. Verified Git and worktree baseline

| Check | Result |
|---|---|
| Worktree and branch | `E:\pevvy-master-integration`, `integration/master-roadmap` |
| Current documentation HEAD | `175ba3a49e473260663c93708196a7a193f4c10f` |
| Worktree status | Clean; no unexpected source changes |
| Remote staging | `origin/staging` = `22bffd9f0442e710d432e3f114d71da941415266` |
| Accepted application ancestry | Accepted SHA is an ancestor of current documentation HEAD and remote staging |
| HEAD relationship | Current HEAD is two commits ahead of `origin/staging`, consisting of local documentation commits only |
| Registered worktrees | Reviewed with `git worktree list --porcelain`; no worktree was reset, cleaned, stashed, rebased, merged or overwritten |
| Marketing metadata | Registered Marketing worktrees remain preserved; only registered path/branch/HEAD metadata was inspected |
| Concurrent release activity | No staging ref change or unexpected application revision observed during preflight. Marketing remains ON HOLD under the accepted release-control record. |

Registered Marketing worktrees include `marketing/m0-project2-execution-20261205`, `integration/marketing-m1-4a-r1-5` and `marketing/m1-priority-country-pages`. Their contents were not accessed or modified.

## 3. MP-026 closure reconciliation

The authoritative current state is:

- MP-026: **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**.
- Accepted staging application SHA: `22bffd9f0442e710d432e3f114d71da941415266`.
- Canonical regression: 263 files / 5,493 tests passed.
- Targeted final-presentation regression: 72/72 passed.
- Owner acceptance: 7 scenarios, 6 PASS and 1 QUALIFIED PASS.
- Authenticated security harness: 11/11 PASS.
- Real PostgreSQL concurrency: 3/3 PASS.
- Independent overpaid settlement attribution: 1/1 PASS.
- Marketing: **ON HOLD**.
- Production: **UNAUTHORIZED**.
- WP8: **GATED pending separate owner authorization**.

The accepted overpaid scenario remains `RNT-2026-00019` / `INV-00029`: `$240.00` rental receipt, `$100.00` replacement invoice, `$100.00` document settlement, `$0.00` outstanding, `$140.00` customer credit and `Paid`. The authoritative source is `public.invoice_ledger.settled_minor` from `supabase/migrations/20261206100400_mp026_authoritative_invoice_settlement.sql`; `src/features/invoices/download.ts` consumes the document settlement for PDF output.

Historical reports retain superseded blocked, pre-deployment and owner-handoff states. The Formal Owner 2 sections and this report are the current status. No automated rasterized PDF inspection is claimed.

## 4. Existing architecture inventory

| Domain | Confirmed existing capability | Repository evidence |
|---|---|---|
| Customer identity | Agency-scoped customers, multiple identification documents, private document storage, normalized duplicate detection | `supabase/migrations/20260814120000_customer_identity.sql`, `20260814120100_customer_read_models.sql`; `src/features/customers/identity.ts`, `api.ts` |
| Driving compliance | Driver-licence presence and expiry states: eligible, expired, no licence, expiry unknown | `src/features/customers/identity.ts` (`driverEligibility`); `src/features/customers/components/CustomerBadges.tsx` |
| Customer money | Per-currency outstanding balance, financial summary, customer credit record/apply flows | `public.customer_directory`, `public.customer_financial_summary`; `src/features/customers/api.ts`, `CustomerMoneyPanel.tsx`; `supabase/tests/customer-credit.test.ts` |
| Duplicate customers | Warning/probe path; agency-scoped duplicate RPC; no automatic merge | `public.find_customer_duplicates`; `DuplicateWarning.tsx`, `CustomerForm.tsx`; `supabase/tests/customers.test.ts` |
| Rental creation | One-transaction `public.rental_create` with primary/additional drivers, pricing terms, extras, idempotency and optional confirmation | `supabase/migrations/20261203100400_rental_create.sql`; `src/pages/rentals/RentalNewPage.tsx` |
| Booking conversion | Authenticated manager conversion from `booking_leads` to customer and reserved rental | `public.convert_booking_lead`; `supabase/migrations/20261113100500_booking_lead_conversion.sql` |
| Public booking | Public lead/request and rate paths; conversion is a separate staff operation | `supabase/functions/public-booking/index.ts`, `_shared/public-booking.ts`, `20261113100100` through `20261113101400` migrations; public-booking tests |
| Rental lifecycle | Database-enforced draft/reserved/active/completed/cancelled transitions, checkout, return and extension paths | `supabase/migrations/20260815100000_rental_operations.sql`, `20261128100000_rental_lifecycle_authorization.sql`; `ExtendDialog.tsx`, `HandoverDialog.tsx`, `ReturnReconciliation.tsx` |
| Charges | Signed `rental_line_items`, fixed quantity/unit/amount, per-line taxability, reversals and derived rental totals | `supabase/migrations/20260815100000_rental_operations.sql`, `20261126130000_rental_charge_integrity.sql`; `AddChargeForm.tsx`, `pricing.ts` |
| Contract terms/tax | Agency Contract terms UI with tax rate and label; rental and document snapshots preserve historical values | `ContractTermsSection.tsx`; `20260815100100_rental_contracts.sql`; `20261203100400_rental_create.sql` |
| Invoices/credit notes | Immutable invoice snapshots, one-live-invoice/replacement guards, credit and Void RPCs, PDF snapshot renderer | `20261203100000_rental_invoicing.sql`, `20261206100300_mp026_invoice_eligibility.sql`; `snapshot.ts`, `invoice-document.tsx`, invoice tests |
| Reports/WP8 | Existing payment/cost read models, distance revenue, fleet profitability and deposit reporting | `20260820100000_report_read_models.sql`, `20261203100900_fleet_profitability.sql`; `src/pages/reports/ReportsPage.tsx`; `supabase/tests/reports.test.ts`, `fleet-profitability.test.ts` |

## 5. Requirement A — Customer Rental Eligibility & Do Not Rent

### Confirmed existing functionality

Customer records contain agency identity, notes, archived state and document relationships. `public.customer_directory` exposes `notes`, driver-licence facts, rental context and an unambiguous outstanding balance; it refuses to add balances across currencies. `public.customer_financial_summary` exposes per-currency charged, paid, outstanding and held-deposit positions. Customer credits are written through `customer_record_credit` and `customer_apply_credit`, not by direct UI arithmetic.

Driving eligibility is separate and currently means licence compliance. `driverEligibility()` returns `eligible`, `expired`, `no-licence` or `expiry-unknown`; the UI labels the positive state **Can drive**. This is not a rental-risk or customer-conduct state.

Duplicate detection is reusable but intentionally advisory for contact matches. `find_customer_duplicates` is tenant-scoped, reports match reasons and does not merge records. Document number uniqueness is hard-enforced across archived records.

### Confirmed missing functionality and enforcement gaps

The inspected source and migrations contain no customer rental-eligibility state, structured restriction reason, immutable restriction-event table, manager restriction/removal RPC, customer restriction badge/filter or server-side Do Not Rent gate. An outstanding balance is displayed and reportable, but it is not a rental restriction; this is correct and must remain so.

`public.rental_create` accepts `p_customer_id`, `p_primary_driver_id` and `p_additional_driver_ids`, then writes `rentals` and `rental_drivers` in one transaction. Its existing guards cover organization membership, pricing, availability and billing authorization, not customer rental eligibility. `convert_booking_lead` creates or finds the customer and creates a reserved rental, but no rental eligibility state is present to enforce. Public booking should remain a lead/request path; eligibility should be enforced when staff converts or confirms a rental, not by silently blocking a public request with no agency-scoped customer identity.

Existing driver-availability controls protect overlapping assignments at checkout/driver reservation, but they do not establish a customer-level rental restriction. Extension and checkout are contractual operations and must not be blocked by a newly created customer restriction.

### Feasible architecture

Use a separate agency-scoped current-state table and append-only event history, rather than adding a boolean to `customers`:

- current state: one row per `(organization_id, customer_id)` with `status` (`can_rent`, `flagged`, `restricted`, `do_not_rent`), structured reason, mandatory explanation, review/expiry dates, optional rental/incident references, actor and timestamps;
- history: immutable action events for set, change, review, expire and remove, with before/after status, reason, explanation, actor and source;
- tenant keys and RLS on both tables; manager authorization for `restricted`/`do_not_rent` actions and removal; ordinary staff may receive warning-only visibility according to role policy;
- profile badge and customer-list filter sourced from the current state; financial panels continue to call authoritative customer financial functions;
- rental enforcement in the database-owned write paths: `rental_create`, confirmation, booking-lead conversion and any other new-rental RPC. Public requests remain non-rental leads until conversion.

The transaction must lock/recheck the agency-scoped customer restriction state while creating or confirming the rental, so a restriction update cannot race a new rental authorization. Existing rentals, returns, checkout completion, payment collection, refunds, credit notes, Void eligibility and historical document reads must remain allowed. No automatic restriction should be derived solely from `balance_due_minor`; overdue debt, active-rental balance and ordinary account credit require separate semantics.

### Roadmap placement

`MP026-DR-A` fits the existing WP9 Rental Exceptions theme, but the breadth of customer profile, list and all-entry-point enforcement may justify a separate Core Product package. It should be implemented before adding new public booking or catalogue entry points that could create new rentals. It is not authorized by this assessment.

## 6. Requirement B — Configurable cancellation and no-show fee taxation

### Confirmed existing functionality

The existing Contract terms settings already contain `tax_rate_bps`, `tax_label`, `contract_terms`, `terms_version` and policy text. `ContractTermsSection.tsx` edits the same agency settings surface. New rentals receive `tax_rate_bps` and `tax_label`; `rental_line_items.is_taxable` controls which lines enter `app.recalculate_rental_totals`' taxable base. Issued contracts and invoice snapshots freeze their terms, line taxability, rate and label.

Cancellation/no-show accounting is already centralized. `app.settle_cancelled_rental` reverses prior lines and posts a `cancellation_fee` line. `public.rental_record_no_show` records `no_show_at` and calls `public.rental_cancel`, so no-show does not need a second charge ledger. The current fee line explicitly sets `is_taxable = false` in `supabase/migrations/20261126130000_rental_charge_integrity.sql`.

### Architectural finding

The requirement is a narrow extension of existing Contract terms and charge posting, not a new tax engine. The current `organization_settings_bump_terms` trigger increments `terms_version` for wording/policy fields but not for `tax_rate_bps` or `tax_label`. A future implementation must decide whether fee-tax policy gets its own version or is deliberately included in a broader terms/tax version; silently treating the wording-only version as a complete tax-policy version would be misleading.

Recommended design for a separately authorized implementation:

1. Add independent `cancellation_fee_taxable` and `no_show_fee_taxable` settings to the existing agency Contract terms surface, defaulting to `false` to preserve current behavior.
2. Add an explicit tax-policy version/audit boundary, or extend the existing version trigger with an owner-approved meaning that includes these settings.
3. Have the existing `app.settle_cancelled_rental` read the applicable policy for the agency and write the resulting `is_taxable` value on the new fee line. `rental_record_no_show` continues to reuse the same path.
4. Preserve the fee line's taxability through reversal; a fee amendment must reverse the old line exactly and create a new line under an explicitly decided policy/override rule.
5. Leave existing line items, rentals, invoices and credit notes unchanged. New fee lines carry their tax treatment as an immutable financial fact.

The existing totals engine already produces the illustrative 20% outcomes from line taxability: untaxed cancellation `$100 + $0 = $100`, taxable cancellation `$100 + $20 = $120`, and the same two no-show cases. A previously paid `$240` customer would have `$120` excess after a taxable `$120` obligation; an unpaid customer would have `$120` outstanding. These are acceptance fixtures only, not authorization to create staging data.

## 7. Requirement C — Credit-note tax breakdown and document compliance

### Confirmed existing functionality

Issued invoices store a frozen `snapshot` in `public.rental_invoices`; the renderer reads the snapshot rather than live customer, rental or agency rows. `InvoiceSnapshot` includes agency/customer/rental identity, line items with `is_taxable`, totals with tax rate/label/tax amount, deposit and payment-at-issue fields. Issued document fields are guarded immutable.

`rental_credit_note_issue` is manager-gated, requires an issued invoice and reason, caps successive credits at the original invoice total, assigns a credit-note number/version and stores the original invoice snapshot plus the credited amount. This preserves invoice identity and successive-credit accounting.

### Confirmed gap

`CreditNoteSnapshot` currently models the original document reference, reason, amount and embedded original `InvoiceSnapshot`; it does not model an explicit credited line selection, credited quantity, credited taxable subtotal or credited tax amount. The RPC also receives `p_amount_minor`, not a line-allocation structure. Therefore the immutable original snapshot is sufficient to preserve what the original invoice said, but it is not by itself sufficient to prove the tax composition of an arbitrary partial or mixed-taxability credit without an agreed allocation rule.

### Recommended architecture

Extend the existing credit-note snapshot/document path in a separately authorized package:

- select or deterministically allocate original invoice lines under an owner-approved rule;
- freeze credited line references, quantities, signed amounts, original `is_taxable`, original tax rate/label, taxable credited subtotal, untaxed credited amount, tax amount and total in the credit-note snapshot;
- use original snapshot values, never current agency settings, for historical credit treatment;
- lock the invoice and existing issued credits while computing remaining creditable amount; preserve successive-credit rounding and reject over-crediting;
- retain original invoice and rental/contract references, agency/customer snapshots, reason and issue date;
- render the frozen credit-note data through the existing PDF adapter/document renderer;
- distinguish financial-document completeness from statutory VAT/GST/HST compliance, which requires jurisdiction-specific owner/legal decisions.

Full credits can reuse all original lines. Partial credits require a policy decision: explicit staff line allocation is more auditable; deterministic proportional allocation is more automatable but creates rounding and commercial-policy consequences. No implementation should infer missing historical tax values or rewrite existing documents.

## 8. Requirement D — Agency Custom Charges & Extras Catalogue

### Identifier check

`MP026-DR-D` is not used elsewhere in the inspected repository. It is registered by this assessment as a proposed/deferred closure identifier, not as a work-package activation.

### Confirmed existing functionality

The current charge vocabulary includes `additional_driver`, `delivery`, `collection`, `child_seat`, `insurance`, `cleaning`, `late_return`, `fuel`, `damage`, `adjustment`, `discount`, `toll`, `traffic_violation`, `administrative_fee` and `other`, with `cancellation_fee` and `distance` represented in the shared pricing type. `AddChargeForm.tsx` supports a required description, fixed amount, quantity `1` and an explicit “Include in the tax base” choice. The database stores quantity, unit amount, signed amount, currency and `is_taxable` in `rental_line_items`; totals are derived from those lines.

`public.rental_create` accepts extras as JSON and writes them into the existing line-item ledger. Public booking lead conversion currently creates the rental/base line and primary driver; it does not select a reusable extras catalogue. No agency catalogue table, catalogue-item lifecycle, reusable pricing basis, structured custom-charge category snapshot or catalogue/reporting join was found.

### Recommended staged design

**Phase 1 — agency catalogue and manual rental selection:** add an agency-scoped catalogue using existing organization settings/authorization patterns. Proposed fields are name, description, category, default price, pricing basis, default taxability, active/archived state, and an immutable version/update audit. Selecting an item must copy its name, description, category, price, quantity, taxability and catalogue version into the rental charge context; subsequent edits or archival must not alter issued rentals or documents.

**Phase 2 — quotation, booking, mandatory surcharge rules and public booking:** separate authorization is required. Public booking currently has its own lead/rate/containment paths and should not be coupled to a staff-only catalogue until pricing, customer eligibility, tax and tenant-isolation contracts are proven.

Pricing-basis assessment:

| Basis | Existing reuse | Assessment |
|---|---|---|
| Fixed amount | `rental_line_items.unit_amount_minor` / `amount_minor`, `AddChargeForm`, `rental_create` extras | Reusable in Phase 1 after server-side catalogue lookup and snapshotting. |
| Manually entered amount | Existing Add Charge flow | Reusable immediately as the current manual path; catalogue selection should remain optional. |
| Per unit | Existing `quantity` column and line total shape | Reusable only after a server-side quantity/amount invariant is added; do not trust browser-computed totals. |
| Per day | Rental `billable_days` and pricing engine exist, but extras currently do not derive amount from a basis | Requires an explicit server-side pricing extension and acceptance tests. |

Do not create a parallel charge ledger, pricing engine, tax engine, insurance subsystem or payment system. Security deposits remain in the deposit domain and must never become rental revenue through the catalogue. Reporting needs a durable category/catalogue snapshot because the current `kind` enum plus free-text description cannot provide stable custom category reporting after catalogue edits.

## 9. Existing versus missing functionality matrix

| Capability | Status | Evidence / consequence |
|---|---|---|
| Driving licence compliance | Existing | `driverEligibility`, customer document expiry; not rental eligibility. |
| Rental eligibility state | Missing | No customer restriction table, enum, badge, filter or RPC found. |
| Customer financial visibility | Existing | `customer_directory`, `customer_financial_summary`, credit RPCs. |
| New-rental server enforcement | Existing lifecycle gates, missing customer restriction gate | `rental_create` and booking conversion are the correct enforcement boundaries. |
| Agency tax rate/label | Existing | Contract terms/settings and rental snapshots. |
| Cancellation/no-show fee tax configuration | Missing | Fee posting hard-codes `is_taxable = false`. |
| Per-line taxability and reversal preservation | Existing | `rental_line_items`, integrity triggers and totals function. |
| Immutable invoice snapshot | Existing | `rental_invoices.snapshot`, immutable trigger, renderer adapter. |
| Explicit partial credit tax allocation | Missing | Credit RPC accepts amount only; credit snapshot lacks credited-line data. |
| Manual custom charges | Existing | `AddChargeForm`, existing charge kinds and line ledger. |
| Reusable agency catalogue | Missing | No catalogue table or lifecycle found. |
| Fixed/manual pricing basis | Partially existing | Existing line shape supports it; catalogue lookup and server enforcement do not. |
| Per-day/per-unit catalogue pricing | Missing/partial | Requires server-side computation and invariant. |
| Custom-charge reporting classification | Missing | Existing reports classify known ledger/payment/expense domains, not catalogue categories. |
| WP8 reports | Existing but gated | `report_distance_revenue`, expense/report read models and fleet profitability exist; owner authorization remains absent. |

## 10. Proposed reusable architecture

The safest extension is a set of thin, tenant-scoped additions around existing authoritative paths:

1. Customer restriction state/events and manager RPCs, enforced by existing rental creation/confirmation RPCs.
2. Contract-term tax-policy settings consumed by the existing cancellation settlement function and existing line-tax/totals engine.
3. Credit-note allocation snapshot data consumed by the existing invoice/credit-note renderer and immutable document table.
4. Agency catalogue records feeding the existing `rental_line_items` ledger, with selected-item snapshots and server-side pricing.
5. Reporting additions reading the same rental line, invoice, payment, expense and deposit sources; no second financial ledger.

These should remain independently deployable and independently accepted. B and C share tax/document semantics but need not be one migration or release. D should not block a narrow B release, and A should remain operationally independent from financial-document changes.

## 11. Database, RPC, UI and financial impact assessment

| Area | Required future impact | Boundary |
|---|---|---|
| Database | New tenant-scoped restriction tables/events; tax-policy settings; catalogue records; possible line/credit snapshot fields | Future migrations only; none created here. |
| RPC | Restriction set/remove/read, rental-create/confirm gates, tax-policy-aware cancellation, credit-note line allocation, catalogue selection/pricing | Keep security checks in database-owned write paths; preserve idempotency and row locks. |
| UI | Customer badges/filters/restriction dialogs; Contract terms toggles; credit-note allocation/tax breakdown; catalogue manager and Add Charge selection | Reuse existing pages/components; no new page or component was implemented. |
| Financial | New fee taxability and credit composition must flow through existing signed line totals, snapshots, allocations and credits | Existing historical records remain immutable; no display-only cap or independent ledger. |
| Reporting | Add stable custom-charge category and credited-tax attribution only after source snapshots exist | Preserve one row per currency and cash/position distinctions. |

## 12. Security and tenant-isolation considerations

- Every new current-state, event, tax-policy and catalogue record must carry `organization_id`; use composite tenant foreign keys where records reference customers, rentals, incidents or catalogue items.
- RLS and authenticated-only grants must follow existing `app.is_org_member`, `app.has_min_role`, `security_invoker` and private-storage patterns.
- Manager authorization is required for restriction/removal, fee-tax policy changes, credit-note issue and catalogue administration according to the final owner role decision.
- Public booking must never receive internal restriction notes, financial summaries, catalogue administration data or unrestricted customer identifiers.
- Restriction checks must be server-side and race-safe. UI warnings are not authorization.
- Catalogue selection must not trust client-supplied price, taxability, category or organization ID; the RPC must resolve active catalogue data and snapshot it.
- Credit-note allocation must lock the original invoice and issued-credit position to prevent concurrent over-crediting.

## 13. Historical-data and snapshot integrity

Confirmed immutable boundaries include `rental_contracts.snapshot`, `rental_invoices.snapshot`, issued-document immutability, signed rental lines and exact reversal tax treatment. The future work must preserve these rules:

- restrictions affect future new-rental authorization only; returns, collections, refunds, corrections, history and documents remain accessible;
- tax-policy changes affect newly posted cancellation/no-show lines only; old lines and documents retain their stored taxability;
- catalogue edits/archival affect future selections only; selected rental line and document snapshots retain their original description, price, category and tax treatment;
- credit notes copy original tax facts and line references into their own snapshot; current agency tax settings cannot rewrite history;
- tenant-scoped purge/account-closure behavior must include all new tables and event history according to the existing account-closure architecture.

## 14. WP8 dependency analysis

WP8 has existing implementation, including payment-based fleet performance, charge-ledger distance revenue, expense ledger/category/vehicle attribution, incident cost and one-row-per-currency reporting. `20261203100900_fleet_profitability.sql` explicitly distinguishes cash/payment revenue from charge classification and prevents multi-currency addition.

Potential dependencies:

- **Charge classification:** D requires a stable custom category snapshot before WP8 can report custom-charge revenue by category.
- **Tax-exclusive revenue:** B and C require an agreed net/tax attribution model before WP8 reports tax-exclusive revenue for exception fees or credits.
- **Cancellation/no-show revenue:** existing cancellation fee lines are visible to rental totals, but taxability is currently always false.
- **Credit notes/customer credits/refunds:** existing invoice/payment ledgers distinguish document credit, rental payment and customer excess; C must expose credited tax composition without double-counting cash.
- **Payment allocations/deposits:** existing allocation and security-deposit domains must remain separate from revenue; deposits are not charges.
- **Cash versus accrual:** current report read models explicitly distinguish payment flows from positions and expenses. New requirements must not collapse those definitions.

Conclusion: B/C/D are not all hard prerequisites for the already-built WP8 screens, but they are prerequisites for certifying new WP8 metrics that claim complete tax, custom-charge or credit-note classification. WP8 remains gated and no implementation begins here.

## 15. Marketing release-control implications

The accepted Core Product staging baseline is `22bffd9f0442e710d432e3f114d71da941415266`. Marketing remains **ON HOLD**. The preserved Marketing worktrees were not accessed beyond registered metadata, and no merge, rebase, rebuild, promotion or deployment occurred.

The appropriate future reconciliation point is after this assessment is accepted and before any separately authorized Marketing promotion: compare the preserved Marketing candidate against the accepted staging SHA, review its own release-control/provenance/indexing evidence, and resolve any cross-workstream file or deployment ownership conflict. That comparison requires separate owner authorization and is not performed by this assignment.

## 16. Recommended implementation sequence

The prompt's proposed sequence is a useful dependency outline but should be refined as follows:

1. MP-026 closure — complete and preserved.
2. This roadmap reconciliation and architecture assessment — complete after commit.
3. Owner decisions for A-D: restriction role semantics, tax-policy versioning/fee amendments, credit allocation policy, catalogue category/pricing basis and WP8 metric definitions.
4. `MP026-DR-B` Contract terms cancellation/no-show tax settings — recommended next financial package; default false, existing UI/path, historical-safe.
5. `MP026-DR-C` credit-note line/tax breakdown — independent document package using original snapshots.
6. `MP026-DR-D` catalogue Phase 1 — agency catalogue and manual rental selection, with stable line/category snapshots. It may run in parallel with C only if shared tax/snapshot contracts are frozen first.
7. `MP026-DR-A` customer rental eligibility — separate operational package; implement before expanding public/new-rental entry points that need the restriction gate.
8. Focused owner acceptance for each package; update WP8 dependency contracts.
9. Separately authorized Marketing reconciliation and controlled release.
10. WP8 implementation/certification only after owner authorization and metric dependencies are resolved.
11. WP9 Rental Exceptions and WP10 Customer Communications according to the master roadmap.
12. Production hardening and certification under its own release package.

This is a recommendation, not activation or authorization of any work package.

## 17. Proposed automated and manual acceptance scenarios

### A — eligibility

- Each status is agency-scoped and visible only through authorized roles.
- Flagged permits new rental with a warning; restricted requires manager approval; Do Not Rent blocks new rental creation and confirmation.
- The block is enforced through direct RPC, UI, calendar creation, booking-lead conversion and additional-driver paths, not only one page.
- Existing rental checkout, return, payment, refund, credit, Void/document history and correction remain available.
- Concurrent restriction and rental creation serializes deterministically.
- Expiry/review/removal writes immutable events; customer notes remain separate from structured restriction reason.
- Outstanding balance alone never changes eligibility.
- Tenant A cannot read or use Tenant B's restriction or customer record.

### B — taxation

- Four 20% scenarios: taxable/untaxed cancellation and taxable/untaxed no-show, with exact fee/tax/total values.
- Existing rentals and issued documents remain byte/data-equivalent in financial meaning after a setting change.
- Fee amendment reverses the original line exactly and preserves its original taxability; the new line follows the approved policy/override rule.
- Invoice and credit-note snapshots carry the fee's line taxability and original rate/label.
- Manager authorization, tenant isolation, idempotency and concurrent cancellation/no-show behavior pass.

### C — credit notes

- Full, partial, mixed-taxability and successive credits against one invoice.
- Credited taxable subtotal, untaxed amount, rate, tax, total, original invoice/rental reference, reason and issue date reconcile exactly.
- Rounding is deterministic and remaining creditable amount cannot be exceeded concurrently.
- Current agency tax settings do not affect historical credit-note snapshots.
- PDF data adapter and renderer read only the frozen credit-note snapshot; jurisdictional certification remains explicitly scoped.

### D — catalogue

- Manager creates, edits, archives and restores an agency-scoped catalogue entry; old selected rentals remain unchanged.
- Fixed and manual prices work through existing line ledger; per-unit/per-day cases prove server-side amount derivation before activation.
- Default taxability pre-fills but does not silently override an authorized per-charge treatment.
- Selected charge snapshot preserves name, description, category, price, basis, quantity, taxability and catalogue version.
- Security deposit, refund and damage/incident flows remain distinct; no deposit is reported as rental revenue.
- Tenant isolation, quote/rental parity, idempotency, reporting category and PDF snapshot coverage pass before Phase 2.

## 18. Risks, blockers and unresolved owner decisions

- Tax treatment is jurisdiction-dependent; no universal VAT/GST/HST claim is supportable from this repository.
- Fee amendment policy after a tax-setting change needs an owner decision.
- Partial credit allocation policy and rounding need an owner decision before C implementation.
- Catalogue category taxonomy and whether catalogue identity must be visible on issued documents need an owner decision.
- Per-day/per-unit pricing requires a server-side pricing contract; browser-only calculation is unsafe.
- Restriction role matrix, expiry semantics and treatment of public booking leads need an owner decision.
- WP8 metric definitions must explicitly distinguish cash, accrual, tax, credits, refunds, deposits and custom categories.
- Current hosted provenance limitations, noindex/access distinction and production certification remain release blockers outside this assessment.

## 19. Outstanding production obligations

Preserved without waiver or remediation:

- React Router runtime dependency advisories.
- Four undeployed Edge Functions.
- Production versus staging build-command separation.
- Hosted artifact provenance limitations.
- Optional exact overpaid-PDF byte-level regression.
- Multi-currency and tenant-isolation qualifications.
- Noindex versus actual staging access protection.
- Existing ESLint warnings.
- Production readiness and certification.

Production remains unauthorized. Marketing remains on hold. WP8 remains gated. No automatic dependency remediation was run.

## 20. Recommended next separately authorized implementation directive

Authorize a narrowly scoped **`MP026-DR-B — Contract Terms Cancellation/No-show Tax Policy`** package only after deciding:

1. whether fee policy changes increment the existing terms version or use a distinct tax-policy version;
2. whether fee amendments use the current policy or preserve the original fee treatment unless explicitly overridden;
3. which owner roles may change the two settings; and
4. which jurisdiction-specific acceptance evidence is required.

The directive should require focused database/RPC/UI tests, historical snapshot checks, the four 20% scenarios, concurrent/idempotent fee behavior and owner staging acceptance. It must explicitly prohibit work on A, C, D, WP8, Marketing and production unless separately authorized.

## Validation and stop state

Documentation references, identifier uniqueness, historical/current status separation and `git diff --check` were validated for this assessment. A full application regression was not rerun because preflight found no unexpected source change and the directive states it is not required. The next action is owner review of this report and separate authorization; this execution stops here.

## 2026-12-14 — post-taxation roadmap reconciliation and DR-D preparation

### Current accepted baseline and status

The current accepted application baseline is staging source `ee6653a8175f295a4c236824215049b04b96eb83` on approved project `yeklucfthspvejlkffln`. MP-026 is **CLOSED**; International Taxation is **COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED**, with final owner acceptance 8/8. The owner acceptance record is `PEVVY_MP026_INTERNATIONAL_TAXATION_FINAL_OWNER_UAT_ACCEPTANCE_REPORT.md`. This addendum supersedes earlier status entries in this report that list source `22bffd9...`, describe taxation as pending, or recommend DR-B as the next work package. Those entries remain historical evidence for their dates and scopes.

No completed taxation implementation, financial assessment or accepted regression exercise is reopened. Production is **NOT AUTHORIZED**; Terminal 2 Marketing is **ON HOLD**; WP8 is **GATED**. `MP026-DR-D` is the next intended implementation phase, but this read-only assessment does not authorize implementation.

### Work-package and enhancement reconciliation

| Requirement | Current state from source/contracts | Roadmap disposition |
|---|---|---|
| MP-026 / DR-B1, DR-B2, DR-B3 and DR-C1 taxation lifecycle | Certified international tax identities/versions, per-line selection, frozen components, document snapshots, credit eligibility and historical restrictions are in the accepted staging baseline. Final owner UAT passed. | **COMPLETE / CLOSED.** Preserve the source, snapshots and financial history. DR-C2 jurisdiction-specific extended document compliance remains deferred. |
| `MP026-DR-D` Optional Products | Existing charge categories, manual Add Charge, rental line ledger, transactional `public.rental_create` extras, tax selection/rounding and invoice/credit/agreement paths exist. There is no tenant-scoped reusable product catalogue, archive lifecycle, catalogue price basis, catalogue selection path or product-to-line snapshot relationship. | **NEXT PLANNED; ARCHITECTURE RECONCILED; OWNER DECISIONS PENDING; IMPLEMENTATION NOT AUTHORIZED.** Phase 1 is staff-only catalogue configuration and selection in existing rental flows. |
| `MP026-DR-A` rental eligibility / Do Not Rent | Customer identity includes date of birth and driving-licence document/class/expiry data. `driverEligibility` addresses licence presence and expiry. No distinct rental eligibility state, restriction history, DNR state or server-side rental restriction gate exists. Outstanding balances and licence eligibility are different concepts. | **DEFERRED / PROPOSED.** Preserve the stable ID. Assess as a separate WP9-aligned package; do not create a blacklist or conflate eligibility with money, licence status or customer archive. |
| Fuel / battery | Vehicles store fuel type; rentals store pickup and return odometer and percentage readings; Contract terms carry a fuel policy. No distinct EV battery reading/model or fleet current fuel/battery state was found. | Existing readings and policies are reusable. A separate battery label/state and fleet visibility are proposed; define the smallest operator need before adding fields. |
| Vehicle specifications / equipment | Vehicle records already cover make, model/year, category, color, transmission, seats, fuel type and odometer. No structured doors, drivetrain, luggage capacity or reusable equipment/features catalogue was found in the inspected vehicle contract. | Proposed. Add only fields that support fleet operations or a real booking decision; do not reproduce a competitor's full attribute list. |
| Rental operations / lifecycle | Existing rental states, billing-day and distance pricing, extension/amendment history, pickup/return odometer controls, optional fuel readings, condition photos, terms, signatures, exception/incident, maintenance and calendar availability exist. Turnaround pressure is derived from schedule gaps; there is no configurable preparation-time buffer or general checklist framework. | Extend the existing paths only when a concrete workflow gap is established. No second checklist, lifecycle, fuel policy or turnaround system. |
| WP8 financial and fleet reporting | Existing reports include business revenue/expenses, vehicle operating contribution, utilization/idle time, financing, customer revenue and rental counts/repeat-rate metrics; CSV exports exist. | **GATED.** Do not activate or change reporting semantics here. Accounting reconciliation, tax/credit/deposit attribution and production readiness remain separate gates. |
| Customer analytics | Customer financial summaries, customer revenue/rental count and repeat-rate metrics already exist. Lifetime value, actionable cohort trends, demand by day/hour, booking-channel performance and customer-geography analysis are not established as a unified product. | Proposed backlog. Prioritize one operational question at a time; reuse current read models and preserve per-currency semantics. |
| Public booking / WP10 | Public booking is a request/lead flow with vehicle/rate availability, lead conversion and customer communications. It does not select a reusable catalogue product. | Preserve WP10. Catalogue-to-public-quote integration is a later separately authorized phase, after price, tax, eligibility and request-vs-confirmed-booking semantics are settled. Do not add booking infrastructure in DR-D Phase 1. |
| Platform / release obligations | Existing roadmap retains runtime dependency advisories, undeployed Edge Function parity, account closure/security, build/environment governance, production certification, tenant and multi-currency qualifications, staging access/recovery qualifications and DR-C2. | Keep in the platform/release gate register. They are not DR-D feature tasks and taxation acceptance does not close them. |

### DR-D Phase 1 — recommended minimum implementation boundary

Use the existing `MP026-DR-D` identifier and the customer-facing name **Optional Products**. Configure products in the existing Settings → Contract area. Reuse the current rental pricing surface for new rentals and the current Add Charge path for eligible existing rentals. Keep the one-off custom charge path available but collapsed by default when catalogue selection is available; do not create another charge workflow.

The minimum catalogue record should be organization-scoped and hold the agency name, optional description, one existing charge category, configured price/currency, basis (`per rental`, `per day`, `per unit`), configured tax identities or explicit no-tax, and active/archive state. Apply the current tenant RLS, authenticated role, billing write gate and server-owned validation patterns. Archive removes an item from new selection; it does not delete old rental or document facts.

Selecting an active item should prefill its description, price, basis, quantity rule and configured tax selections without preselecting the item itself. The server, inside the existing rental creation or charge-posting transaction, must resolve the agency-owned active item, calculate the amount and taxes, and write through the existing `rental_line_items` and tax-component snapshot path. Never trust browser-supplied organization, category, price, tax amount or total. Reuse the existing tax identities, current effective versions, deterministic rounding, invoice ledger, credit allocation and document adapters. Preserve the exact selected name/description, category, basis/rate, quantity, amount, tax identities/versions/components and currency with the rental line so later catalogue edits cannot alter rental history or issued documents. Do not add a second ledger, calculation engine, tax model or document model.

Repository anchors: `supabase/migrations/20260815100000_rental_operations.sql` defines the signed line ledger and quantity/unit-amount facts; `20261203100400_rental_create.sql` creates rentals and extras transactionally; existing pricing/amendment migrations provide billable days and change history; `src/features/rentals/components/AddChargeForm.tsx`, rental pricing and tax components provide current UI contracts; the accepted taxation migrations and document adapters provide the authoritative tax/document snapshot paths. Catalogue storage and server-side selection/pricing will require a future additive tenant-scoped migration and RPC/function change; none exists or is prepared in this documentation task.

### Decisions required before DR-D implementation

1. **Currency:** Are catalogue prices entered in each agency's default currency, separately by supported currency, or in the rental's currency? No implicit exchange rate or conversion should be introduced. Define mismatch behavior and minor-unit rounding.
2. **Tax defaults and overrides:** Product settings should populate tax choices automatically. Decide whether staff may override them per rental, which roles may do so, and whether override reason/history is needed. Define what happens when a referenced tax is archived or its rate/version changes before a new rental charge is posted. Resolve effective tax versions at posting and freeze the exact applied facts.
3. **Pricing basis:** Define “day” using the existing billable-day contract, including pickup/return boundary and time-zone rules. Define whether `per rental` is once per selected product and whether duplicates are allowed; define `per unit` quantity constraints and whether fractional units are valid.
4. **Changes after booking:** Decide per-day product treatment for extensions and amendments (incremental delta versus reprice), early return (no refund versus a defined proration), adding a product mid-rental (full rental period versus remaining days), and product removal. Preserve original lines and use existing amendment/reversal history; never rewrite an issued invoice.
5. **Cancellation/no-show:** Decide whether optional product lines are reversed with the rental or retained when an exception fee applies, and how product-specific refund policy is represented. Existing cancellation/no-show charge behavior remains authoritative until this is separately specified.
6. **Permissions and lifecycle:** Confirm who may manage/archive products and who may select or override a price/tax. Choose whether existing eligible rentals can select an item after it is archived; new selections should never silently use archived definitions.
7. **Reporting:** Decide whether product-level analysis is in initial Phase 1. If not, retain existing charge category and rental line reporting, and defer catalogue-specific analytics until WP8 authorization. Do not create a catalogue history/version subsystem solely to anticipate reports.

The detailed tax, credit, pricing and historical-integrity constraints in `PEVVY_INTERNATIONAL_TAX_PRODUCTS_AND_FINANCIAL_ARCHITECTURE_ASSESSMENT.md` remain controlling. Owner acceptance of MP-026 does not decide these new commercial policies.

### Proposed sequencing and deferred scope

1. Owner resolves the seven decisions above; record them in the Phase 1 directive.
2. Freeze a concise schema/RPC contract with tenant composite references, role checks, billing gate, idempotency and server-derived pricing. Ensure selection writes one existing signed rental line and frozen tax components.
3. Implement the Settings → Contract catalogue and the two existing rental entry points; preserve the manual charge fallback.
4. Test active/archive and tenant isolation; configured no/one/many taxes; per-rental/day/unit calculation; multiple catalog items and manual charges; extensions, amendments, returns, cancellation/no-show, reversal, credit/replacement and payment/deposit isolation; issued-document immutability. Use disposable fixtures and real database lifecycle tests for financial writes.
5. Separately authorize and complete DR-D staging acceptance. Public booking is a later phase and may require DR-A enforcement first.

Later-phase candidates remain: public booking integration; mandatory products and conditional surcharges; percentage pricing; bundles; inventory/stock management; product availability; jurisdiction-specific marketing/quote disclosures; vehicle equipment catalogues; advanced analytics; and WP8. Exclude them from initial DR-D to keep agency setup and the rental workflow small.

`MP026-DR-A` remains separate. Before adding another public/new-rental entry point, settle whether `can rent`, `flagged`, `restricted`, and `do not rent` are the approved statuses; who can flag/restrict/clear; reason, notes visibility, duration and reinstatement; whether manager override is possible; which primary/additional drivers are checked; age thresholds and jurisdictional licence rules; and audit retention. Enforce only through existing server-side rental creation/confirmation boundaries. A restriction must not prevent returns, payments, refunds, document access or settling existing obligations. Do not introduce a cross-agency blacklist or duplicate customer financial summary.

### Next directive and authorization

Recommended next implementation directive: **`MP026-DR-D Phase 1 — Agency Optional Products catalogue and staff rental selection`**, limited to the above scope and only after the owner decisions are recorded. DR-D is the next planned phase, not currently authorized for code, migrations, deployment or data changes. Production remains unauthorized; Marketing ON HOLD; WP8 GATED. This reconciliation changes documentation only.

### Scope examples and implementation-readiness clarification

The product examples to evaluate for an agency catalogue are vehicle protection/insurance, additional driver, child seat, roadside assistance, GPS navigation, airport delivery and administrative fee. They are examples for configuration, not a required built-in product pack. Use existing charge categories; do not introduce a duplicate category system. Mandatory fees and conditional surcharges must remain separately disclosed and are not catalogue Optional Products in this Phase 1 scope.

For clarity, the catalogue architecture is reconciled, but implementation readiness is conditional on the owner decisions above. The proposed status values `can rent`, `flagged`, `restricted` and `do not rent` are not yet an approved state machine. Customer archive status remains a record-lifecycle operation, driving-licence validity remains driver compliance, and customer financial status remains a separate accounting view.

Vehicle fields worth retaining as current capability include make, model/year, fleet category, seats, transmission, fuel type, odometer and the existing rental-level pickup/return fuel percentages. A battery-specific level, fleet-current fuel/battery state, body style, doors, drivetrain, luggage capacity and structured equipment such as air conditioning, Bluetooth, Apple CarPlay, Android Auto, reversing camera, parking sensors and cruise control are not present as a justified complete equipment catalogue in the inspected schema. Evaluate only the subset needed for dispatch or customer booking decisions. Public booking analytics should distinguish scheduled rental demand from inquiry volume and channel attribution; no unified day/hour or booking-channel report was identified. Current customer revenue, rental count and repeat-rate reporting exists, but it is not lifetime-value accounting or geographic analytics.

Existing communication and public-booking request/lead-conversion paths remain the WP10 foundation. Future Optional Product quoting must show optional choices separately from mandatory pricing and must retain request-versus-confirmed-booking wording. It remains outside DR-D Phase 1 and needs separate authorization.

## 2026-12-15 — owner-authorized DR-D Phase 1 implementation update

The earlier statement that DR-D implementation was unauthorized is historical and superseded by the owner’s Phase 1 directive and lifecycle clarification. Seven commercial policies are approved. Local implementation is recorded in `PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md`; it is not a new architecture direction. Implementation reuses the existing line ledger, tax snapshot and document paths and adds only an agency catalogue plus immutable selection facts. The full-duration protection and committed ordinary-product boundaries are enforced in server functions/triggers. No hosted migration, source promotion or staging deployment has occurred.

The local candidate remains PARTIAL until final verification and the uncompleted pricing/lifecycle fixture matrix are addressed. The migration `20261214100000_mp026_dr_d_optional_products.sql` is pending at staging baseline `20261213110000`. The supplementary contextual timeline remains present. Marketing worktrees remain untouched, Marketing ON HOLD, WP8 GATED, DR-A deferred and production unauthorized.

## 2026-12-15 — DR-D Phase 1 R1 certification status

This update supersedes the preceding PARTIAL verification statement. Source candidate `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` locally passes the approved seven-policy technical matrix after focused coverage for pricing bases, protection and standard-product lifecycle, manager correction authorization/atomicity, and pre-service duration repricing. Canonical 270/270 files and 5,564/5,564 tests; real PostgreSQL 7 files/31 tests; focused Optional Products 17/17; TypeScript, ESLint (0 errors/14 existing warnings), formatting and guarded build pass. Two local migrations are pending in order: `20261214100000_mp026_dr_d_optional_products.sql`, `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`.

This remains a local candidate, not a staging release. No migration, push, hosted data change or deployment occurred. Authenticated browser inspection and DR-D owner UAT remain pending. Full-duration protection and committed standard-product commercial policies remain owner-approved; public booking, mandatory products, percentage pricing, bundles, inventory, analytics and WP8 remain deferred. Marketing ON HOLD; production unauthorized.
