# PEVVY — Financial classification remediation: the frozen `rental_line_item_deposits` view

**Date:** 2026-12-24 (night) · **Prepared by:** Claude Code, lead integration controller
**Branch:** `integration/financial-view-remediation` (local `fix/rental-line-item-deposits-view`)
**Worktree:** `E:\pevvy-fin-view` · **Head:** `36d523de5044af2524d96acd9c5fb2b07829cc1c`
**Base:** the certified Wave 2 application successor `a8335dec726c4915335d4735a4967beea394fe7b`

> **This is a separate post-Wave-2 remediation candidate. It is NOT a Wave 2 successor, it is not
> part of the Wave 2 release, and it must never be substituted for either certified candidate.**
> The Wave 2 candidates remain `a8335dec726c4915335d4735a4967beea394fe7b` and
> `533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`, both untouched by this work. **No deployment is
> authorized and none has occurred.**

---

## 1. The defect

`public.rental_line_item_deposits` was created **exactly once**, at
`20261201100000_deposit_board_and_agency_summary.sql:190-195`:

```sql
create view public.rental_line_item_deposits
with (security_invoker = true) as
select l.*, app.deposit_applied_to_line(l.id) as deposit_applied_minor
from public.rental_line_items l;
```

**PostgreSQL freezes `*` at creation time.** Two columns were added to `rental_line_items`
afterwards and were therefore never returned by the view:

| Column                   | Added by                                                      | Relative to the view |
| ------------------------ | ------------------------------------------------------------- | -------------------- |
| `distance_role`          | `20261203100300_upfront_estimated_distance.sql:129-130`       | **after**            |
| `tax_selection_recorded` | `20261211110000_mp026_dr_b2_charge_tax_integration.sql:18-19` | **after**            |

`src/features/rentals/api.ts:477-486` reads the **view** with `.select('*')`, and
`src/features/rentals/pricing.ts` classifies a line partly from `distance_role`. Because that field
arrived as `undefined` on every row, **a distance settled below the estimate was reported on screen
as a discount the agency had granted**, while `app.recalculate_rental_totals` correctly excluded it
from discounts.

**Totals always agreed. The classification did not** — which is precisely the invariant the code's
own comment claims: _that the screen and the books report the same thing_.

## 2. A second instance of the same divergence, which I had missed

My original analysis named only `'reconciliation'`. The independent implementation found that
`app.recalculate_rental_totals` (`20261211110000`, discount bucket) excludes **two** roles:

```sql
coalesce(-sum(l.amount_minor) filter (
  where l.reverses_line_item_id is null
    and l.amount_minor < 0
    and l.distance_role is distinct from 'reconciliation'
    and l.distance_role is distinct from 'correction'), 0)
```

**I verified this against the migration directly.** `pricing.ts` named only `'reconciliation'`, so a
negative `correction` line would have been misclassified as a discount **even once the column was
present**. Fixing the view alone would have left half the defect in place. `pricing.ts:360` now
names both roles, matching the database exactly.

Two further corrections came out of the same work, both verified:

- `RentalLineItemRow` was missing `revision_no` entirely — added by
  `20261128120000_amendment_evidence_one_to_one.sql:40-41`, which is **before** the view, so the
  view had always returned it and only the TypeScript type was wrong.
- `RentalDistanceRole` omitted `'correction'`, added by `20261203101000_rental_exception_kinds.sql:40`.

## 3. The change

| File                                                                                | Change                                                                                                                             |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/20270114100000_rental_line_item_deposits_explicit_columns.sql` | **New, the 234th.** `drop view … restrict` then `create view` naming all 19 table columns explicitly plus `deposit_applied_minor`  |
| `src/features/rentals/pricing.ts`                                                   | `isReversal` now names both `'reconciliation'` and `'correction'`                                                                  |
| `src/types/database.ts`                                                             | `RentalLineItemRow` gains `revision_no`; `RentalDistanceRole` gains `'correction'`; the view's row type matches the recreated view |
| `supabase/tests/rental-line-item-deposits-contract.test.ts`                         | **New**, 12 tests                                                                                                                  |
| `src/features/rentals/rentals.test.ts`                                              | 6 new `quoteFromRows` cases                                                                                                        |
| `src/features/rentals/components/charges-panel.test.tsx`                            | fixture gains `revision_no`                                                                                                        |

**Drop-and-create rather than `create or replace`**, deliberately: `create or replace view` may only
_append_ columns, which would have left `distance_role` and `tax_selection_recorded` positioned
after the derived `deposit_applied_minor`. `restrict` additionally proves nothing else depends on
the view.

### The security posture across the drop — the risk point

A drop destroys the object's ACL, and a newly created object in `public` can pick up default
privileges. The migration therefore reproduces `20261201100000`'s posture explicitly —
`with (security_invoker = true)`, the identical comment, `revoke all … from anon, authenticated`,
`grant select … to authenticated` — and ends in a `do $verify$` block that **refuses to apply**
unless every one of these holds:

- every `rental_line_items` column is projected, and `deposit_applied_minor` exists;
- the view invents no column;
- `security_invoker` is set;
- `anon` holds **nothing**;
- `authenticated` holds **SELECT and only SELECT**.

`supabase/config.toml` is untouched and no `app`-schema exposure is involved.

## 4. Classification behaviour, before and after

Below-estimate distance reconciliation, negative amount:

|                                             | before                                    | after              |
| ------------------------------------------- | ----------------------------------------- | ------------------ |
| `row.distance_role` reaching the screen     | `undefined` — column absent from the view | `'reconciliation'` |
| `quote.discountMinor`                       | 4000                                      | **0**              |
| `quote.reversalMinor`                       | 0                                         | **4000**           |
| `rentals.discount_minor` (the books)        | 0                                         | 0                  |
| `quote.totalMinor` vs `rentals.total_minor` | equal                                     | equal              |

Above-estimate: an ordinary extra on both sides, unchanged. Zero-difference: neither, unchanged. A
genuine agreed discount: still a discount. A negative `correction`: **was** a discount on screen,
**now** a reversal — the books always said not-a-discount.

## 5. Forward-only discipline — verified

| Range                                   | Result                                                         |
| --------------------------------------- | -------------------------------------------------------------- |
| vs the Wave 2 successor `a8335de`       | **1 file, status `A`.** Zero `M`, zero `D`                     |
| vs the deployed staging head `8fcc1aca` | **14 files, all `A`** — the 13 Wave 2 migrations plus this one |

**No existing migration was modified or deleted.**

## 6. Verification

### Reported by the implementation

- `npx tsc -b --noEmit` clean; `eslint` 0 errors (1 pre-existing warning in an untouched file);
  `prettier --check` passes on all five TS/TSX files.
- `npx vitest run src/features/rentals --maxWorkers=1` — 39 files / 619 tests passed.
- Four relevant `supabase/tests` files — 72 tests passed, including `deposit-board.test.ts`, which
  asserts grants on this exact view across the drop and recreate.
- **Mutation verification, five mutations, each seen to fail and then restored:** reverting the
  migration to `select l.*` (2 failures, both star-guard tests); adding a probe column to
  `rental_line_items` in a later migration (1 failure — the recurrence scenario itself); removing
  `revision_no` from the row type (1); removing `'correction'` from the enum union (1); reverting
  `isReversal` (1 database + 2 unit failures).

### The star guard, and why it needs to read source

`pg_get_viewdef` expands `*` at definition time, so **the catalog cannot distinguish a star view
from an explicit one**. A catalog-only test would pass on a reintroduced star. The guard therefore
reads the _migration source_ for the last `create view` of this relation and fails on a star
projection. That reasoning is sound, and the mutation result confirms it: reverting to `select l.*`
failed only the two star-guard tests while the other ten still passed — because a star is correct
_today_ and only the source check catches the latent hazard.

### Collateral sweep

Every `create view` across all 233 base migrations was enumerated and the **last** definition of
each checked for a star over a relation that later gained columns:

| View                                             | Verdict                                                                                                                                                                                                                                          |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `public.rental_line_item_deposits`               | **The only live instance. Fixed here**                                                                                                                                                                                                           |
| `public.payment_ledger`, `public.invoice_ledger` | Stars are inside CTEs; both final select lists are explicit. **Safe**                                                                                                                                                                            |
| `public.rental_board_deposits`                   | `b.*` over `public.rental_board`, whose last definition **precedes** it. **Currently safe, structurally the same hazard** — if `rental_board` is ever extended, this view silently lags. Registered, not fixed; widening scope was out of bounds |
| `public.vehicle_fleet_pricing`                   | Dropped by `20261205100000:177`; `view-contract.test.ts` already pins that. **Not an issue**                                                                                                                                                     |

## 6a. Independent review — by a different reviewer than the implementer

**Verdict: would certify. No CRITICAL and no HIGH defect.** The review was briefed to find what the
implementation got wrong, not to confirm it, and it read the text rather than running it.

### What it confirmed, with its own evidence

- **Security posture across the drop: sound.** It reconstructed `20261201100000`'s original three
  statements and confirmed the new migration reproduces all three verbatim and in the same order,
  so the end state is identical — including `service_role` keeping the default ALL, which the
  original also had. No `alter default privileges`, no grant to `anon`, no grant to `PUBLIC`,
  `config.toml` untouched.
- **Column list: complete and correct.** It enumerated the columns independently from the migration
  history — 14 in the base table (`20260815100000:206-222`), plus `reverses_line_item_id` and
  `reversal_reason` (`20261126130000`), `revision_no` (`20261128120000`), `distance_role`
  (`20261203100300`) and `tax_selection_recorded` (`20261211110000`) — **19 in total**, with no
  drops or renames anywhere. The view projects exactly those 19 in table order plus
  `deposit_applied_minor`.
- **Classification: matches the books** for every case claimed, with the same negative-only
  condition and the same treatment of `reverses_line_item_id`.
- **Star-guard reasoning: correct.** `pg_get_viewdef` and `information_schema` both show the
  expanded list whichever way the author wrote it, so a catalog-only test cannot tell them apart.

### What it found, and what was done about it

| Severity         | Finding                                                                                                                                                                                                                                                                                 | Action                                                                                                                                                                                                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LOW (hardening)  | **The `anon` assertion checked a named grant, not effective privilege.** `role_table_grants` lists grants by grantee, so a grant to `PUBLIC` — which every role inherits — would not appear under `anon` and would slip past the lookup. The original `20261201100000` had the same gap | **FIXED** in `36d523d`. The block now uses `has_table_privilege('anon', …, 'SELECT')` and additionally refuses any grant to `anon` **or** `PUBLIC`. Verified the test harness creates the `anon` role, so the call cannot error                                  |
| LOW              | **A comment in `database.ts` was wrong about INSERT** — it claimed a client-set `revision_no` "would be overwritten on the way in". `app.bump_rental_line_item_revision` is **BEFORE UPDATE only** (`20261128120000:78`), so an inserted value would stick                              | **FIXED** in `36d523d`. Verified the trigger timing directly. The typing was right; only the rationale was wrong, and leaving the column out of `Insert` is in fact the _only_ thing keeping a client value out                                                  |
| MEDIUM (process) | "`scripts/test-baseline.json` is a seventh changed file, undisclosed"                                                                                                                                                                                                                   | **Not the implementation's.** That commit is mine — I set the baseline after the implementation committed, and the reviewer's brief predated it. Correctly flagged from what it could see. CI has since **confirmed the figure**, so it is no longer provisional |

### Two pre-existing divergences it found that this change does **not** fix

Both are screen-versus-books classification differences that exist independently of the frozen
view. **Neither is introduced here and neither is in scope**, but both are now registered:

1. **Reversal of a discount.** The reversal line is positive. The books net it against
   `discount_minor`; the screen leaves the discount at full value and puts the positive reversal
   into extras. **Totals agree, the discount figure does not.**
2. **Reversal lines of positive originals** go to the screen's reversal bucket while the books fold
   them into extras or subtotal. Documented as deliberate in `quoteFromLines`, but it is not
   literally "the same classification".

The review also noted that **PGlite cannot reproduce Supabase's default grants**, so the vitest
posture test is close to vacuous for the "drop reinstates ALL" scenario specifically. **The real
proof is the in-migration assertion running on the hosted push** — which is exactly why that
assertion was hardened rather than relaxed.

## 6b. Exact-SHA certification

|                         |                                                               |
| ----------------------- | ------------------------------------------------------------- |
| Certified commit        | `335162fd7e7ed6aad091ad33c2dac47f0be117c6`                    |
| CI run                  | **51688458435 — 11/11 jobs green**                            |
| Canonical inventory     | **324 files on disk / 324 run, 6,530 executed, 6,530 passed** |
| Failed · pending · todo | **0 · 0 · 0**                                                 |
| Shards reconciled       | 6 of 6, `reconciled: true`                                    |

The measured figure matched the arithmetic baseline exactly, so the provisional entry was confirmed
by measurement rather than merely assumed.

### Final certified head

|                      |                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------- |
| **Certified commit** | **`36d523de5044af2524d96acd9c5fb2b07829cc1c`**                                                     |
| CI run               | **51689290292 — 11/11 jobs green**                                                                 |
| Canonical inventory  | **324 / 324 files, 6,530 executed, 6,530 passed**, 0 failed, 0 pending, 0 todo, `reconciled: true` |

This head adds the two independent-review fixes. It changes no test count, so the measured
324/6,530 baseline stands unchanged — confirmed by measurement on this SHA as well as on
`335162f`.

**The hardened assertion was exercised, not merely written.** The _PostgreSQL concurrency and full
migration replay_ job passed on this commit, which replays all 234 migrations including this one's
`do $verify$` block. So `has_table_privilege('anon', …)` runs without erroring — the `anon` role
exists in the harness — and does **not** fire, which is the expected outcome for a view that takes
no `PUBLIC` grant by default.

## 7. What was NOT done

- **No remote or hosted command.** No `supabase db push`, no `--dry-run`, no deployment, no staging
  or production contact. **This migration has never been applied to any real project.**
- The full suite was not run and Docker was not started, by instruction. Untouched areas —
  invoicing, booking, billing — were not re-run.
- **No browser or manual acceptance.** The runtime claim is established by reading the call chain
  (`api.ts:477-486` → `queries.ts:313` → `RentalDetailPage.tsx:390`) and by a PGlite test that
  reads through the real view — **not** by signing in and looking at a screen.
- PGlite tracks a newer PostgreSQL major than Supabase runs. Star-freezing and the
  `create or replace view` append rule are long-standing PostgreSQL behaviour, but they were not
  confirmed on Supabase's exact version.

## 8. Production implication

**This defect is live in production today**, and it was live throughout the accepted Wave 1 release.
It misreports pricing classification to agencies — a distance settled below the estimate appears as
a discount the agency chose to give. Totals and invoices are unaffected, so there is no financial
loss; what is wrong is what the agency is told about its own pricing.

It is **not** a Wave 2 release blocker and was deliberately kept out of the Wave 2 candidate: fixing
it there would have expanded a reconciled thirteen-migration manifest to fourteen and mixed a Wave 1
financial correction into a Wave 2 release.
