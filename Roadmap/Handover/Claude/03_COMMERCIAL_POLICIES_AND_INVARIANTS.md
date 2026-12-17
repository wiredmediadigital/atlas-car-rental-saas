# Settled Commercial Policies and Financial Invariants

These owner decisions are settled. Claude should not ask the owner to decide them again or weaken them to make a failing test pass. If implementation cannot satisfy them safely, report the exact technical blocker.

## Optional Products

- Classification is explicit and stable, not matched by product name. `full_duration_protection` is distinct from `standard_optional_product`. Existing charge-category taxonomy remains; `insurance` is a mandatory protection safety boundary for catalog and manual insurance-category charges.
- Supported pricing bases: **per day**, **per rental**, **per unit**. Currency is the agency currency; no automatic FX conversion. Quantities are positive, bounded whole units.
- A new selection uses current active product, currency and selected tax identities/versions. Existing lines freeze their product identity/description, basis, unit price, quantity, currency, service period, tax IDs/versions and calculated component facts. Do not recompute old facts from the current catalog.
- Archived products and taxes are unavailable to new selections but do not rewrite or invalidate existing frozen lines. Historical Reserved rentals may receive eligible additions under current rules; their creation date is not a blocker. New service facts are prospective. A past scheduled start is not fabricated as actual commencement.
- Full-duration protection is optional and unselected by default. The entire agreed rental period is covered or protection is declined. It cannot be activated or ordinarily removed after commencement. A decline remains declined during extension/early handover.
- Ordinary standard optional lines may be selected prospectively when eligible. Once service begins, ordinary removal/cancellation is refused. No partial unused-day credit/refund or automatic early-return refund. A separately authorized manager billing correction remains a distinct audited pathway, subject to role, tenant, billing and lifecycle safeguards.
- Pre-service amendments reprice eligible per-day lines via exact whole-line reversal plus replacement using frozen original pricing/tax facts. Per-rental and per-unit items remain duration-independent unless a separately authorized product/quantity change occurs. Extensions follow the active frozen line after repricing. No reverse-and-repost workaround for committed lines.
- `DESIGN.md` category icons are visual only: shield/check protection; users additional driver; baby/seat child seat; truck delivery; map pin collection; sparkles cleaning; receipt administrative fee; package fallback. Existing Lucide only; no icon DB field or uploaded icon feature.

**Enforcement:** `optional_products`, `optional_product_taxes`, `rental_line_item_optional_products`, `rental_line_item_tax_snapshots`; catalog/preview/add/timeline and lifecycle functions in migration `20261214100000_mp026_dr_d_optional_products.sql`, R1 safeguards in `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`, historical eligibility in `20261221100000_mp026_dr_d_r4_1_reserved_product_eligibility.sql`, plus later R4/R4.1 quote/repricing migrations. Tests: `supabase/tests/optional-products.test.ts`, `concurrency/mp026-optional-products.concurrency.test.ts`, component tests for picker, timeline, charge panel and early-handover.

## Hire pricing, schedule amendment and handover

- Date/vehicle changes preserve the negotiated base-hire amount unless explicit repricing is selected. A keep-price decision retains the existing agreed **total**, not old daily rate times revised duration.
- Repricing requires explicit selection and explicit acceptance of the entered daily rate. A vehicle/catalogue rate may be shown as reference only; never apply it silently.
- Early handover before scheduled start requires an explicit schedule/pricing amendment with an authoritative preview and atomic confirmation. Revalidate availability, maintenance, lifecycle, tenant, actor, role, billing and material financial facts.
- Quotes are bound to actor, tenant/rental, inputs and fingerprint, expire, are single-use, and are revalidated at commit. The accepted rate is stored in the quote. On stale state, require refreshed review. No client-side pricing/tax calculation.
- Agreement issuance is optional and only occurs after a successful accepted amendment/handover; never issue against stale/old totals. Preserve old agreement snapshots. Do not impose new payment, invoice, signature, or deposit gates.
- Ordinary on-time handover remains the existing path. Direct early checkout must not bypass quote/amendment requirements.

**Enforcement/evidence:** `rental_early_handover_preview` and `rental_early_handover_confirm`, `app.rental_early_handover_quotes`, current migration `20261223100000_mp026_dr_d_r4_1_early_handover_rate_quote.sql`; `src/features/rentals/components/HandoverDialog.tsx`, `api.ts`, `queries.ts`, `schemas.ts`. Confirmed test evidence is recorded in the DR-D report; current owner UAT failure reopens integrated acceptance.

## Customer credits, invoices and settlement

- A genuine standalone customer credit reduces the effective rental obligation. Only resulting eligible surplus from customer payments becomes available to refund or retain on account; the credit note itself does not disburse cash.
- Credit intent/provenance distinguishes standalone concession, invoice-replacement closure credit, charge-correction credit, and historical unknown. Never infer intent from free text or retroactively convert historical unknown credits into refund entitlement.
- Replacement carries a genuine concession into the replacement collectible obligation exactly once. Replacement closure credits close the old document but do not create a second customer concession or refund. Charge corrections and invoice credits cannot double-reduce the same obligation.
- Original rentals/charges, issued invoices/credit notes, payment facts and frozen tax snapshots are immutable. Existing one-live-invoice rule and document settlement contract stay intact. A valid customer concession is not an invoice discrepancy that should be silently undone.
- Customer payments are allocated through existing payment/settlement logic. Refund and keep-on-account operations consume the authoritative available-credit amount and must not duplicate or exceed it. Account transfers are not cash receipts/refunds; retain transaction provenance.
- Deposits are a distinct liability and deposit authorization/settlement stream, not rental revenue, customer rental payment or general concession. Preserve `deposit_transfer_id` exclusions in cash aggregates.
- Historical credit/tax attribution that cannot be supported fails closed. Do not fabricate old tax identities, bases or amounts. Only show consolidated net tax when the authoritative document facts safely support it.

**Enforcement/evidence:** R3 provenance migration `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql`; R4 concession carry and quote migration `20261218100000_mp026_dr_d_r4_invoice_concession_carry.sql`; `app.rental_credit_provenance`, `public.customer_rental_obligation`, `public.invoice_ledger`, existing invoice/credit and payment-allocation RPCs. Relevant tests include `supabase/tests/invoice-lifecycle.test.ts`, `invoice-ledger.test.ts`, `customer-credit.test.ts`, `payment-allocation-availability.test.ts`, `security-deposits.test.ts`, and native `concurrency/mp026-invoice-lifecycle.concurrency.test.ts`.

## International taxation and documents

- Tax identities and immutable agency versions are authoritative; frontend selects IDs, backend resolves applicable versions and records each tax component. Rates are exact ppm; components are independent, not compounding. Tax selection is per charge where supported.
- Never substitute current tax settings for frozen document/charge facts. Preserve registration names/IDs and tax components in issued snapshots. Credit notes allocate against original lines/facts. Unsupported legacy attribution remains blocked; the owner-accepted behavior for historical `INV-00019` is refusal for selected-line and full-remaining-invoice credit/replacement.
- Taxable, untaxed, multi-tax, credited, replaced, void and settled documents use existing renderers and snapshot adapters. Natural multipage flow is accepted; do not compress to force one page.

**Enforcement/evidence:** DR-B1 `app.tax_component_minor` and agency tax versions; DR-B2 taxed charge operations and `rental_line_item_tax_snapshots`; DR-B3 immutable invoice/agreement/credit document facts; DR-C1 original-line allocation. See the accepted owner UAT report and source index.
