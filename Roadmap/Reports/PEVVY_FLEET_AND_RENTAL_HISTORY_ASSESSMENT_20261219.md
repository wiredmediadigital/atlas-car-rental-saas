# PEVVY — Fleet, Vehicle Rental History, Equipment and CSV Assessment

| Field | Value |
| --- | --- |
| **Report title** | PEVVY — Fleet, Vehicle Rental History, Equipment and CSV Assessment |
| **Execution date** | 2026-12-19 |
| **Workstream** | Fleet · vehicle rental history · equipment catalogue · Fleet CSV |
| **Assigned agent** | Agent 3 (Wave 2, multi-agent assessment) |
| **Execution authority** | **ASSESSMENT ONLY.** Implementation authority NOT granted. No source, migration, test, config or CI file was modified. No migration was created. No `supabase` command was run. No deployment. No production access. No record was imported into staging. No state-changing git operation. This report is the only file written. |
| **Repository** | `E:\pevvy-master-integration` |
| **Worktree** | `E:\pevvy-master-integration` (isolated worktree); application source read at `E:\pevvy-followon` |
| **Branch** | `integration/master-roadmap` |
| **Full commit SHA (report worktree)** | `213008b88c8447845655f89550d2a56c3f2c7d5f` |
| **Full commit SHA (application source read)** | `2c4def5666582f2edd61794f0aa58e9091ddb796` |
| **Deployed staging tip** | `6f9299d7c17cfe020484fac6dd0e5f514544fd7e` |
| **Fleet remediation commit** | `c64f674` — **verified an ancestor of both `2c4def5` and `6f9299d`** |

### ★ Which tree each claim was read from — stated first, because it is falsifiable

**Every application-source claim and every `src/…` or `supabase/…` file:line citation in this
report was read from `E:\pevvy-followon` at `2c4def5666582f2edd61794f0aa58e9091ddb796`**
(`git rev-parse HEAD` confirmed before and after the work; worktree clean, no uncommitted
changes). **No application source was read from `E:\pevvy-master-integration`**, which was
used only for `Roadmap/` documentation and as the destination for this file.

That distinction is load-bearing, and I verified why rather than taking it on trust.
`integration/master-roadmap` is the **documentation lineage** and never received the Fleet
UAT remediation. Measured directly:

| Check against `integration/master-roadmap` | Result |
| --- | --- |
| `src/features/rentals/components/VehicleRentalHistory*.tsx` | **Absent** — the entire rental history surface does not exist in that tree |
| `grep -c "Pevvy export format 1" src/lib/import/csv.ts` | **0** — predates the CSV round-trip marker |
| `git diff --name-only 2c4def5 -- src/` | **70 files differ** |

A report citing that tree would have described a rental history feature that is not there and
a CSV contract that does not exist. **It does not.**

### Why the source read at `2c4def5` is valid evidence about deployed staging

`2c4def5` is one migration ahead of `6f9299d` (216 vs 215). The checkpoint records the
guarded build at `2c4def5` as `f281a748b0c0a9b00e61fbb8ae9723493d8985382d1c11d3fee136184a79faf3`,
**byte-identical to `6f9299d`**, because the delta is database-only
(`Roadmap/Handover/Claude/PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261219.md:66`). Every
frontend conclusion below therefore describes the bundle served from staging. Where a
conclusion depends on the database rather than the bundle, that is said explicitly.

---

## 1. Sources inspected

### Application source (`E:\pevvy-followon`, `2c4def5`)

| File | What was read |
| --- | --- |
| `src/features/rentals/vehicle-history.ts` | Whole file (161 lines) — query builder, filters, counts, header wording |
| `src/features/rentals/components/VehicleRentalHistoryPanel.tsx` | Whole file — panel, empty states, pagination |
| `src/features/rentals/components/VehicleRentalHistoryTable.tsx` | Whole file — table + card presentations, contract links |
| `src/features/rentals/components/VehicleRentalHistoryFilters.tsx` | Whole file — search, status, date bounds |
| `src/features/vehicles/components/VehicleRentalActivity.tsx` | Whole file — current/next card and its empty state |
| `src/features/vehicles/components/VehicleTabs.tsx` | Whole file — tab strip, overflow fix, "Record summary" |
| `src/pages/vehicles/VehicleDetailPage.tsx` | Tab composition, counts wiring, permission gate |
| `src/features/vehicles/equipment.ts` | Whole file (227 lines) — the catalogue |
| `src/features/vehicles/components/VehicleEquipmentCard.tsx` | Whole file |
| `src/features/vehicles/components/VehicleForm.tsx` | Equipment fieldset (lines 355–405) |
| `src/features/vehicles/components/FleetToolbar.tsx` | Equipment filter (lines 265–320) |
| `src/features/vehicles/components/VehicleSummaryMetrics.tsx` | Unrecorded-fact semantics |
| `src/features/vehicles/readings.ts` | Odometer and fuel/battery derivation |
| `src/features/vehicles/csv.ts` | Column inventory, aliases, `EQUIPMENT_LOOKUP`, `readEquipmentCell` |
| `src/features/vehicles/export.ts` | `HEADERS`, blank-versus-zero rules, equipment serialisation |
| `src/lib/export/csv-export.ts` | Provenance block and marker placement |
| `src/lib/import/csv.ts` | `PEVVY_EXPORT_MARKER`, `findHeaderRow`, RFC 4180 parser |
| `src/features/booking/api.ts`, `src/features/booking/components/VehicleCard.tsx` | Public equipment projection on the client |
| `supabase/functions/public-booking/index.ts` | RPC pass-through shape |
| `supabase/migrations/20260814120000_customer_identity.sql` | The repository's own recorded enum-extension precedent |
| `supabase/migrations/20261128140000_*` | Assignment lifecycle activation default |
| `DESIGN.md` | Whole file |

### Database evidence (read-only, local dumps)

- Staging schema dump — `C:\Users\Oni\AppData\Local\Temp\claude\23ee9259afd0df44\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\scratchpad\post-20261230-schema.sql`
- Staging data dump — `C:\Users\Oni\AppData\Local\Temp\claude\23ee9259afd0df44\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\scratchpad\staging-data.sql`

### Programme documents

- `Roadmap/Reports/PEVVY_CORE_SECURITY_REMEDIATION_AND_STAGING_DEPLOYMENT_REPORT.md`
- `Roadmap/Handover/Claude/PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261219.md`
- `Roadmap/RoadMapFiles/FEATURE_TRACKER.md`
- `Roadmap/Prompts/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_20261219.md` §8
- `Roadmap/Prompts/PEVVY_AGENT_03_FLEET_PROMPT_20261219.md`

---

## 2. Blockers

### BLOCKER-1 — The itemized 75-feature catalogue does not exist in the repository (CRITICAL to the equipment package)

The assignment directed me to read the full itemized list at
`Roadmap/Prompts/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_20261219.md` §8.3. **It is not
there.** §8 gives the group allocation only, and states in parentheses: *"(The full itemized
list is reproduced in the Agent 3 prompt.)"* The Agent 3 prompt
(`Roadmap/Prompts/PEVVY_AGENT_03_FLEET_PROMPT_20261219.md`, 78 lines) is a record of the
assignment and does not reproduce it either. A repository-wide search for the group names
("Pickup and commercial", "EV and plug-in hybrid") returns the master prompt alone.

**What is established:** the group allocation and the total.

| Group | Count |
| --- | --- |
| Comfort | 14 |
| Connectivity | 10 |
| Driving assistance | 11 |
| Safety and security | 9 |
| Exterior and practicality | 9 |
| Driving and seasonal | 7 |
| EV and plug-in hybrid | 7 |
| Pickup and commercial | 8 |
| **Total** | **75** (arithmetic verified) |

**What is not established:** the 75 labels and their canonical `snake_case` identifiers.

**I have not invented them.** The identifiers are the permanent part — once an identifier is
in an agency's data it cannot be removed (§5.3), and a migration that commits 58 guessed
values to a Postgres enum is irreversible without a type rebuild. Section 5 therefore
specifies the architecture, the migration shape, the constraints and the verification for a
75-value catalogue, and leaves exactly one input open: the itemized list.

**Resolution required before implementation:** the owner or the orchestrator supplies the 75
labels per group. Section 5.8 gives the identifier-derivation rules and the collision checks
that list must pass.

### BLOCKER-2 — No authenticated staging session (inherited, unchanged)

Fleet is an authenticated surface. No staging sign-in is available to an agent, and TOTP is
mandatory. Every statement below about the Fleet UI is **static source and build evidence**,
not browser verification. The EV-SPEC import (§6.7) cannot be run for the same reason, and
is additionally forbidden to this assessment by the no-import instruction.

---

## 3. Rental activity and history

### 3.1 Implementation inventory — what is deployed (verified in source at an ancestor of staging)

| Requirement | Status | Evidence |
| --- | --- | --- |
| Complete historical activity on the vehicle record | **Met** | `VehicleRentalHistoryPanel.tsx`; default filter is `status: 'all'` — `vehicle-history.ts:54-60` |
| Contract number, customer, dates, status | **Met** | `VehicleRentalHistoryTable.tsx` — `reference`, `customer_name`, `starts_at`/`ends_at`, `RentalStatusBadge` |
| Direct navigation, clickable contract numbers | **Met** | `rentalDetailPath(rental.id)` with a stretched-link overlay; `aria-label="Open contract {reference}"` |
| Current and upcoming | **Met** | `VehicleRentalActivity.tsx:34-75`, from the fleet read model's own availability columns |
| Completed and cancelled | **Met** | Cancelled rows render at `opacity-70` rather than being hidden — `VehicleRentalHistoryTable.tsx` |
| Search | **Met** | Debounced 250 ms, contract number or renter — `VehicleRentalHistoryFilters.tsx` |
| Status filter | **Met** | The five canonical `public.rental_status` values plus "Every status" |
| Date filter | **Met** | Inclusive `from`/`to` on scheduled collection; `exclusiveDayAfter` corrects the midnight-truncation bug — `vehicle-history.ts:93-98` |
| Pagination | **Met**, server-side | `VEHICLE_HISTORY_PAGE_SIZE = 10`, exact count, `ListPagination` |
| Counts | **Met**, and reconciled | `totalAccessible` is passed down from the tab's own `vehicle_usage()` figure rather than recounted — `VehicleDetailPage.tsx:412` |
| Empty states | **Met**, and distinguished | Filtered empty ≠ never-booked empty; the filtered one offers "Show the whole history" |
| Chronological ordering | **Met** | `sort: 'starting_desc'` with contract number as tiebreaker, so rows cannot swap between pages |
| Tenant isolation | **Met** | RLS; the query's `organizationId` narrows, it does not guard — `vehicle-history.ts:24-25` |
| Aggregate count substituted for history | **Does not occur** | The old "N contracts reference this vehicle" sentence is gone; the count now sits above a real list |

**Count reconciliation is correct by construction, verified against the database.**
`public.vehicle_usage()` counts `select count(*) from public.rentals r where r.vehicle_id =
p_vehicle_id` (schema dump, lines 25979-25995). `vehicleRentalHistoryQuery` filters
`fetchRentals` by the same `vehicleId`. The tab badge, the panel header and the table are
three readings of one predicate.

**Permission gate.** The history panel is behind `usePermission('rentals.view')`
(`VehicleDetailPage.tsx:108, 405`). A user without it gets an explicit sentence, not a silent
empty list. Correct.

**Query builder return type.** `vehicleRentalHistoryQuery` returns
`Omit<RentalQuery, 'organizationId'>` (`vehicle-history.ts:111`). The caller must supply the
organization. This is deliberate and is the inherited design. It is sound here, but it means
**any future caller that forgets `organizationId` is a compile error, not a leak** — the type
carries the obligation. Confirmed, no change proposed.

### 3.2 ★ Primary finding — reassignment history omits hires that actually happened

**Severity: HIGH. Newly established by this assessment; it sharpens the inherited limitation
rather than restating it.**

The inherited statement is: *"a contract whose vehicle pointer has moved is listed under the
vehicle it ended on, not the one it was planned on."* The word **planned** understates it.

`public.rental_vehicle_assignments` on staging carries 16 rows. Parsing them from the data
dump gives three contracts with more than one assignment:

| Contract | Assignment trail (sequence · plate · state) | Current `rentals.vehicle_id` |
| --- | --- | --- |
| **`RNT-2026-00002`** | 1 · **DEMO-003** · **`released`** → 2 · DEMO-009 · `released` | DEMO-009 |
| `RNT-2026-00004` | 1 · DEMO-009 · `superseded_before_pickup` → … 8 further … → 9 · DEMO-013 · `released` | DEMO-013 |
| `RNT-2026-00005` | 1 · DEMO-018 · `superseded_before_pickup` → 2 · DEMO-014 · `superseded_before_pickup` → 3 · DEMO-006 · `planned` | DEMO-006 |

State distribution across all 16 rows: `superseded_before_pickup` 10, `released` 5, `planned` 1.

Two classes fall out, and they are not the same defect:

- **Class A — a hire that physically happened is missing from a vehicle's history.**
  `RNT-2026-00002` sequence 1 on **DEMO-003** is `released`, not
  `superseded_before_pickup`. `released` means the assignment ran its lifecycle — the car
  went out and came back. Under the deployed implementation, opening **DEMO-003** shows no
  trace of `RNT-2026-00002`. A vehicle that carried a paying customer has a history that
  denies it. This has consequences beyond display: utilisation per vehicle, damage
  attribution to the right car, and odometer provenance all read from the wrong record.
- **Class B — planning churn.** The eight `superseded_before_pickup` rows on
  `RNT-2026-00004` are vehicles the contract was pencilled against and never collected from.
  Excluding these from a *rental* history is defensible and arguably correct; surfacing them
  unlabelled would make a one-contract vehicle look like it had eight.

**This is a live case on the very fixture the programme has been using.** `RNT-2026-00002` is
one of the two contracts named as the DEMO-009 evidence. It is also a reassignment.

**The existing data model suffices — no competing model is proposed.**
`rental_vehicle_assignments` already records `rental_id`, `vehicle_id`, `sequence_no`,
`state`, `scheduled_*`, `started_at`/`ended_at` and odometer/fuel per assignment. What is
missing is a *read path*. The inherited note in `vehicle-history.ts:12-22` correctly rejects
reading the table directly from the client; it does not reject a server-side view.

**Proposed shape (deliberately minimal):**

```
app.vehicle_rental_history(p_vehicle_id uuid)
  -- union of:
  --   (a) rentals where rentals.vehicle_id = p_vehicle_id         → association 'current'
  --   (b) rentals joined via rental_vehicle_assignments where
  --       vehicle_id = p_vehicle_id and state in ('released', <in-custody states>)
  --       and rentals.vehicle_id <> p_vehicle_id                  → association 'previous'
  -- deduplicated on rental id, exact count, server-paged,
  -- Class B (superseded_before_pickup) EXCLUDED by default.
```

A row sourced from (b) carries a `association = 'previous'` marker so the table can render
a quiet "Moved to {plate}" caption under the contract number. **Nothing is silently merged**:
the renter sees why a contract that now belongs elsewhere appears here.

**The activation caveat is real and bounds the proposal.**
`app.assignment_lifecycle_active` defaults **off** — "a missing activation row means
disabled, per the STG-02 contract"
(`supabase/migrations/20261128140000_*.sql:63-64`). The table was additionally backfilled at
2026-11-17 (`20261117100000_historical_assignment_backfill.sql`). Consequence: for an agency
that has never activated the lifecycle and has no backfilled rows, branch (b) returns
nothing and the view degrades exactly to today's behaviour. That is acceptable — it is
additive and never removes a row — but it means **the feature's completeness varies by
agency, and the UI must not claim completeness it cannot deliver**. The header sentence
"Every contract recorded against this vehicle" (`vehicle-history.ts:160`) would need
softening for agencies where the trail is absent, or the claim restricted to what the
predicate actually covers.

**Why this is not deferred quietly:** a vehicle record that omits a hire the vehicle actually
performed is a record integrity defect, not a presentation nicety. It is recorded here as a
HIGH finding with a verified reproducible case.

### 3.3 Secondary findings on the history surface

| # | Severity | Finding |
| --- | --- | --- |
| RH-1 | MEDIUM | **Date filters bound `starts_at` only.** `Collected from` / `Collected up to` filter on scheduled collection (`vehicle-history.ts:113, 125-126`). A long hire that *started* before the window but *ran through* it is excluded. For a question like "what was this car doing in December" that is the wrong answer. The field labels are honest ("Filters on the scheduled collection"), so this is a capability gap, not a lie. An overlap filter (`starts_at < to AND ends_at >= from`) would answer the operational question; it is a `fetchRentals` change and therefore touches the Contracts list too — out of scope for a Fleet-only package. |
| RH-2 | LOW | **No `draft` visibility rule is stated.** `STATUS_OPTIONS` exposes `draft` (`VehicleRentalHistoryFilters.tsx:30`) and the default `all` includes drafts in the list and in the count. The master prompt requires "cancelled or other relevant statuses **subject to approved display rules**". No approved display rule for drafts exists in the documents inspected. This is an **outstanding owner decision** (§10, OD-2), not a defect — but the count a vehicle shows today includes drafts, and that should be a decision rather than an accident. |
| RH-3 | LOW | **`liveLabel` trusts the fleet read model.** "Out now" / "Next booking" badges come from `vehicle.current_rental_id` / `next_rental_id`, which are derived server-side; the row's own status is rendered separately. If the two ever disagree the row shows both. Acceptable — a single source would require re-deriving availability on the client, which `VehicleRentalActivity.tsx:21-33` explicitly refuses to do. **No change proposed.** |
| RH-4 | INFO | **Fixture `RNT-2026-00041` is `completed` with a scheduled period of 2026-12-19 20:34 → 2026-12-23 14:00** — it is marked complete while its scheduled end is in the future. Verified in the data dump. This is a staging data artefact, not a product defect, but a UAT script that expects "completed means in the past" will misread it. |

### 3.4 Verified fixtures (read from the staging data dump, not from the application)

| Plate | Vehicle UUID | Organization | Contracts |
| --- | --- | --- | --- |
| **DEMO-009** (Tenant A, Mazda Mazda3 2023) | `002d7a96-16a9-48bd-a7a7-e8d8d9a2dc20` | `489f43f8-c607-4ed8-940d-e6b351e0d1e4` | `RNT-2026-00002` (completed, 2026-11-24 → 2026-11-29), `RNT-2026-00011` (completed, 2026-12-06 → 2026-12-09) |
| **DEMO-009** (Tenant B, Mazda Mazda3 2023) | `e1ce1ff6-652a-486b-8ecb-e4e460cb242f` | `96992360-d415-4e53-93d4-38218a376421` | **none** |
| **EV-DEMO-006** (VW ID.4 2024) | `1d8523ef-9986-4c1e-8af7-395c2016e5b8` | `489f43f8-c607-4ed8-940d-e6b351e0d1e4` | `RNT-2026-00041` (completed, 2026-12-19 → 2026-12-23) |

**New trap found, not previously recorded.** A third vehicle `EV-DEMO-009` (Chevrolet Bolt
EV, `9d5ef2df-5b43-4d4c-b7b4-9b1ceaf4ebe9`) exists **in the same tenant as the correct
DEMO-009**. A fleet search for `DEMO-009` matches both by substring. Combined with the
known cross-tenant duplicate plate, there are now **three** ways to open the wrong car and
conclude the feature is broken. The UAT checklist in §8 navigates by vehicle UUID for this
reason.

---

## 4. Vehicle Details integrity

### 4.1 Tab inventory

Six tabs, `VehicleTabs.tsx:8-26`: Overview · Rentals · Maintenance · Financials ·
Documents & photos · **Record summary** (URL value remains `history`, so existing
`?tab=history` links keep working — correct, and the reason is recorded in the source).

The rename is **correct and should be preserved**. Everywhere else in PEVVY a card titled
"History" is a change-by-change trail; this panel holds reference counts and two timestamps.
The old label promised the one thing the section is honest about not having
(`VehicleTabs.tsx:14-24`).

### 4.2 Unrecorded facts — largely correct, with one real breach

`VehicleSummaryMetrics.tsx` is exemplary: `NOT_RECORDED = 'Not recorded'`, `isRecorded`
flags, and `=== null` rather than truthiness so that **a recorded 0% battery is a reading,
not an absence** (`VehicleSummaryMetrics.tsx:111`). `VehicleEquipmentCard.tsx` renders only
what is recorded and says "No equipment recorded", never "this vehicle has no equipment".
`recordedEquipmentByGroup` drops empty groups rather than printing crosses.

**VD-1 — HIGH — the odometer cannot say "Not recorded", and a blank CSV cell becomes a
recorded zero.**

- `public.vehicles.odometer` is `integer DEFAULT 0 NOT NULL` with `CHECK (odometer >= 0)`
  (schema dump line 25729, 25780). It is never null.
- `readings.ts:150-153` treats any finite number as a reading. Since the column is never
  null, the `NOT_RECORDED` branch for odometer is **unreachable from a vehicle row**.
- The import RPC writes `coalesce(r.odometer, 0)` (schema dump line ~26133). A CSV whose
  Odometer column is blank — which `csv.ts` documents as meaning "unrecorded" everywhere
  else — silently records **0**.
- Consequence: a freshly imported fleet displays "0 km · Last recorded odometer" on the
  vehicle page. That is an unrecorded fact presented as a recorded zero, which is precisely
  what the assessment brief forbids.

**There is a usable signal and it is already acknowledged in the source.**
`vehicles.odometer_updated_at` "is null on a vehicle whose mileage has not moved since it was
added" (`readings.ts:26-28`). `odometer = 0 AND odometer_updated_at IS NULL` is a strong
indicator of "never entered". It is **not conclusive** — a genuinely new car at 0 km, added
by hand, looks identical — and that ambiguity is the same one the equipment column carries
and documents. The honest presentation is therefore **not** to claim "Not recorded", but to
drop the false precision: show `0 km` with the caption *"No reading has been entered since
this vehicle was added"* instead of a confident last-reading caption. A conclusive fix means
making the column nullable, which is a schema change with a wide blast radius (check-out
RPCs, swap, correction) and is **not proposed by this assessment**.

**VD-2 — MEDIUM — compliance dates and compliance documents are correctly separated, and
that separation must be protected.** `VehicleCompliancePanel` renders the four dates
(`insurance_expires_on`, `inspection_expires_on`, `registration_expires_on`,
`next_service_on`) from the vehicle row. `VehicleDocuments` reads
`public.vehicle_documents` and shows "No supporting documents recorded" when the table is
empty — the string is confirmed present in the served bundle per the feature tracker. **A
date is not a document and a document is not a date**; a vehicle may have an insurance
expiry recorded with no certificate uploaded, and the two panels correctly never imply each
other. Any equipment or CSV change must not collapse them. **No defect. Recorded as a
constraint on future work.**

**VD-3 — MEDIUM — financial summary semantics are delegated, which is correct.** The
Financials tab composes `VehicleCostPanel` (expenses) and `VehicleFinancingPanel`
(financing). Neither is a second pricing or settlement engine; both read server facts, in
line with `DESIGN.md` "Financial or lifecycle visualizations must consume authoritative
server facts." **Not re-audited here** — commercial semantics belong to Agent 5. Flagged so
the owner knows this report did not certify them.

**VD-4 — LOW — `vehicle_usage()` counts are reference counts, not activity.** The Record
summary tab lists Contracts / Expenses / Financing plans / Documents / Photos
(`VehicleDetailPage.tsx:527-531`) and drives `can_delete`. The panel says in its own words
that it is not a trail. Correct and honest.

**VD-5 — INFO — GPS panel sits on the Overview tab** (`VehicleDetailPage.tsx:362`). It is an
authenticated staff surface. Its existence is the reason §5.6 treats tracking as a
first-class privacy concern in the public projection: the product already has telemetry, and
an equipment catalogue that names `gps_tracking` creates a second, unguarded path to the
fact that a car is tracked.

---

## 5. Equipment expansion — 17 → exactly 75

### 5.1 Current state (verified)

- `src/features/vehicles/equipment.ts` carries **17** features in **3** groups
  (`comfort` 6, `connectivity` 5, `assistance` 6) — `equipment.ts:75-117`.
- `public.vehicle_equipment` is a Postgres **enum** with exactly those 17 labels, declared
  in catalogue order (schema dump lines 1033-1051).
- `public.vehicles.vehicle_equipment` is `vehicle_equipment[] DEFAULT '{}' NOT NULL`
  (line 25761), indexed `GIN` as `vehicles_equipment_idx` (line 30436).
- The enum additionally appears in the `RETURNS TABLE` signature of
  `app.public_booking_vehicles` and `public.public_booking_vehicles` (lines 9321, 19104) and
  in the `jsonb_to_recordset` column list of the vehicles import RPC (line 26148).
- The catalogue is already **the single authoritative source**: the staff form
  (`VehicleForm.tsx:380`), the vehicle card (`VehicleEquipmentCard.tsx`), the fleet filter
  (`FleetToolbar.tsx:287`), the CSV importer (`csv.ts:344`), the CSV exporter
  (`export.ts:263`) and the public booking card (`booking/api.ts:50-53`) all read it. **No
  second catalogue needs to be created; the existing one needs to grow.**

### 5.2 ★ Enum verdict — adding 58 values is cheap; removing or reordering them is not

**Cost of adding 58 values: near zero, and this is the important half of the answer.**
`ALTER TYPE ... ADD VALUE` writes one `pg_enum` row. It does **not** rewrite the
`vehicles` table, does **not** rebuild `vehicles_equipment_idx`, and does **not** invalidate
the two function signatures that name the type — a signature references the type, not its
members. 58 additions are 58 catalogue inserts. There is no data-volume dependency, so the
migration's cost on a 30-vehicle staging project and a large production project is the same.

**The one real constraint, and the repository has already met it once.** The repository
records its own precedent at `supabase/migrations/20260814120000_customer_identity.sql:37-39`:

> *"A new enum rather than extending `identity_document_type`: `ALTER TYPE ... ADD VALUE`
> cannot be used in the same transaction that adds it, and migrations run in one."*

That note is accurate and it is the governing constraint. The precise rule on modern
Postgres is: the `ADD VALUE` statement may run inside a transaction block, but the **new
value cannot be referenced** before that transaction commits. Therefore:

- A migration that **only adds values** is safe. ✅
- A migration that adds values **and then uses one** — a seed, a changed `DEFAULT`, a `CHECK`,
  a function body containing the literal, a backfill — **fails**. ❌

**Verified: no migration in the repository currently uses `ALTER TYPE` at all** (216
migrations searched). The 58-value addition would be the first. It must therefore be
accompanied by an explicit test that the PGlite harness replays it successfully, because
there is no prior art to inherit confidence from (see §9).

**Reordering: not possible for the existing 17, and not needed.**
`ALTER TYPE ... ADD VALUE ... BEFORE/AFTER` can position a *new* value in enum sort order,
but no supported DDL changes the relative order of values that already exist. The 17 are
permanently first in `enumsortorder`.

**This does not matter here, and that is a finding rather than a concession.** Presentation
order is owned entirely by the TypeScript catalogue — `EQUIPMENT_FEATURES` is
`EQUIPMENT_GROUPS.flatMap(...)` (`equipment.ts:119`), `normaliseEquipment` sorts a selection
into catalogue order (`equipment.ts:218-221`), and `recordedEquipment` filters in catalogue
order (`equipment.ts:162`). Nothing in the application sorts by the enum. The GIN index is
order-indifferent. **Recommendation: append all 58 values plainly, with no `BEFORE`/`AFTER`
positioning, and let the TypeScript catalogue own classification and order.** This also
makes a later reclassification a code change with no migration at all.

**Removal: effectively impossible.** Postgres has no `DROP VALUE`. Removing one means
creating a replacement type, rewriting every `vehicle_equipment[]` column, rebuilding the
GIN index and redefining both `public_booking_vehicles` functions — on live tenant data.
`equipment.ts:46-48` already states this ("Removing one is not: the identifier is in
agencies' data"). **Consequence for the package: the 75 identifiers are a one-way door, and
BLOCKER-1 is therefore a hard gate, not a formality.**

**Alternative considered and rejected: migrating to `text` + a catalogue table.** It would
make additions and removals trivial. It is rejected because it would require rewriting the
column and the index on live data, loses the database-level guarantee that an identifier is
valid, changes two function signatures, and buys flexibility the product has no evidence of
needing — 75 is presented as a target state, not a moving one. **Keep the enum.**

### 5.3 Backward compatibility — the existing 17 identifiers

**Hard requirement: all 17 existing canonical identifiers are preserved byte-for-byte.** They
are in agencies' `vehicles.vehicle_equipment` arrays, in exported CSVs in customers'
downloads folders, and in the enum. The 75-feature catalogue must contain all 17 as a
subset. This must be an automated assertion, not an intention (§9, T-3).

**Reclassification is safe; renaming is not.** Moving `cruise_control` from "Driving
assistance" into a new "Driving and seasonal" group changes only which `<legend>` it appears
under. The stored value is untouched, so **existing selections survive a classification
change with no migration and no data movement** — this is a direct consequence of the
identifier being the stored form and the group being presentation only
(`equipment.ts:30-36`). Changing a *label* is also safe for storage, but see §6.5: labels are
CSV import aliases, so a label change silently breaks a documented import path.

**Unknown identifiers already degrade safely in both directions.** A build older than the
database drops values it has no label for rather than printing `lane_keep_assist_v2` raw
(`equipment.ts:131-142`); a build newer than the database simply offers boxes that no vehicle
has ticked. This means **the frontend and the migration can be deployed in either order**,
which materially de-risks the release.

### 5.4 Group model — the type must change

`EquipmentGroupKey` is a closed union of three literals (`equipment.ts:55`). Eight groups
require five more members. This is a one-line type change; every consumer iterates
`EQUIPMENT_GROUPS` generically and needs no edit.

Proposed mapping of the existing 17 into the eight groups (inference — the itemized list
will confirm or correct it):

| New group | Existing identifiers that land here | Remaining capacity |
| --- | --- | --- |
| Comfort (14) | `air_conditioning`, `climate_control`, `heated_seats`, `keyless_entry`, `push_button_start`, `sunroof` | 8 |
| Connectivity (10) | `bluetooth`, `apple_carplay`, `android_auto`, `usb_charging`, `built_in_navigation` | 5 |
| Driving assistance (11) | `adaptive_cruise_control`, `blind_spot_monitoring`, `lane_departure_warning`, `parking_sensors`, `reversing_camera` | 6 |
| Safety and security (9) | — | 9 |
| Exterior and practicality (9) | — | 9 |
| Driving and seasonal (7) | `cruise_control` | 6 |
| EV and plug-in hybrid (7) | — | 7 |
| Pickup and commercial (8) | — | 8 |
| **Totals** | **17 preserved** | **58 new** |

`cruise_control` is placed in "Driving and seasonal" rather than "Driving assistance" on the
reading that the latter is reserved for active-intervention systems. **This is an inference
and may be wrong**; it is called out because it is the only one of the 17 whose group is not
obvious, and because the CSV alias `cruise` points at it (§6.5).

### 5.5 Conditional group visibility

Two of the eight groups are category-specific: **EV and plug-in hybrid** (7) and **Pickup and
commercial** (8). Fifteen of 75 features are irrelevant to a petrol hatchback.

**Proposed rule — visibility is a default, never a restriction.**

- A group whose features are typical of the vehicle's `fuel_type` / `body_type` opens
  expanded. "EV and plug-in hybrid" opens for `fuel_type` in (`electric`, `plug_in_hybrid`);
  "Pickup and commercial" opens for `body_type` in (`pickup`, `van`).
- **Every group remains present and expandable regardless.** The brief requires "access to
  features outside their typical classification" and the product rule is explicit: *nothing
  is inferred from make or model* (`equipment.ts:38-44`). A hidden group is an inference.
  A collapsed group is a default.
- **A group containing a ticked feature always opens, whatever the category.** A van
  reclassified as an estate must not hide the tow bar somebody recorded on it.
- **Collapsing never clears.** Collapse is visual state only; no `setValue`, no array
  mutation. This is the single highest-risk line in the whole package — a collapse handler
  that unregisters checkboxes would silently delete equipment on save, which the brief
  forbids ("Do not silently add, remove or overwrite selections"). Covered by test T-6 (§9).

### 5.6 ★ Public booking projection — GPS tracking and dash camera (CRITICAL)

**This is the most important finding of the equipment package.**

`app.public_booking_vehicles` selects `v.vehicle_equipment` **wholesale** — the entire array,
unfiltered (schema dump line 9390, with the surrounding comment "The specifications a renter
chooses on"). The Edge Function returns the RPC rows **verbatim**:
`supabase/functions/public-booking/index.ts:140-147` casts to `VehicleRow[]` and returns
them; there is no mapping step and no mention of `equipment` anywhere in the function.

Today this is harmless: all 17 values are benign specifications. **The moment `gps_tracking`
or `dash_camera` enters the enum, every opted-in vehicle that has it ticked publishes that
fact to anonymous visitors**, in the HTTP response body of a public endpoint, before any
React code runs.

**Therefore the public projection filter MUST live in SQL, inside
`app.public_booking_vehicles`.** It cannot live in `booking/VehicleCard.tsx` or in
`recordedEquipment()`: the raw array would still be in the response payload, readable with
`curl`. A frontend-only filter would be a cosmetic fix to a data-exposure defect.

**Proposed mechanism — an explicit internal list, not an exclusion afterthought.**
Add a `publicVisible: boolean` to `EquipmentFeature` in the TypeScript catalogue for the UI,
**and** mirror the internal set as an array literal inside the SQL function:

```
-- in app.public_booking_vehicles, replacing `v.vehicle_equipment`:
array(
  select e from unnest(v.vehicle_equipment) as e
  where e <> all (array['gps_tracking','dash_camera', …]::public.vehicle_equipment[])
)
```

The duplication between the SQL list and the TypeScript flag is deliberate and must be
**reconciled by an automated test** (§9, T-7) rather than by discipline. A single source
would mean the Edge Function reading the catalogue at runtime, which it has no mechanism to
do.

**The internal default is `gps_tracking` and `dash_camera` at minimum.** The owner should
review the full 75 for anything else that describes surveillance, recording or the agency's
own operations rather than the car a renter is choosing (candidates to examine when the list
arrives: immobiliser, alarm type, telematics of any kind, fleet-card hardware).

**Hard boundary, restated:** no tracking identifier, device id, location, coordinate or
telemetry value may enter the public projection in any form. This package adds a *feature
flag*, never a *device*. The GPS feature already has its own authenticated panel
(`VehicleGpsPanel`, `VehicleDetailPage.tsx:362`); nothing about it belongs on a public page.

**Secondary: the public card shows only the first four features.**
`EQUIPMENT_SHOWN = 4` with a "+n more" count (`booking/VehicleCard.tsx:62, 104-105`). At 75
features a well-equipped car shows 4 and "+38 more", and the four shown are whichever come
first in catalogue order — not the four a renter cares about. **Recommendation:** order the
public card's chips by a booking-relevance ranking, or raise the limit modestly (6–8) with a
disclosure. Either is a presentation change within the existing component. **Severity:
MEDIUM — a usability regression caused by the expansion, in a revenue surface.**

### 5.7 Fleet filtering at 75

`FleetToolbar.tsx:287` renders `EQUIPMENT_GROUPS.flatMap(g => g.features)` — a **flat,
ungrouped** list of chips in one `<fieldset>`. The source comment already concedes the
pressure: *"Seventeen toggles is more than a toolbar can carry"* (`FleetToolbar.tsx:276`).

**At 75 flat chips this is not a filter, it is a wall.** The expansion must group the filter
the same way the form is grouped, and should add the same search the form needs (§5.9).

Semantics are unchanged and correct: a ticked set means **ALL** of them, implemented as
PostgREST `.contains('vehicle_equipment', [...])` (`vehicles/api.ts:169-171`), which uses
`vehicles_equipment_idx`. **At 75 values the AND semantics become easier to misuse** — a user
ticking six features will usually get an empty fleet. The empty state must say *"No vehicle
has all N of these"* with a one-click "require any instead" or "remove the last filter",
rather than a bare "No vehicles found". **Severity: MEDIUM.**

### 5.8 Identifier derivation rules (to be applied when the itemized list arrives)

Supplied so the list can be converted mechanically rather than by judgement:

1. `snake_case`, ASCII lower-case, no digits unless the feature name contains one
   (`360_camera` is invalid as an identifier start — use `camera_360`).
2. Describe the **fitted thing**, never a brand (`apple_carplay` and `android_auto` are the
   permitted exceptions, already in the enum, because they are the features' real names).
3. **Never collide with an existing identifier or an existing CSV alias** — run the check in
   §6.5 before committing.
4. **Never describe a chargeable item.** The catalogue is not a price list
   (`equipment.ts:17-29`). Built-in navigation is equipment; a portable satnav is an
   optional product. Any proposed feature that could be handed over at a counter, returned
   or declined belongs in the optional-products module, not here.
5. Identifier ≠ label. The label may be reworded later at the cost of a CSV alias
   (§6.5); the identifier may never be reworded at all.

### 5.9 UI proposals (Depot-conformant; no new design system, no separate page)

**Preserved unchanged:** the compact checkbox tile — `border-line-strong bg-surface …
rounded-md border px-3 py-2`, a `size-3.5` `accent-brand-700` checkbox, a `size-4` lucide
glyph marked `aria-hidden`, label text at `text-[0.8125rem]`, grid
`sm:grid-cols-2 lg:grid-cols-3` (`VehicleForm.tsx:385-402`). One `<fieldset>` + `<legend>`
per group, which is what makes a screen reader announce "Comfort and convenience, Heated
seats, checkbox" rather than seventy-five unrelated boxes.

**Added — four changes, all inside the existing Equipment & features card:**

1. **Collapsible groups.** A `<details>`/`<summary>` or a `<button aria-expanded>` per group,
   with the group title and a **selected count** on the right (`3 of 14`). Default-open per
   §5.5. The `<legend>` stays inside the fieldset for the accessible name.
2. **A search box above the groups.** `Input type="search"` with the existing `Search` glyph
   and `ps-9` padding, matching `VehicleRentalHistoryFilters.tsx` exactly. Filters tiles by
   label and identifier across all groups; a group with no match collapses; **a ticked tile
   is never hidden by search**, because a hidden ticked box is an invisible commitment.
3. **A total selected count and a "Clear all" in the card header description**, replacing
   "Tick what it has; leave the rest" with e.g. "9 selected · Tick what it has; leave the
   rest."
4. **No change to the vehicle page card.** `VehicleEquipmentCard` already drops empty groups
   and renders only what is recorded. At 75 features a fully-equipped car produces a long
   chip list; that is honest and does not need truncation on an internal page.

**Explicitly not proposed:** a separate equipment management page; a modal picker; a new
component library; a multi-select combobox; any dark-mode token (`DESIGN.md`: light is the
only supported theme).

---

## 6. Fleet CSV

### 6.1 Provenance round-trip — deployed, and the feature tracker is stale about it

**Verified directly against the staging commit.**
`git show 6f9299d:src/lib/import/csv.ts` contains
`export const PEVVY_EXPORT_MARKER = 'Pevvy export format 1'` at line 52 and the
`findHeaderRow` guard at line 62. The exporter writes `[PEVVY_EXPORT_MARKER]` as the first
provenance line, alone in cell 0 (`src/lib/export/csv-export.ts:97`).

**`Roadmap/RoadMapFiles/FEATURE_TRACKER.md:98` is stale**: it records "CSV provenance
round-trip | Implemented on a separate branch; **NOT DEPLOYED**". That entry was written
before the branch merged into staging. It is wrong as of `6f9299d`. **Recommendation:
correct the tracker entry** (documentation only; not done by this assessment, which may
write one file).

**Design verified as sound:**
- The marker is an exact full sentence, never `v1`, specifically so it cannot collide with a
  record identifier when an export is grepped (`csv.ts:46-51`).
- `findHeaderRow` returns 0 — "parse exactly as before" — for any file that is not ours, and
  **also** for one of ours whose banner has lost its blank separator. Recognising our own
  shape is not a licence to tolerate a shape we do not recognise (`csv.ts:30-40`). Correct
  and conservative.
- The marker is skipped by the **shared** `parseCsv`, so all three importers benefit:
  vehicles, **customers and expenses**. Customer and expense export→import compatibility is
  therefore fixed by the same change. ✅

**Inherited and confirmed by inspection: exports produced before the change carry no marker
and still need hand-editing.** No migration path exists for files already in customers'
downloads folders, and none is proposed — the parser's fallback handles them exactly as it
always did, with a manual banner deletion.

### 6.2 Blank-versus-zero semantics — correct, and load-bearing

`export.ts:247-252` writes blank for `base_charge_minor === 0`, `distance_rate_minor === 0`
and `included_distance === 0`, because the importer reads a non-blank starting charge as a
withdrawn pricing model and a non-blank `0.00` distance rate as an invalid rate. Before this,
"a fleet export has never been re-importable" (source comment). ✅

`luggage_capacity === 0` is **deliberately not blanked** — zero bags is a fact about the car,
blank is the absence of one (`export.ts:255-259`). ✅ This is exactly the distinction VD-1
shows the odometer failing to make, and it is worth noting that the CSV layer gets it right
where the column default gets it wrong.

### 6.3 Column inventory and ordering

41 columns (`export.ts:118-175`). The append-only rule is stated twice in the source and is
correct: a spreadsheet built on last month's export reads by position. The last five
(`Doors`, `Body type`, `Drivetrain`, `Luggage capacity`, `Equipment`) are named **exactly** as
the importer's primary aliases, because `guessColumnMapping` matches header text and a
rename would silently break the round trip while leaving both files looking correct. ✅

The `Inspection expires` alias is present (`csv.ts:187-200`) with its recorded reason: its
absence had been a silent data loss, because insurance and registration carried their
exported spellings and this one did not, so re-importing a fleet export dropped every
inspection date without a word. ✅

### 6.4 Equipment in CSV — what 75 identifiers do to the contract

- **Export:** `row.vehicle_equipment.join(';')` (`export.ts:263`) — canonical identifiers,
  semicolon-delimited, never labels. Scales to 75 with no change. A fully-equipped vehicle
  would produce a single cell of roughly 1.2 kB; Excel's 32,767-character cell limit is not
  approached. ✅
- **Import:** `readEquipmentCell` (`csv.ts:400-429`) splits on `;`, normalises
  (trim, collapse whitespace, lower-case), looks up, and reports **every** bad token rather
  than the first.
  - **Unknown identifier → refused**, with the exact token quoted. Correct: the alternative
    is dropping a feature the agency believes it recorded.
  - **Duplicate → an issue, not a silent collapse.** `bluetooth;bluetooth` means somebody's
    export or merge went wrong, and accepting it hides that. Correct.
  - Empty tokens from `a;;b` or a trailing `;` are ignored. Correct.
  - **All three behaviours scale to 75 unchanged.** ✅
- **Delimiter choice is semicolon** so cells need no quoting and survive Excel, Numbers and
  Sheets (`csv.ts:275-287`). Quoted cells still parse (RFC 4180). ✅

### 6.5 ★ Alias collisions — the real CSV risk of the expansion (HIGH)

`EQUIPMENT_LOOKUP` (`csv.ts:344-389`) registers, for every feature: the identifier, the
normalised **label**, plus a hand-written synonym map. It is built with `Map.set()`, which
**silently overwrites on collision**. There is no duplicate detection.

Several existing aliases are only correct *because* the catalogue is small. At 75 they become
actively wrong:

| Existing alias | Currently maps to | Breaks if the 75 list contains |
| --- | --- | --- |
| `gps` (`csv.ts:369`) | `built_in_navigation` | **`gps_tracking`** — and §5.6 says tracking is in scope. A spreadsheet cell reading `gps` would import as *built-in navigation*, not tracking. Ambiguous either way; the alias should be **removed**, not remapped. |
| `navigation` (`csv.ts:368`) | `built_in_navigation` | any second navigation-ish feature |
| `lane assist`, `lane keeping` (`csv.ts:379-380`) | `lane_departure_warning` | **`lane_keep_assist`** — a plausible member of an 11-strong assistance group. These two aliases name the *keep-assist* system and currently point at *departure warning*. They become straightforwardly incorrect. |
| `acc` (`csv.ts:375`) | `adaptive_cruise_control` | any other `acc`-initialled feature |
| `reverse camera`, `rear camera`, `backup camera` | `reversing_camera` | **`camera_360`** / surround-view — "rear camera" stays correct, but a 360 feature needs its own aliases and must not inherit these |
| `cruise` | `cruise_control` | nothing yet — but note §5.4 moves `cruise_control` to another group; the alias is unaffected because it keys on identifier |

**Required mitigations, all testable:**

1. **Make `EQUIPMENT_LOOKUP` construction fail loudly on collision.** Replace the silent
   `lookup.set(...)` with a guarded insert that throws at module load if a key is already
   present. At 17 this was unnecessary; at 75 it is the only thing standing between a
   relabelled feature and a silently misrouted import. (Test T-5.)
2. **Audit every one of the ~30 existing synonyms against the 75-item list** before
   committing. Remove any that becomes ambiguous — removing an alias degrades to "not a
   piece of equipment we recognise", which is a loud, correctable error. Remapping one
   silently changes what past spreadsheets mean.
3. **Labels are an import contract.** Because `normaliseCell(feature.label)` is a lookup key,
   **renaming a label silently breaks a documented import path**. Record this where a future
   author will see it — a comment on `EquipmentFeature.label` in `equipment.ts`.

### 6.6 Other CSV findings

| # | Severity | Finding |
| --- | --- | --- |
| CSV-1 | MEDIUM | **A vehicle in maintenance or off-road is still refused on re-import.** Inherited and confirmed by design: operational status is not an editable field, and `app.guard_vehicle_status` refuses any other write (project CLAUDE.md). The Fleet export publishes both `Status` and `Operational status` columns (`export.ts:132-133`), so a round trip of a restricted vehicle fails. **The export should not publish a column the importer must refuse, or the import dialog must say so by name.** Currently the user discovers it as a validation error on a column they did not touch. |
| CSV-2 | LOW | **Duplicate plates.** Not re-verified in this assessment. The staging data proves duplicate plates exist **across** tenants (two × `DEMO-009`, §3.4), which is correct and must stay legal. Within-tenant duplicate handling on import was not exercised. Marked **not verified**. |
| CSV-3 | INFO | **Six exports share the provenance builder** (`customers`, `expenses`, `invoices`, `payments`, `rentals`, `vehicles`), three have importers (`customers`, `expenses`, `vehicles`). The marker is written by all six and skipped by the shared parser, so the three importable ones round-trip. The three without importers carry a harmless marker line. ✅ |
| CSV-4 | INFO | **BOM is written** (`csv-export.ts`), so Excel on Windows does not guess the code page, and `parseCsv` strips `\uFEFF`. ✅ |

### 6.7 EV-SPEC import — outstanding, with a verified collision-free sample plan

**Verified: zero `EV-SPEC` plates exist in the staging data dump** (`grep -c "EV-SPEC"` → 0).
The sample is collision-free as of this dump.

**The test was NOT run, and could not be:** it requires an authenticated staging session,
which no agent has; and importing records into staging is explicitly forbidden to this
assessment.

**Prepared sample plan (for an authorized, authenticated operator — not executed here):**

- **Plates:** `EV-SPEC-001` … `EV-SPEC-006`. Re-run `select count(*) from vehicles where
  registration_plate like 'EV-SPEC-%'` immediately before importing; the dump is a point in
  time, not a lock.
- **Tenant:** the Tenant A organization `489f43f8-c607-4ed8-940d-e6b351e0d1e4`, which is
  where the other fixtures live.
- **Coverage the six rows must exercise:**
  1. Full specifications — all of `Doors`, `Body type`, `Drivetrain`, `Luggage capacity`,
     `Equipment` populated; equipment given as **canonical identifiers**.
  2. The same, with equipment given as **labels** (`Air conditioning;Bluetooth`), to prove
     the label path.
  3. **All five specification columns blank** — must import as unrecorded (null), not as
     zero, and `Luggage capacity` blank must **not** become 0.
  4. `Luggage capacity` **explicitly 0** — must store 0, not null (the distinction in §6.2).
  5. A deliberately **unknown equipment identifier** and a **duplicate** in one cell — must
     refuse the row and quote both tokens.
  6. **Electric fuel type** with EV-relevant equipment, to exercise §5.5 conditional group
     visibility on the resulting vehicle page.
- **Then the round trip:** export the fleet, confirm line 1 cell 0 is exactly
  `Pevvy export format 1`, re-import the unedited file, and confirm every specification and
  every equipment identifier comes home unchanged.
- **Vehicle limit:** confirm the plan has room for six more vehicles before starting; the
  import RPC refuses the whole batch otherwise (`"Nothing was imported."`).
- **Cleanup:** these six are disposable fixtures. Agree their disposition with the owner
  **before** importing — the product has no bulk delete and `vehicle_usage().can_delete`
  blocks a hard delete once any contract, expense or financing row references a vehicle.

---

## 7. Verification status — native vs browser vs live database

| Evidence class | What it covers here | Status |
| --- | --- | --- |
| **Native automated** | `npm run verify` chain at `2c4def5`: 303 test files, 6,219 tests, 11/11 gates, CI-confirmed per the checkpoint. Equipment 20 cases, CSV round-trip 37 cases, rental history 21 frontend + 29 database cases. | **Inherited as verified**; not re-run by this assessment |
| **Static source** | Every behavioural statement in §3–§6 about the application | **Verified by me** at `2c4def5`, with `c64f674` confirmed an ancestor of `6f9299d` |
| **Live database (read-only dumps)** | Enum membership; column types and defaults; `vehicle_usage()` body; `public_booking_vehicles` projection; assignment trail; fixtures | **Verified by me** from the schema and data dumps |
| **Browser (authenticated)** | Does the Rentals tab render; do contract links navigate; does the filter work for a signed-in user | **NOT DONE.** No staging sign-in. Per `DESIGN.md`: "source inspection alone is not visual certification." |
| **Live write path** | EV-SPEC import; CSV re-import | **NOT RUN.** Forbidden to this assessment and blocked on authentication |
| **Owner acceptance** | Fleet UAT | **NOT OBTAINED.** Deployment and a green CI run are not acceptance |

---

## 8. Owner UAT checklist

**Preconditions.** Signed in to **staging** as a member of organization
`489f43f8-c607-4ed8-940d-e6b351e0d1e4` with `rentals.view`. **Navigate by vehicle UUID, not
by searching the plate** — there are three ways to open the wrong car (§3.4).

### A. Rental history — the Tenant A Mazda (`002d7a96-16a9-48bd-a7a7-e8d8d9a2dc20`)

| # | Step | Expected |
| --- | --- | --- |
| A1 | Open the vehicle, go to **Rentals** | Tab strip shows a count beside "Rentals"; no vertical scrollbar in the strip |
| A2 | Read the "Current and upcoming" card | Either real bookings, or **"Not out and nothing reserved"** — never "No contracts booked" alongside a non-zero count |
| A3 | Read the "Rental history" header | "Every contract recorded against this vehicle, **N** in all." N equals the tab badge |
| A4 | Confirm the two fixtures are listed | **`RNT-2026-00002`** and **`RNT-2026-00011`**, both **Completed** |
| A5 | Check ordering | `RNT-2026-00011` (2026-12-06) above `RNT-2026-00002` (2026-11-24) |
| A6 | Click **`RNT-2026-00011`** | Opens that contract's detail page, not a list, not a 404 |
| A7 | Back; set status filter to **Cancelled** | Empty state reads "No contracts match these filters" with a **"Show the whole history"** button — *not* "No contracts yet" |
| A8 | Click "Show the whole history" | Both contracts return; the Filters badge clears |
| A9 | Search `RNT-2026-00002` | One row. Search a renter surname: that renter's rows only |
| A10 | Set **Collected from** `2026-12-01` | `RNT-2026-00011` only. Set **Collected up to** `2026-12-06` — `RNT-2026-00011` must still appear (midnight-boundary check) |
| A11 | Keyboard only | Tab once into the strip, arrow to Rentals, Tab to the contract link, Enter — focus ring visible at every step |
| A12 | Narrow to phone width / 200 % zoom | The table becomes the card list; no horizontal scrollbar inside the tab |

### B. Tenant isolation

| # | Step | Expected |
| --- | --- | --- |
| B1 | As Tenant A, open `e1ce1ff6-652a-486b-8ecb-e4e460cb242f` (Tenant B's DEMO-009) | **Not found / no access.** If it opens, STOP — that is a tenancy breach, not a history defect |
| B2 | Open `EV-DEMO-009` (`9d5ef2df-…`, Chevrolet Bolt, same tenant) | A *different car*. Confirms you were not reading it in step A by mistake |
| B3 | Open `1d8523ef-…` (EV-DEMO-006, VW ID.4) | Exactly one contract: **`RNT-2026-00041`**, Completed |

### C. ★ Reassignment — the gap this report raises (expected to FAIL today)

| # | Step | Expected today | Required after remediation |
| --- | --- | --- | --- |
| C1 | Open the vehicle plated **DEMO-003** in Tenant A, Rentals tab | **`RNT-2026-00002` is absent** | Present, marked as a previous assignment, with a "Moved to DEMO-009" caption |
| C2 | Open **DEMO-009**, find `RNT-2026-00002` | Present | Present, unchanged |
| C3 | Open **DEMO-013**, Rentals tab | `RNT-2026-00004` present | Present |
| C4 | Open **DEMO-017** (superseded twice before pickup on `RNT-2026-00004`) | Absent | **Still absent** — planning churn is not rental history (§3.2 Class B) |

**C1 is the acceptance test for the §3.2 finding. Confirm it fails before deciding whether to
fund the fix.**

### D. Vehicle Details integrity

| # | Step | Expected |
| --- | --- | --- |
| D1 | Overview → summary metrics on a vehicle with no readings | "**Not recorded**", never "0" or "—" |
| D2 | Overview → odometer on a CSV-imported vehicle with a blank Odometer cell | **Known defect VD-1**: shows `0 km` as a recorded reading. Record the observation |
| D3 | Overview → Equipment & features, nothing ticked | "**No equipment recorded.** Add what this vehicle has from Edit." Never "this vehicle has no equipment"; never a row of crosses |
| D4 | Compliance panel vs Documents tab | A recorded expiry **date** with no uploaded file must show the date and, in Documents, "**No supporting documents recorded**". The two must not imply each other |
| D5 | Last tab | Reads "**Record summary**", not "History". `?tab=history` in the URL still works |
| D6 | Financials | Expenses and financing render from server figures; no second pricing engine (not certified by this report — §4.2 VD-3) |

### E. CSV round trip

| # | Step | Expected |
| --- | --- | --- |
| E1 | Export the fleet; open the file in a text editor | Line 1 is exactly `Pevvy export format 1`, alone in the first cell |
| E2 | Re-import the file **unedited** | Accepted. **No "starting charge" or "distance rate" errors** on daily-priced vehicles |
| E3 | Check a round-tripped vehicle | `Doors`, `Body type`, `Drivetrain`, `Luggage capacity`, `Equipment` and the **inspection expiry** all unchanged |
| E4 | Export, change one Equipment cell to `bluetooth;bluetooth`, re-import | Refused, naming the duplicate |
| E5 | Change one cell to `heated_steering_wheel` | Refused: "…is not a piece of equipment we recognise" |
| E6 | Export customers, re-import | Accepted — the shared parser skips the banner (§6.1) |
| E7 | Export a vehicle currently in maintenance, re-import | **Known: refused** (CSV-1). Record the wording the user actually sees |

---

## 9. Regression and certification plan

**Existing coverage to preserve** (counts verified by inspection): rental history 21 frontend
cases (`src/features/rentals/components/vehicle-rental-history.test.tsx`) + 29 database cases
(`supabase/tests/vehicle-rental-history.test.ts`); equipment 20 cases
(`src/features/vehicles/equipment.test.ts`); CSV round trip 37 cases
(`src/features/vehicles/fleet-csv-round-trip.node.test.ts`); plus
`fleet-csv-specifications`, `fleet-csv-verification`, `vehicle-equipment-card`,
`vehicles-import-specifications`, `fleet-vehicle-specifications`.

**New tests required, by package:**

| ID | Package | Assertion |
| --- | --- | --- |
| T-1 | Reassignment | A contract whose assignment on vehicle X is `released` and whose `rentals.vehicle_id` has since moved appears in X's history, marked as a previous assignment |
| T-2 | Reassignment | A `superseded_before_pickup` assignment does **not** appear (Class B exclusion) |
| T-3 | Equipment | **All 17 current identifiers are present in the 75-value catalogue**, asserted against a frozen literal list, not against the catalogue itself |
| T-4 | Equipment | `EQUIPMENT_FEATURES.length === 75`; each of the 8 groups has its exact count; every identifier is unique; every identifier exists in the database enum |
| T-5 | Equipment/CSV | `EQUIPMENT_LOOKUP` construction **throws** on a duplicate key (§6.5 mitigation 1); no label normalises to another feature's identifier or alias |
| T-6 | Equipment UI | Collapsing a group does **not** change the form's equipment value; expanding and saving round-trips the selection unchanged |
| T-7 | Public booking | `app.public_booking_vehicles` **omits** every internal-by-default identifier, asserted on the **SQL result**, not on rendered React. Must fail if someone adds a value to the TypeScript internal list without the SQL list, and vice versa |
| T-8 | Migration | The PGlite harness replays the 58-value `ALTER TYPE` migration successfully — **this is the repository's first `ALTER TYPE` migration and has no prior art** (§5.2) |
| T-9 | CSV | A 75-identifier equipment cell exports and re-imports unchanged; an unknown and a duplicate are each refused with the token quoted |
| T-10 | Fleet filter | Grouped filter preserves `contains` AND semantics; the "no vehicle has all N" empty state renders |

**Certification sequence.** `npm run verify` (format, lint, typecheck, unit + PGlite database
tests, build) → migration `--dry-run` → owner approval → `npx supabase db push` → **Edge
Function redeploy of `public-booking`** if §5.6 changes the SQL (a migration alone does not
deploy a function; the function would fail at runtime as "could not reach the server") →
`npm run setup:site` to confirm every local function is deployed and ACTIVE → browser UAT
(§8) → owner acceptance.

**Inventory gates.** Each package changes the migration count and the test inventory. The
Canonical inventory reconciliation gate fails on a stale figure; the checkpoint already
records one near-miss of exactly this kind
(`PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261219.md:144-148`). Recompute, never carry forward.

---

## 10. Recommendations, dependencies and outstanding decisions

### 10.1 Proposed implementation packages

| Package | Scope | Risk | Depends on |
| --- | --- | --- | --- |
| **P1 — Equipment catalogue 17→75** | One additive `ALTER TYPE` migration (58 values, no positioning, nothing using them); `equipment.ts` catalogue + 8-group key; alias audit + collision guard; collapsible groups, search, counts in `VehicleForm`; grouped Fleet filter; T-3…T-6, T-8…T-10 | **Medium** — irreversible identifiers; silent alias remap is the failure mode | **BLOCKER-1** |
| **P2 — Public projection privacy** | `publicVisible` in the catalogue; **SQL filter inside `app.public_booking_vehicles`**; redeploy `public-booking`; T-7; public card chip limit/ordering | **High if deferred past P1** — see sequencing below | P1 (needs the identifiers) |
| **P3 — Reassignment-aware history** | `app.vehicle_rental_history` view/RPC unioning `rentals.vehicle_id` with `released` assignments; `association` marker in the table; activation-aware header wording; T-1, T-2 | **Medium** — a read path over an existing table; no new model | None (independent of P1/P2) |
| **P4 — Odometer honesty (VD-1)** | Caption change only: `odometer = 0 AND odometer_updated_at IS NULL` → "No reading has been entered since this vehicle was added". **No schema change.** | **Low** | None |
| **P5 — CSV status round trip (CSV-1)** | Either stop exporting a column the importer must refuse, or name it explicitly in the import dialog's refusal | **Low** | None |
| **P6 — Documentation correction** | Correct `FEATURE_TRACKER.md:98` — the CSV provenance round-trip **is** deployed at `6f9299d` | **None** | None |

### 10.2 ★ Sequencing constraint — P2 must not lag P1

**P1 and P2 must ship together, or P1 must exclude `gps_tracking` and `dash_camera` from the
58.** The moment those identifiers exist in the enum and a staff member ticks one on a
publicly-bookable vehicle, the fact is in a public HTTP response body (§5.6). There is no
frontend mitigation. **If the programme wants to stage the work, stage it by withholding
those identifiers from the first migration — not by deferring the filter.**

### 10.3 Outstanding owner decisions

| ID | Decision |
| --- | --- |
| **OD-1** | **Supply the itemized 75-feature list** (BLOCKER-1). Nothing in P1 or P2 can start without it |
| **OD-2** | **Approved display rules for `draft` contracts** in vehicle rental history (RH-2). They are currently included in both the list and the count, by default rather than by decision |
| **OD-3** | **Fund P3?** Run UAT step C1 first; it is the acceptance test for whether a vehicle's history may omit a hire it actually performed (§3.2) |
| **OD-4** | **Confirm the internal-by-default set** beyond `gps_tracking` and `dash_camera`, once the 75 are known (§5.6) |
| **OD-5** | **Authorize and schedule the EV-SPEC import** on staging, with an authenticated operator, and agree fixture disposition beforehand (§6.7) |
| **OD-6** | **Public booking card: raise the chip limit or rank by relevance?** 4 of 75 with "+38 more" is a usability regression in a revenue surface (§5.6) |

### 10.4 Dependencies

- **Agent 2 (public booking)** — P2 changes `app.public_booking_vehicles` and redeploys the
  `public-booking` Edge Function. Coordinate; do not let two packages redeploy the same
  function from different branches.
- **Agent 4 (core security)** — P2 is a data-exposure control on the service-role boundary
  and should be reviewed as a security change, not a Fleet cosmetic.
- **Agent 5 (commercial)** — the equipment catalogue must remain strictly non-chargeable
  (§5.8 rule 4). Any feature that could be handed over, returned or declined belongs in
  optional products.
- **Agent 6 (vehicle intelligence)** — must not infer equipment from make or model
  (`equipment.ts:38-44`). A 75-feature catalogue makes that inference more tempting and no
  more correct.
- **Inventory reconciliation** — every package shifts migration and test counts (§9).

### 10.5 Assumptions (stated so they can be refuted)

1. The group allocation in the master prompt (14/10/11/9/9/7/7/8 = 75) is authoritative. Arithmetic verified; membership unverified.
2. `2c4def5`'s frontend equals `6f9299d`'s served bundle. Rests on the checkpoint's byte-identical build hash (line 66), not on my own hashing.
3. The schema and data dumps reflect staging as of 2026-12-19/30. Dump file timestamps are 2026-12-19 19:41 and 22:01.
4. "Exactly 75" is a target state, not a moving target. This underwrites the decision to keep the enum rather than move to a lookup table (§5.2).
5. `released` in `rental_vehicle_assignments` means the vehicle was actually collected and returned. Read from the state vocabulary and its contrast with `superseded_before_pickup`; the lifecycle source was not read line by line.

### 10.6 Verification limitations (restated plainly)

**Tree provenance, per class of claim:**

| Claim class | Tree verified against | Confidence |
| --- | --- | --- |
| Every `src/…` and `supabase/…` file:line citation, and every behavioural statement about the application | `E:\pevvy-followon` @ `2c4def5666582f2edd61794f0aa58e9091ddb796`, clean worktree | **Verified by me**, SHA re-confirmed after the work |
| Enum membership, column types/defaults, `vehicle_usage()`, `public_booking_vehicles`, assignment trail, fixtures | Staging schema + data dumps (scratchpad, §1) | **Verified by me**, read-only |
| Deployment state, CI runs, inventory counts, prior acceptance | `Roadmap/` documents in `E:\pevvy-master-integration` @ `213008b` | **Inherited** — not independently re-measured except where stated (`c64f674` ancestry and the `6f9299d` marker, which I did verify) |
| Anything in `E:\pevvy-master-integration\src\` | **Not used as evidence at all** | That tree lacks the rental history components entirely and predates the CSV marker (see the provenance table at the top). Nothing in this report rests on it |

**Other limitations:**

- **No authenticated browser verification of any Fleet surface.** Static source and build evidence only.
- **No live database query.** Dumps only; `app`-schema rows (including `app.assignment_feature_activation`) are absent from the data dump, so I **cannot** establish whether any staging organization has the assignment lifecycle activated, or whether the 16 assignment rows came from the 2026-11-17 backfill or from live activity.
- **No test execution.** Test counts are from inspection; pass/fail is inherited from the checkpoint's CI record.
- **No EV-SPEC import.** Forbidden and blocked.
- **No production access.** None sought.
- **Duplicate-plate behaviour on import within one tenant: not verified** (CSV-2).
- **Financial summary semantics: not certified** by this report (VD-3).
- **The 75 identifiers do not exist.** Every statement about them in §5 is architecture, not content.

---

## 11. Exact next action

**Obtain the itemized 75-feature catalogue (OD-1).** Until the owner or the orchestrator
supplies the 75 labels grouped as 14/10/11/9/9/7/7/8, packages P1 and P2 cannot begin: the
identifiers go into a Postgres enum, Postgres has no `DROP VALUE`, and a guessed identifier
is permanent in every agency's data (§5.2, §5.3).

**In parallel, three things need no new input and no new authority:**

1. **Run UAT step C1** — open the Tenant A vehicle plated **DEMO-003** and confirm
   `RNT-2026-00002` is absent from its rental history. That single observation decides OD-3,
   and it is the one finding in this report that says a vehicle record currently denies a
   hire the vehicle actually performed.
2. **Answer OD-2** — decide whether `draft` contracts belong in a vehicle's history and count.
3. **Correct `FEATURE_TRACKER.md:98`** (P6) — the CSV provenance round-trip is deployed at
   `6f9299d`, verified by reading the file out of that commit.

---

*Assessment only. No source, migration, test, configuration or CI file was modified. No
migration was authored. No `supabase` command was run. No deployment. No production access.
No record was imported into staging. No state-changing git operation was performed. This
document is the only file written.*
