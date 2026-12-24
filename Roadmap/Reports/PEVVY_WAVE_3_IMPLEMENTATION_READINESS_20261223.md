# PEVVY — Wave 3 Implementation Readiness: Fleet Equipment Catalogue Expansion and Vehicle Duplication

| Field | Value |
| --- | --- |
| **Report title** | PEVVY — Wave 3 Implementation Readiness: Equipment Catalogue Expansion and Vehicle Duplication |
| **Execution date** | 2026-12-23 |
| **Workstream** | Wave 3 — Fleet equipment catalogue expansion · vehicle duplication |
| **Execution authority** | **PLANNING AND SPECIFICATION ONLY.** No source file, migration, test, configuration or CI file was modified. No migration was authored. No `supabase` command was run. No deployment. No production access. No git state change. |
| **Documentation repository** | `E:\pevvy-master-integration` (branch `integration/master-roadmap`) |
| **Application source read** | `E:\pevvy-w2-integration` (Wave 2 integration worktree) |
| **Consumed, not re-derived** | `Roadmap/Reports/PEVVY_PROPOSED_EQUIPMENT_CATALOGUE_75_20261219.md` (owner's 75 labels, 8 groups, binding constraints, OD-1) |
| **Prior assessment reconciled** | `Roadmap/Reports/PEVVY_FLEET_AND_RENTAL_HISTORY_ASSESSMENT_20261219.md` |

> **Neither frozen release candidate is changed by this document.** It authors no code and requests no change to either candidate. **Wave 4, Vehicle Insights, Platform Administration, WP8, Marketing and the Broker authorization boundaries are preserved and untouched** — nothing in this plan reads, writes, widens or narrows any of them. The `app` schema stays private and stays out of `supabase/config.toml`'s exposed list; the two packages below reach `app` functions only through the existing `public` wrappers.

---

## 0. The short version

Three things decide whether Wave 3 can start.

1. **OD-1 is still open and still a hard gate.** The owner's 75 labels exist; the 75 canonical identifiers do not. `ALTER TYPE … ADD VALUE` is irreversible — PostgreSQL has no `DROP VALUE` — so a guessed identifier is permanent in every agency's data. No migration may be written before the identifier list is approved.
2. **A new, previously unrecorded CSV collision was found and it is the worst kind — silent.** `'panoramic roof': 'sunroof'` already exists as an import alias (`src/features/vehicles/csv.ts:360`) and the owner's catalogue adds **Panoramic roof** as a distinct feature. Because the alias map is applied *after* the label pass, the alias wins: a spreadsheet saying `Panoramic roof` would import as `sunroof`, with no error. Two further silent-change risks are named in §4.
3. **The prior assessment's deployment-ordering advice is wrong on the write path and must be reversed.** It states the frontend and the migration "can be deployed in either order". For *display* that is true. For *writes* it is false and verified false: `vehicles_import_batch` casts the incoming array to `public.vehicle_equipment[]` (`supabase/migrations/20261228100000_vehicles_import_batch_specifications.sql:116`), so a frontend offering an identifier the enum does not yet hold fails the **entire import batch**, and fails a single vehicle save with a raw Postgres cast error. **The migration must land before the frontend ships.**

Vehicle duplication, by contrast, needs **no migration at all** for its core — unless the owner requires an audit trail, which does (§6.5, OD-11).

---

## 1. How this was verified, and one tooling limitation stated up front

Every file:line citation below was read directly from `E:\pevvy-w2-integration` during this session. Nothing in §2 is inherited.

**Limitation — content and filename search were unavailable.** The `Grep` and `Glob` tools both failed for the whole session with `ENOENT: no such file or directory, uv_spawn 'rg'`; the ripgrep binary they shell out to is missing from this environment. Every verification below was therefore done by opening a known path. Consequences, stated so they can be closed cheaply by anyone with a working shell:

| What could not be established | Effect |
| --- | --- |
| The migration file that declares the `public.vehicle_equipment` enum | The 17 identifiers are verified from application source and from two migrations that name the type; the DDL file itself was not opened. **VER-1.** |
| A repository-wide count of `ALTER TYPE` usage | Two repository documents **contradict each other** on this. See §2.4 and **OPEN-1**. |
| The current definition of `app.public_booking_vehicles` | Its *signature* and its pass-through are verified from the `public` wrapper and the Edge Function. Its body was not read. **VER-2.** |
| Whether a duplication feature or an audit/activity table already exists | Not found by targeted reads; **not proven absent**. **VER-3.** |

None of the three blockers in §0 depends on a gap above.

---

## 2. Verified current state

### 2.1 The equipment catalogue is 17 identifiers in 3 groups

`src/features/vehicles/equipment.ts` — read whole (222 lines).

- `EquipmentGroupKey` is a **closed union of three literals** — `equipment.ts:55`.
- `EQUIPMENT_GROUPS` declares **17 features in 3 groups** — `equipment.ts:75-116`.
- The file states the contract in its own words: the identifiers "match `public.vehicle_equipment` value for value" (`equipment.ts:28`), and "Removing one is not: the identifier is in agencies' data" (`equipment.ts:50-51`).

The 17 canonical identifiers, in catalogue order:

| # | Group (`key`) | Identifier | Current label |
| --- | --- | --- | --- |
| 1 | `comfort` | `air_conditioning` | Air conditioning |
| 2 | `comfort` | `climate_control` | **Climate control** |
| 3 | `comfort` | `heated_seats` | Heated seats |
| 4 | `comfort` | `keyless_entry` | Keyless entry |
| 5 | `comfort` | `push_button_start` | Push-button start |
| 6 | `comfort` | `sunroof` | Sunroof |
| 7 | `connectivity` | `bluetooth` | Bluetooth |
| 8 | `connectivity` | `apple_carplay` | Apple CarPlay |
| 9 | `connectivity` | `android_auto` | Android Auto |
| 10 | `connectivity` | `usb_charging` | USB charging |
| 11 | `connectivity` | `built_in_navigation` | Built-in navigation |
| 12 | `assistance` | `cruise_control` | Cruise control |
| 13 | `assistance` | `adaptive_cruise_control` | Adaptive cruise control |
| 14 | `assistance` | `reversing_camera` | Reversing camera |
| 15 | `assistance` | `parking_sensors` | Parking sensors |
| 16 | `assistance` | `blind_spot_monitoring` | Blind spot monitoring |
| 17 | `assistance` | `lane_departure_warning` | Lane departure warning |

**17 preserved, 58 to add.** Confirmed.

**★ One of the 17 labels disagrees with the owner's catalogue.** Comparing row by row against `PEVVY_PROPOSED_EQUIPMENT_CATALOGUE_75_20261219.md:31-33`, sixteen of the seventeen labels match the owner's wording **exactly**. The seventeenth does not: `climate_control` is labelled **"Climate control"** here and the owner's Comfort group says **"Automatic climate control"**. That single word is a live import contract (§4.3, OD-8) — it is not cosmetic.

The catalogue is already the single source: the staff form, the vehicle card, the fleet filter, the CSV importer, the CSV exporter and the public booking card all read it. Confirmed by the import sites in `src/features/vehicles/csv.ts:15`, `src/features/vehicles/schemas.ts:6`, `src/features/vehicles/components/VehicleForm.tsx:30` and `src/features/vehicles/export.ts:17`.

### 2.2 How equipment is stored, and how it reaches the public page

**Stored.** `vehicles.vehicle_equipment`, written only through the one form payload:

- `VehicleWritePayload.vehicle_equipment: VehicleEquipment[]` — `src/features/vehicles/api.ts:314`
- set from the schema-normalised value — `api.ts:372`
- normalisation (known values only, catalogue order, no duplicates) — `equipment.ts:218-221`, applied by `schemas.ts:276-279`
- written by `createVehicle` (`api.ts:388-400`), `updateVehicle` (`api.ts:419-432`) and `importVehicles` → `vehicles_import_batch` (`api.ts:406-417`)
- read for the fleet list off the `vehicle_fleet` view; the equipment filter is `.contains('vehicle_equipment', [...])` — AND semantics — `api.ts:169-172`

**Published.** The path, end to end, verified:

1. `supabase/migrations/20261228100000_vehicles_import_batch_specifications.sql` confirms the column's type is `public.vehicle_equipment[]` (lines 100, 116).
2. `app.public_booking_vehicles` returns the array. Its `public` wrapper declares `vehicle_equipment public.vehicle_equipment[]` in its `RETURNS TABLE` and its body is `select * from app.public_booking_vehicles(...)` — `supabase/migrations/20261229100000_public_booking_public_wrappers.sql:97, 103`.
3. The Edge Function calls that wrapper with the service role — `supabase/functions/public-booking/index.ts:141-148`.
4. **The row is mapped into the public HTTP body with no filter at all:** `supabase/functions/_shared/public-booking.ts:609` —

   ```
   equipment: vehicle.vehicle_equipment ?? [],
   ```

   with `VehicleRow.vehicle_equipment: string[] | null` at `_shared/public-booking.ts:138` and `PublicVehicle.equipment: string[]` at `_shared/public-booking.ts:500`.

**★ Correction to the prior assessment.** It states the Edge Function "contains **zero** references to equipment", citing `public-booking/index.ts:140-147`. That is true of the *entrypoint* and false of the *function*: `index.ts` is an explicitly documented Deno shim that "decides nothing" (`index.ts:12-15`), and all shaping happens in `_shared/public-booking.ts`, which references equipment three times. **The substance is unchanged — nothing filters — but the geography is not, and §5 depends on getting the geography right.**

**Consequence, unchanged and confirmed:** the array is in an anonymous, unauthenticated HTTP response body. The moment a `gps_tracking` or `dash_camera` identifier exists and a staff member ticks it on a publicly-bookable vehicle, that fact is readable with `curl`, before any React renders.

### 2.3 CSV import and export

**Export** — `src/features/vehicles/export.ts`:
- 41 headers, `HEADERS` at `export.ts:118-175`; `Equipment` is the last column.
- `row.vehicle_equipment.join(EQUIPMENT_CSV_DELIMITER)` — `export.ts:263`. Canonical identifiers, never labels. **Scales to 75 unchanged.**
- The append-only rule is stated twice in the file (`export.ts:152-156`, `161-169`) and the five specification headers are named exactly as the importer names them.

**Import** — `src/features/vehicles/csv.ts`:
- Delimiter `;` — `csv.ts:287`.
- `normaliseCell` is **trim + collapse whitespace + lower-case** — `csv.ts:290-292`. It does **not** strip hyphens, slashes or parentheses. (So `Push-button start`, `Child seat anchors (ISOFIX/LATCH)`, `Vehicle-to-load (V2L)` and `360-degree camera` all survive as keys, verbatim but awkward.)
- **`EQUIPMENT_LOOKUP` is built with `Map.set()` in three passes and a later pass silently overwrites an earlier one** — `csv.ts:344-384`:

  | Pass | Line | Key written |
  | --- | --- | --- |
  | 1 | `csv.ts:347` | the canonical identifier |
  | 2 | `csv.ts:348` | `normaliseCell(feature.label)` |
  | 3 | `csv.ts:382` | every key in the ~31-entry hand-written `extra` map — **applied last** |

  There is no duplicate detection anywhere. **Confirmed exactly as the owner's constraint note describes, and pass 3 running last is what makes the Panoramic roof case silent.**
- `readEquipmentCell` — `csv.ts:400-430`: splits on `;`, normalises, reports **every** bad token, refuses unknown identifiers by name, treats a duplicate as an issue rather than collapsing it, ignores empty tokens. **All three behaviours scale to 75 unchanged.**
- `IMPORT_VALUE_REFERENCE` renders the **whole** catalogue in the import dialog — `csv.ts:723-748`. At 17 that is a helpful list. At 75 it is a wall and needs the same grouping and search the form needs (§3.5).

**★ A verified correction, and it matters.** Two comments in `src/features/vehicles/api.ts` — at `api.ts:353-359` (`doors`) and `api.ts:364-372` (`vehicle_equipment`) — assert that `vehicles_import_batch`'s `jsonb_to_recordset` column list "does not name" these columns and that "an import still cannot set equipment". **Those comments are stale.** `supabase/migrations/20261228100000_vehicles_import_batch_specifications.sql` names both — `doors smallint` and `vehicle_equipment public.vehicle_equipment[]` at lines 115-116, inserted at lines 97 and 100 — and carries a `do $verify$` block that refuses to apply unless the function body names all five (lines 144-157). `src/features/vehicles/csv.ts:127-139` and `csv.ts:567-572` describe the current behaviour correctly. **CSV import does set equipment today.** The two `api.ts` comments should be corrected in the same package that touches that file (§8, P-DOC), because they would otherwise talk the next implementer out of testing the one path that is about to carry 75 identifiers.

### 2.4 `ALTER TYPE … ADD VALUE` — precedent unresolved, constraint verified

**The transaction constraint is verified in this worktree.** `supabase/migrations/20260814120000_customer_identity.sql:37-39`:

> *"A new enum rather than extending `identity_document_type`: ALTER TYPE ... ADD VALUE cannot be used in the same transaction that adds it, and migrations run in one."*

Operative rule, and it is the governing design constraint for M1:

- A migration that **only adds values** is safe. ✅
- A migration that adds a value **and then references it** — a seed, a `DEFAULT`, a `CHECK`, a function body containing the literal, a backfill, an `array[...]::public.vehicle_equipment[]` — **fails.** ❌

**OPEN-1 — the two repository documents contradict each other on whether `ALTER TYPE` has precedent here, and I could not break the tie.**

| Source | Claim |
| --- | --- |
| `PEVVY_FLEET_AND_RENTAL_HISTORY_ASSESSMENT_20261219.md:399-401` | "**Verified: no migration in the repository currently uses `ALTER TYPE` at all** (216 migrations searched)." |
| `PEVVY_PROPOSED_EQUIPMENT_CATALOGUE_75_20261219.md:76-80` | "**`ALTER TYPE … ADD VALUE` has ample precedent here** — 11 migrations already use it across `notification_kind`, `rental_charge_kind`, `rental_distance_role`, `notification_category` and `billing_event_kind`. *(This corrects Agent 3's report…)*" |

Content search was unavailable this session, so I re-measured neither. **This must be settled by a one-line grep before M1 is scheduled**, because it decides whether test T-8 is a formality or the repository's first proof that its PGlite harness replays an `ALTER TYPE` migration. **It does not change the recommendation**: append plainly, with no `BEFORE`/`AFTER` positioning, either way.

**Ordering is a non-issue and that is a finding, not a concession.** Nothing in the application sorts by enum ordinal: `EQUIPMENT_FEATURES` is `EQUIPMENT_GROUPS.flatMap(...)` (`equipment.ts:119`), `normaliseEquipment` sorts into catalogue order (`equipment.ts:218-221`), `recordedEquipment` filters in catalogue order (`equipment.ts:162-168`). Appending is correct, and a later reclassification is then a TypeScript change with no migration.

### 2.5 The vehicle write surface

`src/features/vehicles/api.ts:299-327` declares `VehicleWritePayload` — **the 26 columns a vehicle form owns**, stated explicitly "so it is assignable to both insert and update without dragging in provenance columns (`created_by`, timestamps) that triggers freeze and clients must not send" (`api.ts:292-298`).

```
make · model · model_year · registration_plate · vin · color · category · fuel_type ·
transmission · seats · doors · body_type · drivetrain · luggage_capacity ·
vehicle_equipment · odometer · daily_rate_minor · pricing_model · base_charge_minor ·
distance_rate_minor · included_distance · public_booking_enabled · currency ·
insurance_expires_on · inspection_expires_on · registration_expires_on · notes
```

What is **structurally absent** and why — all verified:

| Absent column | Verified at |
| --- | --- |
| `status` / operational status | Not in the payload. `VEHICLE_STATUS_OPTIONS` is labelled "for reading only… Nobody edits this field any more" — `schemas.ts:75-86`. Restrictions move only through `vehicle_take_off_road`, `vehicle_return_to_service` and `vehicle_resolve_legacy_maintenance` — `api.ts:442-469`. `app.guard_vehicle_status` refuses anything else (project `CLAUDE.md`). |
| `next_service_on` | Deliberately omitted with its reason — `api.ts:329-340`. |
| `acquisition_*` (6 columns) | Not in `VehicleWritePayload`. Export-only fleet-row fields — `export.ts:213-220`. |
| `odometer_updated_at` | Written only by `updateOdometer` — `api.ts:472-482`. |
| `archived_at` | Written only by `archiveVehicle` / `restoreVehicle` — `api.ts:501-517`. |
| `organization_id` | Supplied by the caller at insert — `api.ts:394`. |

The form mirror is `emptyVehicleForm` — `schemas.ts:461-498` — and `VehicleForm` accepts `defaultValues?: VehicleFormInput` (`src/features/vehicles/components/VehicleForm.tsx:44, 92`). **That one prop is the whole mechanism duplication needs** (§6).

---

## 3. Equipment expansion specification

### 3.1 OD-1 — why the identifiers must be approved before a migration is written

Not procedure. Three verified reasons:

1. **Irreversible.** PostgreSQL has no `DROP VALUE`. Removing one identifier later means a replacement type, a rewrite of every `vehicle_equipment[]` column on live tenant data, a GIN index rebuild, and redefinition of **both** `app.public_booking_vehicles` and `public.public_booking_vehicles` — whose `RETURNS TABLE` names the type (`20261229100000_public_booking_public_wrappers.sql:97`) — plus `vehicles_import_batch`, whose recordset names it (`20261228100000_…:116`).
2. **The identifier is the stored form and the exported form.** It is in agencies' rows and in CSV files already sitting in customers' downloads folders (`export.ts:263`).
3. **It is an import key.** `EQUIPMENT_LOOKUP` registers the identifier itself as a lookup key (`csv.ts:347`), so the identifier is part of a documented file contract from the day it ships.

**A derivation rule is acceptable; a derivation *during implementation* is not.** If the owner prefers not to enumerate 75 by hand, approve the rule and then approve the generated list before the migration is written. Rules carried forward from the prior assessment, each still correct against the source:

1. `snake_case`, ASCII lower-case. An identifier may not begin with a digit — **`360-degree camera` must become `camera_360`, not `360_camera`.**
2. Name the fitted thing, not a brand. `apple_carplay` and `android_auto` are the standing exceptions, already in the enum, because they are the features' real names.
3. **Collide with nothing** — not the 17, not any of the ~31 aliases in `csv.ts:350-381`, and not any other feature's normalised label. Run §4's checklist before committing.
4. **Never a chargeable item.** The catalogue is not a price list (`equipment.ts:34-42`). Anything that can be handed over, returned or declined at a counter is an optional product.
5. Identifier ≠ label. A label can be reworded at the cost of a CSV alias (§4.3); an identifier can never be reworded at all.

### 3.2 Enum shape

One additive migration. **58 values, appended plainly, nothing in the same migration referencing any of them** (§2.4). Adding a value writes one `pg_enum` row: it does not rewrite `vehicles`, does not rebuild the GIN index, and does not invalidate the three function signatures that name the type — a signature references the type, not its members. The cost is the same on a 30-vehicle staging project and a large production one.

**Rejected alternative: migrate to `text` plus a catalogue table.** It would make additions and removals trivial, and it is still the wrong trade. It rewrites the column and the index on live data, loses the database-level guarantee that a stored identifier is valid, changes three function signatures, and buys flexibility for a target state the owner has described as fixed at 75. **Keep the enum.**

### 3.3 Group model

`EquipmentGroupKey` grows from three literals to eight (`equipment.ts:55`) — a one-line type change. Every consumer iterates `EQUIPMENT_GROUPS` generically and needs no edit.

| Owner group | Count | Existing identifiers that land here | New |
| --- | --- | --- | --- |
| Comfort | 14 | `air_conditioning`, `climate_control`, `heated_seats`, `keyless_entry`, `push_button_start`, `sunroof` | 8 |
| Connectivity | 10 | `bluetooth`, `apple_carplay`, `android_auto`, `usb_charging`, `built_in_navigation` | 5 |
| Driving assistance | 11 | `adaptive_cruise_control`, `reversing_camera`, `parking_sensors`, `blind_spot_monitoring`, `lane_departure_warning` | 6 |
| Safety and security | 9 | — | 9 |
| Exterior and practicality | 9 | — | 9 |
| Driving and seasonal | 7 | `cruise_control` *(see below)* | 6 |
| EV and plug-in hybrid | 7 | — | 7 |
| Pickup and commercial | 8 | — | 8 |
| **Total** | **75** | **17 preserved** | **58** |

`cruise_control` is the only one of the 17 whose group is not obvious. The owner's list prints "Cruise control" under **Driving assistance**, not under Driving and seasonal — so unless the owner says otherwise, **place it in Driving assistance and leave Driving and seasonal with 7 entirely new identifiers**. Either placement is safe: group is presentation only, the stored value is untouched, and reclassification needs no migration (`equipment.ts:30-36`). **Flagged as a one-line owner confirmation, not a risk.**

### 3.4 Standard versus conditional equipment

Two groups are category-specific: **EV and plug-in hybrid** (7) and **Pickup and commercial** (8). Fifteen of 75 features are irrelevant to a petrol hatchback.

**The rule is: visibility is a default, never a restriction.** Four clauses, each with its reason:

1. A group typical of the vehicle's `fuel_type` / `body_type` opens **expanded**. EV opens for `fuel_type ∈ (electric, plug_in_hybrid)`; Pickup and commercial opens for `body_type ∈ (pickup, van)`. Both columns are on the form already (`schemas.ts:229-232`, `schemas.ts:255`).
2. **Every group stays present and expandable regardless of category.** A hidden group is an inference, and `equipment.ts:44-47` forbids inference absolutely: "A Clio is not assumed to have Bluetooth because most of them do, because the one that does not will be the one somebody was promised."
3. **A group containing a ticked feature always opens**, whatever the category. A van reclassified as an estate must not hide the tow hitch somebody recorded on it.
4. **Collapsing never clears.** Collapse is visual state only: no `setValue`, no array mutation, no unregistered checkbox. **This is the single highest-risk line in the package** — a collapse handler that unregisters inputs silently deletes equipment on save. Covered by T-6.

### 3.5 User interface — within the existing Depot primitives

**Preserved unchanged:** the compact checkbox tile, one `<fieldset>` + `<legend>` per group (which is what makes a screen reader announce "Comfort and convenience, Heated seats, checkbox" rather than seventy-five unrelated boxes), the existing grid, glyph sizing and label type scale — `VehicleForm.tsx` equipment fieldset.

**Added, all inside the existing Equipment & features card:**

1. Collapsible groups with a selected count on the right (`3 of 14`), default-open per §3.4. The `<legend>` stays inside the fieldset.
2. A search box above the groups, matching the existing filter inputs. Filters by label **and** identifier; a group with no match collapses; **a ticked tile is never hidden by search**, because a hidden ticked box is an invisible commitment.
3. A total selected count and "Clear all" in the card header description.
4. **Grouped Fleet filter.** `FleetToolbar` currently renders a flat `EQUIPMENT_GROUPS.flatMap(g => g.features)` chip list whose own source comment already concedes "Seventeen toggles is more than a toolbar can carry". At 75 flat chips it is a wall. Group it the way the form is grouped and give it the same search. Semantics are unchanged: `contains` = **ALL** (`api.ts:169-172`).
5. **The AND-semantics empty state.** At 75 values a user ticking six features will usually get an empty fleet. The empty state must say "No vehicle has all N of these" with a one-click way back — not a bare "No vehicles found".
6. **The import dialog's value reference** (`csv.ts:723-748`) needs the same treatment: grouped, searchable, or collapsed by default.
7. **The public booking card.** It shows the first four features with "+n more". At 75 a well-equipped car reads "+38 more", and the four shown are whichever come first in catalogue order rather than the four a renter cares about. **This is a usability regression caused by the expansion, in a revenue surface.** Rank by booking relevance or raise the limit modestly (6–8) with a disclosure. **OD-9.**

**Explicitly not proposed:** a separate equipment management page, a modal picker, a multi-step wizard, a combobox, a new component library, or any dark-mode token.

---

## 4. Import and export compatibility — the exact collisions to resolve

Export needs **no change**: identifiers, semicolon-joined, 75 of them produce roughly a 1.2 kB cell against Excel's 32,767-character limit (`export.ts:263`).

Import is where the expansion bites. The mechanism is `EQUIPMENT_LOOKUP`'s three passes with **pass 3 (the hand-written aliases) applied last** — `csv.ts:382`.

### 4.1 The silent one (HIGH — not previously recorded)

| | |
| --- | --- |
| **Alias** | `'panoramic roof': 'sunroof'` — `csv.ts:360` |
| **New feature** | **Panoramic roof**, a distinct Comfort feature in the owner's catalogue |
| **What happens** | Pass 2 writes the key `panoramic roof` → the new identifier. Pass 3 **overwrites it** → `sunroof`. |
| **Symptom** | A CSV cell reading `Panoramic roof` imports as a **sunroof**. No issue is raised. The row is reported as imported. |
| **Fix** | **Delete the alias.** Do not remap it — the label pass already produces the right answer once the alias is gone. |

The same mechanism makes `'glass roof': 'sunroof'` (`csv.ts:361`) ambiguous between two real features from the day Panoramic roof exists. **Delete it too.** Removing an alias degrades to a loud, correctable "not a piece of equipment we recognise"; leaving it is a silent wrong answer.

### 4.2 The ambiguous ones (HIGH)

| Alias | Line | Maps to today | Problem once the 75 exist | Required action |
| --- | --- | --- | --- | --- |
| `gps` | `csv.ts:369` | `built_in_navigation` | The catalogue adds **GPS tracking**. `gps` is now the natural shorthand for either, and they are not remotely the same fact. | **Remove.** Do not remap — remapping silently changes what every past spreadsheet meant. |
| `lane assist` | `csv.ts:379` | `lane_departure_warning` | The catalogue carries **both** Lane departure warning **and** Lane keeping assistance. The alias names keep-assist and points at departure warning. | **Remove.** |
| `lane keeping` | `csv.ts:380` | `lane_departure_warning` | Same, and more flagrantly. | **Remove.** |
| `rear camera`, `reverse camera`, `backup camera` | `csv.ts:372-374` | `reversing_camera` | The catalogue adds **360-degree camera**. These three stay defensible for the reversing camera, but the 360 feature inherits no aliases and must be given its own. | **Keep; add explicit aliases for the 360 feature** (`360 camera`, `surround view`, `birds eye`). |
| `navigation`, `sat nav`, `satnav` | `csv.ts:366-368` | `built_in_navigation` | Still correct, and should be kept precisely so that removing `gps` does not strand the honest spellings. | Keep. |
| `acc` / `ac` | `csv.ts:371` / `csv.ts:353` | adaptive cruise / air con | Not a collision; a one-character transcription hazard that gets worse with 75 entries. | Keep; cover in T-5. |
| `'android auto.'` | `csv.ts:363` | `android_auto` | Harmless trailing period. | Keep. |

**Labels that need their own aliases**, because the raw normalised label is an awkward cell value: `Child seat anchors (ISOFIX/LATCH)` → add `isofix`, `latch`; `Vehicle-to-load (V2L)` → add `v2l`; `Front trunk (Frunk)` → add `frunk`; `360-degree camera` → as above.

**Delimiter safety, checked:** none of the owner's 75 labels contains a semicolon, so none of them can split a cell. Three contain parentheses or a slash and survive `normaliseCell` unchanged (`csv.ts:290-292`). ✅

### 4.3 The label rename (HIGH — OD-8)

`normaliseCell(feature.label)` is itself a lookup key (`csv.ts:348`). **Renaming a label silently removes a documented import key.**

Exactly one of the 17 is affected (§2.1): `climate_control` is labelled **"Climate control"** and the owner's catalogue says **"Automatic climate control"**. Adopt the owner's wording naively and the key `climate control` disappears; every spreadsheet and **every Pevvy fleet export ever produced** that spells it "Climate control" starts being **refused** on that token.

Two acceptable resolutions, and the owner picks:

- **(a) Recommended.** Adopt "Automatic climate control" as the displayed label **and add `'climate control': 'climate_control'` to the alias map explicitly**, with a comment saying it is a retired label retained as an import key. Cost: one line. Nothing breaks.
- **(b)** Keep "Climate control" as the label and treat the owner's wording as a copy preference not adopted.

Either way, **record on `EquipmentFeature.label` in `equipment.ts` that the label is an import contract** — the type currently says only "What a person reads" (`equipment.ts:60-61`), and the next author will rename something.

### 4.4 The structural mitigation

**Make `EQUIPMENT_LOOKUP` fail loudly on collision.** Replace the three bare `lookup.set(...)` calls at `csv.ts:347`, `csv.ts:348` and `csv.ts:382` with a guarded insert that **throws at module load** if a key is already present. At 17 features this was unnecessary. At 75 it is the only thing standing between a relabelled feature and a silently misrouted import, and it converts every collision in §4.1–§4.3 from a data defect into a failed test. Covered by T-5.

Apply the same guard to `buildValueLookup` (`csv.ts:303-314`), which has the identical shape for body type and drivetrain.

### 4.5 ★ Deployment ordering — reversed from the prior assessment

The prior assessment concluded that "the frontend and the migration can be deployed in either order, which materially de-risks the release" (§5.3), reasoning from `equipment.ts:131-142`, where an identifier this build does not know is dropped from what is **shown**. That reasoning is correct for **display** and does not reach **writes**.

Verified failure if the frontend ships first:

| Path | What happens |
| --- | --- |
| Staff form save | `toRow` sends the new identifier in `vehicle_equipment` (`api.ts:372`); PostgREST casts it to `public.vehicle_equipment`; the cast fails. The operator sees a raw Postgres error on a box they just ticked. |
| CSV import | The TypeScript validator **accepts** the token (it is in `EQUIPMENT_FEATURES`), then `jsonb_to_recordset(... vehicle_equipment public.vehicle_equipment[])` fails the cast — `20261228100000_…:116`. The RPC is transactional and all-or-nothing, so **the entire batch is lost**, and the refusal names a type, not a row. |

**Mandatory sequence: migration applied → `npm run setup:site` → frontend deployed.** The reverse order is a data-entry outage, not a cosmetic lag. The opposite direction (database ahead of the frontend) remains perfectly safe and is the correct way to stage the work.

---

## 5. The public-exposure decision: GPS tracking and Dash camera

### 5.1 The decision, stated plainly

`gps_tracking` and `dash_camera` describe **surveillance and recording equipment**, and on the public booking page they describe it to an anonymous stranger about a specific, bookable car. The product already treats telemetry as staff-only: the GPS panel sits behind authentication on the vehicle Overview tab. An equipment catalogue that names `gps_tracking` creates a **second, unguarded path to the same fact**.

**Decision required (OD-4): withhold `gps_tracking` and `dash_camera` from the public projection by default.** The owner should also review the final 75 for anything else that describes the agency's own operations rather than the car a renter is choosing — immobiliser, alarm type, telematics of any kind, fleet-card hardware.

**Hard boundary, restated:** this package adds a *feature flag*, never a *device*. No tracking identifier, device id, location, coordinate or telemetry value may enter the public projection in any form.

### 5.2 Where the filter must live

**Primary, and non-negotiable: inside `app.public_booking_vehicles`.** The reasons are specific to this codebase:

1. **It is the declared projection boundary.** The `public` wrapper is `select *` over it (`20261229100000_public_booking_public_wrappers.sql:103`) and its comment calls the projection "twenty-four customer-facing columns, and still no registration plate, VIN, odometer, acquisition figure, maintenance record or note" (line 107). Withholding belongs where the rest of the withholding already is.
2. **It binds every caller, present and future.** Any other Edge Function, wrapper or job that calls the same RPC inherits the filter for free. A TypeScript filter protects exactly one call site.
3. **Deployment asymmetry.** A SQL filter is live the moment `npx supabase db push` applies. A TypeScript filter is live only after `npx supabase functions deploy public-booking`, which is a **separate step** that this project's own `CLAUDE.md` records as a live failure mode ("a function nobody deployed fails at runtime").

**Secondary, as defence in depth: `supabase/functions/_shared/public-booking.ts:609`.** Because the HTTP body is assembled there, a second filter at that line would also keep the identifiers out of the response — and unlike the SQL filter it is directly reachable by the existing Deno test suite. Add it; do not rely on it alone.

**Shape of the SQL change** (illustrative, not authored):

```
-- inside app.public_booking_vehicles, replacing the bare v.vehicle_equipment
array(
  select e
    from unnest(v.vehicle_equipment) as e
   where e <> all (array['gps_tracking','dash_camera', …]::public.vehicle_equipment[])
)
```

Two properties worth stating because they remove the usual objections:

- **The signature does not change.** The column stays `vehicle_equipment public.vehicle_equipment[]`, so the `public` wrapper, the Edge Function's `VehicleRow` and the browser's shape check all stay as they are. No `drop function`, no cascade.
- **It cannot be in the same migration as the `ALTER TYPE`.** The array literal above **references** the new values, which §2.4 proves is refused inside the transaction that adds them. **M2 is therefore a strictly later migration than M1.** This is a property of PostgreSQL rather than a preference.

### 5.3 Sequencing

**M1 and M2 ship together in one release, or M1 withholds the two identifiers.** The moment `gps_tracking` exists in the enum and a staff member ticks it on a publicly-bookable vehicle, the fact is in a public HTTP body. There is no frontend mitigation and no UI setting that helps.

**If the programme wants to stage the work, stage it by holding those two identifiers out of the first migration — never by deferring the filter.** Adding two more enum values later is a two-line migration; a fact already published cannot be unpublished.

### 5.4 The duplication that must be tested, not disciplined

The SQL withhold-list and the TypeScript `publicVisible` flag are two copies of one decision, and a single source is not available: the Edge Function has no mechanism to read the TypeScript catalogue at runtime. **T-7 must assert on the SQL result**, and must fail in **both** directions — a value added to the TypeScript list but not the SQL one, and the reverse.

---

## 6. Vehicle duplication

### 6.1 The shape of the feature

"Duplicate this vehicle" opens the **existing Add vehicle form**, pre-filled from a source vehicle, with the identity fields blank and focus on the registration plate. It is **not** a server-side row copy and **not** a new write path.

That choice does most of the safety work for free, and it is available because `VehicleForm` already takes `defaultValues?: VehicleFormInput` (`src/features/vehicles/components/VehicleForm.tsx:44, 92`). The write still goes through `createVehicle` → `toRow` → the same 26-column `VehicleWritePayload` (`api.ts:299-327, 341-400`), so **status, acquisition, odometer provenance, compliance provenance, documents, photos, rental history and financial history are excluded structurally rather than by a list somebody maintains.**

**The user must see and confirm what carried over before saving.** A duplicate that saves without being looked at is how a second car acquires the first car's insurance expiry.

### 6.2 The allowlist — what is copied

Keys of `VehicleFormInput` (`schemas.ts:461-498`). Everything here describes **the model of car**, not **this car**.

| Field | Why it is safe to copy |
| --- | --- |
| `make` | Specification. |
| `model` | Specification. |
| `modelYear` | Specification. Copy, and let the user correct it. |
| `color` | Specification of the batch being added. Correctable in one field. |
| `category` | The agency's own commercial class; the whole point of duplicating. |
| `fuelType` | Specification. |
| `transmission` | Specification. |
| `seats` | Specification. |
| `doors` | Specification. |
| `bodyType` | Specification. |
| `drivetrain` | Specification. |
| `luggageCapacity` | Specification; `0` is a real answer and must survive as `0` (`schemas.ts:257-263`). |
| `equipment` | **The single biggest reason the feature is being asked for.** Re-normalised through `normaliseEquipment` on the way in, so a stale or unknown identifier is dropped rather than carried. |
| `dailyRate` | Commercial. Identical cars in a fleet are priced identically. |
| `currency` | The agency's. |
| `unlimitedDistance`, `includedPerDay`, `excessRate` | The distance policy, which is a property of how the agency hires that model out. Re-derived through the same `termsFromConfiguration` the form always uses (`schemas.ts:422-446`), so a duplicate cannot assemble a shape the constraint refuses. |

### 6.3 The exclusion list — what must never be copied

**Tier 1 — unique identity. Blank, always, with no option to carry over.**

| Excluded | Reason |
| --- | --- |
| `id` / `vehicle_id` | A new row. Never addressable from the form. |
| `registrationPlate` | Unique per vehicle, and the form's own dedupe and comparison key (`csv.ts:619-626`). **Must be blank and must hold focus when the form opens.** |
| `vin` | Unique to one physical chassis. Copying a VIN is a worse defect than copying a plate, because nothing downstream questions it. |

**Tier 2 — history and provenance. Excluded, and already excluded structurally.**

| Excluded | Why |
| --- | --- |
| `odometer` | **Is in the payload** (`api.ts:374`) and *would* be copied by a naive row clone. **Reset to `'0'`**, matching `emptyVehicleForm` (`schemas.ts:478`). A new car does not inherit another car's mileage. |
| `odometer_updated_at` | Not in the payload; written only by `updateOdometer` (`api.ts:472-482`). |
| Acquisition: `acquisition_method`, `acquired_on`, `acquisition_price_minor`, `acquisition_currency`, `acquisition_supplier`, `acquisition_notes` | Not in `VehicleWritePayload`. Financial history of a *different* asset; it drives depreciation (`export.ts:29-32`). |
| `next_service_on` | Deliberately out of the payload (`api.ts:329-340`); owned by Maintenance. |
| `created_at`, `updated_at`, `created_by` | Trigger-frozen provenance; clients must not send them (`api.ts:292-298`). |
| `archived_at` | Written only by archive/restore (`api.ts:501-517`). Duplicating an archived vehicle must produce an **active** one. |
| `current_rental_*`, `next_rental_*` | Derived fleet-view columns, not vehicle columns (`export.ts:34-38`). |

**Tier 3 — status. The one a row-copy implementation gets wrong.**

`status` / `operational_status` **must not be carried, must not appear in any duplication payload, and must not appear on any form the duplication opens.** Verified reasons: it is absent from `VehicleWritePayload` by design; `VEHICLE_STATUS_OPTIONS` exists for reading only (`schemas.ts:75-86`); restrictions come only from a maintenance record, the off-road action, or a legacy value awaiting resolution (`api.ts:434-469`); and `app.guard_vehicle_status` refuses any other write, including a direct PostgREST call. A new vehicle starts on the database's own safe default — `coalesce(r.status, 'available')` is the equivalent default in the import RPC (`20261228100000_…:108`).

**A duplication that submits the whole vehicle row must not carry that column.** If an implementation is ever written as a row clone rather than a form prefill, this is the line it will fail on, and it will fail loudly at `app.guard_vehicle_status` rather than quietly — which is the system working.

**Tier 4 — publication and withdrawn pricing. Excluded by product rule.**

| Excluded | Reason |
| --- | --- |
| `publicBookingEnabled` | **Is in the payload** (`api.ts:380`) and would be copied by a row clone. Must be **`false`**. The product rule is explicit: every per-vehicle opt-in defaults to off, "nothing is published by a default somebody did not set" (`schemas.ts:336-347`), and `vehicles_import_batch` deliberately refuses to carry it for the same reason (`20261228100000_…:23-27`). Duplicating a published car must not publish its copy. |
| `legacyPricingModel`, `legacyBaseCharge` | **Starting-charge pricing is withdrawn.** These two fields exist only to carry an existing vehicle's agreed terms through an edit untouched (`schemas.ts:317-334`). Copying them would **mint a brand-new vehicle on a withdrawn model**, which `isWithdrawnModel` then makes read-only (`schemas.ts:372`) — a car nobody can reprice, created by a button. Set both to `null` / `''`; the duplicate is created on the current distance policy. |

**Tier 5 — compliance paperwork. Excluded; recommended, owner-confirmable.**

| Excluded | Reason |
| --- | --- |
| `insuranceExpiresOn`, `inspectionExpiresOn`, `registrationExpiresOn` | A policy, an inspection and a registration belong to **one plate**, not to a model. A copied expiry is a plausible, specific, wrong date — indistinguishable on screen from a real one, and it drives the compliance filters (`api.ts:176-193`) and the "attention / expired" badges. **Leave unrecorded; unrecorded reads as unrecorded.** |
| `notes` | Free text that routinely describes the individual car. Recommend blank. **OD-10** if the owner disagrees. |

**Tier 6 — child records. Excluded by doing nothing.** `vehicle_documents` (`api.ts:533-580`), `vehicle_images` (`api.ts:586-622`), rentals and `rental_vehicle_assignments`, expenses, financing plans, maintenance records, and any GPS/telematics association are all separate tables keyed by `vehicle_id`. A form prefill touches none of them, and **none of them should be offered as an option.** A duplicated supporting document is a compliance misstatement: it asserts that a certificate was issued for a vehicle it was not issued for.

### 6.4 Tenant isolation

1. **Read the source through `fetchVehicle`** (`api.ts:279-290`). It reads `vehicle_fleet`, which is SECURITY INVOKER and therefore RLS-scoped (`api.ts:100-105`), and it returns the same `notFound` for another agency's id as for an id that does not exist — the property that stops a deep link confirming an identifier belongs to *somebody*.
2. **Take the destination `organization_id` from the active workspace, never from the source row.** `createVehicle(organizationId, values)` (`api.ts:388-400`) takes it as an argument; the duplication path must pass the signed-in organization. Reading it off the fetched row would make a cross-tenant write depend on RLS alone rather than on RLS *and* intent.
3. **No cross-organization duplication**, in either direction, under any role. Not a feature; not a hidden one.
4. **Permission:** the same permission that gates creating a vehicle gates duplicating one — never a lower one, and never none.
5. **Vehicle limit:** duplication creates a vehicle. `vehicle_limit_status` (`api.ts:257-270`) is already consulted by the add path and the database enforces it regardless (`20261228100000_…:63-79`). The duplicate button should say so **before** opening a prefilled form the user cannot save.

### 6.5 Auditability

Minimum, achievable with no migration:

- `created_by` and `created_at` are trigger-written on the new row, so **who** and **when** are already recorded.
- The new vehicle is an ordinary vehicle from the first save; nothing about it is special-cased.

**What is missing, and it is a real gap: there is no record of *what it was duplicated from*.** `VehicleWritePayload` has nowhere to put it (`api.ts:299-327`) and no "duplicated from" concept exists in the vehicle surface read for this report. Three options, in ascending cost:

| Option | Cost | Honesty |
| --- | --- | --- |
| **(a)** No provenance. Duplication is indistinguishable from manual entry. | None | Acceptable only if the owner says duplication is a typing shortcut, not an operation. |
| **(b)** A sentence appended to `notes` on the new vehicle ("Added by duplicating DEMO-009."). | None — `notes` is already in the payload. | Honest and visible, but it is user-editable text and it conflicts with the Tier-5 recommendation to leave `notes` blank. |
| **(c) Recommended if any audit requirement exists.** A server-side audit row written in the same transaction as the insert — which means duplication goes through an **RPC**, not a plain PostgREST insert, and that is a **migration** and a new `public` function with the same boundary assertions as `20261228100000` and `20261229100000`. | One migration | Tamper-resistant, and it survives the notes field being edited. |

**OD-11: does vehicle duplication require an audit trail?** The answer decides whether this package has a migration at all. **VER-3 applies** — a general audit or activity table may already exist and was not found by targeted reads; if one does, (c) collapses to writing one row and the migration may be unnecessary.

### 6.6 Edge cases that must be specified, not discovered

| Case | Required behaviour |
| --- | --- |
| Duplicating an **archived** vehicle | Allowed; the new vehicle is active. `archived_at` is never carried. |
| Duplicating a vehicle **in maintenance or off the road** | Allowed; the new vehicle is unrestricted. This is the mirror of the CSV rule — importing cannot take a vehicle off the road, and neither can duplicating one. |
| Duplicating a vehicle on a **withdrawn starting-charge model** | Allowed; the duplicate is created on the current distance policy (§6.3, Tier 4). The form must not silently convert the *source*. |
| Duplicating a vehicle with a **`dailyRate` of 0** | Allowed. `publicBookingEnabled` is false, so the rule at `schemas.ts:404-411` does not fire. |
| The agency is **at its vehicle limit** | Say so before opening the form (§6.4.5). |
| The user **saves without changing the plate** | The plate is blank, so the form's own `min(1)` rule refuses it (`schemas.ts:210-215`) with the message it always uses. No special case needed. |
| The source has equipment identifiers this build does not know | `normaliseEquipment` drops them (`equipment.ts:218-221`). Correct; and the duplicate must not silently *lose* a feature the source visibly has, so during a staged rollout this is one more reason the migration goes first (§4.5). |

---

## 7. Required migrations

| ID | Migration | Contents | Blocked on | Risk |
| --- | --- | --- | --- | --- |
| **M1** | Equipment catalogue additions | A single `ALTER TYPE public.vehicle_equipment ADD VALUE …` per new identifier. **No `BEFORE`/`AFTER` positioning. Nothing in this migration may reference a new value** — no seed, no `DEFAULT`, no `CHECK`, no function body containing a literal, no backfill (§2.4). | **OD-1** | Medium — irreversible identifiers |
| **M2** | Public projection withholding | Redefines `app.public_booking_vehicles` to project a filtered array (§5.2). **Must be a strictly later migration than M1**, because its array literal references values M1 adds. Signature unchanged, so `public.public_booking_vehicles` needs no change — but **re-assert the boundary** with the same `do $verify$` pattern as `20261229100000_public_booking_public_wrappers.sql:203-236`. | M1 | **High if deferred** |
| **M3** | *(Conditional)* Duplication audit | Only if **OD-11** requires a tamper-resistant trail, and only if no existing audit table serves (**VER-3**). An RPC in `public`, service boundary and grants asserted in the migration. | OD-11 | Low |

**No other migration is needed.** In particular:

- `vehicles_import_batch` needs **no change**: its recordset already types the column as `public.vehicle_equipment[]` (`20261228100000_…:116`), so new identifiers import the day the enum has them.
- `public.public_booking_vehicles` needs **no change** if the filter goes inside the `app` function, because its body is `select *` and the column type is unchanged.
- Vehicle duplication needs **no change** for its core.

**Deployment, in order, and the Edge Function step is not optional:**

```
npm run verify
  → npx supabase db push --dry-run  → owner approval  → npx supabase db push   (M1)
  → npx supabase db push --dry-run  → owner approval  → npx supabase db push   (M2)
  → npx supabase functions deploy public-booking        (only if §5.2's secondary filter ships)
  → npm run setup:site                                   (every local function deployed and ACTIVE)
  → frontend deploy                                      (NEVER before M1 — §4.5)
  → browser UAT → owner acceptance
```

**Project rules that bind this sequence**, restated because they have been missed before: apply migrations with `npx supabase db push` after a `--dry-run` and the user's approval — never through the SQL editor or an MCP `apply_migration`; never edit an existing migration file; confirm `supabase/.temp/project-ref` matches the intended project before every remote command; staging is `yeklucfthspvejlkffln` and production is `ysnumxtzcgzyabrghxwq`, and production needs explicit owner authorization. **Local tests, a staging migration and an HTTP 200 are none of them owner acceptance.**

---

## 8. Regression coverage required

**Existing coverage to preserve** (counts inherited from the prior assessment, not re-run here): equipment 20 cases (`src/features/vehicles/equipment.test.ts`); CSV round trip 37 cases (`src/features/vehicles/fleet-csv-round-trip.node.test.ts`); plus `fleet-csv-specifications`, `fleet-csv-verification`, `vehicle-equipment-card`, `vehicles-import-specifications` and `fleet-vehicle-specifications`.

### Equipment package

| ID | Assertion |
| --- | --- |
| **T-3** | All **17** current identifiers are present in the 75-value catalogue, asserted against a **frozen literal list** in the test file — never against the catalogue itself, which would make the test tautological. |
| **T-4** | `EQUIPMENT_FEATURES.length === 75`; each of the 8 groups has its exact count (14/10/11/9/9/7/7/8); every identifier is unique; every identifier exists in the database enum. |
| **T-5** | `EQUIPMENT_LOOKUP` construction **throws** on a duplicate key (§4.4). Plus: no feature label normalises to another feature's identifier or to any alias; **and specifically that `panoramic roof`, `glass roof`, `gps`, `lane assist` and `lane keeping` resolve as the §4 table requires.** |
| **T-6** | Collapsing a group does **not** change the form's equipment value; collapse-expand-save round-trips a selection unchanged; a group containing a ticked feature opens regardless of `fuel_type` / `body_type`. |
| **T-8** | The PGlite harness replays the `ALTER TYPE` migration successfully, **and** a second, later migration can reference the new values. Weight this test by the answer to **OPEN-1**. |
| **T-9** | A 75-identifier equipment cell exports and re-imports unchanged; an unknown token and a duplicated token are each refused with the token quoted. |
| **T-11** | **New.** An identifier present in `EQUIPMENT_FEATURES` but absent from the database enum fails the import batch — the regression test for §4.5. It exists to make the deployment order a tested property rather than a paragraph. |
| **T-12** | **New.** `IMPORT_VALUE_REFERENCE` renders 75 entries grouped, and the dialog does not regress to an ungrouped list. |

### Public projection

| ID | Assertion |
| --- | --- |
| **T-7** | `app.public_booking_vehicles` **omits** every internal-by-default identifier, asserted on the **SQL result**, not on rendered React. Must fail if a value is added to the TypeScript list without the SQL one, **and vice versa** (§5.4). |
| **T-13** | **New.** The Deno test for `serveBooking` asserts the response body contains no withheld identifier even when the row handed to it does — the defence-in-depth filter at `_shared/public-booking.ts:609`. |
| **T-14** | **New.** The boundary is unmoved: `anon` and `authenticated` still cannot execute `public.public_booking_vehicles`, and `anon` still has no `USAGE` on `app`. Reuse `20261229100000_public_booking_public_wrappers.sql:203-236` verbatim. |

### Vehicle duplication

| ID | Assertion |
| --- | --- |
| **T-15** | The duplicated form values contain **none** of: `registrationPlate`, `vin`, `odometer` (other than `'0'`), `publicBookingEnabled === true`, `legacyPricingModel`, `legacyBaseCharge`, or any of the three compliance dates. Asserted as a **deny-list over every key of `VehicleFormInput`**, so a field added to the form later fails the test until somebody classifies it. |
| **T-16** | No duplication payload contains a `status` or `operational_status` key, at any layer. |
| **T-17** | Duplicating an **archived** vehicle produces an active one; duplicating a **restricted** vehicle produces an unrestricted one. |
| **T-18** | Duplicating a vehicle on a withdrawn starting-charge model produces a vehicle on the current distance policy, and does not alter the source. |
| **T-19** | Equipment survives duplication byte for byte after `normaliseEquipment`, including an empty array. |
| **T-20** | Tenant isolation: a source id from another organization is `notFound`; the created vehicle's `organization_id` is the **active** organization and never the source row's. |
| **T-21** | Child records are untouched: duplicating a vehicle with documents, photos, rentals, expenses and maintenance creates **zero** rows in any of those tables. |

### Documentation correction (no behaviour change)

| ID | Action |
| --- | --- |
| **P-DOC** | Correct the two stale comments at `src/features/vehicles/api.ts:353-359` and `api.ts:364-372`, which state that `vehicles_import_batch` cannot set `doors` or `vehicle_equipment`. `20261228100000_vehicles_import_batch_specifications.sql` names both. |

**Gate:** `npm run verify` — format, lint, typecheck, unit + PGlite database tests, build.
**Inventory:** every package shifts the migration and test counts. Recompute; never carry a figure forward.

---

## 9. What can begin the moment the owner approves

**Needs OD-1 only (equipment identifiers):** M1; the `equipment.ts` catalogue and the eight-member `EquipmentGroupKey`; T-3, T-4, T-8, T-11.

**Needs OD-1 and OD-4 (the withhold set):** M2, the `publicVisible` flag, the `_shared` filter, T-7, T-13, T-14.

**Needs OD-1 and OD-8 (the Climate control label):** the alias audit and removals, the `EQUIPMENT_LOOKUP` collision guard, T-5, T-9.

**Needs no new owner input and no new authority — can start today:**

1. **The `EQUIPMENT_LOOKUP` collision guard (§4.4) and T-5.** A pure hardening change against the current 17; it cannot change any resolution today, and it converts every §4 collision from a silent data defect into a failing test **before** the catalogue grows. The single highest-value thing that can be done while OD-1 is open.
2. **P-DOC**, the two stale `api.ts` comments.
3. **The grouped Fleet filter and the grouped import-value reference** (§3.5.4, §3.5.6). Both are presentation changes already justified at 17 — the source comment says so — and both are needed at 75 regardless of which identifiers are chosen.
4. **Vehicle duplication in full**, except for the audit question. The allowlist and the exclusion list are complete and verified; they reference no new identifier and no new enum value. **Vehicle duplication is independent of OD-1 and can proceed in parallel.**
5. **Resolve OPEN-1** — one grep for `ALTER TYPE` across `supabase/migrations/`.
6. **Close VER-1, VER-2, VER-3** — locate the enum DDL, read the current body of `app.public_booking_vehicles`, and establish whether an audit table exists. All three are minutes of work with a functioning search tool.

---

## 10. Decisions that genuinely require the owner

| ID | Decision | Blocks |
| --- | --- | --- |
| **OD-1** | **Supply or approve the 75 canonical identifiers** (or approve the derivation rule *and* review the generated list). Irreversible; §3.1. | **M1, M2, and the whole equipment package** |
| **OD-4** | **Confirm the internal-by-default set.** `gps_tracking` and `dash_camera` at minimum; review the final 75 for anything else describing surveillance, recording or the agency's own operations. | M2 |
| **OD-7** | **Group placement of `cruise_control`** — the owner's list prints it under Driving assistance; the prior assessment inferred Driving and seasonal. One line either way, no migration. | Catalogue only |
| **OD-8** | **"Climate control" or "Automatic climate control"?** If the owner's wording is adopted, approve retaining `climate control` as an explicit import alias (§4.3a). Without that line, every historical export is refused on that token. | Alias audit |
| **OD-9** | **The public booking card at 75 features** — rank the chips by booking relevance, or raise the limit from 4 to 6–8 with a disclosure. "4 shown, +38 more" is a usability regression in a revenue surface. | Public card |
| **OD-10** | **Does `notes` carry over on a duplicate?** Recommendation: no. | Duplication |
| **OD-11** | **Does vehicle duplication require an audit trail?** Decides whether this package has a migration at all (§6.5). | M3 |

**Not an owner decision, and listed so it is not mistaken for one:** where the public withholding filter lives. It lives in SQL. That is an engineering consequence of §5.2, not a preference.

---

## 11. Boundaries preserved

- **Neither frozen release candidate is changed by this document**, and no step in this plan requires either to be unfrozen.
- **Wave 4, Vehicle Insights, Platform Administration, WP8, Marketing and the Broker authorization boundaries are preserved and untouched.** No step reads, writes, widens or narrows any of them.
- **The `app` schema stays private.** `supabase/config.toml` exposes `public` and `graphql_public` only, and nothing here changes that. M2 modifies a function **inside** `app` and reaches it through the existing `public` wrapper (`20261229100000_public_booking_public_wrappers.sql`). **Schema exposure is never a remedy for a booking page that answers 503.**
- **Security boundaries are not touched as a side effect.** RLS policies, authorization functions and payment logic are out of scope for both packages. M2 is a data-exposure control and should be reviewed as a security change, not as Fleet cosmetics.
- **No tracking identifier, device id, location, coordinate or telemetry value enters the public projection in any form.** This package adds a feature flag; it never adds a device.
- **The equipment catalogue remains strictly non-chargeable** (`equipment.ts:34-42`). Anything that can be handed over, returned or declined at a counter is an optional product and belongs to the commercial module, not here.
- **Nothing is inferred from make or model** (`equipment.ts:44-47`). Seventy-five features make that inference more tempting and no more correct.
- **`20261122100000_billing_platform_state_service_rpc.sql` belongs to the billing lineage** and is not imported into this work.

---

## 12. Open items, carried forward

| ID | Item |
| --- | --- |
| **OPEN-1** | Two repository documents contradict each other on whether `ALTER TYPE` has precedent in this migration history (§2.4). Settle before scheduling M1 and sizing T-8. |
| **VER-1** | The migration declaring the `public.vehicle_equipment` enum was not located (search tooling unavailable). The 17 identifiers are verified from application source and from two migrations that name the type. |
| **VER-2** | The current body of `app.public_booking_vehicles` was not read; its signature and its unfiltered pass-through are verified from the `public` wrapper and the Edge Function. Read it before authoring M2. |
| **VER-3** | Whether a duplication feature or a general audit/activity table already exists was not established. Not found by targeted reads; **not proven absent.** |
| **VER-4** | No authenticated staging session exists for an agent and TOTP is mandatory, so every statement here about a rendered surface is static source evidence, not browser verification. |
| **VER-5** | No test was executed and no `npm run verify` was run. Existing test counts are inherited from the 2026-12-19 assessment. |

---

*Planning and specification only. No source file, migration, test, configuration or CI file was modified. No migration was authored. No `supabase` command was run. No deployment. No production access. No state-changing git operation was performed. Neither frozen release candidate was changed.*
