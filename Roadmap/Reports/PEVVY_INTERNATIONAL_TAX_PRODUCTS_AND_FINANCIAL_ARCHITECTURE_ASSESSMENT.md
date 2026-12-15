# PEVVY International Tax, Products and Financial Architecture Assessment

**Assessment date:** 2026-12-11
**Overall result:** **PASS — read-only architecture assessment complete; implementation remains unauthorized**
**Workstream:** Core Product
**Worktree:** `E:\pevvy-master-integration`
**Branch:** `integration/master-roadmap`
**Expected starting HEAD:** `c04993c71ec7ba1a2559db23d445eefaabc0124e`
**Accepted staging application SHA:** `22bffd9f0442e710d432e3f114d71da941415266`
**Approved staging Supabase project:** `yeklucfthspvejlkffln`

This report is a repository-backed architecture assessment and documentation
reconciliation only. No application source, migration, dependency,
configuration, financial record, staging system, Marketing worktree, WP8
implementation or production system was changed.

## 1. Executive summary

The owner-approved direction is feasible, but the current single-tax contract
cannot be stretched into international multi-tax support by adding more labels
or more checkboxes. The current architecture is sound for zero or one agency
tax, charge-level taxable/untaxed treatment, minor-unit totals, exact charge
reversals and immutable financial documents. It is not yet sufficient for
multiple independent taxes, exact fractional rates such as 9.975%, distinct
exempt versus zero-rated treatment, reusable Products & Fees, or tax-complete
credit notes.

The recommended architecture is **Option C — Coordinated financial
foundation**, delivered in independently accepted stages. Tax definitions,
charge-level tax selections, catalogue classifications and document snapshots
must share a versioned contract, while each implementation stage must continue
to use the existing `rental_line_items`, payment/allocation, invoice and
credit-note boundaries. A second charge ledger, tax ledger, payment ledger or
invoice engine is not justified.

The deferred identifiers are revised as follows:

| Identifier | Current requirement name | Assessment result |
|---|---|---|
| `MP026-DR-A` | Customer Rental Eligibility & Do Not Rent | Unchanged; deferred and not implemented |
| `MP026-DR-B` | International Tax Configuration & Charge Tax Integration | Recommended next separately authorized package |
| `MP026-DR-C` | Financial Document Tax Compliance | Deferred; depends on stable tax and line snapshot contracts |
| `MP026-DR-D` | Agency Products & Fees Catalogue | Deferred; catalogue must reuse the existing charge ledger |

The previous proposal for independent agency cancellation/no-show tax
settings is superseded. Cancellation and no-show fees must consume the same
charge-level tax contract as ordinary rental charges.

## 2. Verified execution baseline

| Check | Result |
|---|---|
| Worktree | `E:\pevvy-master-integration` |
| Branch | `integration/master-roadmap` |
| Starting HEAD | `c04993c71ec7ba1a2559db23d445eefaabc0124e` |
| Worktree status | Clean before assessment |
| `origin/staging` | `22bffd9f0442e710d432e3f114d71da941415266` |
| Accepted staging SHA ancestry | Pass; accepted SHA is an ancestor of HEAD |
| Ahead/behind | `3 / 0` relative to `origin/staging` |
| Concurrent release activity | No staging ref change observed during preflight; Marketing metadata only was inspected |
| Marketing | **ON HOLD** |
| WP8 | **GATED** |
| Production | **UNAUTHORIZED** |

Registered Marketing worktrees remain preserved. Their registered path, branch
and HEAD metadata was inspected only; no Marketing contents were opened or
modified.

Previously accepted MP-026 evidence remains authoritative: MP-026 is
**CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**. The accepted
document-attributable settlement source remains
`public.invoice_ledger.settled_minor`; rental receipts and excess customer
credit remain separate. The overpaid replacement invoice scenario and all
previously recorded production obligations remain preserved.

## 3. Owner-approved product direction

The assessment treats the following as current product direction, not as an
approved schema or implementation:

- Agencies configure applicable taxes centrally.
- An agency may have no tax, one tax or multiple taxes.
- Tax applicability is decided at individual charge level.
- Cancellation and no-show fees use the same tax applicability contract.
- There are no separate cancellation/no-show tax switches.
- Agencies can create reusable commercial products and custom fees.
- **Optional Products** is the customer-facing terminology.
- **Products & Fees** is the agency-management terminology.
- Mandatory fees are not presented as optional products.
- Financial calculations and historical documents must remain authoritative,
  reproducible and auditable.

No country selection is treated as a statutory-rate oracle. The application
must provide configuration and reproducibility, not claim jurisdiction-specific
legal compliance from architecture alone.

## 4. Existing tax architecture

### 4.1 Agency, regional and contract settings

Confirmed existing:

- `supabase/migrations/20260813090100_tenancy.sql` defines the tenant-owned
  `public.organizations` row, including `tax_identifier`, `default_currency`,
  `country_code`, `time_zone` and `locale`.
- `supabase/migrations/20260815100100_rental_contracts.sql` adds
  `organization_settings.tax_rate_bps`, `tax_label` and `terms_version`.
  The settings are agency-wide and explicitly do not assume a jurisdiction.
- `src/features/rentals/components/ContractTermsSection.tsx` edits the
  contract wording, tax label and agency default rate in one settings surface.
- `src/features/rentals/schemas.ts` validates the current contract terms as an
  integer basis-point rate and a label of at most 40 characters.
- No branch/location tax entity or location foreign key was found. Rental
  `pickup_location` and `return_location` are bounded text fields, not branch
  identities.

The existing Contract terms Tax section remains appropriate for the agency's
contract wording and legacy single-tax default. It is not an adequate home for
an active/archived, versioned multi-tax catalogue. A dedicated Tax
configuration section should own the future tax definitions while the Contract
terms section continues to own terms wording and document policy text.

### 4.2 Rental totals and charge lines

Confirmed existing:

- `supabase/migrations/20260815100000_rental_operations.sql` stores frozen
  rental `tax_rate_bps` and `tax_label`, creates `public.rental_line_items`
  and defines `app.recalculate_rental_totals`.
- A line stores `kind`, description, quantity, unit amount, signed amount,
  currency and `is_taxable`. Deposits are separate from charges.
- Tax is currently calculated as half-up minor-unit rounding of the taxable
  line sum multiplied by the single rental rate.
- `supabase/migrations/20261126130000_rental_charge_integrity.sql` protects
  committed line money and tax treatment and requires reversals to mirror the
  original line's taxability exactly.
- `src/features/rentals/pricing.ts` is the TypeScript quote twin of the
  database arithmetic. It computes `taxableMinor`, `taxMinor`,
  `taxRateBps` and `totalMinor` from `QuoteLine.isTaxable`.
- `src/features/rentals/components/AddChargeForm.tsx` deliberately presents
  the simple **Include in the tax base** control.

This is a good single-source charge architecture. Future tax components should
attach to these lines and their immutable snapshots, not form a competing tax
or charge ledger.

### 4.3 Rental creation, extensions, pricing and booking

- `supabase/migrations/20261203100400_rental_create.sql` accepts
  `p_tax_rate_bps`, `p_tax_label` and `p_extras` in one transactional,
  idempotent `public.rental_create` call. Extras become existing line items;
  the function rejects caller-supplied base and distance charges.
- `src/pages/rentals/RentalNewPage.tsx` loads the agency default tax into the
  form, permits a negotiated rate/label and sends only extra line inputs to the
  RPC. Its quote is a preview; the database remains authoritative.
- `supabase/migrations/20260815100100_rental_contracts.sql` and the rental
  extension paths retain charge history and issue snapshots rather than
  silently rewriting an issued document.
- `supabase/migrations/20261113100500_booking_lead_conversion.sql` reads the
  agency's single tax default when converting a lead. It creates a rental and
  base line; it has no reusable product selection or multi-tax payload.
- The public booking path in `supabase/functions/_shared/public-booking.ts`,
  `supabase/functions/public-booking/index.ts` and
  `src/features/booking/components/RequestForm.tsx` is a request/lead flow.
  It exposes vehicle pricing and an optional distance estimate, not internal
  tax configuration or selectable products.

### 4.4 Existing categories and tax consumers

`src/features/rentals/schemas.ts` and `src/features/rentals/pricing.ts` define
the current charge kinds: `base_rental`, `additional_driver`, `delivery`,
`collection`, `child_seat`, `insurance`, `cleaning`, `late_return`, `fuel`,
`damage`, `adjustment`, `discount`, `toll`, `traffic_violation`,
`administrative_fee` and `other`, with cancellation/distance additions in the
pricing and migration paths.

These categories are commercial charge classifications. They are not proof
that a category is taxable everywhere. The current line-level boolean is the
correct reason the product can represent country-dependent ordinary charges,
but it cannot distinguish taxable, zero-rated and exempt treatment or attach
more than one tax.

## 5. Tax field and consumer dependency inventory

| Existing field or object | Confirmed consumers | Current meaning and limitation |
|---|---|---|
| `organization_settings.tax_rate_bps` | `ContractTermsSection`, `RentalNewPage`, booking conversion, settings types | Agency default for new rentals; integer basis points; no history/effective dates |
| `organization_settings.tax_label` | contract settings, rental creation/conversion, document snapshots | One display label; cannot represent multiple tax names or registration identifiers |
| `rentals.tax_rate_bps` | total recalculation, amendment guards, rental APIs, invoices and contracts | Frozen single rate on the rental; cannot exactly store 9.975% |
| `rentals.tax_label` | contracts, invoices, UI and generated types | Frozen single label |
| `rental_line_items.is_taxable` | database totals, quote twin, Add Charge, reversals, invoice snapshot, tests | One boolean; no tax identity, rate, status or amount per tax |
| `rentals.tax_minor` | read models, invoice rows, PDFs, exports and tests | One aggregate tax amount; no component breakdown |
| `taxable_subtotal` derived values | `invoice-document.tsx`, quote logic and SQL totals | Derived from the line boolean; no exemption/zero-rate distinction |
| `expense_ledger.tax_amount_minor` | expense schemas, UI, CSV export and reports | Separate expense tax representation, also single `tax_rate_bps`/label; not a rental tax source |
| `rental_create` tax parameters | staff rental creation and generated database types | Caller can provide one rate and label; server validates line arithmetic, not a tax catalogue |
| Public booking payload | public booking Edge Function and request form | No tax configuration or product selection crosses the anonymous boundary |
| Contract snapshot | `rental_contracts.snapshot`, contract PDF and tests | Includes one rate/label, aggregate tax and line `is_taxable` |
| Invoice snapshot | `src/features/invoices/snapshot.ts`, invoice PDF/export and SQL | Includes one rate/label, aggregate tax and line `is_taxable`; snapshot is immutable |
| Credit note snapshot | `rental_credit_note_issue`, credit-note renderer and tests | Stores amount plus original invoice snapshot, but no credited-line or tax-component allocation |
| `invoice_ledger` | MP-026 invoice UI, PDF adapter, exports and detail RPC | Correctly attributes document settlement separately from rental receipt totals |

Relevant regression evidence includes
`src/features/rentals/rentals.test.ts`,
`src/features/rentals/contract-pdf.node.test.ts`,
`src/features/rentals/components/AddChargeForm.test.tsx`,
`supabase/tests/rentals.test.ts`,
`supabase/tests/flexible-rental-pricing.test.ts`,
`supabase/tests/rental-charge-integrity.test.ts`,
`supabase/tests/cancellation-fee.test.ts`,
`supabase/tests/rental-exceptions.test.ts`,
`supabase/tests/rental-invoicing.test.ts`,
`supabase/tests/invoice-ledger.test.ts`,
`src/features/invoices/download.test.ts`,
`supabase/tests/reports.test.ts` and
`supabase/tests/fleet-profitability.test.ts`.

## 6. International tax configuration assessment

### Confirmed existing

The tenant boundary, agency identity, currency, country, time zone and tax
identifier already exist. Agency settings are RLS/RBAC protected through the
workspace settings API. Existing rental and document snapshots preserve the
single-tax facts that were used at issue.

### Confirmed missing

The repository has no tax-definition table, tax version table, tax code,
tax-specific registration identifier, active/archive lifecycle, effective date
range, tax component snapshot, branch applicability or multi-tax selection
contract. No branch entity exists against which branch tax applicability could
be safely attached.

### Proposed model

Use a tenant-scoped, append-only tax configuration model with a stable tax
identity and immutable effective versions. A future design should include at
least:

- agency-owned tax identity and display name;
- tax code and optional tax registration identifier;
- integer fixed-scale rate, active/archive state and effective-from/effective-to;
- calculation mode, initially independent percentage;
- explicit treatment such as taxable, zero-rated or exempt where applicable;
- ordering/base reference only when a separately authorized compound model is
  introduced;
- audit actor, timestamps and supersession relation;
- optional future branch/location scope only after a first-class branch model
  exists.

For new charges, resolve the effective tax versions inside the authorized
server/RPC boundary and snapshot the selected tax identity, version, name, rate,
treatment, tax base and rounded amount onto the charge/document contract. The
tax definition is configuration; the line and document snapshot are the
historical financial fact.

For the initial multi-tax capability, use independent non-compounding,
tax-exclusive percentage taxes. Compound taxes, tax-inclusive entry, fixed
levies and taxes-on-taxes require explicit owner decisions and separate
calculation contracts. They must not be inferred from country selection.

## 7. Precision and rounding assessment

### Current limitation

`tax_rate_bps` is a PostgreSQL integer and a TypeScript integer. One basis point
is 0.01 percentage points. The current parser in
`src/features/expenses/money.ts` converts typed percentages with
`Math.round(value * 100)`, so 9.975% becomes 997.5 and is rounded to 998 bps,
representing 9.98%, not 9.975% exactly. The rental schema also requires an
integer rate, and `formatTaxRate` renders from that integer.

The database uses `numeric` arithmetic for the intermediate multiplication but
stores the result as an integer minor amount with PostgreSQL `round()`. The
TypeScript pricing twin uses `Math.round`. This is coherent for the current
integer-bps contract, but not a sufficient precision contract for the owner's
fractional-rate scenario.

### Recommended model

Use an integer fixed-scale rate in the new tax contract, preferably
`rate_ppm`, where the stored value is millionths of one whole amount:

`9.975% = 0.09975 = 99,750 ppm`

This represents the required rate exactly without floating-point storage. The
database and TypeScript should use the same named conversion constants and
integer/numeric arithmetic. A future jurisdiction requiring a finer scale can
use an explicitly versioned decimal contract, but an unbounded application
`number` must not become the financial source of truth.

For independent taxes:

1. determine the signed taxable base from the selected charge lines;
2. calculate each selected tax from the same base;
3. round each tax component once to the currency's minor unit using a declared
   half-up rule;
4. sum component amounts to the line/rental/document tax total;
5. snapshot the base, rate, rounding result and component amount.

Tax-inclusive pricing requires a different formula and explicit gross/net
rounding policy. Compound taxes require an explicit ordered base reference.
Neither should be silently approximated by reusing the current exclusive
single-rate formula.

### Capability staging

Essential first capability: agency-defined, independent, percentage taxes with
zero/one/many selection per charge, tax-exclusive input and deterministic
minor-unit rounding. Future extensions: tax-inclusive prices, compound taxes,
fixed levies, taxes-on-taxes, jurisdiction-specific exemption evidence and
location-specific scope.

## 8. Charge-level tax applicability

The current Add Charge experience should remain simple:

- with no configured taxes, hide unnecessary tax controls and record no tax;
- with one applicable tax, retain **Include in the tax base** as the simple
  control, mapping it to that tax's applicability;
- with multiple configured taxes, use a compact per-tax selection control or an
  equivalent grouped treatment selector, with no requirement for staff to edit
  arithmetic;
- always show the resulting tax names, rates and amounts in the review.

The future line contract should preserve the existing `is_taxable` compatibility
meaning for legacy single-tax rows while adding explicit tax selections and
snapshotted components for new multi-tax rows. `is_taxable` alone must not be
used to synthesize missing historical tax components.

Recommended defaults are category/configuration-driven, not universal:

- base hire, configured optional products and ordinary commercial fees may
  default to the agency's selected tax treatment;
- discounts reduce the base only under the selected discount treatment;
- cancellation/no-show, damage, traffic, toll and administrative lines need
  explicit configurable defaults or staff authorization because their legal
  treatment varies;
- refundable security deposits remain outside rental revenue and tax charge
  totals unless a separately approved contract says otherwise;
- reversals copy the original tax treatment and component facts exactly.

Tax applicability is a charge decision, not an automatic property of a charge
kind. The product must not label insurance, protection services, third-party
reimbursements, government taxes and refundable deposits as interchangeable.

## 9. Cancellation and no-show integration

### Confirmed existing behavior

- `supabase/migrations/20261115100200_cancellation_fee.sql` defines
  `app.settle_cancelled_rental`, `public.rental_cancel` and
  `public.rental_set_cancellation_fee`.
- Cancellation reverses/zeroes the existing hire lines and posts a
  `cancellation_fee` line when a fee is retained.
- The current fee is inserted with `is_taxable = false`, explicitly because
  the repository does not assume that a cancellation fee is taxable.
- `supabase/migrations/20261203101100_rental_exceptions.sql` defines
  `public.rental_record_no_show`. It records the no-show and delegates to the
  cancellation path, so it currently inherits the same untaxed fee behavior.
- The settlement and fee amendment paths lock the rental and preserve exact
  reversals. Existing tests cover cancellation totals, fee changes and no-show
  behavior.

### Proposed integration

Replace the hardcoded false default only through the shared charge tax contract:

- a cancellation/no-show preview resolves the fee amount, selected effective
  tax versions, tax bases, tax amounts, final total, outstanding amount and
  excess customer credit without writing financial records;
- the authorized settlement RPC receives or resolves the approved tax
  selection inside the transaction and posts the fee line with its tax snapshot;
- the cancellation and no-show paths call the same resolver and posting
  primitive; no independent settings are added;
- `rental_set_cancellation_fee` reverses the prior fee and posts a new fee with
  the new effective tax facts, preserving both historical versions;
- manager authorization, idempotency and rental locking remain required;
- a committed fee reversal must copy the original tax treatment exactly;
- the resulting invoice replacement must use the existing one-live-invoice and
  immutable-snapshot workflow.

The owner must decide whether staff-entered fee amounts are tax-exclusive in
the first release. The safest initial contract is tax-exclusive input with
taxes shown separately before confirmation. Tax-inclusive fee entry should be a
later explicit mode, not an inferred conversion.

Older rentals and previously posted untaxed cancellation fees retain their
historical meaning. A new fee amendment may use the effective tax version at
the time of that amendment only after the owner approves that policy; current
settings must not silently rewrite an old fee.

## 10. Existing product and charge architecture

### Confirmed existing

- The charge-kind enum and labels already provide reusable commercial
  classifications in `src/features/rentals/schemas.ts` and
  `src/features/rentals/pricing.ts`.
- `AddChargeForm.tsx` supports a one-off description, quantity, fixed amount,
  kind and tax-base flag.
- `public.rental_create` accepts extra line inputs in a transaction and
  validates the base/distance boundary.
- Vehicle pricing models support daily, base-charge and distance-related
  pricing through `src/features/rentals/vehicle-pricing.ts`,
  `src/features/rentals/distance-pricing.ts` and the corresponding RPCs.
- Existing line items, amendments, reversals, contract snapshots, invoice
  snapshots and report classifications are reusable.

### Confirmed missing

No agency-managed reusable Products & Fees catalogue was found. Existing line
items do not carry a catalogue identity, product version, classification
snapshot, public/staff availability, display order, terms or pricing basis.
Public booking has no product selection. The existing vehicle-pricing catalogue
is not a commercial-products catalogue and must not be repurposed into one.

## 11. Proposed Products & Fees Catalogue

Use the proposed agency-management terminology **Products & Fees Catalogue**
and keep customer-facing selectable items under **Optional Products**.

A future catalogue record/version should support:

- agency ownership and tenant-scoped identity;
- customer-facing name and description plus optional internal description;
- existing financial category mapping;
- classification: optional product, mandatory fee, conditional surcharge,
  staff-only charge or event-related penalty;
- default price and currency behavior;
- pricing basis and quantity rules;
- default tax profile or tax applicability selection;
- active/archive state, display order and channel availability;
- product terms/conditions and historical version/audit fields;
- future applicability constraints only when separately authorized.

Selection must resolve to the existing `rental_line_items` ledger. The line
should snapshot catalogue identity/version, name, classification, pricing basis,
quantity, resolved amount, currency and tax components. Editing or archiving a
catalogue record must never alter a recorded line.

Phase 1 should support staff-managed fixed, per-unit and manually confirmed
items through existing rental creation/Add Charge paths. Per-day and percentage
pricing require server-side contracts before being exposed. Percentage pricing
must declare its base and ordering and reject circular bases. Per-kilometre or
per-mile items require integration with the existing distance reconciliation
model. Inventory-aware products are later scope.

Insurance products, contractual damage waivers and protection services need
distinct classifications and owner/legal review. They must not be represented
as legally interchangeable merely because they have a price.

Mandatory fees and conditional surcharges must be visible in applicable quotes
and contracts, but must never be preselected or disguised as Optional Products.

## 12. Optional Products customer experience

The current public flow is a request, not a confirmed booking. The future
Optional Products experience should therefore be introduced only with an
explicit product-selection and quote contract:

- display clear name, description, pricing basis, currency, tax treatment and
  total effect;
- leave every optional product unselected by default;
- include mandatory and conditional fees in the applicable quoted total rather
  than presenting them as optional;
- calculate rental duration and price on the server-side contract;
- persist selected catalogue versions through the booking request/lead;
- revalidate availability, price and effective tax versions when staff convert
  the lead;
- communicate when a request quote is an estimate and not a held vehicle;
- expose only public-active records and no internal prices, audit data or
  unpublished configuration.

This is a future product experience. The assessment does not claim
jurisdiction-specific consumer-price or tax-law certification and does not
modify public booking.

## 13. Pricing basis and applicability rules

| Pricing basis | Initial reuse assessment | Required authority |
|---|---|---|
| Fixed per rental | Reusable now in existing line ledger | Server resolves one amount and snapshots it |
| Per unit | Reusable with existing quantity field | Server validates quantity, unit price and total |
| Per occurrence | Reusable as a manually confirmed fixed/quantity line | Event trigger and duplicate prevention need a later contract |
| Per rental day | Not safe as browser-only logic | Server derives billable days and amendment policy |
| Percentage | Not safe without a declared base | Server declares non-circular base and rounding/order |
| Manual amount | Existing Add Charge capability | Staff authorization, reason and tax selection |
| Per kilometre/mile | Partially supported by distance pricing | Integrate with odometer/reconciliation and amendment rules |

Applicability rules for vehicle category, vehicle, customer age/eligibility,
duration, channel and locations are proposed future policy. The current
repository has vehicles, customers, dates, driver facts and free-text pickup
locations, but no general catalogue-rule engine or branch entity. Start with
agency active/archive and staff/public availability. Add richer rules only
after the pricing and tax snapshots are stable.

Browser calculations may preview a price, but `rental_create`, booking
conversion and future product-selection RPCs must resolve authoritative amounts
and tax facts server-side.

## 14. Public booking integration assessment

Confirmed existing:

- `supabase/functions/_shared/public-booking.ts` defines a narrow anonymous
  request payload containing agency/vehicle/date/customer details and an
  optional distance estimate.
- `supabase/functions/public-booking/index.ts` is a controlled Edge Function;
  anonymous callers do not write rental or catalogue tables directly.
- `supabase/migrations/20261113100400_public_booking_request.sql` and related
  public-booking migrations create requests/leads rather than confirmed
  rentals.
- `src/features/booking/components/RequestForm.tsx` explicitly tells the
  visitor that the request is not a booking and the displayed price is an
  estimate.

Future Optional Products should be added to this boundary as a public-safe
selection payload, not by exposing `organization_settings`, internal catalogue
rows or arbitrary amount parameters. The lead should retain selected product
version identifiers and the quoted facts. Conversion should lock/revalidate
the vehicle, catalogue version, pricing basis, tax versions and applicable
fees; it should not blindly trust an old browser quote.

## 15. Financial document and credit-note impact

### Confirmed existing

- `supabase/migrations/20261203100000_rental_invoicing.sql` states that
  `rental_line_items` is the charge ledger, `payments` is the money table and
  invoices are immutable documents, not a second set of books.
- `src/features/invoices/snapshot.ts` models one tax rate/label, aggregate tax,
  line `is_taxable`, original currency, agency identity and payments-at-issue.
- `src/features/invoices/invoice-document.tsx` renders one tax total row and
  identifies untaxed lines from the snapshot.
- `public.rental_credit_note_issue` in
  `supabase/migrations/20261206100300_mp026_invoice_eligibility.sql` is
  manager-authorized, idempotent and bounded by the original invoice total.
  It stores the credit amount and the full original invoice snapshot, but no
  credited-line allocation or tax-component allocation.
- MP-026's `public.invoice_ledger` in
  `supabase/migrations/20261206100400_mp026_authoritative_invoice_settlement.sql`
  remains the settlement authority. It must not be replaced by tax or product
  work.

### Proposed document contract

Future contract, invoice, credit-note and accounting-export snapshots should
carry:

- each product/fee line and its catalogue classification/version;
- taxable, zero-rated, exempt or untaxed treatment;
- each tax identity, name, registration identifier, rate, effective version,
  base and rounded amount;
- original transaction currency and document totals;
- document-attributable settlement, outstanding amount and excess customer
  credit as separate derived positions;
- original invoice reference and explicit credit adjustments.

The renderer must continue to read only the frozen snapshot. Current agency
settings must never be consulted to rewrite an issued document.

### Credit-note tax attribution

Explicit line allocation is the recommended authoritative model for partial and
mixed-tax credits. Each credited line or line portion should carry its original
tax components, with deterministic minor-unit rounding and a final remainder
allocation rule. Proportional allocation can be offered only as an explicit
policy when the owner accepts its rounding and audit consequences; it must not
be an implicit reconstruction from current settings.

Full credits, successive credits, concurrency and remaining creditable amounts
must continue to use the locked invoice and existing idempotency/bounded-credit
rules. A replacement invoice remains a new immutable snapshot. The accepted
MP-026 settlement semantics are unchanged.

## 16. Historical-data and migration strategy

No historical financial record should be retroactively taxed or rewritten.

### Compatibility approach

1. Preserve existing `tax_rate_bps`, `tax_label`, aggregate tax fields and
   legacy snapshots for existing records.
2. Add future tax definitions and line/document tax components as nullable or
   versioned extensions; do not require synthetic components on old rows.
3. New multi-tax records use the new component contract. Legacy records use
   their frozen single-tax fields when components are absent.
4. Existing active rentals remain on their already-agreed tax facts unless an
   authorized amendment explicitly creates a new pricing/tax fact.
5. Completed, cancelled and no-show rentals retain their historical lines,
   reversals and snapshots. New fee amendments use a separately approved
   effective-version policy.
6. Existing invoices, credit notes and voids remain immutable. Do not infer
   historical tax composition from current agency settings.
7. Reports and exports read both shapes through an explicit compatibility
   adapter and label unallocated historical detail as unavailable rather than
   fabricating it.

### Rollout and rollback

The safe order is schema/read compatibility, write-path feature flags,
authoritative server calculations, snapshot/document support, then UI/public
exposure. A rollback after new multi-tax documents are issued cannot remove
the new facts; it can only stop new writes while the read/render compatibility
path remains. Recovery must preserve issued documents and their components.

No migration is authorized by this assessment.

## 17. Security, authorization and tenant isolation

Required future controls:

- Tax configuration create/edit/archive/restore: manager or owner role,
  tenant-scoped RLS and append-only audit history.
- Product/fee catalogue management: manager/authorized staff according to the
  existing role ladder; archival must not mutate selected historical lines.
- Charge creation: existing staff boundary; price/tax overrides require an
  explicit server-side authorization and reason.
- Mandatory-fee changes and tax-profile changes: manager approval and locked
  effective versions.
- Public selection: public-active catalogue records only; no internal notes,
  audit fields, customer data, or arbitrary price/tax input.
- Financial documents: existing authenticated tenant access, immutable
  snapshot reads and current invoice/credit authorization.

Future tables should carry `organization_id`, composite foreign keys where
cross-table references exist, tenant indexes, RLS and account-closure purge
coverage. Catalogue and tax identifiers must not be globally enumerable.
Concurrency must lock the effective tax/product version and the rental or
invoice boundary before posting money. Existing billing write gates and
security-deposit separation remain mandatory.

## 18. WP8 reporting dependencies

WP8 remains gated and is not modified.

Existing evidence in `supabase/migrations/20260820100000_report_read_models.sql`,
`supabase/migrations/20261203100900_fleet_profitability.sql`,
`src/features/reports/*`, `supabase/tests/reports.test.ts` and
`supabase/tests/fleet-profitability.test.ts` shows payment-based revenue,
charge-ledger classifications, expenses, incident costs, deposits and
multi-currency separation already exist.

Future reporting contracts need stable snapshots for:

- base rental, Optional Product, protection, mandatory fee and conditional
  surcharge revenue;
- cancellation/no-show revenue;
- individual tax collections/liabilities and tax-exclusive revenue;
- discounts, adjustments, credits, refunds and customer credit;
- cash versus accrual views;
- vehicle and branch/location profitability;
- multi-currency rows without arithmetic addition across currencies.

Catalogue classifications are prerequisites for product/fee category metrics.
Tax components and credit allocations are prerequisites for certified
tax-exclusive, tax-liability and credit-adjustment metrics. These dependencies
do not authorize WP8 activation.

## 19. Architecture alternatives

| Option | Feasibility and reuse | Main risks and rework | Sequencing/acceptance |
|---|---|---|---|
| A — Narrow single-tax enhancement | Smallest change; reuses current `is_taxable` checkbox and fee RPCs | Cannot represent 9.975% exactly, multiple taxes, tax status distinctions or reusable product/document facts; creates likely rework | Acceptable only as a temporary stopgap if owner explicitly rejects international scope; not recommended |
| B — International tax foundation first | Strong reuse of current line totals and snapshots; establishes multi-tax contract before catalogue | Products and documents may need a second contract pass; tax-only decisions can miss product classification requirements | Tax package, then products and documents; requires broad tax acceptance before later work |
| C — Coordinated financial foundation | Best fit for current line ledger, snapshots, reversals and owner direction; tax, catalogue and document contracts are designed together but shipped independently | More up-front design; requires explicit ownership of tax/document/product decisions | Foundation contract, tax integration, catalogue, documents, then public/reporting stages; each stage independently accepted |

**Recommendation: Option C.** Option A is too narrow for the approved product
direction. Option B is workable but would risk designing tax facts without the
catalogue/document classifications that must carry them. Option C gives the
repository one coherent financial contract while preserving independently
deployable gates.

## 20. Recommended implementation phases

1. **Contract and owner decisions.** Freeze rate scale, rounding, tax status,
   independent versus compound scope, inclusive/exclusive entry, tax effective
   dates, amendment policy and credit allocation policy.
2. **`MP026-DR-B` foundation.** Add backward-compatible agency tax definitions
   and versions, server-side tax resolution, charge-level selections and
   snapshot components. Integrate ordinary charges, cancellations and no-shows
   through the same contract. Preserve legacy fields and current invoice
   settlement.
3. **`MP026-DR-D` catalogue Phase 1.** Add agency Products & Fees records and
   staff selection for fixed/per-unit/manual products. Resolve selections into
   existing line items with historical product/tax snapshots. Keep public
   Optional Products out of this phase unless separately authorized.
4. **`MP026-DR-C` document compliance.** Extend contract, invoice, replacement
   invoice, credit-note and export snapshots with product and tax components;
   implement explicit credit allocation and deterministic rounding.
5. **Public Optional Products.** Separately authorize public catalogue
   exposure, lead persistence and conversion revalidation. Optional items are
   never preselected; mandatory fees remain quoted fees.
6. **Reporting certification.** Define and certify WP8 metrics only after the
   tax/product/document snapshots are accepted. WP8 remains gated now.
7. **`MP026-DR-A`.** Implement customer rental eligibility separately when
   authorized; it is not a prerequisite for the tax foundation, but should
   precede any new public/new-rental entry point that needs restriction gates.
8. **Marketing and release.** Reconcile Marketing only under a separate
   authorized release control. Production hardening and certification remain a
   separate gate.

## 21. Proposed acceptance scenarios

These are proposed scenarios only. No staging financial records were created.

### Tax configuration

- No configured tax produces no tax controls and zero tax.
- One configured tax preserves the simple Include in tax base flow.
- Multiple taxes can be selected independently per charge.
- 9.975% is stored and rendered exactly under the selected fixed-scale model.
- A charge can be taxable, untaxed, zero-rated or exempt according to the
  accepted contract.
- Tax version changes affect new postings only and preserve older snapshots.
- Cross-tenant tax configuration reads and writes are denied.

### Rental charges

- Taxable and untaxed ordinary charges calculate correctly.
- A line can select multiple taxes or only one of several configured taxes.
- Base, Optional Product, manual, mandatory and conditional lines use the same
  tax contract.
- A historical charge reversal is exact, including tax components.
- Amending a charge after a tax configuration change does not rewrite the
  original line.

### Cancellation and no-show

- Taxable and untaxed cancellation fees preview and post correctly.
- Taxable and untaxed no-show fees use the same shared path.
- Multiple-tax cancellation/no-show fees show each component.
- A zero-fee cancellation leaves no fee tax.
- Fully paid, partially paid and unpaid rentals produce correct outstanding,
  refund and excess-credit positions.
- Fee posting causes the correct replacement-invoice behavior.
- Concurrent and retried requests are locked/idempotent with no duplicate fee.

### Products & Fees

- Catalogue creation, edit, archive and restoration honor authorization.
- Historical selected-product snapshots remain unchanged after catalogue edits.
- Optional product selection is explicit and not preselected.
- Mandatory fee inclusion is visible and not presented as optional.
- Conditional surcharge applicability is server-resolved.
- Fixed, per-day, quantity and percentage pricing obey declared bases and
  rounding; per-day and percentage features reject unsupported cases until
  their server contracts exist.
- Rental duration amendments, tenant isolation and unauthorized price/tax
  override rejection are covered.

### Financial documents

- Single-tax and multi-tax invoices render from immutable snapshots.
- Mixed-taxability lines show tax names, rates, bases and amounts.
- Full, partial, successive and concurrent credit notes are bounded by the
  original invoice and retain explicit tax attribution.
- Historical and voided documents remain unchanged.
- Settlement attribution remains document-level and separate from rental-level
  receipts and customer credit.
- Deterministic rounding reconciles line, document and export totals.

## 22. Risks, blockers and unresolved owner decisions

Owner decisions required before implementation:

- exact fixed-scale tax-rate precision and maximum accepted rate;
- independent versus compound taxes and whether tax-inclusive pricing is in
  the first release;
- taxable versus zero-rated versus exempt semantics and required evidence;
- effective-date behavior for active rentals and amended cancellation/no-show
  fees;
- default tax treatment by charge/product category;
- whether tax registration identifiers are agency-level, tax-level or both;
- catalogue pricing-basis scope, percentage bases and inventory responsibility;
- product applicability rules and branch/location scope;
- explicit versus proportional credit-note line allocation;
- WP8 definitions for gross, net, tax, credits, refunds and cash/accrual;
- jurisdiction-specific review and owner acceptance of customer-facing wording.

Primary risks are tax-law variation, rounding divergence between client and
database, accidental historical restatement, catalogue/product duplication,
public quote drift, mixed-currency aggregation and report claims exceeding
available tax/component evidence. The four undeployed Edge Functions,
staging artifact/provenance qualifications, indexing/access-protection gap,
React Router advisories, existing ESLint warnings and other production
obligations remain unchanged.

## 23. Roadmap reconciliation

The existing deferred records are reconciled to the current product direction:

| Identifier | Current status | Current direction |
|---|---|---|
| `MP026-DR-A` | Deferred; not implemented | Customer Rental Eligibility & Do Not Rent; unchanged |
| `MP026-DR-B` | Deferred; recommended next | International Tax Configuration & Charge Tax Integration |
| `MP026-DR-C` | Deferred; not implemented | Financial Document Tax Compliance |
| `MP026-DR-D` | Deferred; not implemented | Agency Products & Fees Catalogue |

The prior independent cancellation/no-show agency tax-settings proposal is
**superseded**. Optional Products is the customer-facing term. Products & Fees
is the agency-management term. No identifier is marked implemented, completed
or activated by this report.

The existing checkpoint, Feature Tracker, Master Roadmap and Master Completion
Program records must preserve their historical evidence while appending this
assessment as the current direction. Marketing remains ON HOLD, WP8 remains
GATED and production remains UNAUTHORIZED.

## 24. Outstanding production obligations

The following remain open and were not remediated:

- React Router dependency advisories.
- Four undeployed Edge Functions.
- Staging versus production build-command separation.
- Hosted artifact provenance limitations.
- Optional exact overpaid-PDF byte-level regression.
- Multi-currency and tenant-isolation qualifications.
- Staging indexing versus actual access protection.
- Existing ESLint warnings.
- Production hardening and certification.

No automatic dependency remediation, staging mutation, deployment or production
inspection was performed.

## 25. Recommended next separately authorized implementation directive

Authorize only:

**`MP026-DR-B — International Tax Configuration & Charge Tax Integration`**

The directive should cover the agreed precision/rounding contract,
backward-compatible agency tax definitions and versions, charge-level tax
selection, deterministic server-side calculations, ordinary charge integration,
shared cancellation/no-show integration, historical snapshot preservation and
focused acceptance evidence.

It should explicitly prohibit implementation of Products & Fees, public
Optional Products, credit-note document extensions, customer rental
eligibility, WP8, Marketing or production unless separately authorized. The
directive must preserve the existing `rental_line_items` charge ledger,
payment/allocation model, invoice replacement lifecycle, MP-026 settlement
attribution, credit/deposit separation, reversals, RLS and financial
authorization boundaries.

## Validation and stop state

This report is the complete architecture assessment for owner review. It is
intended for a documentation-only local commit after validation of path
references, identifier consistency, whitespace and scope. No implementation or
deployment follows automatically.

Marketing remains ON HOLD. WP8 remains GATED. Production remains UNAUTHORIZED.

## 2026-12-14 — accepted taxation baseline and DR-D dependency update

The current accepted taxation application baseline is `ee6653a8175f295a4c236824215049b04b96eb83` on staging project `yeklucfthspvejlkffln`; MP-026 International Taxation is complete and owner accepted at 8/8. This supersedes the earlier pre-certification implementation-readiness state in this assessment. No tax foundation, charge tax, document or credit acceptance is reopened.

The next planned package is `MP026-DR-D` Optional Products, but implementation is **not authorized** by the roadmap assessment. DR-D must consume the certified tax identities, effective versions, per-line tax selections, authoritative calculation, immutable components, invoice/credit allocation and document adapters already in the application. A catalogue selection should preload the configured tax identity choices; the posting transaction resolves the effective versions and stores applied facts with the existing rental line. Do not create a product tax engine, parallel tax ledger, or new financial document model. Owner decisions about per-rental/per-day/per-unit pricing, currency, tax overrides/version changes, extensions, early returns, amendments, cancellation/no-show and product removal remain open as enumerated in the Post-MP-026 roadmap handoff.

The historical rules in this assessment remain controlling: never infer or fabricate historical tax facts; current catalogue or agency tax settings must not rewrite issued rentals, credits, agreements or invoices; a catalogue selection must preserve its actual applied description, price, quantity and tax facts. Public booking integration, mandatory/conditional fees, percent pricing, bundles and inventory remain later-phase candidates requiring separate authorization. This update is documentation-only.

## 2026-12-15 — DR-D Phase 1 R1 status reconciliation

The owner subsequently authorized Phase 1 implementation and approved the protection and ordinary-product lifecycle policies. Local candidate `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` is technically certified against the seven approved policies with 270/270 test files and 5,564/5,564 tests, 7 real PostgreSQL concurrency files/31 tests, and 17/17 focused Optional Products database tests. The implementation continues to use the existing tax identities, frozen versions, line ledger, credit allocation and document adapters. Two local migrations are pending in order; neither was applied to staging. Staging promotion, owner UAT and production access remain unauthorized. Earlier pending-decision and PARTIAL statements in this assessment are historical and superseded by the R1 report addendum.

## 2026-12-15 — DR-D Phase 1 implementation evidence

The owner subsequently authorized local Optional Products implementation and resolved the protection and ordinary-product lifecycle policies. The earlier pending-owner-decision language is superseded. The current additive migration and implementation evidence are documented in `PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md`. DR-D uses existing frozen tax identities, versions and line-item snapshot machinery; no parallel product tax calculation or financial ledger is introduced.

The local work is not a staging release: `20261214100000_mp026_dr_d_optional_products.sql` is the sole pending local migration; shared staging remains at the accepted taxation baseline and has no new DR-D rows. The local result is PARTIAL pending outstanding acceptance coverage. Owner-approved policies remain unchanged; public booking, mandatory items, pricing percentages, bundles, inventory and WP8 reporting remain deferred.
