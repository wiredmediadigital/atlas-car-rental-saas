# PEVVY — Guided Rental Workflow Assessment

| Field | Value |
|---|---|
| **Report title** | PEVVY Guided Rental Workflow Assessment |
| **Execution date** | 2026-12-20 |
| **Workstream** | Guided Rental Workflow (four-stage progress indicator and contextual operational checklist on the existing rental details page) |
| **Assigned agent** | Guided Rental Workflow specialist, PEVVY multi-agent assessment (Wave 3) |
| **Execution authority** | **ASSESSMENT AND PLANNING ONLY.** Implementation, migration authoring, deployment and database access are **NOT** authorized. No application source, migration, test, config or CI file was modified. No `supabase` command was run. No database was touched. Production (`ysnumxtzcgzyabrghxwq`) was not accessed. No state-changing git was run. This document is the single authorized file creation. |
| **Repository** | `atlas-car-rental-saas` / PEVVY |
| **Worktree (source of truth for application source)** | `E:\pevvy-followon` |
| **Branch (source worktree)** | `integration/invoice-hardening` |
| **Full commit SHA of the tree read** | `2c4def5666582f2edd61794f0aa58e9091ddb796` (confirmed by `git rev-parse HEAD` before any file was opened) |
| **Worktree (documentation only)** | `E:\pevvy-master-integration`, branch `integration/master-roadmap` — used **only** for `Roadmap/` documentation. 70 `src/` files differ between the two trees; the master-integration tree is the stale application lineage and no application source was read from it. |
| **Deliverable path** | `E:\pevvy-master-integration\Roadmap\Reports\PEVVY_GUIDED_RENTAL_WORKFLOW_ASSESSMENT_20261220.md` |

**Evidence convention used throughout.**

- **[V]** — verified by me, by reading the named file at `2c4def5` in `E:\pevvy-followon`. Every `file:line` reference marked [V] was read in this session.
- **[P]** — inherited from a prior Wave 1/2 assessment and **not** re-verified here. The source assessment is named.
- **[I]** — my inference. Reasoning is stated; it is not a verified fact.

---

## 1. Sources inspected

### 1.1 Application source and migrations read at `2c4def5` in `E:\pevvy-followon` [V]

| Path | Why |
|---|---|
| `supabase/migrations/20261203101000_rental_exception_kinds.sql` | WP9 vocabulary |
| `supabase/migrations/20261203101100_rental_exceptions.sql` | WP9 substance (529 lines, read in full) |
| `supabase/migrations/20260813090400_rentals.sql` | `rentals`, `rental_drivers` base schema |
| `supabase/migrations/20260813090600_rls.sql` | `rentals_insert`, `rentals_update`, `organization_settings_update` policies |
| `supabase/migrations/20260815100000_rental_operations.sql` | `app.guard_rental_status_transition`, condition-phase enum |
| `supabase/migrations/20260815100100_rental_contracts.sql` | `rental_contracts`, `rental_condition_photos`, original `rental_confirm` / `rental_check_out` / `rental_check_in` |
| `supabase/migrations/20260814120000_customer_identity.sql` | `customer_documents` |
| `supabase/migrations/20261113100500_booking_lead_conversion.sql` | `convert_booking_lead` (read in full) |
| `supabase/migrations/20261116100000_rental_assignment_schema_foundation.sql` | `rental_vehicle_inspections`, `rental_inspection_phase` |
| `supabase/migrations/20261118100000_rental_pointer_security_remediation.sql` | the column-level UPDATE grant on `public.rentals` |
| `supabase/migrations/20261118120000_assignment_lifecycle_operations.sql` | effective `rental_check_out` / `rental_check_in` / `rental_complete` / `rental_swap_vehicle` |
| `supabase/migrations/20261120100000_assignment_feature_activation.sql` | `set_assignment_feature_enabled`, in-place function rewrite |
| `supabase/migrations/20261127100000_rental_pricing_amendment_history.sql` | `app.guard_rental_pricing_inputs` |
| `supabase/migrations/20261128100000_rental_lifecycle_authorization.sql` | `app.guard_rental_lifecycle_columns`, the DEFINER conversion |
| `supabase/migrations/20261128140000_*.sql` | `app.assignment_lifecycle_active` default |
| `supabase/migrations/20261129100000_security_deposit_transfers.sql` | `app.rental_deposit_position` |
| `supabase/migrations/20261129100100_security_deposit_operations.sql` | `public.rental_deposit_position` wrapper |
| `supabase/migrations/20261202100600_pricing_authorization_and_booking_containment.sql` | INSERT triggers on `rentals` |
| `supabase/migrations/20261203100700_payment_ledger_views.sql` | `public.outstanding_balances` |
| `supabase/migrations/20261225100000_mp026_dr_d_r4_3_commitment_survives_completion.sql` | the handed-over set, and the single-writer argument for `status='active'` |
| `src/features/rentals/lifecycle.ts` | the client lifecycle mirror, `actionState`, `primaryAction` |
| `src/features/rentals/components/RentalExceptions.tsx` | WP9 interface |
| `src/features/rentals/components/RentalTabs.tsx` | the four existing tabs |
| `src/features/rentals/deposits.ts` | deposit vocabulary and `DepositPosition` |
| `src/features/overview/components/SetupChecklist.tsx` | the existing checklist pattern |
| `src/features/customers/identity.ts` | `driverEligibility` |
| `src/pages/rentals/RentalDetailPage.tsx` | 1372 lines; structure mapped, header region (lines 590–730) read in full |
| `src/features/rentals/components/HandoverDialog.tsx` | header read; 1139 lines |
| `src/types/database.ts` | `RentalRow`, `ContractSnapshot`, `OutstandingBalanceRow` |
| `DESIGN.md` | read in full (58 lines) |

### 1.2 Wave 1/2 assessments consumed, not restated [P]

Read in `E:\pevvy-master-integration\Roadmap\Reports\` via a delegated read. Their designs are **referenced, not reproduced**:

- `PEVVY_CUSTOMER_IDENTITY_DRA_ASSESSMENT_20261219.md` (DRA)
- `PEVVY_COMMERCIAL_AND_DEPOSIT_ASSESSMENT_20261219.md` (COM)
- `PEVVY_PUBLIC_BOOKING_ASSESSMENT_20261219.md` (PB)
- `PEVVY_FLEET_AND_RENTAL_HISTORY_ASSESSMENT_20261219.md` (FLEET)
- `PEVVY_CORE_SECURITY_ASSESSMENT_20261219.md` (SEC)
- `PEVVY_DOCUMENT_INTEGRITY_ASSESSMENT.md` (DOC)

---

## 2. WP9 first — what `rental_exceptions` actually models

**This section is the directive's precondition, and it is answered before any new infrastructure is proposed.**

### 2.1 There is no table called `rental_exceptions` [V]

The starting signal named `supabase/migrations/20261203101100_rental_exceptions.sql`. The migration is named for exceptions; it creates no table of that name. What it actually creates, in full:

| Object | Location | What it is |
|---|---|---|
| `'toll'`, `'traffic_violation'`, `'administrative_fee'` | `20261203101000_rental_exception_kinds.sql:46-48` | three new values on the existing `public.rental_charge_kind` enum |
| `'correction'` | `20261203101000_rental_exception_kinds.sql:50` | one new value on `public.rental_distance_role` |
| `public.rental_odometer_corrections` | `20261203101100:192-240` | an append-only evidence table: `previous_odometer`, `corrected_odometer`, a stored generated `difference`, the `line_item_id` of the correction posted beside the original charge, `amount_minor`, `currency`, a mandatory `reason`, an `idempotency_key`, `corrected_by`, `corrected_at` |
| `public.rentals.no_show_at` | `20261203101100:434` | one timestamp column |
| `public.rental_correct_return_odometer(uuid, integer, text, uuid)` | `20261203101100:255-421` | manager-only `SECURITY DEFINER` RPC that puts a finalised return reading right without overwriting the original charge |
| `public.rental_record_no_show(uuid, bigint, text)` | `20261203101100:443-529` | manager-only `SECURITY DEFINER` RPC that stamps `no_show_at` and then delegates to `public.rental_cancel` |
| a widened `app.recalculate_rental_totals` | `20261203101100:80-160` | so a negative correction is not classified as a discount |
| a narrowed unique index and a relaxed check constraint | `20261203101100:25-32`, `:171-186` | so a correction may repeat while "one estimate, one actual, one reconciliation" stays structural |
| a purge-list entry | `20261203101100:466-470` | `rental_odometer_corrections` registered in `app.organization_purge_tables()` |

The frontend half, `src/features/rentals/components/RentalExceptions.tsx` (280 lines) [V], renders exactly two controls — "Record a no-show" and "Correct the return reading" — plus a caution Alert when `rental.no_show_at !== null`. It returns `null` when neither applies (`RentalExceptions.tsx:79-81`), with the comment "An empty card headed 'Exceptions' is furniture that asks the reader to work out why it is empty."

### 2.2 Verdict

**WP9 is a post-hoc correction and exception-recording facility. It is not a checklist, it is not a generic exception log, and it must not carry guided-workflow state.**

Four reasons, each from the source:

1. **It has no requirement vocabulary.** Its only enumerated "kinds" are *charge* kinds and one *distance role* (`20261203101000:46-50`) [V]. Nothing in WP9 can name a requirement, let alone its mandatory/recommended status or its applicability.

2. **`rental_odometer_corrections` is structurally about one fact.** `previous_odometer` and `corrected_odometer` are both `not null` with `check (>= 0)`, and `rental_odometer_corrections_moved` refuses a row where they are equal (`20261203101100:196-197`, `:238`) [V]. A checklist item has no odometer. Widening this table to hold checklist state would mean nullable odometers on a table whose whole integrity argument is that those columns are present and different.

3. **It is append-only by design and has no state transitions.** There is no UPDATE policy and no DELETE policy; `revoke all ... from anon, authenticated` strips Supabase's default grants and only `select` is restored (`20261203101100:243-249`) [V]. The migration's own self-check asserts that `authenticated` cannot insert (`:498-500`). A checklist item whose state moves from pending to complete is the opposite shape.

4. **Its RLS and purge registration are shaped for evidence, not for working state.** The purge comment at `:468-470` explains it is emptied *before* `rental_line_items` because it points at the charge line it produced [V].

### 2.3 But WP9 is a consumer of the guided workflow, and the design must serve it

Three concrete couplings, all verified:

- **Stage 1 ends in a no-show, not in a failure.** `rental_record_no_show` refuses any rental whose status is not `reserved` (`20261203101100:491-494`) [V], stamps `no_show_at` *before* cancelling so "a reader of the cancelled booking can never find it without the fact that explains it" (`:502-504`), then calls `public.rental_cancel`. A stage model that showed a no-show as "stage 1 incomplete" would contradict the record.
- **Stage 4 can be re-opened by a correction.** `rental_correct_return_odometer` leaves the original charge standing and posts a signed correction beside it (`:355-381`), then updates `return_odometer` last (`:400-402`) [V]. The rental's totals move. A guided workflow that cached a stage-4 "settled" conclusion would go stale; it must derive from the live records.
- **Correcting a reading can invalidate an issued invoice.** The migration states WP6's `rental_invoice_position` then reports the invoice as understated or overstated (`20261203101100:40-43`) [V]. That is a stage-4 pending item the checklist should surface, and it already has an authoritative source.

**Recommendation R-WP9:** reuse WP9's *pattern* — a dedicated, append-only, RPC-written, purge-registered table with `revoke all` before a narrow `grant` — if and when the workflow needs stored state. Do not reuse WP9's *tables*.

---

## 3. What already determines progress — the authoritative-record inventory

The owner's requirement is that progress is derived automatically from authoritative records. This section establishes, per stage question, exactly which record answers it. Where none exists, that is recorded as a **gap**, not filled by inference.

### 3.1 Questions existing records CAN answer

| Stage question | Authoritative source | Evidence | Notes |
|---|---|---|---|
| Is a primary driver named? | `public.rental_drivers` where `driver_role = 'primary'` | `20260813090400_rentals.sql:199-226` [V]; enforced by `rental_confirm` at `20260815100100:354-360` [V] | A hard precondition of `draft → reserved` |
| Is a licence recorded on *this contract*? | `rental_drivers.license_number`, `license_country`, `license_expires_on` | `20260813090400:208-210` [V] | All three are **nullable**. "Recorded" is answerable; "valid" only when `license_expires_on` is non-null |
| Does the customer have identification on file? | `public.customer_documents` (`document_type`, `document_number`, `issuing_country`, `issued_on`, `expires_on`, `license_classes`, `file_path`) | `20260814120000:101-160` [V] | Customer-scoped, not rental-scoped — see gap G-2 |
| Has a contract been issued? | a `public.rental_contracts` row with `superseded_at is null` | `20260815100100:98-138` [V] | |
| Has the contract been signed? | `rental_contracts.status = 'signed'`, `signed_at`, `renter_signature_name` | `20260815100100:110-119` [V] | Strength is weak — see gap G-5 |
| Is a deposit required, and is it satisfied? | `public.rental_deposit_position(uuid)` → `app.rental_deposit_position(uuid)`: `required_minor`, `collected_minor`, `applied_minor`, `refunded_minor`, `held_minor`, `outstanding_minor`, `release_pending_minor`, `available_minor`, `settlement` | wrapper `20261129100100:433-462` [V]; function `20261129100000:269-347` [V] | The only correct satisfaction test. `required_minor` is `rentals.deposit_minor`; `outstanding_minor = greatest(deposit_minor − collected, 0)` |
| What is the payment position? | `rentals.amount_paid_minor`, `customer_obligation_credit_minor`, generated `balance_due_minor`, generated `payment_status` | `src/types/database.ts:844-852` [V] | `balance_due_minor` and `payment_status` are generated columns |
| When was the vehicle handed over, and at what readings? | `rentals.picked_up_at`, `pickup_odometer`, `pickup_fuel_percent`, `pickup_condition_notes`, `pickup_recorded_by` | written at `20261118120000:112` [V]; frozen at `20261128100000:230-241` [V] | `picked_up_at` + `pickup_odometer` are *required* for `status='active'` by `20260815100000:464-469` [V] |
| When was the vehicle returned, and at what readings? | `rentals.returned_at`, `return_odometer`, `return_fuel_percent`, `return_condition_notes`, `return_recorded_by` | written at `20261118120000:143` [V]; frozen at `20261128100000:230-241` [V] | **Corrects a Wave-1/2 gap:** COM and DRA did not name these columns; they exist and are guarded |
| Are condition photos on file for each phase? | `public.rental_condition_photos` with `phase in ('pickup','return')` | table `20260815100100:203-222` [V]; enum `20260815100000:65` [V] | Always present for every agency; photos are optional, so a count of zero is a real "not recorded" |
| Was this rental converted from a public booking request? | `public.booking_leads.converted_rental_id` (reverse lookup) | `20261113100500:192-197` [V] | There is **no** forward pointer on `rentals` — see gap G-6 |
| Was this rental cancelled, and why? | `rentals.cancelled_at`, `cancelled_by`, `cancellation_reason` | `src/types/database.ts:873-875` [V] | |
| Did the customer fail to collect? | `rentals.no_show_at` | `20261203101100:434` [V] | |
| Has the hire been extended? | `rentals.extension_count`, `original_ends_at` | `src/types/database.ts:871-872` [V]; both frozen at `20261128100000:243-244` [V] | |
| Was the vehicle substituted before handover? | `public.rental_substitute_vehicle` is the only pre-handover path and it refuses anything but `draft`/`reserved` | `20261118100000:44-90` [V] | The *fact* of the substitution is not separately recorded unless the assignment lifecycle is on — see G-4 |
| Was the vehicle swapped mid-hire? | `public.rental_vehicle_assignments` rows with `reason = 'active_swap'`, plus `rental_vehicle_inspections` with `phase in ('swap_out','swap_in')` | `20261118120000:160-242` [V] | Only when the assignment lifecycle is active — see G-4 |
| Has the return reading been corrected? | `public.rental_odometer_corrections` | `20261203101100:192-240` [V] | |
| Is money still outstanding after the hire ended? | `public.outstanding_balances` | `20261203100700:228-294` [V] | Deliberately includes completed and cancelled hires |

### 3.2 Questions existing records CANNOT answer — gaps

These are gaps. The guided workflow must present them as unrecorded, and must not infer them.

- **G-1 — Customer identity verification.** No record exists. There is no `verified`, `eligibility` or `identity_checked` fact on `customers` or `rentals` [V, by absence in `src/types/database.ts` `RentalRow` and by grep]. DRA proposes an eligibility-state table (`can_rent` / `flagged` / `restricted` / `do_not_rent`); it is **not implemented** and is blocked on eleven Tier-1 owner decisions [P: DRA]. The only identity machinery that exists today is `public.find_customer_duplicates` [P: DRA].

- **G-2 — "A document was checked at this hire."** `customer_documents` is customer-scoped and mutable. It answers "is a licence on file *today*", not "was one checked when this car was handed over". The closest rental-scoped fact is the frozen `ContractSnapshot.renter.identity_documents` array (`src/types/database.ts:945-950`) [V] — which exists only if a contract was issued, and freezes `document_type`, `document_number`, `issuing_country` and `expires_on` only. `src/features/customers/identity.ts:103-115` defines `driverEligibility()` and its own doc-comment says it is "Driver eligibility, as the Rentals module **will need to** ask it" [V]. Its only non-test consumer is `src/features/customers/components/CustomerBadges.tsx:35` — the Customers module, not Rentals [V]. **The rental workflow does not consult driver eligibility anywhere today.**

- **G-3 — A structured pre-handover or return inspection, for most agencies.** `public.rental_vehicle_inspections` exists with `phase in ('pickup','swap_out','swap_in','return')` (`20261116100000:58-63`, `:247-274`) [V] and a `unique (assignment_id, phase)` immutability key. But `rental_check_out` writes an inspection **only** when the assignment lifecycle is active for the organization (`20261118120000:113-115`) [V], and `app.assignment_lifecycle_active` defaults to **false**: "The default is FALSE: an agency nobody has switched on does not have the feature" (`20261128140000:49-51`, comment at `:63-64`) [V]. Activation is an admin-only per-organization row (`20261120100000:100-134`) [V]. **For an agency that has not switched this on, there is no inspection record for any rental.** The universally present substitutes are `rentals.pickup_condition_notes` / `return_condition_notes` (free text, nullable) and `rental_condition_photos` (optional). FLEET reports it could not establish whether any staging organization has the lifecycle activated [P: FLEET].

- **G-4 — Vehicle-substitution history, for most agencies.** Same cause as G-3: `rental_vehicle_assignments` rows exist only where the lifecycle is on, except for the historical backfill at `20261117100000_historical_assignment_backfill.sql`. FLEET reports a staging case where `rentals.vehicle_id` has moved away from a `released` assignment, so vehicle history omits a hire that happened [P: FLEET].

- **G-5 — A retrievable signed contract artifact.** DOC establishes there is no retrieval path at all: the only read of `pdf_path` is an emptiness guard, `signRentalUrl` has zero call sites, and no download against `rental-documents` exists; every view re-renders from the snapshot; `pdf_sha256` is back-stamped by a lazy backfill and is therefore not an issue-time hash, and it is writable by any staff member through PostgREST because `app.guard_contract_immutability()` does not cover the four `pdf_*` columns [P: DOC, re-verified by COM §12]. **Consequence for this design:** `rental_contracts.status = 'signed'` is a legitimate checklist fact (a row says a human recorded a signature), but the checklist must not describe it as a verified or retrievable signed document.

- **G-6 — Rental origin.** `public.rentals` has no origin, channel or source column [V: full `RentalRow` read, `src/types/database.ts:807-884`]. A converted public booking is identifiable only by reverse lookup on `booking_leads.converted_rental_id` [V]. A direct rental and a staff-created reservation are **indistinguishable after creation**: `created_by` says who, not how, and `convert_booking_lead` inserts the rental directly at `status='reserved'` without calling `rental_confirm` and without setting `confirmed_at` (`20261113100500:160-171`) [V].

- **G-7 — Fuel-policy or damage assessment.** No "assessed" fact exists. `pickup_fuel_percent` and `return_fuel_percent` are readings, not a judgement. `organization_settings.fuel_policy` is free text up to 2000 characters [V].

- **G-8 — Any per-rental requirement record.** Nothing in the schema models "this hire required X" or "X was waived". This is the only genuinely new data the feature needs, and §7 argues for keeping it to configuration rather than per-rental rows in release 1.

### 3.3 A correction to an inherited premise

The brief carried this constraint: *"Direct PostgREST writes to `public.rentals` exist, so an RPC-only gate is insufficient; mandatory enforcement must be a trigger or sit at the single `rental_check_out` chokepoint."*

**The conclusion is right. The premise needs splitting, and the split changes what has to be built.** [V]

- `20261118100000:14-36` revokes `UPDATE` on `public.rentals` and re-grants it **column by column for every non-generated column except `vehicle_id`**, as the schema stood on 2026-11-18 [V].
- But `app.guard_rental_lifecycle_columns` (`20261128100000:206-258`, trigger `rentals_guard_lifecycle_columns` `before update ... for each row` at `:265-269`) [V] refuses a direct client write to **fourteen** columns in **every** state, exempting only `current_user = <table owner>` and `app.rental_charges_purge_exempt(old.id)`. The fourteen, read from `:224-240`: `status`, `confirmed_at`, `cancelled_at`, `cancellation_reason`, `picked_up_at`, `returned_at`, `pickup_odometer`, `return_odometer`, `pickup_fuel_percent`, `return_fuel_percent`, `pickup_condition_notes`, `return_condition_notes`, `original_ends_at`, `extension_count`. The refusal is `42501`: *"The % of a rental is set by the action that changes it, not by editing the record."*
- `app.guard_rental_pricing_inputs` (`20261127100000:697-780`) [V] additionally refuses, once the rental has left `draft`, a direct change to `starts_at`, `ends_at`, `billable_days`, `daily_rate_minor`, `tax_rate_bps`, `currency`, **`deposit_minor`**, `customer_id` and `vehicle_id`.

**This resolves a contradiction the Wave 1/2 documents left open.** DRA reported that `rentals.customer_id` is not frozen and that no trigger exists `of customer_id`; COM reported that `guard_rental_pricing_inputs` lists `customer_id`. Both are describing the same thing from different angles, and **COM is correct**: `20261127100000:738` includes `customer_id` [V]. DRA's observation is also literally true — the trigger is bound `before update` without a column list, not `before update of customer_id` [V] — which is why a column-scoped search missed it. The operative facts are: `customer_id` is freely changeable on a `draft` (the guard returns early at `:719-722`) and refused on anything past draft.

**So, for the UPDATE path, an RPC-only gate on the lifecycle columns is already sufficient.** The real hole is elsewhere, and it is §5's subject.

---

## 4. Stage definitions, against real lifecycle statuses

### 4.1 The lifecycle as it actually is [V]

`src/features/rentals/lifecycle.ts:22-36` documents the lattice, and `app.guard_rental_status_transition` (`20260815100000:434-479`, trigger `before update of status` at `:481-484`) enforces it:

```
draft → reserved | cancelled
reserved → active | cancelled
active → completed
completed, cancelled → terminal
```

Three facts about this lattice drive the whole stage model:

1. **`status='active'` is written in exactly one statement**: `20261118120000:112`, inside `public.rental_check_out` [V]. `rental_early_handover_confirm` delegates to it [P: COM, citing `20261218100000:510`]. `20261225100000:22-29` makes the same single-writer argument from the other direction [V].
2. **Recording the return does not change the status.** `rental_check_in` writes `returned_at`, `return_odometer`, `return_fuel_percent`, `return_condition_notes`, `return_recorded_by` and nothing else on the rental (`20261118120000:143`) [V]. `rental_complete` is what moves `active → completed` (`:158`) [V]. The interface already reflects this: `describeRentalState()` returns "Returned. The vehicle is back; the rental is waiting to be completed." (`lifecycle.ts:55-57`) [V], and `RentalDetailPage.tsx:604-609` renders a "Vehicle returned · rental completion pending" line [V].
3. **There is no status for "preparing".** Stage 2 has no status of its own and never will; it is the interval between `reserved` and `active`.

### 4.2 The four stages, defined

| Stage | Opens when | **Completion fact (the only test)** | Closes into |
|---|---|---|---|
| **1 Reservation** | the rental row exists | `status in ('reserved','active','completed')` | stage 2, or terminal via `cancelled` / `no_show_at` |
| **2 Rental preparation** | `status = 'reserved'` | *no single fact* — stage 2 is complete when every applicable stage-3 precondition is satisfied; it has no record of its own | stage 3 |
| **3 Checkout and vehicle handover** | `status = 'reserved'` and the desk opens the handover | `status = 'active'` (equivalently `picked_up_at is not null and pickup_odometer is not null`, which `20260815100000:464-469` already requires for that status) | stage 4 |
| **4a Return (physical)** | `status = 'active'` | `returned_at is not null` | 4b |
| **4b Financial settlement** | `returned_at is not null` | `status = 'completed'` **and** `balance_due_minor = 0` **and** `rental_deposit_position.held_minor = 0` | terminal |

**Stage 4 is deliberately split.** `rental_check_in` and `rental_complete` are different events in the schema; a single stage-4 completion fact would force the indicator to call a returned-but-unpaid hire "stage 4 incomplete" in a way that implies the car is still out. 4a and 4b are shown as two rows inside one numbered stage, so the strip stays four-wide as the owner asked.

**Note on `confirmed_at`.** It is tempting as the stage-1 fact. It is wrong: `convert_booking_lead` inserts at `status='reserved'` without setting it (`20261113100500:160-171`) [V]. Every converted public booking would read as stage-1 incomplete. **Use `status`.**

### 4.3 Task completion rules — exact source of truth per requirement

`M` = proposed mandatory candidate, `R` = recommended. Mandatory status is a **proposal**, not a decision; see §7 and §12.

#### Stage 1 — Reservation

| # | Requirement | Completion rule | Source of truth | M/R |
|---|---|---|---|---|
| 1.1 | A customer is attached | `rentals.customer_id is not null` | `rentals` — `not null` by schema [V] | M (structural) |
| 1.2 | A primary driver is named | `exists (select 1 from rental_drivers where rental_id = r.id and driver_role = 'primary')` | `rental_drivers` [V]; already enforced by `rental_confirm` (`20260815100100:354-360`) | M (already enforced) |
| 1.3 | The reservation is confirmed | `status in ('reserved','active','completed')` | `rentals.status` [V] | M (already enforced) |
| 1.4 | Dates and vehicle are agreed | `starts_at`, `ends_at`, `vehicle_id` present; availability settled by `rentals_no_vehicle_overlap` | `rentals`; exclusion constraint [P: `20260815100100:331-334` comment, V] | M (already enforced) |
| 1.5 | The deposit requirement is set | `rentals.deposit_minor` — present as a figure, which may legitimately be `0` | `rental_deposit_position.required_minor` [V] | R |
| 1.6 | The customer is eligible to rent | **NO RULE — gap G-1** | none | — |

#### Stage 2 — Rental preparation

| # | Requirement | Completion rule | Source of truth | M/R |
|---|---|---|---|---|
| 2.1 | A driving licence is recorded for the primary driver | `rental_drivers.license_number is not null` for the primary row | `rental_drivers` [V] | R → M candidate |
| 2.2 | The licence has not expired | `rental_drivers.license_expires_on is not null and license_expires_on >= current_date` | `rental_drivers` [V] | R → M candidate; **three states**: valid / expired / *expiry unrecorded*, which `driverEligibility()` already distinguishes (`identity.ts:88`) [V] and the checklist must not collapse |
| 2.3 | Identification is on file for the renter | `exists (select 1 from customer_documents where customer_id = r.customer_id)` | `customer_documents` [V] | R; **caveat G-2** — this is a customer fact, not a hire fact |
| 2.4 | The deposit is satisfied | `required_minor = 0 or available_minor >= required_minor` | `rental_deposit_position` [V] | M candidate — **this is COM's P2 proposal; it is their decision, not this workstream's** |
| 2.5 | A contract has been issued | `exists (select 1 from rental_contracts where rental_id = r.id and superseded_at is null)` | `rental_contracts` [V] | R → M candidate |
| 2.6 | The contract has been signed | `rental_contracts.status = 'signed' and signed_at is not null` on the current version | `rental_contracts` [V]; **strength caveat G-5** | R |
| 2.7 | The vehicle is roadworthy and compliant | partially answerable from `vehicles.insurance_expires_on` / `inspection_expires_on` / `registration_expires_on` / `next_service_on` [P: FLEET] | `vehicles` | R; **FLEET's constraint applies: a date is not a document** |

#### Stage 3 — Checkout and vehicle handover

| # | Requirement | Completion rule | Source of truth | M/R |
|---|---|---|---|---|
| 3.1 | Handover time recorded | `picked_up_at is not null` | `rentals` [V] | M — **already enforced** at `20260815100000:464-469` |
| 3.2 | Odometer out recorded | `pickup_odometer is not null` | `rentals` [V] | M — **already enforced**, same statement |
| 3.3 | Odometer out is not below the vehicle's mileage | enforced inside `rental_check_out` | `20261118120000:105` [V] | M — already enforced |
| 3.4 | Fuel/energy out recorded | `pickup_fuel_percent is not null` | `rentals` [V] | R — nullable by design; `null` is "not recorded", `0` is a reading |
| 3.5 | Condition out recorded | `pickup_condition_notes is not null` **or** `exists (photo where phase='pickup')` | `rentals`, `rental_condition_photos` [V] | R |
| 3.6 | A pickup inspection row exists | `exists (select 1 from rental_vehicle_inspections where rental_id = r.id and phase = 'pickup')` | `rental_vehicle_inspections` [V] | **N/A for most agencies — gap G-3.** Must render as "not available for this agency", never as incomplete |

#### Stage 4 — Return and financial settlement

| # | Requirement | Completion rule | Source of truth | M/R |
|---|---|---|---|---|
| 4.1 | Return time recorded | `returned_at is not null` | `rentals` [V] | M — already enforced for completion (`20261118120000:154`) |
| 4.2 | Odometer in recorded | `return_odometer is not null` | `rentals` [V] | M — already enforced, same statement |
| 4.3 | Odometer in is not below odometer out | enforced inside `rental_check_in` | `20261118120000:140` [V] | M — already enforced |
| 4.4 | Fuel/energy in recorded | `return_fuel_percent is not null` | `rentals` [V] | R |
| 4.5 | Condition in recorded | `return_condition_notes is not null` **or** `exists (photo where phase='return')` | [V] | R |
| 4.6 | Distance reconciled | the rental's distance lines are settled; `DistanceSummary` and `distancePosition()` already compute this | `rental_line_items` with `distance_role`; `src/features/rentals/distance-pricing.ts` [V] | R |
| 4.7 | The deposit has been released or applied | `rental_deposit_position.held_minor = 0` | `rental_deposit_position` [V] | M — **already enforced for completion** at `20261118120000:156` |
| 4.8 | The rental is completed | `status = 'completed'` | `rentals` [V] | M — gated only by 4.1, 4.2 and 4.7 |
| 4.9 | The balance is settled | `balance_due_minor = 0` | generated column [V] | R — **and it must stay recommended.** See §5.3 |
| 4.10 | An invoice, if issued, still states the rental's position | WP6 `rental_invoice_position` | [P: WP9 migration comment `20261203101100:40-43`, V] | R |

---

## 5. Mandatory enforcement matrix

### 5.1 The principle, stated first

**A UI indicator is not an enforcement boundary.** The progress strip and the checklist read the same records the server tests. They must never be the only thing that tests a mandatory requirement, and they must never be described in any report as "enforcing" anything. The existing codebase already takes this position explicitly: `src/features/rentals/lifecycle.ts:12-16` says of its own transition table, *"This is a mirror of the trigger in the database, not a substitute for it. `app.guard_rental_status_transition()` is what actually refuses an illegal change; this exists so the screen never offers an action that would be refused"* [V]. The guided workflow inherits that posture exactly.

### 5.2 The matrix

For each **mandatory** requirement: where it is enforced, whether a direct write bypasses it, and what the refusal looks like.

| Requirement | Enforced at | Mechanism | Bypassed by a direct UPDATE? | Bypassed by a direct INSERT? | Refusal |
|---|---|---|---|---|---|
| Primary driver before `reserved` | `public.rental_confirm` | RPC check | **Yes in principle, no in practice** — `status` is frozen by `rentals_guard_lifecycle_columns` [V] | **YES** — see §5.4 | `23514` *"Name the primary driver before confirming this reservation."* (`20260815100100:356-358`) [V] |
| `picked_up_at` + `pickup_odometer` before `active` | `app.guard_rental_status_transition` **and** `public.rental_check_out` | `before update of status` trigger + RPC | **No** — the trigger fires on any status update | **YES** | `23514` *"Record the pick-up time and odometer before checking a vehicle out."* (`20260815100000:466-468`) [V] |
| Odometer out ≥ vehicle mileage | `public.rental_check_out` only | RPC check | **No** — `pickup_odometer` is frozen by the lifecycle guard | **YES** | `23514` *"The odometer reading (%) is below the vehicle's recorded mileage (%)..."* (`20261118120000:105`) [V] |
| Only a `reserved` rental may be checked out | `rental_check_out` + the transition lattice | RPC + trigger | **No** | **YES** | `23514` *"Only a confirmed reservation can be checked out."* [V] |
| `returned_at` + `return_odometer` before `completed` | `app.guard_rental_status_transition` **and** `public.rental_complete` | trigger + RPC | **No** | **YES** | `23514` *"Record the return before completing a rental."* (`20260815100000:471-474`) [V] |
| Odometer in ≥ odometer out | `public.rental_check_in` only | RPC check | **No** | **YES** | `23514` *"The return reading (%) is below the reading at hand-over (%)."* [V] |
| A return is recorded once | `public.rental_check_in` | idempotency guard added at `20261128100000` §3 | **No** | **YES** | per that migration [V] |
| Deposit fully released before `completed` | `public.rental_complete` only | RPC check | **No** (`status` frozen) | **YES** | `23514` *"A deposit of % is still held. Refund it before completing the rental."* (`20261118120000:156`) [V] |
| Committed deposit amount is immutable | `app.guard_rental_pricing_inputs` | `before update` trigger | **No** | **YES** (a rental can be inserted non-draft with any deposit) | `42501` *"The deposit of a committed rental cannot be changed directly."* [V] |
| Lifecycle & handover columns are RPC-only | `app.guard_rental_lifecycle_columns` | `before update` trigger, owner-exempt | **No** — this is the guard | **YES** | `42501` *"The % of a rental is set by the action that changes it, not by editing the record."* + hint (`20261128100000:250-255`) [V] |
| **Deposit satisfied before handover** | **nowhere today** | — | — | — | **Does not exist.** COM's P2 proposal. **Blocked** on COM's eight owner decisions |
| **Licence recorded / not expired before handover** | **nowhere today** | — | — | — | **Does not exist.** This workstream's primary new-enforcement candidate |
| **Contract issued / signed before handover** | **nowhere today** | — | — | — | **Does not exist.** COM records a standing direction against new agreement gates — see §12 |

### 5.3 The non-negotiable: no money gate on the physical return

`public.rental_check_in` (`20261118120000:119-146`) [V] has exactly these refusals, and this list was read line by line:

1. rental not found (`P0002`)
2. `status <> 'active'` (`23514`)
3. `p_odometer is null or < 0` (`23514`)
4. `p_odometer < pickup_odometer` (`23514`)
5. (from `20261128100000` §3) a rental that already carries a `returned_at` is refused a *different* return; an identical retry is answered from the existing row without side effects

**None is financial.** `balance_due_minor` is not consulted anywhere in the function. The design adds nothing here, proposes nothing here, and any mandatory-requirement gate this workstream proposes must be bound to `rental_check_out`, never to `rental_check_in`.

The product has already taken this position in writing: `src/types/database.ts:1844-1849` documents `outstanding_balances` as including completed and cancelled hires *"deliberately: an unpaid balance never blocks a return, so the finished ones are exactly the bookings most likely to go uncollected"* [V].

### 5.4 The real enforcement hole: INSERT

**Verified by reading trigger bindings; not executed.** [V, with the limitation in §13]

- `app.guard_rental_status_transition` is bound `before update of status` (`20260815100000:482-484`).
- `app.guard_rental_lifecycle_columns` is bound `before update` (`20261128100000:266-269`).
- `app.guard_rental_pricing_inputs` fires on UPDATE and dereferences `old.status`.
- `rentals_insert` RLS is `has_min_role(organization_id,'staff') and billing_may_write(organization_id)` with **no constraint on `status`** (`20260813090600:255-258`, amended `20261103100100:145-147`).
- The `before insert` triggers on `rentals` that I located are: `20260813090400:192` (reference assignment), `20261202100600:120` (`set_rental_distance_unit`), `20261203100200:182`, `20261203100300:98`, `20261211100000:392`, `20261211110000:85`, plus `rentals_maintenance_guard` which is `before insert or update of vehicle_id, status, starts_at, ends_at` (`20261125130000:297`). **None of these refuses a status value.**

**Consequence.** A signed-in staff member in a billing-writable agency can `INSERT INTO public.rentals (..., status, picked_up_at, pickup_odometer) VALUES (..., 'active', <any time>, <any number>)` through PostgREST and manufacture a handed-over rental that passed no check-out. This is COM's F3, independently reached here. **This is the reason the directive's conclusion is right even though its premise about UPDATE is not:** any new mandatory gate must be bound `BEFORE INSERT OR UPDATE`, and the cleanest form is to extend `app.guard_rental_status_transition` and re-bind it from `before update of status` to `before insert or update`, as COM proposes. That is COM's package, not this one's; this assessment **confirms** the need and **does not duplicate** the design.

### 5.5 A design lever worth stating

The column-level UPDATE grant at `20261118100000:17-36` enumerated the schema **as it stood on 2026-11-18**, and no later migration re-runs it [V, by grep across all migrations: exactly one `grant update ... on table public.rentals`]. Any column added after that date is therefore **not** in the grant and is client-unwritable by default — which is exactly why `rentals.no_show_at`, added at `20261203101100:434`, could truthfully be commented *"no client may write it, because the column is outside the column-level update grant"* (`:436-438`) [V].

**So a guided-workflow column on `rentals` inherits non-writability for free. A new guided-workflow *table* does not** — it would receive Supabase's default `anon`/`authenticated` grants and must explicitly `revoke all ... from anon, authenticated` before a narrow `grant`, exactly as `rental_odometer_corrections` does at `20261203101100:243-249` [V]. And per SEC, any new org-scoped table must be registered in `app.organization_purge_tables()` or the retained list **in the same migration**, or the next purge claim fails [P: SEC].

---

## 6. Exception handling

| Exception | Existing mechanism | Stage behaviour required |
|---|---|---|
| **Early checkout** | `public.rental_early_handover_confirm(uuid)` delegates to `rental_check_out` [P: COM, `20261218100000:510`] | **No separate stage logic.** Because handover runs through the one chokepoint, any stage-3 gate applies identically. Do not add a parallel path |
| **Extension** | `public.rental_extend` (`20261113101500:37`), permitted while `active`; moves `extension_count` and `original_ends_at` | Stage must **not regress**. A rental at stage 4 that is extended returns to stage 3-complete / stage 4-open, never to stage 2. **DRA S9 and COM both direct that extension must not acquire a new gate** [P] — the checklist may *show* a deposit shortfall after an extension; it must not block |
| **Vehicle substitution, pre-handover** | `public.rental_substitute_vehicle` — `draft`/`reserved` only (`20261118100000:66-69`) [V] | Stage 2 vehicle-scoped items (2.7 roadworthiness) re-open against the new vehicle. Stage 1 and the customer items are untouched |
| **Vehicle swap, mid-hire** | `public.rental_swap_vehicle` — `active` only, manager-gated, requires reason notes, and requires consent evidence unless the reason is `breakdown`/`damage`/`maintenance` (`20261118120000:160-242`) [V] | **Stage 3 completion must NOT re-open.** The customer was handed a car; that happened. What re-opens is a *stage-3 addendum row* — "vehicle changed mid-hire", sourced from the `swap_out`/`swap_in` inspection pair where the lifecycle is active (G-4 otherwise). Re-opening stage 3 would imply the hire had not started |
| **Cancellation** | `public.rental_cancel`; `app.settle_cancelled_rental` zeroes every other line (`20261115100200:53`) [V] | The workflow **ends**, it does not fail. Render the strip as closed-at-stage-1 (or wherever it reached) with a plain sentence, not as "3 of 4 incomplete". `RentalDetailPage.tsx:637-666` already renders a cancellation Alert with the settle/unsettle affordance [V] — reuse it, do not duplicate |
| **No-show** | `public.rental_record_no_show` → stamps `no_show_at`, then `rental_cancel` (`20261203101100:443-523`) [V] | Same: a terminal, recorded outcome of stage 1. `RentalExceptions.tsx:120-137` already renders the explanatory Alert [V] |
| **Early return** | `rental_check_in(..., p_returned_at)` accepts an explicit time | Stage 4a completes early. Nothing blocks it. The `ends_at` comparison is presentational only |
| **Return with settlement incomplete** | — | **The central rule.** 4a and 4b are independent. The strip shows stage 4 "in progress", the checklist shows 4a complete and the outstanding items pending, and no part of the UI offers or implies an action that would refuse a return |
| **Return reading entered wrong** | `public.rental_correct_return_odometer` (manager only) | Stage 4 recomputes from live records; a correction may change 4.6 and 4.9 and may re-open 4.10. Never cache |

### 6.1 Keeping outstanding obligations accessible after the vehicle is back

All four already exist. The design's job is to point at them, not to rebuild them.

1. **`public.outstanding_balances`** includes completed and cancelled hires by design (`20261203100700:228-294`; documented at `src/types/database.ts:1844-1849`) [V].
2. **The rental detail page is rendered for every status.** `DepositPanel` at `RentalDetailPage.tsx:933` and `PaymentsPanel` at `:962` are rendered unconditionally within the Financials tab [V]; `DepositPanel` is rendered even when no deposit is required, showing a stub card [P: COM].
3. **`actionState('record-payment', ...)` refuses only for a cancelled rental** — not for a completed one (`lifecycle.ts:189-191`) [V]. So payment remains offered after completion.
4. **DR-D's `20261225100000`** extends the handed-over set to `{active, completed}` precisely so post-completion obligations keep their protections [V].

**One trap the copy must avoid.** `rental_complete` refuses while `deposit_held_minor > 0` (`20261118120000:156`) [V]. That is a test of *custody of the customer's own money*, not of settlement. A checklist line reading "settle the account before completing" would be wrong and would teach staff that unpaid money blocks closure. **The blocker must be named as what it is: the deposit has not been released or applied.** The existing client mirror already gets this right — `actionState('complete', ...)` returns *"Refund the deposit first."* and says nothing about balance (`lifecycle.ts:180-184`) [V].

---

## 7. Not-applicable, and honest treatment of history

### 7.1 Four states, never three

The owner asked for completed / pending / incomplete / not-applicable. Implementation needs a fifth distinction that must not be collapsed into N/A:

| State | Meaning | Example |
|---|---|---|
| **Complete** | the authoritative record exists and satisfies the rule | `picked_up_at is not null` |
| **Pending** | the stage is open and the item is expected | deposit outstanding on a `reserved` rental |
| **Incomplete** | the stage has passed and the item was not satisfied | no pickup photo on a rental already `active` |
| **Not applicable** | the requirement's *precondition* is absent, so the question does not arise | `rental_deposit_position.settlement = 'not_required'`; a `swap_in` item on a rental never swapped |
| **Not recorded** | the question arises but **no authoritative record exists or can exist** for this rental | a pickup inspection where `app.assignment_lifecycle_active` is false (G-3); any new checklist item on a pre-existing rental |

**"Not recorded" must never render as a tick, and must never render as a failure.** It renders as a neutral line with a sentence saying why.

### 7.2 Deriving N/A without fabricating completion

N/A is always derived from an authoritative record, never asserted:

- Deposit items are N/A when `rental_deposit_position.settlement = 'not_required'`, which the function derives as `deposit_minor = 0 and collected = 0` (`20261129100000:324`) [V]. Note the second conjunct: a rental with `deposit_minor = 0` that nonetheless *collected* a deposit is **not** N/A — it reads `fully_refunded`/`settled`/etc. The checklist must take the function's answer, never recompute `deposit_minor = 0`.
- Distance reconciliation is N/A when `pricing_model = 'daily'` — the same test `rental_correct_return_odometer` uses before computing a delta (`20261203101100:330`) [V].
- Swap items are N/A when no `active_swap` assignment exists.
- Inspection items are **not recorded** (not N/A) when the assignment lifecycle is off for the agency — the question is legitimate, the record is structurally unavailable.

### 7.3 Historical rentals

Every rental that exists before this feature ships has no requirement record and never had a checklist shown to the staff who handled it.

**Rules:**

1. **Never backfill.** FLEET already reports the cost of the one backfill the product did perform (`20261117100000_historical_assignment_backfill.sql`): a backfilled assignment row is indistinguishable from a live one, and the staging data now contains a `released` assignment whose vehicle no longer matches the rental [P: FLEET]. Do not repeat it.
2. **Derive what is derivable; say so about the rest.** A `completed` rental from six months ago has real `returned_at`, `return_odometer`, a real deposit position and a real contract row. Those items tick honestly. The new items (licence expiry checked, pickup photo, deposit satisfied at handover) render as **not recorded**.
3. **Say it once, at the top of the checklist, not fourteen times.** A single line — *"This hire was recorded before the workflow checklist existed. Items below are shown from the records that exist; the rest were never captured."* — above a checklist whose unrecorded items are plain and grey.
4. **No stored provenance in release 1.** Deriving everything from existing records means there is nothing to backfill and nothing to get wrong. This is the strongest argument for the derive-only architecture in §9.

---

## 8. Agency-configurable requirements

### 8.1 What must stay fixed

Anything the database already enforces is not configurable, because making it configurable would mean weakening a structural guarantee:

- the status lattice (`app.guard_rental_status_transition`)
- `picked_up_at` + `pickup_odometer` before `active`
- `returned_at` + `return_odometer` before `completed`
- `deposit_held_minor = 0` before `completed`
- odometer monotonicity at both ends
- a return recorded once

### 8.2 What is a reasonable configuration candidate

| Candidate | Why it is a policy and not a law | Dependency |
|---|---|---|
| A contract must be **issued** before handover | some agencies issue at the counter, some in advance | COM's standing direction, §12 |
| A contract must be **signed** before handover | wet-signature workflows vary; and G-5 limits what "signed" proves | COM's standing direction; DOC |
| A pickup condition photo is required | fleet-value dependent | none |
| A return condition photo is required | same | none |
| A driving licence number must be recorded for the primary driver | some agencies record it on the contract only | — |
| The licence expiry must be recorded and not past | genuinely jurisdictional | DR-A (G-1) for anything stronger |
| **The deposit must be satisfied before handover** | **COM's P2.** Listed for completeness; **this workstream does not propose it and must not pre-empt it** | COM decisions 1–8, all open |

### 8.3 Where the configuration lives

**`public.organization_settings`, as boolean columns.** [V]

- Its UPDATE policy is `app.has_min_role(organization_id,'admin')` on both `using` and `with check` (`20260813090600:165-170`) [V] — admin-only, which is the right authority for a policy that changes what the desk may do.
- The table already carries exactly this kind of operational policy: `contract_terms`, `fuel_policy`, `rental_reference_include_year`, `default_deposit_minor`, `distance_unit` [V].
- It is already purge-registered.
- A boolean column added now is, per §5.5, outside the `rentals` column grant question entirely and is covered by `organization_settings`' own admin-only policy.

**Do not create a per-requirement configuration table in release 1.** YAGNI, and SEC's rule makes every new org-scoped table a purge-governance item requiring an owner decision [P: SEC]. Six to eight booleans are enough for every candidate in §8.2.

### 8.4 The question this workstream must not answer alone

**Does configuration bind at rental creation, or at the moment the gate is tested?**

COM's first open owner decision is whether the *deposit requirement* is frozen at creation or live [P: COM]. The guided workflow inherits the question for operational requirements and the two answers are not obviously the same:

- The deposit **amount** has a strong freezing argument: it is a figure the customer was quoted, and `app.guard_rental_pricing_inputs` already freezes `deposit_minor` past `draft` [V].
- An operational requirement — "we now photograph every car at handover" — has a weak freezing argument. Freezing it would mean a policy adopted on Monday does not apply to a car going out on Tuesday under a reservation taken last week.

**Recommendation (an inference, flagged as such) [I]:** bind *operational* requirements at the moment the gate is tested, and leave the *deposit amount* frozen as COM proposes. **This recommendation is not a decision and is listed as outstanding decision OD-3 in §12.** Whichever way it goes, the consequence must be stated plainly to the owner: under "live", enabling a requirement re-opens stage 2 on every in-flight reservation at once.

---

## 9. UI proposal

### 9.1 Architecture: derive, do not store

Every state in §4.3 is computed from records the page already fetches or can fetch with one additional call (`public.rental_deposit_position`, already called at `src/features/rentals/api.ts:1492` [P: COM]). **No new table, no stored checklist rows, no backfill.** This is the single most important architectural decision in this proposal and it follows directly from the owner's own requirement that progress be determined automatically.

New module: `src/features/rentals/workflow.ts` — pure functions, no I/O, mirroring the shape of the existing `lifecycle.ts`. It exports the stage definitions, the per-requirement completion rules of §4.3, and a `workflowPosition(facts)` function. It must carry the same doc-comment posture as `lifecycle.ts:12-16`: *a mirror of the server, not a substitute for it*.

### 9.2 Placement — the existing rental details page, no new page, no wizard

`src/pages/rentals/RentalDetailPage.tsx` [V]:

| Line | What is there now | Proposal |
|---|---|---|
| 601–616 | badge row: `RentalStatusBadge`, `PaymentStatusBadge`, `OverdueBadge`, the "Vehicle returned · rental completion pending" line, the extension count | unchanged |
| **— insert here —** | | **`<RentalWorkflowProgress />`** — the compact four-step strip |
| 618–630 | `<FinancialOverview />` | unchanged |
| 632–636 | the `next && !state(next).available` caution Alert | unchanged — it already names the blocker |
| 711–725 | `<RentalTabs />` | unchanged, four tabs |
| 727–804 | overview tab: "The hire" card + a second card, in `grid gap-6 lg:grid-cols-2` | **add `<RentalWorkflowChecklist />` as a card in this grid** |

**No fifth tab. No new route. No wizard.** `src/features/financing/components/AgreementWizard.tsx` is noted as the product's wizard precedent and is **deliberately not followed**: the owner asked for an indicator on the existing page, and the rental lifecycle is already a state machine with its own dialogs.

### 9.3 The progress strip — `RentalWorkflowProgress`

Reuses the completed-circle idiom from `src/features/overview/components/SetupChecklist.tsx:85-97` [V] — an 18px bordered circle, filled `bg-brand-700 border-brand-800 text-ink-inverse` with a `lucide-react` `Check` at `size-3` when complete, `border-line-strong bg-surface` otherwise — but laid out horizontally rather than as an `<ol>`.

Horizontal overflow follows `RentalTabs.tsx:33` exactly: `-mx-4 flex items-center overflow-x-auto px-4 sm:mx-0 sm:px-0` [V]. Four labelled steps do not fit on a phone and must scroll, not wrap.

**Illustrative mockup — this is a mockup of a proposed component. It is not a screenshot and nothing resembling it exists in the product today.**

```
┌────────────────────────────────────────────────────────────────────────┐
│ (✓) 1 Reservation ──── (✓) 2 Preparation ──── (3) Checkout ──── ( ) 4  │
│     Confirmed            2 of 3 done          Next step        Return  │
└────────────────────────────────────────────────────────────────────────┘
  Next: Check out  ·  Odometer and fuel at hand-over        [Check out →]
```

Requirements on it:

- **Text, not colour alone.** DESIGN.md: *"Make financial and lifecycle meaning explicit. Do not rely on colour or an icon alone."* Each step carries a word under the number.
- **Screen-reader parity.** `SetupChecklist.tsx:109` uses `<span className="sr-only">{step.isComplete ? ' — done' : ' — not done yet'}</span>` [V]. Do the same per step, plus `aria-current="step"`.
- **Counts use `tabular-nums`**, per `RentalTabs.tsx:55` [V].
- **No new tokens, no new colours.** `brand`, `line`, `ink`, `surface` only.

### 9.4 The checklist card — `RentalWorkflowChecklist`

A `Card` in the overview grid. Reuses `Card`, `CardHeader`, `CardBody`, `Alert`, `Badge`, `Link` from `src/components/ui` and `@/app/routes/paths` — nothing new.

```
┌─ Checklist ───────────────────────────── 7 of 9 ─┐   ← mockup
│ Stage 2 · Rental preparation                      │
│                                                   │
│ (✓) Driving licence recorded        Required      │
│ (✓) Deposit collected · €500 held   Required      │
│ ( ) Contract signed                 Recommended   │  Issue contract →
│ (–) Pickup inspection               Not recorded  │
│     Assignment records are off for this agency.   │
└───────────────────────────────────────────────────┘
```

- **Mandatory vs recommended is a visible word**, not a colour or an asterisk. "Required" / "Recommended" / "Not applicable" / "Not recorded".
- **Navigation is a `Link`, never a button styled as one.** `SetupChecklist.tsx:118-121` states the rule: *"A link, not a button in link's clothing: this navigates, so it should open in a new tab on middle-click like any other link"* [V].
- **Targets are existing interfaces only**: `HandoverDialog`, `DepositPanel` (`:933`), `PaymentsPanel` (`:962`), `ContractPanel` (`:1076`), `ConditionPhotos` (`:1064`), `customerDetailPath(...)`, `vehicleDetailPath(...)` — all already imported by the page [V]. The tabbed targets use the existing `?tab=` search param the page already manages (`:713-724`) [V].
- **Icons** per DESIGN.md: `lucide-react` only, `size-4`, library default stroke, `aria-hidden="true"` on decorative glyphs.

### 9.5 The next recommended action — reuse, do not reinvent

`src/features/rentals/lifecycle.ts:216-223` already defines `primaryAction(rental)`, walking `['confirm','check-out','check-in','complete']` and returning the first available one [V]. `ACTION_LABELS` (`:225-237`) and `ACTION_PERMISSIONS` (`:132-144`) already exist, and `RentalDetailPage.tsx:632-636` already renders the "cannot yet, because X" Alert [V].

**The checklist must call `primaryAction` and `actionState`. It must not implement a second next-action resolver.** Where `primaryAction` returns an action that is not yet available, the checklist's job is to say *which checklist item is the reason* — which is the one thing the existing Alert cannot do, and the actual new value this feature delivers.

### 9.6 What is existing interface, what is proposed, what is mockup

| Item | Classification |
|---|---|
| `RentalDetailPage`, `RentalTabs`, `FinancialOverview`, `DepositPanel`, `PaymentsPanel`, `ContractPanel`, `ConditionPhotos`, `HandoverDialog`, `RentalExceptions`, `SetupChecklist` | **Existing interface**, read at `2c4def5` |
| `RentalWorkflowProgress`, `RentalWorkflowChecklist`, `src/features/rentals/workflow.ts`, the `organization_settings` boolean columns | **Proposed. Not implemented. Not authorized.** |
| The two ASCII diagrams in §9.3 and §9.4 | **Illustrative mockups.** Not screenshots. Nothing resembling them exists in the product |

### 9.7 DESIGN.md compliance

Checked against all eight items of the "Reusable UI/UX certification checklist" [V]:

| Item | Position |
|---|---|
| Existing components and tokens reused | Yes; no new token, no new dependency, no new design system |
| Semantic icons, fallback, accessible names | `lucide-react` `size-4`; decorative `aria-hidden`; every state carries a word |
| Typography, spacing, DOM order, keyboard, focus | strip placed between badges and `FinancialOverview`, before the tablist; links are links |
| Narrow viewport, 200% zoom, long strings, locales | strip scrolls horizontally per `RentalTabs.tsx:33`; no fixed-height text region |
| Loading, empty, validation, error, disabled, archived | a cancelled or no-show rental renders a closed strip, not an incomplete one |
| Financial presentation reconciles to authoritative facts | every figure from `rental_deposit_position` and the generated columns; **no second client engine**, which DESIGN.md requires explicitly |
| Browser validation | **NOT PERFORMED.** See §13 |
| Unavailable checks marked not verified | done throughout |

Light theme only. No dark-mode token set is implied or added.

---

## 10. Certification scenarios and owner UAT

### 10.1 Certification scenarios (automated, `supabase/tests/` + unit)

| # | Scenario | Pass condition |
|---|---|---|
| C-01 | `draft` rental, no primary driver | stage 1 open; 1.2 pending; next action `confirm` reported unavailable with the server's own sentence |
| C-02 | rental created by `convert_booking_lead` | stage 1 **complete** despite `confirmed_at is null`; origin reported as converted from the `booking_leads` reverse lookup |
| C-03 | `reserved`, `deposit_minor = 0`, nothing collected | deposit items **not applicable**, sourced from `settlement = 'not_required'` |
| C-04 | `reserved`, `deposit_minor = 50000`, collected 50000 then refunded 50000 | deposit **not** reported satisfied (`available_minor = 0`); proves `collected_minor` is not used |
| C-05 | `reserved`, deposit collected, release authorized | `available_minor = 0`; deposit item pending, not complete |
| C-06 | `active` via `rental_check_out` | stage 3 complete; 3.1–3.3 complete from the real columns |
| C-07 | `active`, `returned_at` set, `balance_due_minor > 0` | stage 4a complete, 4b open; **no UI affordance refuses or warns against the return**; `rental_check_in` unchanged |
| C-08 | `active`, returned, `deposit_held_minor > 0` | stage 4b blocker named as the deposit, **never** as the balance |
| C-09 | `completed` with `balance_due_minor > 0` | item 4.9 incomplete, rental appears in `outstanding_balances`, payment remains offered |
| C-10 | `cancelled` | strip renders closed, not "1 of 4"; cancellation Alert unchanged |
| C-11 | `no_show_at` set | stage 1 terminal-recorded; the existing no-show Alert is the explanation |
| C-12 | `rental_correct_return_odometer` applied | stage 4 recomputes; 4.10 re-opens if an invoice exists |
| C-13 | extended rental | no stage regression; `extension_count` surfaced; **no new gate fires** |
| C-14 | `rental_swap_vehicle` on an `active` rental | stage 3 stays complete; a swap addendum appears |
| C-15 | agency with `assignment_lifecycle_active = false` | inspection items render **not recorded**, never incomplete, never ticked |
| C-16 | a `completed` rental predating the feature | the "recorded before the checklist existed" line appears once; derivable items tick, new items read not recorded |
| C-17 | **direct `INSERT` with `status='active'`** | documents the §5.4 hole; expected to **succeed today**, which is the point of the test |
| C-18 | **direct `UPDATE` setting `status='active'`** | refused `42501` by `rentals_guard_lifecycle_columns` |
| C-19 | a newly mandatory requirement toggled on, with an in-flight reservation | behaviour matches whatever OD-3 decides; must be deterministic either way |
| C-20 | purge | any new table (if release 1 adds one) is registered; `app.organization_purge_lists_agree()` passes |

### 10.2 Owner UAT requirements

Manual, authenticated, in a browser, on staging — **none of which this assessment could perform** (§13).

1. Hire a car end to end and confirm the strip advances at the four real moments and at no other.
2. Return a car with money still owed. **Confirm nothing anywhere refuses, warns against, or discourages recording the return**, and confirm the obligation is still reachable afterwards from the rental page and from the outstanding-balances surface.
3. Complete a rental with a deposit still held and read the blocker sentence. Confirm it names the deposit.
4. Open a `completed` rental from before the feature and confirm no item claims a check that was never made.
5. Open a rental with no deposit required and confirm the deposit items read "not applicable", not "done".
6. Open a rental in an agency without assignment records and confirm the inspection items read "not recorded".
7. Convert a public booking request and confirm stage 1 reads complete.
8. Toggle a configurable requirement in Settings and confirm the effect matches OD-3's answer on an in-flight reservation.
9. Confirm on a phone that the strip scrolls and nothing is clipped.
10. Confirm every checklist link lands on the interface that completes the item, and that none opens a new page or a wizard.

---

## 11. Dependency map

| Dependency | Relationship | **Blocking?** | Evidence |
|---|---|---|---|
| **DR-A (customer identity / eligibility)** | supplies G-1. Items 1.6 and any "customer is eligible" line cannot exist without it | **Blocking for that item only.** Ship release 1 without it; the stage model has a slot | DR-A not implemented; 11 Tier-1 owner decisions open [P: DRA] |
| **DR-A's S3/S9 constraints** | "a restriction never blocks returns, payments, refunds, document access"; "extension and checkout must not be blocked by a new restriction" | **Binding on the whole design**, and this design complies | [P: DRA] |
| **DR-D** | supplies `rental_early_handover_confirm` and the handed-over set | **Not blocking** for the stage model. Blocking for any claim about early handover being certified | DR-D certified 11/11, deployed to staging, **not owner-accepted**; R4.1-01 reopened; R4.3 UAT unrun [P: COM] |
| **COM / deposits** | supplies item 2.4 and the checkout-gate design. Also supplies F1 (`deposit_held_minor` lost its guard) | **Blocking for item 2.4 only.** COM states "Fixing F1 is a prerequisite for the checkout gate, not a parallel nicety" | 8 owner decisions open; P0–P4 unauthorized [P: COM] |
| **COM's R1–R9 / C1–C10 invariants** | a required deposit is not a collected deposit; satisfaction is `available_minor >= required_minor`, never `collected_minor` | **Binding.** §4.3 item 2.4 and C-04 encode it | [P: COM] |
| **Document Integrity (DOC)** | supplies items 2.5/2.6 and gap G-5 | **Not blocking** — a `rental_contracts` row is a legitimate checklist fact. **Blocking** for any claim that a signed contract is verified or retrievable | R1–R5 proposed, none implemented [P: DOC] |
| **Fleet inspections / assignment lifecycle** | supplies items 3.6 and the swap addendum; cause of G-3 and G-4 | **Not blocking.** The design presents absence honestly | `app.assignment_lifecycle_active` defaults false [V, `20261128140000:49-51`] |
| **Fleet / vehicle compliance** | supplies item 2.7 | Not blocking | FLEET's "a date is not a document" constraint applies [P: FLEET] |
| **Availability** | the exclusion constraint settles stage 1 item 1.4 | Not blocking; already structural | [V, via `20260815100100:331-334`] |
| **Public booking conversion** | supplies origin (G-6 workaround) and causes the `confirmed_at` trap and the zero-deposit case | **Not blocking** the stage model. **Blocking** for any deposit item on a converted rental, because `convert_booking_lead` passes no deposit [V, `20261113100500:160-171`] | |
| **WP8 (register)** | any new agency-configurable policy is a WP8 register item | **Likely blocking** for §8 | WP8 gated, 4 of 12 decisions blocking [P: COM] |
| **WP9** | consumer, not substrate — §2 | **Not blocking** | [V] |
| **SEC** | purge registration for any new org-scoped table; `app.has_min_role` requires aal2 | **Binding** if release 1 adds a table | [P: SEC] |
| **SEC S-1 (`app.assign_invoice_number`)** | fixed at `2c4def5`, **not deployed to staging** (staging tip `6f9299d`, 215 migrations) | **Blocking for any staging work**, not for this assessment | [P: SEC] |
| **Source lineage** | 70 `src/` files differ between `E:\pevvy-followon` and `E:\pevvy-master-integration` | **Blocking for implementation.** The lineage must be fixed before any code is written | [V: brief; corroborated by PB and FLEET [P]] |

---

## 12. Confirmed findings, assumptions, recommendations, outstanding decisions, blockers

### 12.1 Confirmed findings (all [V] unless marked)

- **F-01** There is no `rental_exceptions` table. WP9 is a correction-and-exception facility comprising `rental_odometer_corrections`, `rentals.no_show_at` and two manager-only RPCs. **It is not a checklist substrate and must not carry guided-workflow state.** (`20261203101000`, `20261203101100`)
- **F-02** `status='active'` is written in exactly one statement, `20261118120000:112`, inside `rental_check_out`. The chokepoint holds.
- **F-03** `app.guard_rental_lifecycle_columns` freezes fourteen lifecycle/handover columns against every non-owner writer in every state (`20261128100000:206-269`). **A direct PostgREST UPDATE cannot counterfeit a handover.**
- **F-04** **But a direct PostgREST INSERT can.** No INSERT trigger on `rentals` constrains `status`, and `rentals_insert` RLS does not either. Any new mandatory gate must be bound `BEFORE INSERT OR UPDATE`. (Reasoned from trigger bindings; not executed.)
- **F-05** `rental_check_in` has no financial refusal of any kind. A physical return is never blocked by money, and nothing in this design changes that.
- **F-06** `rental_complete` is gated by `returned_at`, `return_odometer` and `deposit_held_minor = 0` — and **not** by `balance_due_minor`.
- **F-07** Return columns (`returned_at`, `return_odometer`, `return_fuel_percent`, `return_condition_notes`, `return_recorded_by`) exist and are guarded. **This corrects a gap the Wave 1/2 documents left open.**
- **F-08** `app.rental_deposit_position` is the authoritative deposit source and already separates required / collected / applied / refunded / held / outstanding / pending / available / settlement.
- **F-09** `rental_vehicle_inspections` is written only when `app.assignment_lifecycle_active(org)` is true, which **defaults false**. For most agencies there is no inspection record for any rental.
- **F-10** `convert_booking_lead` inserts at `status='reserved'` with `confirmed_at` unset and `deposit_minor` defaulted to `0`. `confirmed_at` is therefore unusable as the stage-1 fact.
- **F-11** `public.rentals` has no origin column. Converted bookings are identifiable only through `booking_leads.converted_rental_id`; direct and staff-created rentals are indistinguishable after creation.
- **F-12** `driverEligibility()` exists in `src/features/customers/identity.ts` and is consumed only by `CustomerBadges.tsx`. **The rentals workflow never asks it.**
- **F-13** The column-level UPDATE grant on `rentals` enumerated the schema as of 2026-11-18 and is never re-run, so any later-added column is client-unwritable by default.
- **F-14** `app.guard_rental_pricing_inputs` does include `customer_id` and `deposit_minor` for non-draft rentals, resolving the DRA/COM tension in COM's favour.
- **F-15** `primaryAction()` and `actionState()` already exist and must be reused rather than duplicated.

### 12.2 Assumptions

- **A-01** The deployed lineage for any implementation is `E:\pevvy-followon`, not `E:\pevvy-master-integration`. Stated in the brief; corroborated by PB and FLEET [P].
- **A-02** Migration text reflects the effective function definitions. **This is a real risk**, because `20261120100000`, `20261124100000` and `20261128100000` all rewrite function bodies in place with `do` blocks, and `20261128100000:34-46` says so itself: several functions have an effective definition that exists in no migration file [V]. The catalog was not queried.
- **A-03** The Wave 1/2 facts marked [P] are accurate. Where my own reading contradicted them (F-03, F-07, F-14), my reading governs and the contradiction is stated.
- **A-04** The owner's "four stages" is a presentation requirement, not a requirement that stage 4 have one completion fact. §4.2 splits it 4a/4b inside one numbered step.

### 12.3 Recommendations

- **R-01** Treat WP9 as a consumer, not a substrate. Reuse its *pattern* (append-only, RPC-written, `revoke all` then narrow `grant`, purge-registered) only if stored state later proves necessary.
- **R-02** **Derive every checklist state from existing authoritative records. Add no table and no stored checklist row in release 1.** This satisfies the owner's automatic-progress requirement, removes the backfill question entirely, and is the cheapest thing to get right.
- **R-03** Model stage 4 as 4a (physical return) and 4b (settlement), independent.
- **R-04** Add nothing to `rental_check_in`. Ever.
- **R-05** Bind any new mandatory gate to `rental_check_out` and to a `BEFORE INSERT OR UPDATE` trigger, per F-04 — coordinating with COM, which owns that trigger design.
- **R-06** Carry five item states, not four: complete / pending / incomplete / not-applicable / **not-recorded**.
- **R-07** Put configuration in `organization_settings` booleans (admin-only RLS). No per-requirement table in release 1.
- **R-08** Reuse `SetupChecklist`'s visual idiom and `RentalTabs`' overflow behaviour. Reuse `primaryAction`. No wizard, no fifth tab, no new route.
- **R-09** Name the completion blocker precisely: "the deposit has not been released", never "settle the account".
- **R-10** Never backfill. Say once, at the top, that a historical hire predates the checklist.
- **R-11** Sequence: (1) read-only indicator and checklist, derived, no enforcement; (2) agency configuration; (3) server enforcement, after COM's F1 and the INSERT binding. Enforcement last, because an indicator that is wrong is embarrassing and a gate that is wrong strands a customer at a counter.

### 12.4 Outstanding decisions for the owner

| # | Decision | Depends on |
|---|---|---|
| **OD-1** | Which stage-2 requirements become mandatory (licence recorded; licence not expired; contract issued; contract signed; pickup photo)? | — |
| **OD-2** | Does the deposit become a mandatory pre-handover requirement? **This is COM's decision, surfaced here, not re-opened** | COM 1–8 |
| **OD-3** | Does an operational requirement bind at rental creation or at the moment the gate is tested? §8.4 recommends the latter [I] | COM decision 1 |
| **OD-4** | Is the four-stage strip shown on a `cancelled` or no-show rental at all, or replaced entirely by the existing Alert? | — |
| **OD-5** | Exact wording of the historical-rental disclosure sentence (§7.3) | — |
| **OD-6** | Does release 1 ship read-only (R-11 step 1) and defer enforcement, or wait for enforcement? | COM, OD-1 |
| **OD-7** | Is a "customer eligible" line shown as *not recorded* now, or omitted entirely until DR-A lands? | DRA |
| **OD-8** | Is a rental-origin column worth adding to close G-6, or is the `booking_leads` reverse lookup sufficient? | — |

### 12.5 Blockers

- **B-01** No implementation authority. Assessment and planning only.
- **B-02** OD-1 unanswered — the mandatory set is undefined, so nothing can be specified beyond the read-only indicator.
- **B-03** Item 2.4 (deposit) is blocked by COM's eight decisions and by F1, which COM calls a prerequisite [P].
- **B-04** Item 1.6 (eligibility) is blocked by DR-A's eleven Tier-1 decisions [P].
- **B-05** The source lineage must be fixed before any code is written: 70 `src/` files differ between the two worktrees.
- **B-06** No authenticated staging session exists, so every browser scenario in §10.2 needs a human [P: PB, FLEET, SEC all report the same].
- **B-07** `2c4def5` is **not** the deployed staging tip (`6f9299d`, 215 migrations). Nothing may be represented as live on staging.

---

## 13. Verification limitations

Stated plainly, because several of this report's strongest claims are structural reads.

1. **No database was queried.** No `supabase` command was run; no connection to staging or production was made. Every schema claim is read from migration source at `2c4def5`.
2. **The live catalog was not inspected.** Per A-02, `20261120100000`, `20261124100000` and `20261128100000` rewrite function bodies in place, and `20261128100000:34-46` warns that some functions have an effective definition in no migration file. **F-02, F-04, F-05, F-06 and the §5.2 matrix should be re-confirmed against `pg_get_functiondef` and `pg_trigger` before anything is built on them.**
3. **F-04 (the INSERT hole) was reasoned, not demonstrated.** I read the trigger bindings and the `rentals_insert` policy. I did not execute an INSERT. It must not be reported as an observed defect until someone does — the same discipline DRA applies to its own `customer_id` finding [P].
4. **No browser verification.** No screenshot, no rendered page, no interaction. Every UI claim is source inspection; DESIGN.md states that source inspection alone is not visual certification, and this report does not claim otherwise. The two ASCII diagrams are mockups.
5. **No test was run.** `npm run verify` was not executed.
6. **The Wave 1/2 facts marked [P] were read through a delegated agent**, not by me directly, except where my own reading independently covered the same ground (F-03, F-07, F-14, and the deposit-position derivation).
7. **Staging data was not examined.** The real distribution of rentals across stages, the proportion of agencies with the assignment lifecycle active, and the number of historical rentals the §7.3 disclosure would affect are all unmeasured.
8. **`rental_early_handover_confirm` was not read in full.** Its delegation to `rental_check_out` is [P: COM] with their line citation; I verified the migration's rewrite block but not the complete function body.

---

## 14. Exact next action

**Put OD-1 to the owner, and nothing else first.**

Specifically: ask the owner which of the five stage-2 candidates in §8.2 are to become *mandatory* — licence recorded, licence not expired, contract issued, contract signed, pickup condition photo — understanding that (a) the deposit is deliberately excluded because it is COM's decision OD-2, and (b) a "mandatory" answer commits to server-side enforcement, which per F-04 and COM's F1 cannot be built until the `BEFORE INSERT OR UPDATE` binding and the `deposit_held_minor` guard restoration are authorized.

If the owner wants visible progress before that question is settled, the authorizable increment is **R-11 step 1 only**: the derived, read-only progress strip and checklist, enforcing nothing, adding no table and no migration, reading only records that already exist. That increment is specified completely in §4.3, §9 and §10.1 and has no blocking dependency other than B-01 and B-05.

**Nothing in this report authorizes implementation, a migration, a deployment or a staging change.**
