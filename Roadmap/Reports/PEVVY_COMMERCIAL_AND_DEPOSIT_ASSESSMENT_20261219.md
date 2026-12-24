# PEVVY — Security Deposit Policy, DR-D Commercial Acceptance, Document Integrity and WP8

| | |
| --- | --- |
| **Report title** | Security Deposit Policy and Commercial Integrity Assessment |
| **Execution date** | 2026-12-19 |
| **Workstream** | Commercial integrity — automatic security deposit requirements (WP5 extension), DR-D commercial acceptance, Document Integrity, WP8 decision register maintenance |
| **Assigned agent** | Agent 5 — Security Deposit Policy and Commercial Integrity |
| **Execution authority** | **ASSESSMENT ONLY.** Implementation authority NOT granted. No application source, migration, test, configuration or CI file was created or modified. No database was touched, no `supabase` command run, no deployment performed, no production access (`ysnumxtzcgzyabrghxwq` not contacted). No state-changing git. This document is the single file this assessment was authorized to write. |
| **Repository** | `wiredmediadigital/atlas-car-rental-saas` |
| **Worktree** | `E:\pevvy-master-integration` |
| **Branch** | `integration/master-roadmap` |
| **Full commit SHA** | `213008b88c8447845655f89550d2a56c3f2c7d5f` |
| **Application source inspected** | `E:\pevvy-followon` at `2c4def5666582f2edd61794f0aa58e9091ddb796` (216 migrations) — the certified, undeployed candidate `origin/integration/invoice-hardening` |
| **Deployed staging source for comparison** | `6f9299d7c17cfe020484fac6dd0e5f514544fd7e` (215 migrations) |

---

## 0. Sources inspected and evidence references

**Prior programme documents read in full or in the relevant part**

- `Roadmap/Reports/PEVVY_WP8_ACCOUNTING_DECISION_REGISTER.md` (487 lines, complete)
- `Roadmap/Reports/PEVVY_DOCUMENT_INTEGRITY_ASSESSMENT.md` (266 lines; verified claim-by-claim against source, §12)
- `Roadmap/Handover/Claude/03_COMMERCIAL_POLICIES_AND_INVARIANTS.md`
- `Roadmap/Handover/Claude/04_DR_D_CURRENT_STATE_AND_OPEN_DEFECTS.md`
- `Roadmap/Handover/Claude/05_CERTIFICATION_AND_DEPLOYMENT_EVIDENCE.md`
- `Roadmap/Handover/Claude/PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261219.md`
- `Roadmap/Reports/PEVVY_SECURITY_DEPOSIT_MANAGEMENT_ASSESSMENT.md` (WP5, 2026-11-28)
- `Roadmap/Reports/PEVVY_WP5_DEPOSIT_COLLECTION_UI_REMEDIATION.md`
- `Roadmap/Reports/PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md` (R4.3 sections)
- `Roadmap/RoadMapFiles/FEATURE_TRACKER.md` (status matrix, R4.3 entries, promotion record)

**Source evidence** — every `file:line` below was read directly at `2c4def5` unless the row says otherwise. Claims carried from a prior report without independent re-reading are marked **[inherited]**. Reasoning not directly evidenced is marked **[inference]**.

**Live evidence read (read-only)** — GitHub Actions runs `50575306232` (at `2c4def5`) and `50569166220` (at `6f9299d`), job *PostgreSQL concurrency and full migration replay*, via `gh run view`. No write operation was issued.

---

## 1. Confirmed findings — headline

1. **The deposit subsystem is substantially built, and well built.** Collection, application to charges, refund, release authorization, settlement, reversal, an eleven-state derived settlement position, seven reporting surfaces and a wired UI all exist. **The owner's request is not a new subsystem.**
2. **One piece of the owner's request already exists and does nothing useful.** `public.organization_settings.default_deposit_minor` has existed since 2026-08-13 (`20260813090100_tenancy.sql:156`) and is consulted **only as a browser prefill** on the new-rental form (`src/pages/rentals/RentalNewPage.tsx:240-241`). No server function reads it. It is a suggestion, not a policy.
3. **The genuinely new work is not the configuration. It is the freeze, the enforcement and the arithmetic.** Configuration is a column and a form. What does not exist at all is: a frozen per-rental requirement with recorded provenance, a server-side checkout gate, public disclosure, and a satisfaction test that survives a refund.
4. **Two verified defects were found during this assessment that must be fixed before, or as part of, any deposit policy work.** Both are new to the programme record. See §2.
5. **The DR-D concurrency gate question is answered: the re-run happened, in CI, repeatedly, and was never written down.** The promoted package does **not** carry an invalidated gate. The register entry is stale documentation. See §11.3.
6. **Document Integrity: every claim in the existing assessment is verified against `2c4def5`. Nothing was contradicted.** One previously-recorded remediation (R5) is confirmed still unimplemented. See §12.

---

## 2. Two verified defects found by this assessment

### F1 — `rentals.deposit_held_minor` lost its write guard (HIGH, verified, new)

The held-deposit figure is the authoritative liability balance. Until 2026-12-17 a trigger restored it on any direct client write:

```sql
-- supabase/migrations/20260815100000_rental_operations.sql:185-196
create or replace function app.guard_rental_derived_amounts() ...
  if coalesce(current_setting('app.payment_sync', true), '') <> 'on' then
    new.amount_paid_minor  := old.amount_paid_minor;
    new.deposit_held_minor := old.deposit_held_minor;   -- :192
  end if;
```

`app.guard_rental_derived_amounts` was rewritten by DR-D R3 at `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql:75-108`. The replacement restores `amount_paid_minor` (`:88-91`) and `customer_obligation_credit_minor` (`:92-95`) and **does not mention `deposit_held_minor` at all**. I read all three definitions of this function in the history (`20260813090500_finance.sql:162`, `20260815100000:185`, `20261217100000:75`); the restoring assignment appears exactly once, at `20260815100000:192`, and is not carried forward.

No other guard covers the column:

| Guard | File:line | Covers `deposit_held_minor`? |
| --- | --- | --- |
| `app.guard_rental_pricing_inputs` | `20261127100000_rental_pricing_amendment_history.sql:731-741` | **No** — the field list is `starts_at, ends_at, billable_days, daily_rate_minor, tax_rate_bps, currency, deposit_minor, customer_id, vehicle_id` |
| `app.guard_rental_lifecycle_columns` | `20261128100000_rental_lifecycle_authorization.sql:230-245` | **No** — status and handover columns only |
| `app.freeze_columns(...)` on `rentals` | `20260813090400_rentals.sql:138-146` | **No** — `id, organization_id, reference, created_at, created_by` |

And the write privilege exists. `20261118100000_rental_pointer_security_remediation.sql:14-36` revokes `UPDATE` on `public.rentals` and re-grants it column-by-column for *every non-generated column except `vehicle_id`*. `deposit_held_minor` has never been a generated column (`20260815100000:91`), so it is in that grant. RLS `rentals_update` permits any `staff` in a billing-writable org (`20260813090600_rls.sql:260-264`, amended `20261103100100_billing_read_only_policies.sql:149-153`) with no column restriction.

**Consequence.** A staff member can, through a plain PostgREST `UPDATE`, set `deposit_held_minor` to any value. That value is then read verbatim by:

- `app.rental_deposit_position.held_minor` — `20261130100000_deposit_release_settlement_integrity.sql:221` (read straight off the row, not recomputed)
- `available_minor = greatest(held_minor − release_pending, 0)` — `:224`, which is the ceiling enforced by `public.rental_apply_deposit` (`20261129100100:109-115`) and `public.rental_authorize_deposit_release` (`20261129100100:270-276`)
- `public.rental_record_payment`'s refund ceiling, which reads `v_rental.deposit_held_minor` directly — `20261115101000_two_findings_from_reviewing_tonight.sql:313-317`
- `app.guard_deposit_refund_reserved`, the BEFORE INSERT backstop that was added specifically to close the direct-PostgREST refund hole — `20261130100000:99-171`. **It re-reads `app.rental_deposit_position`, so it inherits the tampered figure and cannot catch this.**
- `public.rental_complete`'s "a deposit is still held" block — `20261118120000_assignment_lifecycle_operations.sql:156`

So an inflated `deposit_held_minor` authorizes a refund of money never collected, or an application of deposit money never collected against a genuine receivable — extinguishing a real debt with nothing. A deflated one releases the completion block.

**The documentation still asserts the removed invariant.** `20261107100100_deposit_block_names_a_real_action.sql:4-8` reasons from it in prose: *"`deposit_held_minor` is derived by `app.sync_rental_payment_totals` … and `app.guard_rental_derived_amounts` refuses any direct write to it, so the only thing that can bring it back to zero is an outbound 'deposit' payment — the refund."* That sentence was true when written and is false at the migration tip.

**Mitigations that reduce but do not remove the exposure.** `app.sync_rental_payment_totals` (`20260815100000:125-176`) recomputes the column as a full aggregate on any payment insert/update/delete for that rental, so a tampered value self-heals at the next payment event — but only *after* the refund or application it authorized has already been written. **[inference]** The audit trail would then show a refund exceeding lifetime collections, which is detectable but not prevented.

**Not established.** I did not execute this. It is a reading of the migration text, the grant computation and the policy. No test in `supabase/tests/security-deposits.test.ts` or `deposit-board.test.ts` asserts the column is unwritable (searched `deposit_held_minor` across `supabase/tests/`). **A PGlite test is the cheapest possible confirmation and should be written before anything is concluded about severity.**

### F2 — A public-booking conversion gets a zero deposit and can never be given one (HIGH, verified, new)

`public.convert_booking_lead` (`20261113100500_booking_lead_conversion.sql`; the insert shape is re-issued at `20261203100500_public_booking_all_models.sql:398-420`) **never sets `deposit_minor`**, so the rental is created with the column default `0` (`20260813090400_rentals.sql:54`). It creates the rental directly in `reserved`, not `draft`.

`app.guard_rental_pricing_inputs` exempts only `old.status = 'draft'` (`20261127100000:716-721`) and then refuses any client change to `deposit_minor` in every other status (`:737`, raising `42501` *"The deposit of a committed rental cannot be changed directly."*). The hint names five amendment RPCs — `rental_reprice`, `rental_extend`, `rental_reschedule`, `rental_substitute_vehicle`, `rental_swap_vehicle`. **None of them writes `deposit_minor`**: I grepped the three migrations carrying their current definitions (`20261127100000`, `20261216100000_mp026_dr_d_r2_pricing_sequence.sql`, `20261124120000_withdraw_active_vehicle_swap.sql`); the only two `deposit` occurrences across all three are the guard's own field label and its comment.

**So a rental that arrives through the public booking page has a required deposit of zero and there is no sanctioned path to change it.** The deposit panel will offer "Collect deposit" with no amount (`src/features/rentals/components/DepositPanel.tsx:118-124`, the `outstanding_minor === 0` branch), and `app.rental_deposit_position` will classify it `not_required` until something is collected.

This is the single strongest argument that an automatic policy is needed rather than merely convenient: **the one booking channel the agency does not staff is the one channel where the deposit is guaranteed to be zero.**

### F3 — The lifecycle guards are UPDATE-only; a direct INSERT can create an already-active rental (MEDIUM, verified)

This is the specific shape of the programme's recorded "direct PostgREST writes exist for rentals" finding, and it matters directly to the checkout gate design.

- `app.guard_rental_lifecycle_columns` refuses any non-owner write to `status`, `picked_up_at`, `pickup_odometer` and nine other lifecycle columns — but its trigger is `before update on public.rentals` (`20261128100000:265-269`).
- `app.guard_rental_status_transition` enforces the legal transition lattice *and* the "active requires a recorded handover" rule (`20260815100000:463-470`) — but its trigger is `before update of status on public.rentals` (`:480-483`).
- `rentals_insert` permits any `staff` in a billing-writable org to insert a row (`20260813090600_rls.sql:255-258`, amended `20261103100100:145-147`) with **no constraint on `status`**; the column merely defaults to `draft` (`20260813090400_rentals.sql:38`).
- The only INSERT-time trigger on `rentals` that reads `status` is `rentals_maintenance_guard` (`20261125110000_maintenance_management.sql:140`), which validates maintenance conflicts and nothing else.

**[inference]** An insert carrying `status = 'active'` therefore bypasses both lifecycle guards and both checkout RPCs. Any deposit gate written only into the checkout RPC inherits the same bypass.

---

## 3. What exists today — the deposit architecture, verified

### 3.1 Data model

| Object | File:line | Notes |
| --- | --- | --- |
| `rentals.deposit_minor` | `20260813090400_rentals.sql:54` | `bigint not null default 0 check (>= 0)`. **The required/agreed deposit. Never nullable, never altered by a later migration.** No comment. |
| `rentals.deposit_held_minor` | `20260815100000_rental_operations.sql:91`, comment `:116-117` | `bigint not null default 0`, **no check constraint**. Trigger-maintained full aggregate. |
| `payments.purpose` | enum created `20260815100000:39`, column `:68` | `('rental_charge','deposit')` — the separation that keeps deposits out of revenue |
| `payments.voided_at / voided_by / void_reason` | `20260815100000:69-71` | history is voided, never deleted |
| `payments.deposit_transfer_id` | `20261129100000_security_deposit_transfers.sql:62-70` | marks both legs of an internal application pair |
| `payments.settles_line_item_id` | `20261129100000:73-90` | composite FK `(id, organization_id)` to `rental_line_items`, `on delete restrict` |
| `rental_deposit_releases` | `20261129100000:213-259` | authorization record that is **not** a payment; `one_outcome` check `:237-238`; RLS with **SELECT-only** policy `:252-255`; residual write privileges stripped at `20261130100000:480-510` |
| `organization_settings.default_deposit_minor` | `20260813090100_tenancy.sql:156` | `bigint not null default 0 check (>= 0)` — **browser prefill only** |

### 3.2 The authoritative position function

`app.rental_deposit_position(uuid)` — current definition `20261130100000_deposit_release_settlement_integrity.sql:192-263`, `language sql stable security definer set search_path = ''`. Public wrapper `public.rental_deposit_position` at `20261129100100:433-462` (membership check, `authenticated` + `service_role` only). Client call site `src/features/rentals/api.ts:1492`.

| Field | Derivation | Line |
| --- | --- | --- |
| `required_minor` | `rentals.deposit_minor` | `:217` |
| `collected_minor` | `payments` where `purpose='deposit' and direction='inbound' and deposit_transfer_id is null and voided_at is null` | `:201-204` |
| `applied_minor` | `purpose='deposit' and direction='outbound' and deposit_transfer_id is not null` | `:205-207` |
| `refunded_minor` | `purpose='deposit' and direction='outbound' and deposit_transfer_id is null` | `:208-210` |
| `held_minor` | **`rentals.deposit_held_minor`, read off the row** — not recomputed here | `:221` |
| `outstanding_minor` | `greatest(deposit_minor − collected, 0)` — **against ever-collected, never against held** | `:222` |
| `release_pending_minor` | open rows in `rental_deposit_releases` (`settled_at is null and cancelled_at is null`) | `:212-216`, `:223` |
| `available_minor` | `greatest(held_minor − release_pending, 0)` | `:224` |
| `settlement` | eleven-branch derived state, nothing stored | `:226-240` |

**This is the single most important existing fact for the owner's request.** The arithmetic the owner is worried about — a cumulative collection total proving satisfaction after a refund — was already got right once, in `outstanding_minor`, and the reasoning is on the record: the WP5 UI remediation (`Roadmap/Reports/PEVVY_WP5_DEPOSIT_COLLECTION_UI_REMEDIATION.md`) records that `PaymentDialog` previously suggested `depositAgreedMinor − depositHeldMinor`, which *"treats held as collected"* and *"invit[es] the desk to take a deposit that was already taken and deliberately returned."* **The policy must reuse `outstanding_minor`, not re-derive it.** See §7.

### 3.3 Operations and who may call them

All in `20261129100100_security_deposit_operations.sql` unless noted. Common shape: `SECURITY DEFINER`, pinned `search_path`, `select … for update` on the rental **before** validating, then `app.has_min_role(org,'manager')` (skipped for `service_role` and for the owner), then `app.billing_require_write(org)`. Not-found and not-authorized are deliberately indistinguishable (`P0002 'Rental not found.'`).

| Operation | File:line | Role | Key refusals |
| --- | --- | --- | --- |
| Collect / refund (ordinary cash) | `public.rental_record_payment`, current def `20261115101000:227`, deposit ceiling `:313-317` | **staff** (SECURITY INVOKER) | outbound deposit > `deposit_held_minor` |
| `public.rental_apply_deposit` | `:37-171` | manager | idempotency replay `:65-73`; amount ≤ 0 `:75-77`; line not on this rental `:79-87`; line is a discount or reversal `:88-91`; charge already reversed `:99-107`; **per-charge ceiling** injected by `20261129100200:63-124`; `> available_minor` `:109-115`; `> balance_due_minor` `:118-122` |
| `public.rental_reverse_deposit_application` | `:177-235` | manager | already reversed `:209-211`; voids **both legs in one UPDATE** `:219-226` |
| `public.rental_authorize_deposit_release` | `:241-287` | manager | `> available_minor` `:270-276`; writes **no payment** |
| `public.rental_settle_deposit_release` | current `20261130100000:288-360` | manager | re-reads the release `for update` `:303-305` (TOCTOU fix); already paid/cancelled; `> deposit_held_minor` `:328-332` |
| `public.rental_cancel_deposit_release` | current `20261130100000:367-414` | manager | already paid/cancelled |

### 3.4 Guards

| Trigger | Function (file:line) | Refuses |
| --- | --- | --- |
| `payments_sync_rental_totals` | `app.sync_rental_payment_totals` `20260815100000:125-176`, trigger `:181` | nothing; recomputes `amount_paid_minor` and `deposit_held_minor` as full aggregates over non-voided rows, clamped at 0 (`:157`) |
| `payments_guard_transfer_columns` | `app.guard_payment_transfer_columns` `20261129100000:97-146`, **SECURITY INVOKER on purpose** | any non-owner write of `deposit_transfer_id` or `settles_line_item_id` → `42501` |
| `payments_guard_transfer_void` | `app.guard_deposit_transfer_void` `20261129100000:156-200` | voiding one leg of a pair while its partner lives → `23514` |
| `payments_guard_deposit_refund_reserved` | `app.guard_deposit_refund_reserved` `20261130100000:99-182`, BEFORE **INSERT** only | a direct PostgREST refund exceeding `available_minor` → `23514`. **This is the existing precedent for "an RPC ceiling is not enough; put it in a trigger."** |
| `rental_line_items_guard_deposit_reversal` | `app.guard_charge_reversal_deposit` `20261129100200:128-164` | reversing a charge that deposit money has settled → `23514` |
| `rentals_guard_pricing_inputs` | `app.guard_rental_pricing_inputs` `20261127100000:697-798` | any client change to `deposit_minor` once the rental leaves `draft` → `42501` |

### 3.5 Interface

`src/features/rentals/components/DepositPanel.tsx` holds the authoritative position and drives every action through `availableActions` in `src/features/rentals/deposits.ts`. Collect is offered to anyone who may record payments and reads `Collect {outstanding_minor}` when something is outstanding, `Collect deposit` with no figure when nothing is (`DepositPanel.tsx:118-124`). Apply and Authorize use `DepositActionDialog.tsx`; Collect and Record-refund reuse `PaymentDialog`. `SettleReleaseDialog.tsx`, `DepositRowBadge.tsx`, `DepositSummarySection.tsx` and `deposit-board.ts` complete the surface. `PaymentsPanel`'s deposit buttons are gone — its `onTakeDeposit`/`onRefundDeposit` props are `@deprecated` at `PaymentsPanel.tsx:47-50` and are not destructured by the component; **`DepositPanel` is the sole deposit entry point.** It is rendered unconditionally (`RentalDetailPage.tsx:933`) and self-gates to a stub card when `required_minor === 0 && collected_minor === 0` (`DepositPanel.tsx:127-138`).

**The required amount is typed by a human in exactly one place and is thereafter uneditable anywhere in the product.** `src/pages/rentals/RentalNewPage.tsx:1075-1084`, prefilled from `default_deposit_minor` at `:240-241`, validated only as money `>= 0` (`src/features/rentals/schemas.ts:82`, `:13-22` — no upper bound, no relation to the vehicle or the rate), sent as `depositMinor` at `:582`. `updateRental` (`src/features/rentals/api.ts:804-819`) and `useUpdateRental` (`src/features/rentals/queries.ts:525-534`) both exist and **have zero callers**; there is no rental edit route at all (`src/app/routes/paths.ts:13-16`). There is **no settings UI field for `default_deposit_minor` anywhere** in `src/` — it is settable only by a direct database write.

### 3.6 Reporting surfaces that read deposits

`public.rental_deposit_overview` (`20261129100300:173-195`), `public.rental_board_deposits` (`20261201100000:69-82`), `public.organization_deposit_summary` (`20261201100000:119-167`), `public.rental_line_item_deposits` (`20261201100000:190-195`), `public.customer_financial_summary` (`20261206100000:12-99`), `public.customer_payment_ledger` (`20261129100300:131-157`), and the seven cash/revenue functions patched to exclude `deposit_transfer_id` legs (`20261129100300:39-118`).

---

## 4. Proposed Security Deposit Policy — configuration

### 4.1 Recommendation on scope: **agency-default-only first, with the full freeze machinery from day one**

**Recommendation: ship Release 1 as agency default + enable/disable + explicit zero. Defer the vehicle override to Release 2 and the category override indefinitely.**

Three reasons, in order of weight.

**(a) The hard parts are identical at every tier, and they are not the configuration.** The freeze point, the provenance record, the checkout gate, the satisfaction arithmetic and the public disclosure are the same work whether the resolver reads one column or three. Shipping one tier proves the lifecycle end to end against a real agency before the resolution rule acquires a precedence order that can be argued about. If — and only if — the frozen record carries its provenance from the first release, adding tiers later is a change to one resolver function and **nothing already frozen is restated**. That condition is the whole reason to design provenance before shipping a single tier.

**(b) The category tier is not expressible today, and pretending otherwise would be the defect.** `public.vehicles.category` is `text check (category is null or char_length(category) <= 60)` — `20260813090300_fleet.sql:35`. Nullable, no enum, no FK, no lookup table, no index, no normalization. `vehicle_categories`, `vehicle_class`, `vehicle_group`, `vehicle_segment` and `acriss` were searched across all 216 migrations and all of `src/`: **zero hits**.

This is not an oversight waiting to be tidied — it is a stated design decision, reaffirmed in the newest fleet migration a month ago. `20261227100000_fleet_vehicle_specifications_and_equipment.sql:16-23`: *"`category` IS LEFT EXACTLY AS IT IS. It is free text an agency uses for its commercial class — 'Economy', 'Premium' … `body_type` is the structured half; `category` keeps the commercial half."* The same statement appears in app code at `src/features/vehicles/specifications.ts:18-22`. The form is a plain `<Input>` with the hint *"Your own class: Economy, Compact, Premium…"* (`VehicleForm.tsx:286-292`), and **the CSV importer aliases three different headers — `category`, `segment` and `class` — onto this one column** (`src/features/vehicles/csv.ts:54-57`), so an imported fleet can fill it from arbitrary headers with arbitrary casing.

A policy keyed on it would match `SUV` and miss `suv`, `S.U.V.` and `null`, silently, on money. The only structured grouping that exists is `public.body_type` (a 9-value enum, `20261227100000:54-55`) — and the schema explicitly says it is *not* the commercial class, under a hard in-tree rule that **nothing is inferred from anything** (`20261227100000:25-26`: *"NOTHING IS INFERRED FROM MAKE OR MODEL, anywhere, ever."*).

**A category-level deposit override is blocked on a normalized vehicle category taxonomy that does not exist, is not in any work package, and was deliberately declined as recently as `20261227100000`.** Recommend recording this as a dependency rather than designing around it.

**(c) The per-vehicle tier is cheap and has an exact precedent, but it is not what the owner asked for.** The owner's stated problem is *"configure once rather than decide per booking."* An agency default solves that completely. A per-vehicle override is the natural second step and the pattern is already proven by public booking — `organizations.public_booking_enabled` plus `vehicles.public_booking_enabled`, both `not null default false`, added together in one migration with the reasoning written in the header (`20261113100100_public_booking_opt_in.sql:1-41`). Reuse that shape verbatim when Release 2 comes.

### 4.2 The configuration, as proposed

**Release 1 — agency**

| Setting | Home | Shape | Default |
| --- | --- | --- | --- |
| Policy on/off | `public.organization_settings` | `security_deposit_policy_enabled boolean not null default false` | **off**, like every other agency switch in this product |
| Required amount | `public.organization_settings` | reuse the existing `default_deposit_minor`; **do not add a second column** | `0` |
| Currency | — | not a setting. The requirement is denominated in the rental's currency; the agency currency is the only currency `default_deposit_minor` can mean. There is no FX table anywhere in Pevvy and WP8 D7 settles that this must stay true. | — |

`organization_settings` is the established home for per-agency preferences — *"Kept separate from `organizations` so the identity row stays small and hot while preferences grow over time with each new module"* (`20260813090100_tenancy.sql:140-145`). Who may change it needs no new policy, exactly as the booking switch needed none.

**Release 2 — vehicle**

| Setting | Home | Shape |
| --- | --- | --- |
| Per-vehicle override | `public.vehicles` | `security_deposit_minor bigint null check (security_deposit_minor is null or security_deposit_minor >= 0)` |

**`null` means inherit. A stored `0` means an explicit zero override and is not the same fact.** This is the only way to express "this car takes no deposit even though the agency default is €500" without a second boolean, and it is why the column must be nullable where `default_deposit_minor` is not.

**Deferred — category.** Blocked per §4.1(b).

### 4.3 Precedence, stated once

```
vehicle.security_deposit_minor IS NOT NULL   → use it  (including 0)
else  category rule                           → (not implementable; see §4.1b)
else  organization_settings.default_deposit_minor
```

The resolver must return **both the amount and the tier that supplied it**, never the amount alone. That returned tier is the provenance in §5.

---

## 5. The deposit requirement lifecycle — where it freezes, and what freezes

### 5.1 The freeze point

**The requirement freezes at the moment the rental row is created, in every channel, and never moves again except by an authorized adjustment.** Not at confirmation, not at checkout.

The reason is structural, not aesthetic. `app.guard_rental_pricing_inputs` already treats `deposit_minor` as a committed commercial term the instant the rental leaves `draft` (`20261127100000:716-721`, `:737`). Freezing anywhere later would mean the requirement is one thing while the rental is a draft and another thing afterwards, and the guard would have to be weakened to allow the transition — which §9 of `03_COMMERCIAL_POLICIES_AND_INVARIANTS.md` and the execution authority both forbid. Freezing at creation means the existing guard is the enforcement, unchanged.

### 5.2 Channel by channel

| Channel | Current behaviour (verified) | Under the policy |
| --- | --- | --- |
| **Staff-created reservation** (`public.rental_create_taxed`, `20261211110000:565,629,636`) | `greatest(coalesce(p_deposit_minor,0),0)` — whatever the browser sent, prefilled from `default_deposit_minor` and freely overtyped | Server resolves the requirement and **ignores the client's figure unless the caller is authorized to adjust it** (§6). The prefill becomes a display of a server fact rather than the source of one. |
| **Direct rental creation** (`public.rental_create_taxed_with_optional_products`, `20261214100000:799`) | `coalesce((p_rental_input->>'deposit_minor')::bigint, 0)` | Same resolver, same call. |
| **Public booking conversion** (`public.convert_booking_lead`; current 3-arg form `20261211120000_mp026_dr_b3_tax_document_integration.sql:134-149`, `security invoker`, staff-granted `:195-196`; 2-arg legacy wrapper `:178-188`) | **Never sets it. A direct INSERT at `status='reserved'` with `deposit_minor` left at the column default `0`, then frozen. F2.** | Resolver called at conversion. **This is the fix for F2 and it is the single highest-value line of the whole package: a gate keyed on `required_minor` is otherwise silently inert across the entire public-booking funnel.** |
| **Draft confirmation** (`public.rental_confirm`) | No deposit involvement | **No change. Confirmation must not re-resolve.** Re-resolving at confirmation is exactly how an agency setting changed last week would silently change a quote given last month. |
| **Vehicle substitution** (`rental_substitute_vehicle`, `rental_swap_vehicle`) | Does not touch `deposit_minor`; the guard refuses any client change | **No automatic change.** A substitution into a higher-deposit vehicle does **not** raise the frozen requirement. Raising it is an authorized adjustment a manager makes deliberately, with a reason, or it is not made. The alternative — silently raising a customer's deposit because the agency swapped the car for its own operational reasons — is a commercial decision the product must not take on the agency's behalf. |
| **Extension** (`rental_extend`, current def `20261127100000:426`, quote-gated wrappers `20261218100000:317`/`:393`) | Does not touch `deposit_minor`. **Note the asymmetry: substitution and reschedule are refused once the car is out (`20261216100000:20-28`, `:98-100`), but extension is explicitly permitted while `active` (`20261127100000:461-463`).** | **No automatic change**, same reasoning. But this is the one case worth the owner's eye: a rental can grow in duration — and in exposure — after the keys have changed hands, with no deposit re-check anywhere. Re-checking at extension would mean refusing an extension for a deposit shortfall on a car already with the customer, which helps nobody. **Recommend: no gate at extension; surface the frozen requirement and the current position in the extension preview so the desk sees it and can act.** |

### 5.3 What is frozen

Five facts, written once, never recomputed:

1. **`required_minor`** — the resolved amount, in minor units.
2. **Currency** — the rental's currency, recorded explicitly so the frozen record is self-describing and can never be read against a later agency currency change.
3. **Configuration provenance** — which tier supplied the figure (`vehicle` / `agency_default` / `manual`), **and the identity of the configuration row and its value at the moment of resolution**. Recording only the tier is not enough: it answers *where* but not *what*, and the question an auditor asks a year later is *what was the setting when this contract was written*.
4. **Applicable policy** — whether the policy was enabled at all at the moment of resolution. A zero resolved under a disabled policy and a zero resolved as an explicit override are different facts with different stories.
5. **Authorized adjustments** — an append-only record of every later change: actor, time, from, to, reason.

**Where it lives.** `rentals.deposit_minor` keeps the amount, unchanged — every existing read model, report, invoice snapshot and agreement snapshot already consumes it (`20261212140000_mp026_tax_clearance.sql:129-132` freezes `deposit.agreed_minor` into every issued invoice). The other four facts belong in a **new append-only table**, `app.rental_deposit_requirement_provenance` or similar, keyed `(rental_id, organization_id)` with a composite FK, following the exact shape of `app.rental_credit_provenance` (`20261217100000:28-54`) — which exists for the same reason and is the house precedent for "the amount stays where it was; the story of the amount goes in its own table."

**Do not** store the resolved amount a second time. A second copy is a second source of truth that can disagree, and the WP5 assessment rejected exactly that reasoning for settlement status (`PEVVY_SECURITY_DEPOSIT_MANAGEMENT_ASSESSMENT.md`, "Derived, not stored").

### 5.4 Changing an agency setting must not change existing reservations

**Guarantee, and how it is established rather than asserted.**

The guarantee has three legs, two of which already exist:

1. **The resolver is called once, at creation, and never again.** No read model, report, document or screen may call it for an existing rental. This is a design rule that must be enforced by a test, not by discipline — see the certification scenario in §15.
2. **`app.guard_rental_pricing_inputs:737` already refuses any client change to `deposit_minor` on a non-draft rental** (`42501`). This is the leg that already exists and has held since 2026-11-27.
3. **The settings write path must not fan out.** `organization_settings` has no trigger that touches `rentals` (`20260813090100:168-175` attaches only `set_updated_at` and `freeze_columns`), and nothing should add one.

**How I would prove it rather than claim it.** A database test that: creates two rentals under `default_deposit_minor = 50000`; changes the setting to `90000`; asserts both rentals still read `50000` from `rentals.deposit_minor` **and** from `app.rental_deposit_position.required_minor`; creates a third rental and asserts it reads `90000`; then asserts the provenance rows for the first two still name the old value. The assertion that matters is the one on the *provenance row*, because that is the one that fails if somebody later makes the provenance a view over current settings instead of a frozen record.

---

## 6. Authorization matrix

Roles are Pevvy's existing ladder (`staff` < `manager` < `admin`), all requiring a verified second factor through `app.has_min_role`.

| Action | Role | Enforcement point | Precedent |
| --- | --- | --- | --- |
| Change `security_deposit_policy_enabled` | **admin** | `organizations_update`-equivalent policy on `organization_settings` | `organizations.public_booking_enabled` needed no new policy (`20261113100100:24-26`) |
| Change `default_deposit_minor` | **admin** | same | same |
| Set `vehicles.security_deposit_minor` (R2) | **manager** | existing `vehicles_update` | `vehicles.public_booking_enabled` is manager, same migration |
| Create a rental (requirement resolved automatically) | staff | the creation RPC | existing |
| **Override the resolved requirement at creation** | **manager** | the creation RPC must refuse a client-supplied `deposit_minor` that differs from the resolved figure unless the caller is a manager, and must record the override in provenance | new |
| **Adjust a frozen requirement after commitment** | **manager**, with a mandatory reason | a new `SECURITY DEFINER` RPC, added to the owner-exempt list in `app.guard_rental_pricing_inputs` | `public.vehicle_take_off_road` is the house template for "definer, row lock, min-role, **mandatory reason**, paired release, write guard refusing direct PostgREST" — cited as such in `FEATURE_TRACKER.md:44-50` |
| Collect a deposit | **staff** | `rental_record_payment` (unchanged) | existing; deliberately open to staff per the WP5 UI remediation |
| Apply / authorize release / settle / cancel / reverse | **manager** | unchanged | existing |
| **Waive a requirement at checkout** | **manager**, mandatory reason, recorded as an adjustment to zero — **not** as a separate "waived" state | the adjustment RPC above | see §8.2 |

**There is no `deposits.*` permission today.** `DepositPanel`'s manager gate reuses `rentals.reverse_charge` (`src/lib/authz/permissions.ts:146`, applied at `RentalDetailPage.tsx:165-171`). The policy settings should likewise reuse `organization.update` (`permissions.ts:61`, admin) rather than invent a new permission key, following every existing per-agency toggle.

**Deliberately not proposed:** a `forfeit` action. WP8 D5 settles that a deposit may become the agency's money only by first becoming a charge, and `20261107100100:1-8` records that there is no retain action by design. Nothing here adds one.

---

## 7. The satisfaction calculation

### 7.1 The trap, stated precisely

A cumulative collection total is monotonic. A deposit position is not. If satisfaction is tested as `collected_minor >= required_minor`, then:

- Collect €500 against a €500 requirement → satisfied, correctly.
- Refund €500 (a legitimate goodwill return, a cancelled upgrade, a duplicate taken in error) → `collected_minor` is **still €500**, because `refunded_minor` is a separate outbound aggregate (`20261130100000:208-210`) and nothing subtracts it from `collected`. **The requirement reports satisfied with nothing held.**
- Apply €500 to a damage charge → same: `applied_minor` rises, `collected_minor` does not fall. **Satisfied with nothing held.**

Symmetrically, if satisfaction is tested as `held_minor >= required_minor`, the WP5 defect returns in a worse form: after a deliberate partial refund the desk is told to collect money it deliberately returned, and now the *checkout gate* enforces that instruction instead of merely suggesting it.

**Both naive tests are wrong, and they are wrong in opposite directions.** `outstanding_minor` is the right answer for *"how much more should I ask for at the counter"* and the wrong answer for *"may this vehicle leave."*

### 7.2 The correct computation

**Checkout satisfaction is a test on what the agency actually holds, net of everything already committed away:**

```
deposit_satisfied  ⇔  required_minor = 0
                      OR available_minor >= required_minor
```

where both terms come from a **single call to `app.rental_deposit_position(rental_id)` taken inside the checkout transaction, after the rental row is locked** — never from two separate reads, never from client-supplied figures.

`available_minor = greatest(held_minor − release_pending_minor, 0)` (`20261130100000:224`), and `held_minor` is the trigger-maintained net of inbound collections less outbound applications and refunds (`20260815100000:145-168`).

### 7.3 What it must read, and why each term is there

| Term | Source | Why it must be in the test |
| --- | --- | --- |
| `required_minor` | `rentals.deposit_minor` (`:217`) — the **frozen** figure, not a live resolver call | a live resolve here would reintroduce exactly the silent-change problem §5.4 exists to prevent |
| `held_minor` | `rentals.deposit_held_minor` (`:221`) | the only figure that falls on a refund **and** on an application |
| `release_pending_minor` | open rows in `rental_deposit_releases` (`:212-216`) | money the agency has already promised back is not security. Omitting this term is how a rental checks out against a deposit that is one click from leaving. |
| *(excluded)* `collected_minor` | — | monotonic; cannot express a return |
| *(excluded)* `outstanding_minor` | — | right for the counter prompt, wrong for the gate (§7.1) |
| *(excluded)* `applied_minor`, `refunded_minor` | — | already netted into `held_minor`; adding them double-counts |

### 7.4 Consequences the owner must accept

- **A deposit applied to a charge before checkout un-satisfies the requirement.** That is correct: the money is spent and is no longer security. An agency that applies a deposit pre-handover and then cannot hand over has done something it should be stopped from doing silently.
- **An authorized-but-unsettled release un-satisfies it.** Also correct, and it is why `available_minor` rather than `held_minor` is the term.
- **Currency.** `required_minor` and `held_minor` are both in the rental's currency by construction (`payments.currency` is constrained to the rental's; `rental_deposit_releases.currency` is recorded per row). No cross-currency comparison arises. WP8 D7 holds.
- **F1 undermines all of this.** Every term above routes through `rentals.deposit_held_minor`, which at `2c4def5` is client-writable. **The satisfaction calculation is only as trustworthy as that column, and the column's guard is currently absent.** Fixing F1 is a prerequisite for the checkout gate, not a parallel nicety.

---

## 8. Checkout enforcement design

### 8.1 The enforcement surface, enumerated

| Path to `status = 'active'` | Mechanism | Already guarded? |
| --- | --- | --- |
| `public.rental_check_out(uuid, integer, smallint, text, timestamptz)` | `20261118120000_assignment_lifecycle_operations.sql:86-117`; promoted to `SECURITY DEFINER` with membership + staff-role + billing guard, and catalog-verified, by `20261128100000:84-160` | this is the chokepoint |
| `public.rental_early_handover_confirm(uuid)` | `20261218100000:484-514` — **delegates to `public.rental_check_out` at `:510`** | **covered by the same chokepoint.** Verified by reading the body. |
| Direct PostgREST `UPDATE … set status='active'` | refused by `app.guard_rental_lifecycle_columns` (`20261128100000:230-245`, `42501`) and by `app.guard_rental_status_transition` (`20260815100000:443-470`) | **yes** |
| Direct PostgREST `INSERT … status='active'` | **F3 — not refused by either guard; both are UPDATE-only** | **no** |

**`status = 'active'` is written in exactly one statement in the entire schema** — `20261118120000_assignment_lifecycle_operations.sql:112`, inside `rental_check_out`. Every other route either delegates to it or is refused.

**This is a materially better starting position than the programme record suggests.** The two checkout RPCs are one function, and status is already trigger-protected on the UPDATE side. The honest statement of the gap is narrower and sharper: *the INSERT side is unguarded.*

### 8.2 Recommended design — two layers, and the trigger is required

**Layer 1 — the friendly refusal, inside `public.rental_check_out`.** Placed after the existing row lock and status/odometer checks (`20261118120000:100-105`), before the `update public.rentals set status='active'` at `:112`. It reads `app.rental_deposit_position` once, applies §7.2, and raises `23514` with the exact shortfall named — matching the house message style (*"Only % is held as a deposit on this contract."*). Because `rental_early_handover_confirm` delegates, both paths are covered by this one insertion. The frontend maps the SQLSTATE to an actionable sentence in `src/lib/supabase/errors.ts`, which already carries twenty-four DR-D domain mappings.

**Layer 2 — the authoritative refusal, as a trigger. Yes, a trigger is required here too.**

The reasoning is the project's own, from the migration that closed the equivalent hole for refunds: `20261130100000:38-45` records that an RPC ceiling is not a boundary when the table is directly writable, and answers it with `app.guard_deposit_refund_reserved`, a `BEFORE INSERT` trigger on `payments` that re-reads the position and refuses. The same argument applies verbatim to checkout, with one correction:

> **The trigger must be `BEFORE INSERT OR UPDATE`, not `BEFORE UPDATE`.** Both existing lifecycle guards are UPDATE-only (F3). A gate added as UPDATE-only would be bypassable by the one path the existing guards also miss, and the package would ship having closed a door while leaving the window its own evidence identified.

**The natural home already exists and already does this exact job.** `app.guard_rental_status_transition` (`20260815100000:434-479`) does not merely police the transition lattice — it already encodes a *factual precondition* for `active`:

```sql
-- 20260815100000_rental_operations.sql:463-470
-- Facts each transition requires. Enforced here as well as in the RPCs, so a
-- direct UPDATE cannot produce a rental that is active with nothing recorded
-- about the handover.
if new.status = 'active' then
  if new.picked_up_at is null or new.pickup_odometer is null then
    raise exception 'Record the pick-up time and odometer before checking a vehicle out.'
```

A deposit precondition is the same kind of fact in the same place, and extending this function is a smaller, more legible change than adding a sixth trigger to `rentals`. Its comment already states the principle the gate needs.

**But its trigger binding must change from `before update of status` (`:481-483`) to `before insert or update`,** or the gate inherits F3. That is a trigger re-binding in a new migration, not an edit to `20260815100000`, and it must be self-asserting on the text it replaces.

Shape, whichever function carries it, following `app.guard_rental_lifecycle_columns` (`20261128100000:206-269`): `SECURITY INVOKER` on purpose so `current_user` names the real writer; exempt when `current_user = pg_get_userbyid(relowner)` so the definer RPCs pass; exempt for the account-closure purge via `app.rental_charges_purge_exempt`; fires only on the transition **into** `active`, and on an INSERT that lands in `active`.

The reader is ready: `app.rental_deposit_position` is `stable`, `security definer`, `search_path = ''` (`20261130100000:205-207`) — cheap and safe to call from either a trigger or `rental_check_out`. Note that the one existing deposit precondition, in `rental_complete` (`20261118120000:156`), reads the denormalised `rentals.deposit_held_minor` rather than the position function — **which is precisely why F1 reaches it too.**

### 8.3 The case matrix the gate must answer

| Deposit state | `available_minor` vs `required_minor` | Gate | Note |
| --- | --- | --- | --- |
| No requirement (`required_minor = 0`) | — | **allow** | covers every historical rental and every rental created while the policy is off |
| Missing — nothing collected | `0 < required` | **refuse**, naming the full amount | |
| Partial | `0 < available < required` | **refuse**, naming the shortfall | the gate must name the *shortfall*, not the requirement, or the desk over-collects |
| Full | `available >= required` | **allow** | |
| Collected then fully refunded | `available = 0` | **refuse** | the case a cumulative total gets wrong |
| Collected then applied to charges | `available` reduced by `applied` | **refuse** if short | correct: spent money is not security |
| Release authorized, not settled | `available = held − pending` | **refuse** if short | money promised back is not security |
| Waived | requirement adjusted to `0`, with reason, in provenance | **allow** | **a waiver is an adjustment to zero, not a separate state.** A "waived" boolean would be a second way to be exempt and a second thing every reader must remember. |
| Adjusted | `required_minor` is the new frozen figure | **re-test against the new figure** | |

### 8.4 Concurrency

`rental_check_out` already takes `select * into v_rental from public.rentals … for update` as its first statement (`20261118120000:100`). Every deposit-moving operation takes the same lock first (`rental_record_payment`, `rental_apply_deposit:55`, `rental_authorize_deposit_release`, `rental_settle_deposit_release`). **Concurrent collection and checkout therefore serialise on the rental row already**, and the position read inside the gate sees a committed state. This is the same property the WP5 assessment verified for concurrent refunds. The gate must read the position **after** the lock, not before, and must not cache it across statements.

A native-PostgreSQL concurrency case is still required — two sessions, one collecting and one checking out, asserting that the ordering is serialised and that exactly one outcome is possible. It belongs in `concurrency/`, where the real contention tests live.

### 8.5 What the gate must not do

- **Must not block completion, invoicing, payment or agreement issuance.** `03_COMMERCIAL_POLICIES_AND_INVARIANTS.md` is explicit: *"Do not impose new payment, invoice, signature, or deposit gates"* on the handover/agreement path. This package proposes exactly one new gate, at exactly one transition, under an agency switch that defaults off. Everything else stays as it is, including the existing `rental_complete` held-deposit block, which is unchanged.
- **Must not apply retroactively.** Rentals created before the policy existed carry `deposit_minor` as it was and are unaffected, because the gate tests the frozen figure and a historical rental's figure is whatever it was. **[inference]** An agency that switches the policy on does not thereby make its in-flight reservations un-checkout-able — but this must be asserted by a test, because it is the kind of thing that is true by construction until somebody makes the gate read the live setting.
- **Must not be the advisory handover readiness checklist.** R4.1-16 is **deferred by policy** (`04_DR_D_CURRENT_STATE_AND_OPEN_DEFECTS.md`). This is a single hard refusal under an off-by-default switch, not a checklist.

---

## 9. Public disclosure design

### 9.1 What exists

**Nothing.** `grep -rn -i deposit supabase/functions/` returns six hits, all in the `deposit_released` customer email template (`supabase/functions/_shared/customer-messages.ts:46,304-310`) and its test. The public booking payload carries no deposit field: `VehicleRow` is `supabase/functions/_shared/public-booking.ts:99-130` — make, model, year, category, transmission, fuel, seats, doors, image, currency, `daily_rate_minor`, `billable_days`, `quoted_total_minor`, availability, pricing model, base charge, distance rate, included distance, distance unit, and the four 2026-12-27 specifications. The RPC behind it declares the same columns (`20261202100500_public_booking_pricing_terms.sql:36`).

### 9.2 Design

**Three rules, and they are the whole design.**

1. **The deposit is shown as a distinct, separately-labelled figure, never inside `quoted_total_minor`.** The public page already presents `quoted_total_minor` as what the hire costs. A deposit added into it would misstate the price of the rental on a page a stranger reads — the exact confusion `FinancialOverview`'s existing *"Deposit held — not part of the total"* hint exists to prevent. The payload gains a sibling field (`deposit_minor`, with the rental currency already present as `currency`), and the page renders it under its own heading with its own sentence: refundable, held against damage, returned after the vehicle comes back.

2. **Nothing is collected at request time, and the page must not imply otherwise.** A public booking request is a lead, not a booking: `convert_booking_lead` turns it into a rental only when staff act. There is no payment surface on the public page, `anon` is granted nothing, and the whole public boundary is one Edge Function holding the service role. The disclosure is **informational only** — the word to avoid everywhere in the copy is "pay".

3. **The disclosed figure is the resolved requirement for that vehicle at that moment, and it is explicitly not a quote.** It is read through the same resolver, with the same precedence, but it is **not frozen** — nothing is frozen until a rental exists. The page must say so in a sentence a non-specialist understands ("confirmed when the agency confirms your booking"), because a stranger who reads €500 and arrives to find €800 has been misled by the product even though no record is wrong.

### 9.3 How it reaches the page

Through `app.public_booking_vehicles`, as another declared column — not through a new RPC and not by the Edge Function computing anything. The boundary's own rule is that *"this file is a Deno shim and decides nothing"* (`supabase/functions/public-booking/index.ts:11-16`): every decision about what a stranger may learn lives in `_shared` where the test suite reaches it, and every one of the three `app.public_booking_*` functions re-checks its own conditions. A resolved deposit is a fact about a vehicle the agency has already opted in, so it widens no boundary — but it must be *declared*, because the function's return signature is the contract.

**When the policy is disabled or the resolved amount is zero, the field is absent, not zero.** A `€0.00 deposit` line on a public page is a statement the agency did not make.

### 9.4 Coordination note

This is a conceptual design. The public booking surface is a live, deployed, owner-verified capability (`public-booking` v3 ACTIVE, `FEATURE_TRACKER.md` 2026-12-19 evening). **Any change to its payload is a change to a deployed Edge Function and a deployed migration and must be coordinated with whoever owns that surface — it is not in this package's gift.** Recorded here so the deposit package does not design a disclosure that the booking owner has to undo.

---

## 10. Financial invariant matrix

**The governing statement: a required deposit is not a collected deposit, and a collected deposit is not revenue.** The first half is new with this package. The second half is already true and must not be disturbed.

### 10.1 A *required* deposit — the new invariants

| # | A required deposit must NOT… | Why | Enforcement today | Enforcement needed |
| --- | --- | --- | --- | --- |
| R1 | …become revenue, on any axis | it is a statement of intent; no money exists | none needed — `required_minor` is read by nothing in the reporting layer | a test asserting `rentals.deposit_minor` appears in no revenue aggregate |
| R2 | …become a taxable charge or a tax component | tax lives on `rental_line_items`; a requirement is not a line | none needed — no code path creates a line from it | test |
| R3 | …become an invoice line | invoice lines come from the charge ledger | **already correct**: the invoice snapshot carries `deposit.agreed_minor` as a *stated* fact outside the totals (`20261212140000_mp026_tax_clearance.sql:129-132`) | preserve; assert it stays outside `totals` |
| R4 | …reduce `balance_due_minor` | `balance_due = greatest(total − credit, 0) − paid` (`20261217100000:98-99`); a requirement is in none of those terms | **already correct** | test |
| R5 | …create a `payments` row | no money moved | **already correct** | test |
| R6 | …appear as a refund, forfeiture or recognized income | nothing to refund or forfeit; no forfeit action exists (WP8 D5) | **already correct** — `forfeit` appears nowhere in `supabase/` or `src/` | preserve |
| R7 | …count toward `deposits_held_minor` in any position report | held is money; required is not | **already correct** — every held figure reads `deposit_held_minor` or `position.held_minor` | test |
| R8 | …be changed by a later configuration change | §5.4 | `app.guard_rental_pricing_inputs:737` (committed rentals) | the resolver-called-once rule, plus the provenance test |
| R9 | …satisfy a checkout gate by itself | §7 | n/a — gate does not exist | the gate, reading `available_minor` |

### 10.2 A *collected* deposit — the existing invariants, to be preserved unchanged

| # | Invariant | Enforcement today |
| --- | --- | --- |
| C1 | A deposit is never revenue | `payments.purpose` separation (`20260815100000:39,68`); the seven-function exclusion patch (`20261129100300:39-118`) with its catalog self-check |
| C2 | Applying a deposit settles a receivable and creates no revenue | hard cap at `balance_due_minor` (`20261129100100:118-122`); both legs excluded from every org cash aggregate; WP8 D1 adopts this as policy |
| C3 | The charge line and its tax are untouched by an application | `20261129100100:45-47` and the function comment at `:166-167` |
| C4 | A deposit becomes the agency's money only by first becoming a charge | no forfeit action, by design (`20261107100100:1-8`); WP8 D5 |
| C5 | A deduction pair can only be written by the sanctioned RPC | `app.guard_payment_transfer_columns` (`20261129100000:97-146`), `42501` |
| C6 | A deduction is reversed whole or not at all | `app.guard_deposit_transfer_void` (`20261129100000:156-200`) |
| C7 | A charge that deposit money settled cannot be reversed first | `app.guard_charge_reversal_deposit` (`20261129100200:128-164`) |
| C8 | Money authorized for release is not available twice | `available_minor` (`20261130100000:224`); `app.guard_deposit_refund_reserved` (`:99-182`) |
| C9 | History is voided, never deleted | `payments.voided_at`; every aggregate filters it |
| C10 | **`deposit_held_minor` is derived and not client-writable** | **BROKEN at `2c4def5` — see F1.** Enforced `20260815100000:192` → `20261217100000:75-108`. |

**C10 is the invariant this assessment found broken.** It is listed here, in the preserved column, because it was never retired by any decision — it was dropped by a rewrite. That is the difference between a policy change and a regression, and it is why the fix is a restoration rather than a new rule.

### 10.3 Reporting classification

A required deposit is **not a position and not a flow**. WP8's existing taxonomy (`20260820100000_report_read_models.sql:33-37`) splits reported numbers into period flows and undated positions. A requirement is neither: it is a **commitment**, and the correct handling is that **it appears in no financial aggregate at all**. It may legitimately appear in an operational list — "rentals with an unmet deposit requirement", which is what `rental_deposit_overview`'s `outstanding_minor > 0` filter already is (`20261129100300:193-195`) — and that list is an operations surface, not a financial one. It must not be summed into a total labelled with a currency symbol next to revenue, costs or deposits held.

---

## 11. DR-D commercial acceptance

### 11.1 The four states, kept apart

| State | DR-D R1→R4.3 | Evidence |
| --- | --- | --- |
| **Implemented** | **Yes** | `20261214100000` through `20261225100000`, plus R4.1 `20261221100000`/`20261222100000`/`20261223100000` |
| **Certified** | **Yes**, and more completely than the register says — see §11.3 | CI run `50569166220` at `6f9299d`, 11/11 gates; CI run `50575306232` at `2c4def5`, 11/11 gates. Both verified via `gh run view`. |
| **Deployed** | **Yes** | `20261224100000` and `20261225100000` applied to `yeklucfthspvejlkffln`, staging ledger 210 applied / 0 pending / 0 remote-only; candidate `2bf0ff7` promoted by non-force fast-forward from `eb94c5c` (`FEATURE_TRACKER.md:500-510`) |
| **Owner accepted** | **No** | `FEATURE_TRACKER.md:17`; R4.1-01 and the domain-error half of R4.1-12 are **reopened on a failed authenticated UAT** |

**Deployment is not acceptance. A green CI run is not acceptance. Neither this assessment nor any automated gate can produce acceptance.**

### 11.2 Exact remaining closure criteria

**(a) R4.1-01 — early handover preview unavailable. REOPENED, release-critical.**
Blocked on evidence, not on code. `04_DR_D_CURRENT_STATE_AND_OPEN_DEFECTS.md` records the owner-observed failure (Reserved rental for 2027-01-25 09:00, odometer 15,875, fuel 60, early handover time, "Keep the agreed hire price", agreement unchecked) and states what is **not** established: the rental identity, the parsed timestamp, the RPC payload, whether an RPC was issued at all, the raw SQLSTATE, and whether the explicit-rate branch also fails. The historical-invoice-attribution hypothesis is a hypothesis. The diagnostic sequence in that document is sound and must be followed in order; **step 1 is to ask the owner for the rental ID and not to infer it from the date or the odometer.**

**(b) R4.1-12 — generic error feedback. Partly reopened.** Closes when the actual refusal from (a) is captured and mapped to an actionable domain message. Dependent on (a).

**(c) R4.1-15 — PDF visual acceptance. Not visually verified.** Fresh database-backed invoice, credit-note and agreement rendering with page inspection. The six synthetic snapshot PDFs are supporting evidence only. The reported orphan signature block is not in the available record. **§12 bears on this: the rendered contract is re-rendered from current source on every view, so a PDF accepted today is not evidence about a PDF rendered next month.**

**(d) R4.3 — the ten-scenario owner UAT, none of it run.** `PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md:366-386`: pre-handover removal on all four bases; commitment still bites after handover; replacement eligibility refused on the preview (RNT-2026-00017); supported replacement regression; preview figure labels on both pricing paths; returned-completion-pending presentation; a customer with two rentals; financial summary layout at three widths and 200% zoom; service period wording; and the driver-specific early handover refusal. Items 1, 2 and 3 are the new work; 4–9 are regression confirmations; **item 10 is the only genuinely outstanding R4.2 evidence item carried forward.**
The fixture note is load-bearing: items 1 and 2 need a **confirmed Reserved rental whose scheduled collection time has already passed and whose vehicle was never collected**. A future-dated reservation proves nothing.

**(e) Eleven R4.1 findings awaiting confirmation rather than fixing.** R4.1-03, -04, -05, -06, -07, -08, -10, -11, -13, -14, -17 all read *"automated evidence; owner confirmation pending"*. R4.1-09 has **principal owner UAT passed** and must be preserved, not re-litigated. R4.1-02 is accepted as corrected. **R4.1-16 is deferred by policy and must not be implemented as part of any handover work** — including this deposit package.

**(f) The upstream blocker, and it is one sentence of owner input.** `PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261219.md:§7.1` — owner confirmation of staging sign-in and TOTP is the single item blocking DR-D A1 acceptance, and no authenticated UAT can run without it. Everything in (a)–(e) is downstream of it.

**(g) A recorded release exception.** `npm run format:check` fails on five files last touched 2026-12-06 by WP6A/WP7A/MP-025, failing at the pre-work baseline, untouched by any DR-D commit. The owner accepted this **for that exact certified candidate only**; remediation is assigned to a separate mechanical commit. It is not a DR-D defect and must not be folded into DR-D closure.

### 11.3 The concurrency gate — answered

**Question.** `FEATURE_TRACKER.md:17` and `PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261219.md:§7.7` both record a DR-D native PostgreSQL concurrency gate as INVALIDATED with no re-run recorded, yet the lineage was promoted. Did the re-run happen and go unwritten, or does a promoted package carry an invalidated gate?

**Answer: the re-run happened. It has happened repeatedly, in CI, as a required certification gate. It was never written down as closing this entry. The promoted package does not carry an invalidated gate.**

**What was invalidated, exactly.** `FEATURE_TRACKER.md:608` and `PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md:208` record a **local, native** run of 7 files / 52 tests that passed but executed *before* `20261225100000_mp026_dr_d_r4_3_commitment_survives_completion.sql` — the migration correcting the regression R4.3 introduced, where commitment gated on `status = 'active'` stopped applying once a rental completed. The run could not certify the corrected source, so it was marked INVALIDATED and "must be re-run". It had used the sanctioned `PEVVY_PG_TEST_URL` native path because Docker's daemon was wedged carrying another workstream's deployment.

**Why the re-run exists but was not recorded under that name.** The certification architecture moved to CI. `.github/workflows/verify.yml` declares a job `database` — *"PostgreSQL concurrency and full migration replay"* (`:273-357`) — which runs `npm run test:concurrency` (`:334-335`) = `vitest run --config concurrency/vitest.config.ts` (`package.json:24`) against a throwaway `postgres:17` it starts itself, after refusing any externally supplied database target (`:293-303`) and recording the migration inventory (`:304-324`). That job is one of the five required inputs to the `certified` gate (`:484-520`), which fails unless `DATABASE` reports `success`.

**Evidence, read directly from the runs.**

| | Staging | Certified candidate |
| --- | --- | --- |
| Commit | `6f9299d7c17cfe020484fac6dd0e5f514544fd7e` | `2c4def5666582f2edd61794f0aa58e9091ddb796` |
| CI run | `50569166220` — conclusion `success` | `50575306232` — conclusion `success` |
| `database` job | **`success`** | **`success`** (job `156056318490`) |
| Migrations replayed | **215** (inventory `ff6d301c7bce…`) | **216** (inventory `9d7e924c2bb0…`) |
| Concurrency result | **8 files passed (8), 69 tests passed (69)** | **8 files passed (8), 69 tests passed (69)** |

Both trees contain `20261224100000` **and** `20261225100000`. The per-file breakdown from run `50575306232` is `mp026-invoice-lifecycle` 25, `mp026-r43-product-lifecycle` 17, `rental-creation` 6, `payments` 8, `invoice-numbering` 5, `payment-allocation` 4, `mp026-optional-products` 2, `mp026-dr-b3-tax-document` 2.

**The arithmetic closes exactly, and that is the corroboration.** The invalidated inventory was 7 files / 52 tests. R4.3 added `concurrency/mp026-r43-product-lifecycle.concurrency.test.ts`, whose 17-test lifecycle walk is recorded separately as PASS on the corrected source (`FEATURE_TRACKER.md:607`) and is noted as living *"in `concurrency/`, outside this inventory"* (`:609`). 52 + 17 = 69, and 7 + 1 = 8. The current CI gate is the invalidated inventory **plus** the R4.3 walk, run together against the corrected source. `concurrency/mp026-optional-products.concurrency.test.ts` — the file that had failed to start with `0xC0000142` under memory exhaustion, and the file that directly exercises the guards `20261225100000` rewrote — is among the eight and passes.

**What this means for the register.** `FEATURE_TRACKER.md:17` should read **Certified: Yes** for DR-D rather than *Mixed*, and open item 7 in the execution checkpoint should be closed with this evidence. The substantive gap in DR-D is owner acceptance, which is unaffected.

**One residual, honestly stated.** The 2026-12-18 local run and the CI runs are different executions on different hardware with a different PostgreSQL provisioning path (a disposable container rather than native 17.12). I am not claiming the local run was re-executed; I am claiming the *gate* was, by a stronger instrument, against the corrected source, with the full migration replay the local run also performed. **[inference]** That is what "must be re-run" asked for.

---

## 12. Document Integrity

### 12.1 Verification status

**Every checkable claim in `Roadmap/Reports/PEVVY_DOCUMENT_INTEGRITY_ASSESSMENT.md` is VERIFIED against `E:\pevvy-followon` at `2c4def5`. Nothing was contradicted. Nothing was not-found.** The prior assessment was written against `integration/fleet-candidate` at `005e8d1`; its cited line numbers land byte-for-byte at `2c4def5`. **[inference]** The relevant files are unchanged between the two commits; I did not diff the commits and do not claim ancestry.

### 12.2 The seven questions, answered against current source

| Question | Answer at `2c4def5` | Evidence |
| --- | --- | --- |
| **Original document preserved?** | **Contract: bytes are uploaded, and no code can read them back. Invoice: nothing is stored, deliberately.** | `src/features/rentals/storage.ts:75-110` writes; `grep -rn "\.download(" src/` returns **zero hits repo-wide**. `20261203100000_rental_invoicing.sql:170-178` states the invoice absence in the table body. |
| **Retrieval or regeneration?** | **Regeneration, always.** `renderContractPdf(contract.snapshot)` is the first statement of `generate()` and runs unconditionally; the stored object is consulted only for emptiness. | `src/features/rentals/components/ContractPanel.tsx:77`, `:79`, `:90-97` |
| **Signature included in the retrieved document?** | **No. There is signature capture and it is never rendered.** The contract draws two blank ruled boxes (`borderTopWidth: 0.75`); there is no `<Image>` anywhere in the 625-line document. | `src/features/rentals/contract-document.tsx:598-611`, style at `:152` |
| **Version identity pinning content?** | **No.** No renderer version, no template version, in either snapshot. `document_version: 1` is the jsonb schema version. `package.json:40` pins `"@react-pdf/renderer": "^4.6.0"` — a caret range. | `20261212140000_mp026_tax_clearance.sql:22`; `src/types/database.ts:898-1050` |
| **Signer evidence?** | **Two free-text typed names and a browser-clock timestamp. Nothing else.** No `signed_by uuid`, no IP, no user agent, no record of what was displayed. `signed_at` is `new Date().toISOString()` client-side. `agency_signature_path` is **never written by any code path**. | `src/features/rentals/api.ts:1450-1466`; columns `20260815100100_rental_contracts.sql:115-119` |
| **Integrity hashes?** | **One, and nothing ever compares it.** `pdf_sha256` is computed *after* upload and written; no verify call site exists. Invoices have no digest because they have no bytes. | `src/features/rentals/storage.ts:62-65`, `:91`, `:99`; column `20260815100100:123` |
| **Historical retrieval?** | **Not possible for either document type.** | consequence of the four rows above |

### 12.3 The finding that matters most, and it is not new

**The only document-byte digest in the system is writable by any staff member through PostgREST.** `app.guard_contract_immutability` reverts `snapshot, contract_number, version, rental_id, organization_id, terms_version, issued_at, issued_by, id, created_at` (`20260815100100_rental_contracts.sql:170-179`) and **lists none of `pdf_path`, `pdf_generated_at`, `pdf_sha256`, `pdf_byte_size`, or the four signature columns**. Combined with `grant select, insert, update … to authenticated` (`:233`) and a staff-keyed update policy (`:249-253`), the recorded checksum, the stored path, the signature name and the signature path of an already-signed agreement are all rewritable.

The prior assessment raised this as **R5**. It is confirmed **still unimplemented**: `app.guard_contract_immutability` is defined **exactly once** in the entire migration history.

**This is the same shape as F1 (§2).** Two of the three integrity-bearing columns in this product — `rentals.deposit_held_minor` and `rental_contracts.pdf_sha256` — are unguarded against direct writes while the prose around them asserts they are protected. That is a pattern, not a coincidence, and it argues for the systematic check in §15.

### 12.4 Proposed architecture — not implemented, not authorized

Four layers, each independently useful, in strict dependency order.

**Layer 1 — Close the guard gap (smallest, highest value, no new concepts).**
Extend `app.guard_contract_immutability` to revert `pdf_sha256`, `pdf_byte_size`, `pdf_generated_at` and `pdf_path` once set, and to revert the four signature columns once `signed_at` is non-null. This makes the existing digest mean something. It changes no behaviour any correct caller depends on, because the only legitimate writer is the lazy-backfill path, which only ever writes when `pdf_path` is null.

**Layer 2 — Pin the renderer and the template.**
Replace the caret range in `package.json` with an exact `@react-pdf/renderer` version, and record a `renderer_version` and `template_version` in the snapshot at issue. Without this, "re-render the frozen snapshot" produces a document whose bytes depend on when it was rendered, and the whole integrity story rests on data identity rather than document identity. **This is the layer everything else depends on**: a hash is only meaningful over bytes a future reader can reproduce or retrieve.

**Layer 3 — Retrieval, not regeneration.**
Add a read path for `rental_contracts.pdf_path` through a signed URL. The authorization already exists and would be inherited free: the `rental-documents` bucket is private, 10 MiB, mime-restricted (`20260815100100:274-285`), with four `storage.objects` policies keyed on `app.organization_id_from_storage_path(name)` (`:287-321`). `signRentalUrl` already exists with zero call sites (`src/features/rentals/storage.ts:201-203`). **The hard part is not the retrieval; it is the cohort with a null `pdf_path`**, whose size on staging and production is unmeasured and must be measured before this layer is designed, not after.
**Decouple download from upload** while here: `await storeContractPdf` currently precedes the download branch (`ContractPanel.tsx:80` before `:90`), so a storage failure denies the user their own file.

**Layer 4 — Signature inclusion and signer evidence.**
Render the captured renter signature into the issued document, and record signer evidence at signature time: the acting user (`auth.uid()`), a server timestamp (`now()`, not the browser clock), and the document version and digest that were on screen. Make `signContract` an RPC rather than a direct PostgREST update (`api.ts:1450-1466`), so there is a function to put those facts in.

**Two prohibitions, absolute.**

- **No historical signature may be fabricated, reconstructed, or inferred.** There is none to recover: the capture is a PNG that was never rendered into any document, `agency_signature_path` was never written at all, and `signed_at` is a browser clock. Every past contract's signature block is two blank ruled lines. **Any migration that backfills a signature into a historical document is forbidden.**
- **No historical digest may be back-stamped as if it were contemporaneous.** The lazy backfill already does a milder version of this — it uploads today's render and stamps `pdf_generated_at = new Date().toISOString()` over bytes that were never the issued document (`ContractPanel.tsx:98-100` → `:79` → `storage.ts:97`). Layer 1 must stop that from continuing; it must not pretend it never happened. Existing rows with a backfilled `pdf_generated_at` should be **marked as provenance-unknown**, following exactly the precedent of `historical_unknown` in `app.rental_credit_provenance` (`20261217100000:60-73`), which classified pre-R3 credits as unknown with a zero reduction rather than guessing.

---

## 13. WP8 decision register — update, not replacement

**`Roadmap/Reports/PEVVY_WP8_ACCOUNTING_DECISION_REGISTER.md` is authoritative and is not edited by this assessment.** WP8 remains **GATED**: twelve decisions, four blocking (D1, D2, D4, D9). Nothing here activates it, proposes a ledger change, or introduces accounting policy.

The content below is a proposed amendment to be applied by whoever owns that register, after owner review.

### 13.1 Decisions this package touches

| Decision | Status | This package's effect |
| --- | --- | --- |
| **D1** — deposit application creates no revenue; the charge does | BLOCKING, unchanged | **Reinforced.** Every invariant in §10.2 preserves it. The hard cap at `balance_due_minor` and the seven-function exclusion patch are untouched. |
| **D5** — deposits never become revenue; report "recovered from deposit" | PARTIALLY BLOCKING, unchanged | **Reinforced, and extended by one level.** D5 establishes that a *collected* deposit is not revenue. §10.1 establishes that a *required* deposit is not even a deposit yet. Both must hold. |
| **D7** — no cross-currency addition, absolutely | NON-BLOCKING constraint | **Carried.** §4.2 refuses a separate policy currency; §7.4 records that no cross-currency comparison arises. |
| **D8** — "contribution", never "profit" | PARTIALLY BLOCKING | **Carried verbatim.** Nothing in this package labels any vehicle figure as profit. A per-vehicle deposit override is a commercial setting, not a profitability input, and must not be read as one. |

### 13.2 Proposed new entries

**D13 — Is a required deposit a reportable financial quantity?**
*Plain language:* we require €500 on each of forty live reservations. Is €20,000 a number the agency's reports should show?
*Recommendation:* **No, not in any financial aggregate.** It is a commitment, neither a period flow nor a position (§10.3). It may appear in an operational list of rentals with an unmet requirement — which `rental_deposit_overview`'s `outstanding_minor > 0` filter already is — and nowhere beside revenue, costs or deposits held.
*Blocks WP8?* **No.** Confirm and proceed. It is a constraint on what WP8 must not build.

**D14 — Does a checkout deposit gate change any reported figure?**
*Recommendation:* **No, and it must be certified that it does not.** The gate reads; it writes nothing. No payment, no line item, no total. A gate that quietly created a payment to satisfy itself would be the worst possible defect in this package.
*Blocks WP8?* **No.**

**D15 — Must `deposit_held_minor` be restored as a non-client-writable derived column?**
*Plain language:* the held-deposit figure is the one number that says how much of the customer's money we are holding. Should a member of staff be able to type a different one straight into the table?
*Recommendation:* **Yes, restore it** — see F1. This is a restoration of an invariant that was documented, enforced from 2026-08-15, and dropped by a function rewrite on 2026-12-17; it is not a new policy. **It is a prerequisite for the checkout gate**, because every term of the satisfaction calculation routes through that column.
*Blocks WP8?* **No** — but it is a live financial integrity defect in shipped, deployed code and it conditions the deposit package.

### 13.3 Observations on the existing register, from this package's angle

- **The register's §4.4 — "a charge settled from a deposit appears in no organization-level revenue report" — is reinforced, not weakened, by an automatic deposit policy.** More deposits collected means more damage, fuel and cleaning recoveries funded from them, and every one of those is invisible in cash revenue today. **A deposit policy makes the WP8 blind spot bigger.** That is an argument for sequencing WP8's accrual view near this work, not for delaying either.
- **The register's C1 defect gains a second instance.** `vehicle_operating_summary` was omitted from the 2026-11-29 exclusion patch because the patch's catalog self-check verified only the seven functions it already knew about (`20261129100300:98-120`). F1 survived for the same reason: a rewrite of `app.guard_rental_derived_amounts` dropped a column from its restore list and nothing checked. **D10's recommendation — a regression test asserting every payment-reading function is in one of two explicit lists — should be generalized**, as §15 proposes.
- **No vehicle contribution figure is labelled profit anywhere in this package.** D8 holds.

---

## 14. Migration and compatibility assessment

**No migration is written by this assessment. None is authorized. The following is what one would have to satisfy.**

| Concern | Assessment |
| --- | --- |
| **Migration ordering** | DR-D occupies `20261214100000` → `20261225100000` contiguously; Fleet and the public wrappers occupy `20261226100000` → `20261231100000`. A deposit migration must be dated after `20261231100000`. `PEVVY_CORE_PRODUCT_EXECUTION_CHECKPOINT_20261209_MP026.md:659` records that two agents allocating timestamps independently produce a collision or a mis-ordered chain, and that **the orchestrator allocates a reserved block per role before work starts**. This package must receive one; it must not invent its own. |
| **Existing records** | `rentals.deposit_minor` is `not null default 0` and has never been altered. Every existing rental keeps its figure. No backfill. No historical requirement is invented. |
| **The provenance table and historical rentals** | Rentals created before the policy existed have **no provenance row**, and that is the correct representation. **Do not** backfill them as `agency_default`: that would assert a resolution that never happened, which is exactly what `historical_unknown` exists to avoid (`20261217100000:60-73`). A rental with no provenance row reads as "requirement recorded before the policy existed", and any UI must say that rather than guess. |
| **Account-closure purge** | `app.organization_purge_tables()` raises if any `public` table carrying `organization_id` is missing from its purge/keep lists (`FEATURE_TRACKER.md:30-32`). `rental_deposit_releases` was registered at `20261129100400:52`. **A new provenance table must be registered in the same migration that creates it, ordered before `rentals`.** |
| **Forward/backward compatibility** | Old bundle against new schema: safe — the browser prefill continues to work and the server resolution is invisible to it. New bundle against old schema: **not safe**, because the frontend would display a server-resolved requirement that the old schema cannot produce. **Migration first, then the push** — the same asymmetry and the same rule R4.3 used (`PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md:387-404`). |
| **Writer quiescence** | The checkout gate changes `public.rental_check_out`, which `rental_early_handover_confirm` calls. `CREATE OR REPLACE FUNCTION` takes a brief exclusive lock; in-flight calls finish against the old definition. **[inference]** A straddle is safe in the only direction that matters: a handover begun under the old definition completes under it. |
| **Recovery** | Every changed function is restorable by re-applying its prior definition. New columns are additive and nullable or defaulted. The new trigger is droppable. No data is rewritten. Recovery is a function redefinition, not a restore. |
| **Interaction with F1's fix** | Restoring the `deposit_held_minor` guard changes `app.guard_rental_derived_amounts`, which DR-D R3 owns. **It must be a new, later migration that re-issues the whole function with the restored line, and it must assert on the text it replaces and refuse rather than half-apply** — exactly the self-asserting shape `20261225100000` uses (`FEATURE_TRACKER.md:429-433`). Editing `20261217100000` is forbidden; the schema is the migration history. |
| **Edge Function deployment** | The public disclosure (§9) changes `app.public_booking_vehicles` **and** the `public-booking` Edge Function. Pushing and applying migrations does not deploy Edge Functions. Both are required, in order, and both are outside this package's authority. |

---

## 15. Implementation packages and certification scenarios

**Proposed only. No package is authorized. Sequence matters: each depends on the one above it.**

### P0 — Restore the `deposit_held_minor` guard (F1)

*Smallest, most urgent, independent of everything else.* One migration re-issuing `app.guard_rental_derived_amounts` with the restored assignment, self-asserting on the text it replaces.

**Certification scenarios**

1. A staff-role direct PostgREST `UPDATE` setting `deposit_held_minor` to an inflated value leaves the column unchanged.
2. The same with a deflated value, and with a negative value.
3. `rental_record_payment` collection and refund still move the column correctly (regression).
4. `rental_apply_deposit` still moves it correctly (regression).
5. Voiding a payment still recomputes it correctly (regression).
6. `amount_paid_minor` and `customer_obligation_credit_minor` restoration behaviour is unchanged — **the R3 behaviour this migration must not disturb.**
7. The derived `balance_due_minor` and `payment_status` recomputation added by R3 is unchanged.
8. **Native PostgreSQL:** a concurrent direct write and a legitimate payment do not interleave into a wrong value.

### P1 — Agency deposit policy: configuration, resolution and freeze

Depends on P0. Adds `security_deposit_policy_enabled`; a resolver; a provenance table registered with the purge; server-side resolution in `rental_create_taxed`, `rental_create_taxed_with_optional_products` and **`convert_booking_lead` (F2)**; the manager adjustment RPC with mandatory reason.

**Certification scenarios**

1. Policy off → every channel resolves `0`; no provenance row claims otherwise.
2. Policy on, default €500 → staff creation, direct creation and **public booking conversion** all freeze €500.
3. **F2 regression:** a lead converted while the policy is on no longer produces a zero-deposit committed rental.
4. Changing `default_deposit_minor` from €500 to €900 leaves two existing rentals at €500 — asserted on `rentals.deposit_minor`, on `position.required_minor` **and on the provenance row's recorded setting value** — while a third, newly created, reads €900.
5. Explicit zero: a resolved `0` under an enabled policy is distinguishable in provenance from a `0` under a disabled policy.
6. A staff member cannot override the resolved figure at creation; a manager can, and the override is recorded.
7. A non-draft rental's `deposit_minor` is still refused to a direct client write (`42501`) — the `20261127100000:737` regression.
8. The adjustment RPC refuses without a reason, refuses cross-tenant, refuses below zero, and appends rather than overwrites.
9. Vehicle substitution and extension leave the frozen requirement untouched.
10. **No historical rental acquires a provenance row.**
11. Every existing deposit test in `supabase/tests/security-deposits.test.ts` and `deposit-board.test.ts` still passes unchanged.

*Implementation note for the settings UI.* The established end-to-end pattern is `public_booking_enabled` (`20261113100100_public_booking_opt_in.sql` → `src/features/settings/components/BookingPageCard.tsx` → `src/features/workspace/api.ts:68-81`). Copy it, with **one correction**: `BookingPageCard.tsx:68` gates on the bare `can(role, 'organization.update')` and so skips the billing-restricted and closure gates that `usePermission()` layers on top. A deposit policy switch must use `usePermission()`, not `can()`.

### P2 — Checkout enforcement

Depends on P1. The refusal inside `rental_check_out`; the `BEFORE INSERT OR UPDATE` trigger; the error mapping in `src/lib/supabase/errors.ts`.

**Certification scenarios**

1. The nine-row case matrix of §8.3, each as its own case.
2. **The refund case explicitly:** collect the full requirement, refund it all, attempt checkout → **refused**. This is the case a cumulative total gets wrong and it is the reason the package exists.
3. **The application case:** collect the full requirement, apply it all to a charge, attempt checkout → **refused**.
4. **The pending-release case:** collect the full requirement, authorize a release of all of it, attempt checkout → **refused**; cancel the release, attempt again → **allowed**.
5. `rental_early_handover_confirm` is refused by the same gate, through its delegation to `rental_check_out`.
6. A direct PostgREST `UPDATE … status='active'` is still refused by the existing lifecycle guard (`42501`).
7. **A direct PostgREST `INSERT … status='active'` on a rental with an unmet requirement is refused by the new trigger (F3).**
8. A rental created before the policy existed, with `deposit_minor = 0`, checks out normally — **the no-retroaction assertion.**
9. Policy off → the gate never fires, on any path.
10. A manager waiver (adjustment to zero with a reason) permits checkout; the waiver is in provenance.
11. The gate writes nothing: assert `payments`, `rental_line_items` and every rental total are byte-identical before and after a refused attempt **and** after a permitted one (**D14**).
12. **Native PostgreSQL concurrency:** one session collecting the final instalment while another checks out — serialised on the rental row, exactly one outcome, no double-spend. This belongs in `concurrency/`, not in the PGlite inventory.
13. The refusal message names the **shortfall**, not the requirement, and reaches the UI as an actionable sentence rather than the generic `23514` fallback (**the R4.1-12 lesson**).

### P3 — Public disclosure

Depends on P1. Requires coordination with the public booking owner (§9.4) and both a migration and an Edge Function deployment.

**Certification scenarios**

1. An anonymous `GET` on an enabled agency returns the deposit as a field distinct from `quoted_total_minor`.
2. `quoted_total_minor` is **unchanged** by the presence of a deposit — asserted numerically against the pre-change value.
3. Policy off, or resolved zero → the field is **absent**, not zero.
4. No private data is added to the payload: no plate, VIN, odometer, acquisition cost, notes, or agency-internal setting.
5. A disabled agency and an unknown slug remain indistinguishable (404).
6. A `POST` still collects nothing and creates only a lead.
7. The existing public booking test suite in `supabase/functions/tests/` passes unchanged.

### P4 — Document Integrity Layer 1

Independent of P0–P3; smallest of the integrity layers. Extends `app.guard_contract_immutability` per §12.4.

**Certification scenarios**

1. A staff-role direct `UPDATE` of `pdf_sha256` on an issued contract is reverted.
2. Same for `pdf_path`, `pdf_byte_size`, `pdf_generated_at` once set.
3. Same for the four signature columns once `signed_at` is non-null.
4. The lazy backfill still works when `pdf_path` is null (regression — this is the one legitimate writer).
5. `signContract` still succeeds on an unsigned contract (regression).
6. The existing contract immutability assertions all still pass.

### P5 — A systematic guard-coverage test (cross-cutting, recommended regardless)

The register's D10 asks for a regression test asserting that every payment-reading function is in one of two explicit lists. F1 and the still-open Document Integrity R5 argue for generalizing it: **a test that enumerates every column the product documents as derived or immutable, and asserts that a guard currently restores or refuses each one.** Both defects in this report are instances of a guard list that lost an entry while the prose kept asserting it. One test catches the whole class.

---

## 16. Assumptions

1. The owner's phrase *"configure deposits once rather than decide per booking"* means the requirement should be resolved automatically at rental creation and then held fixed. §5 is built on that reading. If the owner instead means a live figure that always reflects current settings, **§5.4 and most of §7 do not apply and the package is a different one** — this is the first thing to confirm.
2. "Checkout" means the transition to `status = 'active'` — the moment the keys change hands — and not invoice issuance, agreement issuance or completion.
3. The agency's currency is the deposit currency. There is no FX table in Pevvy and WP8 D7 settles that there must not be one for this.
4. `E:\pevvy-followon` at `2c4def5` is the correct source for "current", as the directive states. The six migrations it carries beyond this worktree are Fleet, public wrappers and invoice-number authorization; none touches deposits.
5. The CI `database` gate's 8-file/69-test concurrency run is the direct successor of the invalidated 7-file/52-test local inventory. The arithmetic (§11.3) supports it; I did not diff the two test inventories file by file.

## 17. Outstanding decisions for the owner

| # | Decision | Blocks |
| --- | --- | --- |
| 1 | Confirm assumption 1 — frozen requirement, or live figure? | the entire package |
| 2 | Approve **agency-default-only** for Release 1, deferring vehicle to R2 and category indefinitely (§4.1) | P1 scope |
| 3 | Approve that **vehicle substitution and extension do not automatically change a frozen requirement** (§5.2) | P1 |
| 4 | Approve the satisfaction calculation as `available_minor >= required_minor` (§7.2), accepting that a pre-handover application or an authorized release un-satisfies it | P2 |
| 5 | Approve that a **waiver is an adjustment to zero with a reason**, not a separate state (§8.3) | P2 |
| 6 | Approve public disclosure in principle, and nominate the owner of the public booking surface for coordination (§9.4) | P3 |
| 7 | Approve D13, D14, D15 for the WP8 register (§13.2) | register maintenance |
| 8 | Authorize P0 (F1) as a standalone correction ahead of any deposit feature work | P1, P2 |

## 18. Dependencies

- **P0 → P1 → P2.** The satisfaction calculation reads `deposit_held_minor`; the gate reads the frozen requirement.
- **P3** depends on P1 and on the public booking surface owner.
- **Category override** depends on a normalized `vehicles.category` taxonomy that does not exist (§4.1b).
- **A reserved migration timestamp block** must be allocated by the orchestrator before any package is written.
- **Document Integrity Layers 2–4** depend on Layer 1 and on an exact renderer pin; Layer 3 additionally depends on measuring the null-`pdf_path` cohort.
- **DR-D closure** depends, first, on one sentence of owner confirmation about staging sign-in and TOTP.

## 19. Blockers

1. **Implementation authority is not granted.** Nothing here may be built.
2. **WP8 is GATED** — four of twelve decisions blocking. Nothing here activates it.
3. **Document Integrity remediation is not authorized.** §12.4 is an architecture, not a plan to execute.
4. **DR-D is not owner-accepted**, with R4.1-01 reopened on a failed authenticated UAT and the ten-scenario R4.3 UAT entirely unrun.
5. **No authenticated staging session is available to an agent**, and MFA must not be bypassed for automation.
6. **F1 is a live financial integrity defect in deployed code** and conditions everything downstream of it.

## 20. Verification limitations — stated plainly

- **Nothing was executed.** No test, no build, no migration replay, no database query. Every source claim is a reading of text at `2c4def5`. **F1 and F3 in particular are reasoned from migration text, grant computation and RLS policy, and have not been demonstrated.** A PGlite test would settle each in minutes and should precede any severity conclusion.
- **No staging or production database was read.** The deposit composition of live data, the size of the null-`pdf_path` cohort, and whether any `deposit_held_minor` has in fact been tampered with are all unmeasured.
- **The CI evidence in §11.3 is read-only `gh run view` output** — conclusions, job names, log lines. I did not re-run anything.
- **No browser verification.** No screen in §3.5 or §9 was seen rendered.
- **DR-D owner acceptance statuses are inherited** from `04_DR_D_CURRENT_STATE_AND_OPEN_DEFECTS.md` and the DR-D certification report. I did not re-verify owner observations and cannot: they are owner facts.
- **The Document Integrity verification is source-level.** Trigger-ordering and RLS conclusions are read from DDL, not observed at runtime.
- **I did not diff `005e8d1` against `2c4def5`.** The Document Integrity claims matched line-for-line, which is strong evidence the files are identical; it is not verified ancestry.

## 21. Exact next action

**Put decision 1 of §17 to the owner, in one sentence, before anything else is designed or built:**

> *When you say an agency should configure deposits once — if the agency raises its default from €500 to €900 next month, should the reservations already taken at €500 still require €500, or should they move to €900?*

The answer determines whether §5, §7 and most of §8 are the right package or the wrong one, and it costs one message to obtain. In parallel, and independently of that answer, **authorize P0** — the restoration of the `deposit_held_minor` write guard (§2 F1, §15 P0) — because it is a correction to a documented invariant in deployed code, it is one migration and one test file, and every other deposit decision rests on the column it protects.

---

*Prepared under ASSESSMENT ONLY authority. No application source, migration, test, configuration, CI file, database, deployment or git state was modified. The WP8 decision register, the DR-D records, the master roadmap and the feature tracker were read and are unmodified; §13 is a proposed amendment for their owners, not an edit. No accounting policy is introduced. WP8 remains GATED; Document Integrity remediation remains unauthorized; DR-D remains unaccepted; production was not accessed.*
