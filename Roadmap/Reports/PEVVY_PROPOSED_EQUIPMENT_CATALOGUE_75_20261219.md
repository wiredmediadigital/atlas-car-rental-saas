# PEVVY — Proposed Equipment Catalogue (75 features)

**Execution date:** 2026-12-19
**Workstream:** Fleet — equipment expansion
**Recorded by:** Lead orchestrator
**Execution authority:** REFERENCE ONLY. This is the owner's proposed catalogue as supplied in the
2026-12-19 master directive. **Nothing here is implemented, approved or added to any enum.**

---

## Why this file exists

The master directive supplied this list in full. When I archived the directive to
`Roadmap/Prompts/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_20261219.md` I compressed §8.3 to group
counts and wrote *"the full itemized list is reproduced in the Agent 3 prompt"* — which was **not
true**; that prompt carries counts only. The list therefore existed nowhere in the repository and
survived only in chat history, which §16 of the directive explicitly forbids relying on.

Agent 3 found the gap, **declined to invent 75 identifiers**, and raised it as BLOCKER-1. That was
the right call: enum values are a **one-way door** — PostgreSQL has no `DROP VALUE` — so a guessed
identifier would be permanent.

This file closes the gap. The labels below are the owner's, verbatim. **The canonical identifiers
are not yet decided** and are the subject of owner decision OD-1.

---

## The catalogue — 75 features in 8 groups

### Comfort — 14
Air conditioning · Automatic climate control · Heated seats · Ventilated seats · Heated steering
wheel · Power-adjustable seats · Leather seats · Keyless entry · Push-button start · Remote start ·
Power windows · Sunroof · Panoramic roof · Power tailgate

### Connectivity — 10
Bluetooth · Apple CarPlay · Android Auto · USB charging · Wireless charging · Built-in navigation ·
Touchscreen display · Premium sound system · In-car Wi-Fi · Rear-seat entertainment

### Driving assistance — 11
Cruise control · Adaptive cruise control · Reversing camera · 360-degree camera · Parking sensors ·
Blind spot monitoring · Lane departure warning · Lane keeping assistance · Automatic emergency
braking · Automatic parking assistance · Head-up display

### Safety and security — 9
Airbags · ABS · Traction control · Stability control · Child seat anchors (ISOFIX/LATCH) · Tire
pressure monitoring · Anti-theft alarm · Dash camera · GPS tracking

### Exterior and practicality — 9
Alloy wheels · LED headlights · Tinted windows · Roof rack · Convertible roof · Folding rear seats ·
Third-row seating · Sliding doors · Wheelchair accessibility

### Driving and seasonal — 7
Sport mode · Eco mode · Snow mode · Off-road mode · Winter tires · All-season tires · All-terrain
tires

### EV and plug-in hybrid — 7
Fast charging · Charging cable included · Regenerative braking · One-pedal driving · Battery
preconditioning · Vehicle-to-load (V2L) · Front trunk (Frunk)

### Pickup and commercial — 8
Tow hitch · Truck bed cover · Truck bed liner · Trailer brake controller · Cargo partition · Loading
ramp · Commercial shelving · Refrigerated cargo area

**Total: 14 + 10 + 11 + 9 + 9 + 7 + 7 + 8 = 75**

---

## Constraints that bind any implementation of this list

Recorded here so they travel with the list rather than being rediscovered.

1. **All 17 existing canonical identifiers must be preserved.** The enum already carries them and
   existing vehicle rows reference them.
2. **Adding enum values is a one-way door.** PostgreSQL has no `DROP VALUE`. Every identifier added
   is permanent.
3. **`ALTER TYPE … ADD VALUE` has ample precedent here** — 11 migrations already use it across
   `notification_kind`, `rental_charge_kind`, `rental_distance_role`, `notification_category` and
   `billing_event_kind`. *(This corrects Agent 3's report, which states no migration in the history
   uses `ALTER TYPE`. The recommendation to append rather than restructure is unaffected and is in
   fact strengthened — the path is well trodden here.)*
4. **A new value cannot be used in the transaction that adds it**, and migrations run in one
   transaction. The repository documents this at
   `supabase/migrations/20260814120000_customer_identity.sql:37-39`. So a pure-addition migration is
   safe; one that also seeds, defaults or CHECKs against a new value will fail.
5. **Presentation order belongs to the TypeScript catalogue, not the enum.** Nothing sorts by enum
   ordinal, so appending plainly is correct and later reclassification stays a code change with no
   migration.
6. **GPS tracking and Dash camera are a data-exposure decision, not a UI one.** The public booking
   projection returns the equipment array and the Edge Function passes RPC rows through verbatim —
   it contains **zero** references to equipment. So the moment those two identifiers exist, they are
   in a public HTTP body readable by `curl` before any React renders. **Any withholding filter must
   live in the SQL function.** Either the public-projection change ships in the same package, or
   those two identifiers are withheld until it does.
7. **Labels are an import contract.** CSV import resolves equipment through an alias map built with
   `Map.set()`, which **silently overwrites** on a duplicate key. Known collisions to resolve before
   adding: `gps` currently resolves to `built_in_navigation` and would collide with a new
   `gps_tracking`; `lane assist` and `lane keeping` currently resolve to `lane_departure_warning`
   although they name keep-assist; `rear camera` would collide with a 360-degree feature. Renaming a
   label silently breaks existing imports.

---

## Outstanding owner decision

**OD-1 — supply or approve the canonical identifiers.** The labels above are settled; the machine
identifiers are not. Because they are irreversible, they should be written down and approved rather
than derived during implementation. A derivation rule (lower-case, underscores, collisions resolved
explicitly against the existing 17 and the alias map) would be sufficient if the owner prefers not
to enumerate all 75 by hand — but the resulting list must be reviewed before the migration is
written.

Until OD-1 is answered, the equipment expansion package cannot start.
