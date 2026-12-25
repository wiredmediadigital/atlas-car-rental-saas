# PEVVY — Wave 2 authoritative migration manifest, 220 → 233

**Date:** 2026-12-24 · **Prepared by:** Claude Code, lead integration controller
**Application successor:** `a8335dec726c4915335d4735a4967beea394fe7b`
**Authority:** verification only. **No migration in this manifest has been applied to hosted
staging.** Nothing here authorizes applying one.

---

## 1. The boundary, stated exactly

|                                                   |                                                               |
| ------------------------------------------------- | ------------------------------------------------------------- |
| Deployed Wave 1 staging head                      | `8fcc1aca481f5c697229f3020550224a174f1434` = `origin/staging` |
| Migration files at that head                      | **220**                                                       |
| Migration files at the successor                  | **233**                                                       |
| Pending                                           | **exactly 13**                                                |
| Status of all 13                                  | **`A` — added**                                               |
| Previously applied migrations modified or deleted | **zero**                                                      |

`git diff --name-status -M 8fcc1aca a8335de -- supabase/migrations/` prints thirteen lines, every
one `A`. There is no `M`, no `D` and no `R`. `git diff --stat` for the same range reports **13 files
changed, 2,715 insertions, zero deletions**, which is the same fact arrived at a second way.

**This corrects an earlier figure of 231 / 11 pending**, recorded before the two remediation
migrations existed. Any document still saying 231, or 11 pending, is superseded by this one.

### Ordering is a contiguous tail, not an interleave

The last of the 220 applied files is `20270102130000_wave1_signed_agreement_delete_guard.sql`. The
first pending file is `20270103100000_wave2_deposit_policy.sql`. **Every pending filename sorts
after every applied filename**, so the 13 append to the ledger in the order below and none is
inserted between migrations staging has already run. That is what makes the upgrade in §4 a valid
rehearsal of the real one rather than an approximation of it.

---

## 2. The thirteen, in execution order

SHA-256 is of the **exact Git bytes** at `a8335de` (`git show HEAD:<path> | sha256sum`), not of a
working-tree file.

| #      | File                                                           | SHA-256                                                            |  Bytes |
| ------ | -------------------------------------------------------------- | ------------------------------------------------------------------ | -----: |
| 1      | `20270103100000_wave2_deposit_policy.sql`                      | `f724ad7c80cc92bb4c195b2e8635795e7b2a3cd0bcf98252bba2283e3ee19c6b` | 12,740 |
| 2      | `20270104100000_wave2_customer_eligibility.sql`                | `cd5a6c999169da3ce5d09e5cf8ddb61228124a18517ff8793e3f7f5aef077bdb` | 24,223 |
| 3      | `20270105100000_wave2_phone_identity.sql`                      | `8afa439446f5063d3771bc0b574e440b83ea0411d6ea29e4c71607d6363a8ab3` | 15,604 |
| 4      | `20270106100000_wave2_customer_phone_server_boundary.sql`      | `1f5d1b6c83d1f2673101c63885c004a07fbb1c39e9982647aa9a44a7a9e50b4a` | 11,679 |
| 5      | `20270106150000_wave2_booking_lead_phone_boundary.sql`         | `61d7e4e52113a1e0332afbf59b702dc2a7d05274d3b93e56024e2caa1868686c` |  2,437 |
| 6      | `20270107100000_wave2_booking_conversion.sql`                  | `79dc50e912263da84b3d61ca93584b5398bf38c2c9d836d07f8278fa58726287` | 15,421 |
| 7      | `20270108100000_wave2_deposit_draft_guard_compatibility.sql`   | `10c9613e2fb4b5642d316215653d5aeec3d9f58f061ca045723fddc4b984e714` |  2,777 |
| 8      | `20270109100000_wave2_public_booking_wrapper_contract.sql`     | `92861fbda7290b3e48ebddf6c016c4a2d2f4faa3d75c14558c30762b191bb04e` |  1,333 |
| 9      | `20270110100000_wave2_legacy_customer_import_policy.sql`       | `17edd5251d00112d834f76754fac3a853694a1d9005ff81340113398528a54a4` |  2,976 |
| 10     | `20270111100000_wave2_eligibility_billing_gate.sql`            | `f18d7fde6c7149f9712c557d53688ce1b5de97ccf1bbdf94929049131978cb8d` |  3,343 |
| 11     | `20270112100000_wave2_eligibility_closure_guard.sql`           | `cb1d1447001e72710bcf33322c9d11aa4d060d1e47591915d36734fb658d5021` | 11,387 |
| **12** | **`20270113100000_wave2_customer_import_authorization.sql`**   | `58baab4e1b4b7c9167f7790aae21ddcc8c52a4675e0dfd78c448da70824e7cae` | 16,943 |
| **13** | **`20270113110000_wave2_customer_edit_identity_boundary.sql`** | `1c9e327d024c8ac7c0a69231fa2eefec49d7b4a9f4662000eb77fa9d41693aad` |  8,175 |

---

## 2a. Checksum re-verification, 2026-12-25

Every row in the table above was re-computed from the certified tree and compared to the recorded
value:

|                                                 |               |
| ----------------------------------------------- | ------------- |
| Rows compared                                   | **13**        |
| Matched                                         | **13**        |
| Diverged                                        | **0**         |
| Manifest filename set vs the tree's pending set | **identical** |

The live ledger was re-read on the same date: **220 applied, zero divergence, pending exactly these
thirteen**, last applied `20270102130000`.

> A first attempt at this check extracted **zero** rows from the table because the row pattern had
> been reformatted, and reported "all checksums match" on an empty comparison. That result was
> discarded. The figures above come from a run that asserts the row count before comparing - a
> check that cannot tell you how many things it checked is not a check.

**The financial remediation's `20270114100000` is deliberately absent from this manifest** and must
not appear in the Wave 2 dry run.

---

## 3. The two additional remediation migrations

Files 12 and 13 did not exist when the earlier 11-migration figure was recorded. Both answer
findings raised against the previous candidate.

### 12 — `20270113100000_wave2_customer_import_authorization.sql`

**Purpose.** Closes finding D: _mandatory phone is not enforced at the server boundary._

The hole was structural rather than a missing check. `customer_import_create` is `SECURITY
DEFINER`, granted to `authenticated`, and inserts customers with a null identity pair. Because
`public.customers` does **not** carry `FORCE ROW LEVEL SECURITY`, that insert runs as the table
owner and the RLS policy demanding an identity never applies to it. Any staff member could
therefore create phone-less customers at will — which is precisely the rule the historical import
is _allowed_ to set aside, but was setting aside permanently and for everyone.

The migration makes the exception deliberate, attributable, scoped and expiring. It adds
`customer_import_sessions` with `FORCE RLS`, the RPCs `customer_import_session_open` and
`customer_import_session_close`, the private claim `app.customer_import_session_claim`, and rewrites
`customer_import_create` to require an open session **the caller themselves opened**.

Independently verified properties, each traced to the DDL: a second user cannot ride another's
session (the claim filters `opened_by = p_actor`); sessions expire and are capped at 480 minutes;
they are single-organization; no path clears `closed_at`, so none can be reopened or replayed; and
the claim is atomic — `select … for update limit 1` in the same transaction as the insert, so a
concurrent close or supersede re-evaluates the predicate and returns null.

It also registers the new table in `app.organization_purge_tables()` in child-before-parent order
and ends with a `DO` block that **raises, aborting the migration, if any of these is not true**: no
`anon` or `authenticated` INSERT grant on `customers`; the claim function not callable by clients;
`FORCE RLS` set on the sessions table; no client write grant on it; and the two purge lists
agreeing.

### 13 — `20270113110000_wave2_customer_edit_identity_boundary.sql`

**Purpose.** Hardens `customer_update_with_phone_identity` so an edit cannot **drop** an established
country-qualified identity, nor leave a **stale** pair behind a changed number — while leaving a
legacy record with no identity fully editable without being forced to acquire one.

Compatibility with existing data is total: no `customers` row can have a phone identity before Wave
2, because the columns are introduced by migration 3 and are deliberately never backfilled. Both new
refusal branches are therefore **inert for every record staging currently holds**.

The function is revoked from `public, anon, authenticated` and granted to `service_role` alone. Its
only caller is the `customer-phone-identity` Edge Function.

---

## 4. Disposable-PostgreSQL upgrade from the 220 boundary

A full replay from zero proves the migrations compose. It does **not** prove the upgrade an operator
would actually perform. This is that second proof, run separately.

**Method.** A throwaway database on a local native PostgreSQL 17.12 (loopback, passwordless, created
and dropped by the run). The **220 boundary files, exactly as they exist at `8fcc1aca`**, were
replayed first; the catalog was snapshotted; the 13 pending files were then applied one at a time in
ledger order; the catalog was snapshotted again.

|                      |                                                |
| -------------------- | ---------------------------------------------- |
| Boundary 220 applied | **116.7 s**, 2,436 catalog objects             |
| Pending 13 applied   | **12.7 s**, no failure, no manual intervention |
| Final                | 2,528 catalog objects                          |
| Result               | **UPGRADE 220 → 233 SUCCEEDED**                |

Per-file timings ranged from 504 ms to 4,016 ms; the slowest is file 2, the eligibility schema.

This is in addition to, not instead of, the full 233-migration replay, which runs as its own CI job
(_PostgreSQL concurrency and full migration replay_) and passed on both certified successors.

### Catalog delta: +95 / −3

| Added       |     |
| ----------- | --: |
| Tables      |   5 |
| Functions   |  27 |
| Grants      |  46 |
| Triggers    |  10 |
| Policies    |   5 |
| `FORCE RLS` |   2 |

**Tables:** `customer_eligibility_commitment_approvals`, `customer_eligibility_events`,
`customer_identity_decisions`, `customer_import_sessions`,
`rental_deposit_requirement_adjustments`.

**`FORCE RLS` is set on exactly two:** `customer_identity_decisions` and `customer_import_sessions`.
It is **not** set on `public.customers` — the fact that made file 12 necessary.

**Removed — three, every one a tightening or a replacement:**

| Removed                                            | Why                                                                                                   |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `public.customers` INSERT grant to `authenticated` | **Revoked.** Direct client inserts of customers are abolished; creation goes through the audited RPCs |
| `public.public_booking_create_lead/9`              | Replaced by the 11-argument contract (see §5)                                                         |
| `public.customer_usage/1`                          | Replaced; the new definition is `SECURITY DEFINER`                                                    |

Grants added break down as 35 to `postgres`, 7 to `service_role` and **4 to `authenticated`**.
**No grant to `anon` is added by any of the thirteen** — every `anon` occurrence across the set is a
`REVOKE` or a negative assertion.

---

## 5. Dependencies and ordering constraints

1. **The set is ordered and must be applied as one forward run.** File 12 rebuilds
   `app.organization_purge_tables()` on top of the list file 11 establishes; applying 12 without 11
   would register a list missing the eligibility tables.
2. **File 8 is the sequencing hazard.** `20270109100000` performs a bare
   `drop function public.public_booking_create_lead(...)` on the **9-argument** overload, with no
   `IF EXISTS`. From the moment that file is applied until the new `public-booking` Edge Function is
   deployed, **the live Wave 1 function is calling a function that no longer exists.** This is the
   entire reason the maintenance gate exists.
3. **File 13 depends on `find_customer_duplicates(uuid, text, text, jsonb, uuid)` from file 3.** Its
   `comment on` statement names that exact signature and would abort the migration on a mismatch.
4. External dependencies already present at the 220 boundary: `app.has_min_role`,
   `app.billing_require_write`, `app.role_rank`, `app.organization_purge_lists_agree`.

---

## 6. Transaction and partial-failure characteristics

**No file contains `begin`, `commit` or `rollback`.** None uses `CREATE INDEX CONCURRENTLY` or
`ALTER TYPE … ADD VALUE`, the two statement kinds that cannot run inside a transaction. The Supabase
CLI therefore wraps each file as a single transaction, and **a failure anywhere in a file leaves
that file's changes entirely unapplied**, with earlier files already committed.

> The qualifier matters: that guarantee is a property of applying the files **through
> `npx supabase db push`**. Pasting a file into the SQL editor statement by statement — which
> `CLAUDE.md` prohibits — would allow a partial application with no rollback.

### Re-run safety — forward, single application only

|                                                                               |                                                                |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Contains a bare `DROP` with no `IF EXISTS`                                    | **1** — file 8                                                 |
| Contain bare `CREATE TABLE/INDEX/POLICY/TYPE/TRIGGER` with no `IF NOT EXISTS` | **7** — files 1 (3), 2 (8), 3 (4), 4 (1), 5 (1), 7 (1), 12 (3) |
| Fully idempotent (`create or replace` only)                                   | files 6, 9, 10, 11, 13                                         |

**Eight of the thirteen will fail on a second application.** Because each is one transaction, such a
re-run changes nothing — it aborts. **Never re-run a partially applied set without reading the live
ledger first.**

Every file additionally ends in assertion logic that raises rather than proceeding on a wrong
precondition: **125 `raise exception` statements** across the thirteen, from 1 in file 8 to 27 in
file 2. These are deliberate fail-closed checks, not error handling.

---

## 7. Compatibility with existing Wave 1 staging records

Staging holds 46 rentals, 30 contracts, 100 invoices and 142 payments at the 220 boundary.

|                                |                              |
| ------------------------------ | ---------------------------- |
| Rows rewritten by the thirteen | **none**                     |
| Backfills performed            | **none**                     |
| New columns on existing tables | nullable, defaulting to null |

`customers.phone_e164` and `customers.phone_country_code` are **deliberately never backfilled**:
nothing in PostgreSQL can infer a country from a bare number, so inventing one would be fabricating
an identity. Every existing customer therefore remains a legacy record, and every new refusal branch
in file 13 is inert for all of them.

### Two compatibility checks to run on staging before applying — both read-only

Both arise from the independent database review and neither can be settled from the repository:

1. **Legacy reserved rentals with an uncollected deposit.** File 1 installs a checkout guard that
   refuses `reserved → active` when the available deposit is below `deposit_minor`. It applies to
   **every** reserved rental, including ones confirmed before the migration. Run
   the authoritative statement in `PEVVY_WAVE_2_STAGING_PREFLIGHT_20261224.md` §1 (**not** a bare `count(*)` of reserved rentals with `deposit_minor > 0` — that was a weaker query which ignores collected funds, funds committed to an authorized return, and waivers, and it produces false alarms) — a non-zero
   count means those rentals need a manager waive or adjustment before they can be handed over.
   **Severity depends entirely on that count**, which cannot be known from here.
2. **Owner-role `BYPASSRLS`.** The two `FORCE RLS` tables are written only by `SECURITY DEFINER`
   functions with no INSERT policy, which works only if the owning role bypasses RLS. Hosted
   Supabase `postgres` normally does, but that is unverified here. Run
   `select rolbypassrls from pg_roles where rolname = 'postgres';`. If it were false, session
   opening would fail — **fail-closed, not a hole** — but it would fail visibly during UAT.

---

## 8. What this manifest does not establish

- ~~That the 220 files equal what hosted staging has actually applied.~~ **This is now VERIFIED,
  not assumed.** On 2026-12-24 a read-only `supabase migration list --linked` against staging
  `yeklucfthspvejlkffln` was reconciled against the successor's file list:

  |                                                  |                                         |
  | ------------------------------------------------ | --------------------------------------- |
  | Remote applied                                   | **220**                                 |
  | In the boundary set but **not** applied remotely | **0**                                   |
  | Applied remotely but **not** in the boundary set | **0**                                   |
  | Remote rows with no local file anywhere          | **0**                                   |
  | Pending                                          | **exactly the 13 in §2**, in that order |

  The last applied migration is `20270102130000`. **The ledger is set-equal to the boundary with
  zero divergence**, so the manifest no longer rests on a premise at this point.

- Hosted role flags and hosted data, per §7.
- Anything about applying these migrations. **They have not been applied, and this document does not
  authorize applying them.**
