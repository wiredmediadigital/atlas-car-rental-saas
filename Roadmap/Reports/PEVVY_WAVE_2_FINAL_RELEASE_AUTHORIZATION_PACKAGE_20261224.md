# PEVVY — Wave 2 final release authorization package

> ## ⚠ SUPERSEDED FOR THE EXECUTION SEQUENCE - 2026-12-25
>
> The controlled deployment sequence, the restoration order, the preflight gate status and the
> proposed maintenance window now live in
> **`PEVVY_WAVE_2_EXECUTION_DIRECTIVE_20261225.md`**, which resolves the interaction between the
> replacement `public-booking` function and Data API availability. Where this document and that one
> differ on ordering, **that one is authoritative**.
>
> Candidates are unchanged: `a8335dec726c4915335d4735a4967beea394fe7b` and
> `533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`. The Wave 2 boundary is still **220 to 233, exactly
> thirteen migrations**; the financial remediation `36d523de5044af2524d96acd9c5fb2b07829cc1c`
> (234 migrations) is **excluded**.

**Date:** 2026-12-24 · **Prepared by:** Claude Code, lead integration controller
**Authority of this document:** verification and release **preparation**. It authorizes nothing.
**Nothing in Wave 2 is deployed.** No migration applied, no function deployed, no branch promoted.

> Prior Wave 1 release authorization **does not transfer** to Wave 2.

---

## 1. Verified candidate identities

**These supersede every earlier Wave 2 candidate.** The previous pair — `1909b4a2…` on
`integration/wave2-uat-remediation` and `70c10c40…` on `integration/wave2-maintenance-gate` — are
**withdrawn and must not be deployed**: the owner declined them (decision D-6) and the corrections
since then have changed the tree, the migration count and the test inventory.

|                          | Application successor                                                                 | Maintenance-gate successor                     |
| ------------------------ | ------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Branch                   | `integration/wave2-successor`                                                         | `integration/wave2-gate-successor`             |
| **Commit**               | **`a8335dec726c4915335d4735a4967beea394fe7b`**                                        | **`533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`** |
| **Tree**                 | `f1c31ddb7bf6f207a90822ec7572f41fd09c2cc9`                                            | `ed1e8accf94e2e6de3cf84e0a972b6d5cfc5e04c`     |
| Worktree                 | clean                                                                                 | clean                                          |
| local == origin          | yes                                                                                   | yes                                            |
| Migrations               | **233**                                                                               | **233**                                        |
| **Exact-SHA CI**         | **run 51676375340 — 11/11**                                                           | **run 51676486929 — 11/11**                    |
| Test files on disk / run | **323 / 323**                                                                         | **324 / 324**                                  |
| Tests executed / passed  | **6,512 / 6,512**                                                                     | **6,514 / 6,514**                              |
| Failed · pending · todo  | **0 · 0 · 0**                                                                         | **0 · 0 · 0**                                  |
| Shards reconciled        | 6 of 6                                                                                | 6 of 6                                         |
| Artifact                 | 226 files, SHA-256 `8a20146777b83cfba4839d7f6c42742a2111d6d0ef3b4417154fe3dddfa5c7cf` | **identical digest**                           |

Deployed Wave 1 baseline: `8fcc1aca481f5c697229f3020550224a174f1434` = `origin/staging`, 220
applied, **formally accepted by the owner (decision D-1)**.

**Ancestry:** the application successor descends from the deployed Wave 1 candidate; the gate
descends from the application successor — `a8335de` is an ancestor of `533bd66`, verified by
`git merge-base --is-ancestor`. Both are non-force fast-forward eligible from `origin/staging`.

The gate's artifact digest being **identical** to the application successor's independently confirms
the gate changes nothing in the shipped browser bundle: it is an Edge Function change only.

### How the inventory figures were obtained

**Measured from one completed integrated run, never summed from individual agent results.** The
first run on each successor was a _measurement_ run and **failed its inventory reconciliation on
baseline drift** — runs 51616198495 and 51616244276. Those failures are preserved as evidence and
**must not be described as green**. `scripts/test-baseline.json` was then set from the measured
figures and the exact-SHA runs above re-ran clean, with `reconciled: true`.

---

## 2. Migration verification

**233 total; exactly 13 added relative to Wave 1; all status `A` (added). Zero existing migrations
modified or deleted.**

> **This corrects the 231 / 11 figure carried by earlier revisions of this package.** Two further
> remediation migrations were added after that figure was recorded.

The per-file manifest — filenames in execution order, SHA-256 of exact Git bytes, purposes,
dependencies, transaction and partial-failure characteristics, the full catalog delta, and the
disposable-PostgreSQL upgrade from the real 220 boundary — is now a document of its own:

**`Roadmap/Reports/PEVVY_WAVE_2_MIGRATION_MANIFEST_20261224.md`**

Summary of what it establishes:

|                                            |                                                                                  |
| ------------------------------------------ | -------------------------------------------------------------------------------- |
| Pending set                                | 13, a **contiguous tail** — every pending filename sorts after every applied one |
| Upgrade 220 → 233 on disposable PostgreSQL | **SUCCEEDED**; 116.7 s for the boundary, 12.7 s for the thirteen                 |
| Catalog delta                              | **+95 / −3**; 5 tables, 27 functions, 10 triggers, 5 policies, 2 `FORCE RLS`     |
| Grants to `anon` added                     | **zero** across all thirteen                                                     |
| Notable removal                            | the `authenticated` INSERT grant on `public.customers` is **revoked**            |
| Transaction shape                          | no file contains `begin`/`commit`; the CLI wraps each as one transaction         |
| Re-run safety                              | **8 of 13 are non-idempotent.** Forward, single application only                 |

**Dependency security:** `npm audit` and `npm audit --omit=dev` both report **0 vulnerabilities**;
the deployed Wave 1 lockfile likewise. **No new advisory.** The only dependency delta is one
production addition, `libphonenumber-js ^1.13.19`, pinned identically in the Edge Functions.

---

## 3. THE CRITICAL SEQUENCING FACT — read before planning anything

**The maintenance gate branch cannot be the final staging state, and must never be promoted.**

| Tree                            | `supabase/functions/public-booking/index.ts` | RPC arity        |
| ------------------------------- | -------------------------------------------- | ---------------- |
| Wave 1, **currently deployed**  | 314 lines                                    | **9 arguments**  |
| Application successor `a8335de` | **322 lines** (12,370 bytes)                 | **11 arguments** |
| **Gate successor `533bd66`**    | **5 lines — a 503 stub** (317 bytes)         | none             |

Migration `20270109100000` **drops the 9-argument overload** that the live function calls. From the
moment the migrations are applied until the new function is deployed, the public booking POST path
is broken. That is what the gate exists to cover, turning an error into a controlled
`503 + Retry-After: 3600`.

But the gate is a **descendant of the application successor**, and its tree carries the stub.
**Fast-forwarding `staging` to `533bd66` would succeed silently and leave public booking permanently
at 503**, because the real 11-argument function exists only on `a8335de`. Git will not stop anyone:
the fast-forward is legal. Nothing but this instruction prevents it.

Because the instruction alone is not a control, **the gate branch now carries
`DO-NOT-PROMOTE-THIS-BRANCH.md` at its root**, and its `scripts/test-baseline.json` repeats the
hazard in the `_recordedFor` field, so the warning is encountered by anyone reading either file.

**Therefore:** the gate is deployed as an **Edge Function only**, from the gate branch's function
source. The **frontend promotion target is `a8335dec726c4915335d4735a4967beea394fe7b`**. The gate is
removed by deploying the real `public-booking` function over it — there is no switch, and no other
way off it.

**Exact temporary Edge Function source manifest** (SHA-256 of Git bytes at `533bd66`):

| File                                                               | SHA-256                                                            | Bytes |
| ------------------------------------------------------------------ | ------------------------------------------------------------------ | ----: |
| `supabase/functions/public-booking/index.ts`                       | `35829818ecbb06670c1184c3caaebec0797844e630332e2697774b27189e1836` |   317 |
| `supabase/functions/_shared/public-booking-maintenance-gate.ts`    | `f9a7a0053ae012fe2df3133a5feb0de9f2dbd3037d7a1671a37836462a2f7568` |   909 |
| `supabase/functions/tests/public-booking-maintenance-gate.test.ts` | `54b17711c120371a841feaa0f93815a4a013c3a761305a17fd1fcd6da60c1852` | 1,083 |

The gate has **no database, network or environment dependency**: it answers `503` with
`Retry-After: 3600`, `Cache-Control: no-store` and CORS headers, and `204` to `OPTIONS`. That is
what makes it safe against both the Wave 1 and the Wave 2 schema.

> Standing invariant, unchanged: **a booking page answering 503 is never a reason to move a tenant
> boundary or restore schema exposure.** `app` stays unexposed regardless.

---

## 4. Edge Function deployment is load-bearing

**Pushing migrations does not deploy Edge Functions.** Wave 2 changes exactly two slugs:

| Slug                          | Status                             | Consequence if not deployed                                                                 |
| ----------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------- |
| **`customer-phone-identity`** | **NEW — never deployed**           | **Every staff customer create and update fails at runtime** as "could not reach the server" |
| `public-booking`              | modified, 9 → 11 argument contract | public booking POST broken from migration until deployment                                  |

`customer-phone-identity` is **absent from the deployed Wave 1 tree** — verified directly. It is
authenticated-only (Bearer required, `auth.getUser()`, `aal2`, active-membership recheck under the
caller's JWT, with role and billing re-verified server-side in the RPCs), so this is a
**availability** dependency, not a public-surface exposure.

**Both hygiene items previously recorded here are now closed on this successor:**
`supabase/config.toml:601-602` carries `[functions.customer-phone-identity]` with
`verify_jwt = true`, and `supabase/functions/tests/edge-function-wrappers.test.ts` now exists and
contributes 17 tests. `config.toml:13` still reads `schemas = ["public", "graphql_public"]` —
**`app` remains unexposed.**

---

## 5. Commercial scope — verified against implementation, not roadmap prose

Substantially real and **database-enforced**, holding against raw PostgREST rather than relying on
the UI.

| Area                              | Verdict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Automatic deposit policy**      | **PRESENT.** Agency default frozen at confirmation by trigger; manager adjust/waive RPC gated on role + billing + `reserved`-only + reason; checkout blocked by a **table** trigger (covers raw PostgREST); deposit liability partitioned by payment purpose; no retroactive backfill anywhere                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **Customer eligibility**          | **PRESENT**, but **not for the reason an earlier revision of this document gave.** Real four-value enum. The migration's column-level `revoke update (eligibility_state)` **does nothing on its own**: `authenticated` holds a **table-level** UPDATE grant on `customers` (`20260813090600_rls.sql:67`) that a column revoke cannot undo, and `20270113110000:156` depends on that grant still being there. **The authoritative control is the trigger `customers_guard_eligibility_state`** (`20270104100000:101-134`), which refuses the UPDATE unless a matching unapplied `customer_eligibility_events` row exists in the same transaction written by the same actor -- and PostgREST cannot span transactions, so a direct client UPDATE cannot satisfy it. The insert guard (`:139-163`) refuses creating a customer in any state but `can_rent`. Those two, plus the in-RPC role checks, are what hold; DNR requires admin; commitment guard on **both** `rentals` and `rental_drivers`, re-checked in conversion; append-only event log; existing obligations explicitly preserved (guard fires only on _entry_ into reserved/active) |
| **International phone identity**  | **PRESENT**, with one gap in §6. Server-side E.164 validation plus DB check constraints plus triggers refusing any non-`service_role` write of the identity pair; duplicate detection is read-only and returns rows only — **no auto-merge construct exists anywhere**; every match path requires a recorded human decision in the repo's **only** `force row level security` table                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| **Public booking and conversion** | **PRESENT.** Writes land in `booking_leads`, never a rental; conversion re-reads the vehicle `for share` and **re-prices from the vehicle, never from the lead**; availability re-checked; eligibility enforced twice; duplicate conversion serialized by `select … for update` before the status read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **Eligibility governance**        | **PARTIAL — see §6.** Management-only and audited hold; "protected reasons" is a six-value taxonomy, not a privileged classification; retention/legal-hold is explicitly owner-deferred in source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Expenses**                      | **PRESENT, but frontend-only.** The breakdown RPC is **pre-existing (August 2026)**; **none of the 11 Wave 2 migrations touches expenses.** Release notes must not present this as Wave 2 database work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

---

## 6. Findings A-L - dispositions on this successor

**None was a code-quality nit; all were verified directly.** Every disposition below was re-checked
against this successor, not carried forward on trust.

| #   | Severity                  | Finding                                                                                                                                                            | Disposition on `a8335de`                                                                                                                                                                                                                                                           |
| --- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | **CRITICAL (sequencing)** | The gate ships a 503 stub and must never be promoted                                                                                                               | **Designed around** in sections 3 and 7, and now backed by a file in the gate tree rather than by instruction alone. Not a defect - a property that makes ordering load-bearing                                                                                                    |
| B   | **HIGH (deployment)**     | `customer-phone-identity` is a new, never-deployed slug                                                                                                            | **Sequenced** at step 13a. Config and wrapper-test hygiene now **closed** (section 4)                                                                                                                                                                                              |
| C   | MEDIUM                    | `src/types/database.ts` not regenerated; call sites bypassing TypeScript                                                                                           | **CLOSED.** Owner decision D-3. Types corrected against the migrated schema and **pinned by `supabase/tests/wave2-type-contract.test.ts` (30 tests)**, which replays all 233 migrations and compares every hand-authored row type against `information_schema`. The casts are gone |
| D   | MEDIUM                    | **Mandatory phone not enforced at the API.** `customer_import_create` is `SECURITY DEFINER`, granted to `authenticated`, and `public.customers` has no `FORCE RLS` | **CLOSED.** Owner decision D-2 (ENFORCE). Migration 12 makes the import a manager-opened, caller-scoped, expiring session. Independently verified not to be a standing bypass - see 6a                                                                                             |
| E   | MEDIUM                    | Eligibility audit history writable and manager-readable but **displayed nowhere**                                                                                  | **CLOSED.** `customer-eligibility-history.test.tsx` covers the new surface; confidential text is requested only when the viewer is a manager, matching the RLS                                                                                                                     |
| F   | MEDIUM                    | "Protected reasons" is a constrained taxonomy, not a privileged classification                                                                                     | **CLOSED as a documentation defect**, reconciled in Track D below. No classification policy was invented                                                                                                                                                                           |
| G   | MEDIUM                    | Deposit enforcement **unpinned by regression tests**                                                                                                               | **CLOSED.** `supabase/tests/deposit-policy-regression.test.ts` (24 tests)                                                                                                                                                                                                          |
| H   | LOW                       | `convert_booking_lead` overload mismatch                                                                                                                           | **CLOSED.** `ConvertBookingLeadArgs` is a three-arm discriminated union matching the three SQL overloads - **not** flattened to an all-optional interface                                                                                                                          |
| I   | LOW                       | Non-idempotent migrations                                                                                                                                          | **Operational note, widened:** it is **8 of 13**, not 2 of 11. Manifest section 6                                                                                                                                                                                                  |
| J   | LOW                       | Expense CSV header omits category and supplier filters                                                                                                             | Cosmetic. Backlog                                                                                                                                                                                                                                                                  |
| K   | MEDIUM (UAT-affecting)    | Wave 2 database refusals not mapped client-side                                                                                                                    | **CLOSED.** `src/lib/supabase/errors.ts` now maps the deposit-block and eligibility refusals to sentences naming the real reason                                                                                                                                                   |
| L   | LOW                       | Checkout not pre-gated client-side                                                                                                                                 | **CLOSED.** `checkoutDepositReadiness` mirrors the table trigger; the database remains the authoritative backstop and the UI does not loosen it                                                                                                                                    |

**Security invariants all hold:** `config.toml` exposes only `public, graphql_public`; **no grant to
`anon` anywhere in the thirteen**; `20270109100000` conforms to the public-wrapper pattern with
invoker rights and `search_path = ''`.

---

## 6a. Independent security and regression review

Three reviews ran **against the integrated successor**, not against individual agent patches or
feature summaries: a security review, a database and RPC-contract review, and a frontend and
regression review. Every material finding below was **re-verified against the DDL or the source
before being accepted or rejected**.

### Corrections the reviews made to my own records

- **I had recorded that the three eligibility RPCs are `prosecdef = false`.** That was wrong - a
  Wave 1 fact carried into a Wave 2 context. `customer_eligibility_transition`, `_reinstate` and
  `_approve_commitment` are **`SECURITY DEFINER` and granted to `authenticated`**; their protection
  is the in-function role, aal2 and billing checks, and migration 10 _raises unless_ they are
  definer. The catalog dump from the 220-to-233 upgrade confirms the reviewer.
- The frontend review surfaced an area where a correction I then wrote contained **a real bug**: I
  compared two `normalisePhoneE164` results with `===`, which compares object references and is
  always false. The test written alongside it caught that; it now compares `.e164`.

### Confirmed and corrected in this candidate

| Severity | Finding                                                                                                                                                                                                                                                                              | Action                                                                                                                                                                                        |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MEDIUM   | **The edit form promised what the server refuses.** Clearing the phone on a customer with an established identity, and re-spacing an already-validated number, both passed client validation and were then refused by `customer_update_with_phone_identity` (`20270113110000:84-96`) | **FIXED.** The schema now refuses both on the field, with a sentence saying which                                                                                                             |
| MEDIUM   | **Every refusal from `customer-phone-identity` arrived as one sentence about the phone country.** A billing-restricted agency, a user without the second factor and a concurrent edit were all reported as a phone problem, on a form where no phone had been touched                | **FIXED.** The function's own message and status now map to the error kind the app branches on, following the existing `gps-provider` and `mfa-reset` pattern. 5 new tests, mutation-verified |

### Confirmed, NOT release-blocking, registered for owner decision

| Severity | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Why it is not folded into this candidate                                                                                                                                                                                                                                                                                               |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HIGH** | **`rental_line_item_deposits` is a frozen `select l.*` view.** Created at `20261201100000`; `distance_role` was added to `rental_line_items` at `20261203100300` and `tax_selection_recorded` at `20261211110000`, so **neither is returned**. `pricing.ts:349` reads `row.distance_role === 'reconciliation'` to classify a below-estimate distance reconciliation as a reversal, so **that classification never fires on screen** while `app.recalculate_rental_totals` does count it. Totals agree; the classification the screen reports does not. The code's own comment states the invariant being broken - that the screen and the books report the same thing | **Pre-existing Wave 1 defect, not a Wave 2 regression.** Fixing it needs a new migration recreating the view plus a type correction - a fourteenth migration, expanding a reconciled manifest and mixing a Wave 1 financial fix into a Wave 2 release. **Recommend a separate small remediation.**                                     |
| MEDIUM   | **`plan_allows_public_booking` is called as a `public` RPC but exists only in `app`** (`20261113100100:133`), which PostgREST does not expose. The call returns `PGRST202`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | **Fails open.** `const allowed = entitlement.data ?? true` and the error is never rendered, so no screen breaks - but **the plan entitlement gate for public booking is dead code** and no agency is ever shown the upgrade notice. Pre-existing. Needs a `public` wrapper following the CLAUDE.md pattern - **never schema exposure** |
| MEDIUM   | **CSV-imported customers are not linked to the authorization that allowed them.** The session id is claimed and null-checked but never stored on the row; the session keeps only an `imported_count`. There is no row cap                                                                                                                                                                                                                                                                                                                                                                                                                                             | Audit attribution, not privilege. Needs a column or a per-row audit event, so a schema change                                                                                                                                                                                                                                          |
| MEDIUM   | **An agency that has ever used identity or eligibility features can never be purged.** The fail-closed hold is correctly wired into both chokepoints, but **no clearance capability exists**                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Already recorded in source as owner-deferred. An erasure-request and retention-policy question, not a code defect                                                                                                                                                                                                                      |
| MEDIUM   | A **billing-restricted agency cannot flag a dangerous customer**, because migration 10 puts the billing gate on the eligibility RPCs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | A deliberate policy with a safety consequence. Owner's call                                                                                                                                                                                                                                                                            |
| LOW      | **A demoted manager keeps import authority until their session expires** (up to 8 hours): the claim checks `opened_by`, not the opener's current role                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | One-predicate change in `app.customer_import_session_claim`; needs a migration                                                                                                                                                                                                                                                         |
| LOW      | **Cross-tenant state oracle.** `customer_eligibility_reinstate` and `_transition` read and lock a customer row _before_ the membership check, so error codes differ by the foreign customer's state. Requires a guessed UUID (122 bits of entropy)                                                                                                                                                                                                                                                                                                                                                                                                                    | Information disclosure requiring an unguessable identifier. Fix is to check membership first and return one error for "not found" and "not allowed"                                                                                                                                                                                    |
| LOW      | The **column-level `revoke update (eligibility_state)`** does nothing - `authenticated` holds a table-level UPDATE grant that a column revoke cannot undo. The **trigger is the only real control**, and it is sound                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The comment claims a second layer that does not exist. Correct the comment; do not rely on the revoke                                                                                                                                                                                                                                  |
| LOW      | `fetchLeads` ends in a double cast that discards checking of the select string and the embedded relation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Narrow and pre-existing in shape; a `.returns<>()` or a runtime guard would be better                                                                                                                                                                                                                                                  |

### Checked and found sound

Protected-reason confidentiality and tenant isolation; the `app` schema boundary across all ten Edge
Functions; the import session's resistance to riding, replay, cross-organization use and races;
customer identity read and write boundaries; **all seven** legacy-customer-edit requirements;
existing contractual obligation fulfilment for a customer restricted mid-rental; deposit
availability and checkout enforcement; and **no Wave 1 financial or document regression** - the
Wave 1 surface is not in the delta at all.

---

## 7. Coordinated release sequence

Each step carries its own stop condition. **Any failure halts at that step.**

1. **Fresh owner authorization** naming both exact SHAs. Wave 1's authorization does not carry.
   1b. **Run the two outstanding read-only staging checks**, verbatim from
   `PEVVY_WAVE_2_STAGING_PREFLIGHT_20261224.md` §1 and §2. Both are `select`-only. **Neither has
   been run, and both can change the plan.**

   - **Deposit availability for existing reservations**, using `app.rental_deposit_position`.
     **Do not substitute a count of `reserved` rentals with `deposit_minor > 0`** — that was the
     weaker query an earlier revision proposed, and it does not establish an uncollected deposit.
     It ignores funds already collected, funds committed to an authorized return, and waived
     requirements, so it produces false alarms. A non-zero `would_be_blocked` means those
     reservations cannot be handed over after the migrations until a manager waives or adjusts,
     and their references belong in the window plan.
   - **Owner-role `BYPASSRLS`** for `customer_identity_decisions` and `customer_import_sessions`.
     The disposable-PostgreSQL rehearsal cannot answer this: its owner is a local superuser, which
     masks a missing `BYPASSRLS` entirely. If the hosted owning role does not bypass RLS, opening
     an import session fails — fail-closed, but it would fail during UAT.

2. **Backup policy compliance and named recovery operator.** Staging policy is daily physical
   backups; `pitr_enabled` is **false**, so granularity is the daily backup and **Storage objects,
   Edge Functions and Auth configuration are not covered by it**.
3. **Reconcile staging configuration and external writers.** Re-verify exposed schemas, auth
   restrictions, scheduled workflows, Stripe state and Edge writers. _Do not rely on Data API
   isolation alone_ — Edge Functions use the service role and bypass PostgREST entirely.
4. **Agree the maintenance window and containment plan.** Public booking will be unavailable from
   step 5 until step 13 completes.
5. **Deploy the certified maintenance gate as an Edge Function only** —
   `npx supabase functions deploy public-booking` from the **gate** worktree. **Do not promote the
   gate branch.**
6. **Verify the gate on the real endpoint:** live POST → **503 with `Retry-After: 3600`**;
   `OPTIONS` → 204 with CORS; `Cache-Control: no-store`; and **no booking side effect** — confirm no
   new `booking_leads` row. Record the ACTIVE version and bundle digest.
7. **STOP if gate verification fails** — and recover with the **WAVE 1** function, never the Wave 2
   one. See §7.3, which corrects a defect in an earlier revision of this package.
8. **Establish Data API isolation and every other writer barrier**, as in the Wave 1 release.
9. **Verify isolation effective** (`PGRST002`), then **drain > 400 s**.
10. **Recheck** live ledger (220), open transactions, idle-in-transaction, and containment.
11. **Apply exactly the 13 certified migrations** by `npx supabase db push` after `--dry-run`, from
    the application successor worktree. Never the SQL editor, never MCP `apply_migration`. Confirm
    the dry run lists **exactly 13**, matching the manifest filenames and order, and no Wave 1 or
    unexpected migration.
12. **Verify the ledger reads 233**, 0 missing, 0 divergent, 0 remote-only, and spot-check the new
    protections. **Verify the controls that actually enforce, not the column revoke:**

    | Check                                        | What to confirm                                                                                                                 |
    | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
    | `customers_guard_eligibility_state` trigger  | **present and enabled** on `public.customers`. This is the real eligibility control                                             |
    | `customers_guard_eligibility_insert` trigger | present                                                                                                                         |
    | The three eligibility RPCs                   | present, `prosecdef = true`, granted to `authenticated`                                                                         |
    | `customer_eligibility_events`                | RLS enabled; **only** grant is SELECT to `authenticated`; the management-read policy exists                                     |
    | Deposit freeze and checkout triggers         | `rentals_freeze_deposit_default`, `rentals_require_deposit_before_checkout`, `rentals_guard_frozen_deposit_requirement` present |
    | Purge guard                                  | `app.wave2_eligibility_records_block_purge` present and not callable by `anon`, `authenticated` or `service_role`               |
    | `FORCE RLS`                                  | set on `customer_identity_decisions` and `customer_import_sessions`                                                             |
    | Eligibility enum                             | the four values present                                                                                                         |

    **Do NOT record "`update (eligibility_state)` revoked from all roles" as a passing check.** It
    is not true, it was never true, and treating it as a control hides the fact that the trigger is
    the only thing standing between a client and that column.

13. **Deploy `customer-phone-identity` ONLY** — the new slug. Staff customer create and update
    depend on it and it has no legacy fallback. **Do not deploy `public-booking` yet.** Verify the
    slug is ACTIVE and that its `verify_jwt` is `true`.

    > **The gate stays up.** Replacing it is step 17, after the frontend is verified — see §7.0
    > "Controlled reopening". An earlier revision of this plan removed the gate here, at step 13b,
    > **before** the frontend was promoted. That would have reopened public booking to real
    > visitors while the bundle still being served was the Wave 1 one.

14. **Promote the frontend by non-force fast-forward to
    `a8335dec726c4915335d4735a4967beea394fe7b`** — the application successor, **never
    `533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`**. Verified possible: `origin/staging` is an
    ancestor of the successor, so no force is needed and none is permitted.
15. **Verify the served artifact by content**, not by chunk-name parity with a local build:
    Hostinger rebuilds from the branch. Confirm Wave 2 strings are served and assets return
    `application/x-javascript`, not the SPA fallback.
16. **Restore access controls.** Restore the Data API to **`public` only** — never `app`, and do
    not add `graphql_public` to "recover" booking. Confirm by probing the live endpoint: a request
    with `Accept-Profile: app` must answer **`PGRST106`** with the hint
    _"Only the following schemas are exposed: public"_.
17. **Deploy the real `public-booking` function over the gate — the controlled reopening.** Only
    after §7.0 conditions 1 to 5 all hold. From the **application successor** worktree, never the
    gate worktree.
18. **Post-restoration reconciliation:** anonymous denied (expect `42501 permission denied for
table customers`, which is the verified pre-release behaviour), `app` unreachable, auth
    restrictions, storage policies, billing ledger, and a live public booking submission creating
    exactly one lead.
19. **Hand back for consolidated owner UAT.** Do not claim acceptance.

### 7.0 Controlled reopening — the gate is the LAST thing removed

**The temporary maintenance gate remains effective until every one of these is true**, verified in
order, with no overlap and no anticipation:

|     | Condition                                              | How it is verified                                                                                                                                                            |
| --- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **All thirteen migrations applied and verified**       | Live ledger reads **233**, 0 missing, 0 divergent, 0 remote-only, and the step 12 control table above passes                                                                  |
| 2   | **`customer-phone-identity` deployed and verified**    | `supabase functions list` shows it **ACTIVE** with `verify_jwt = true`                                                                                                        |
| 3   | **The exact application successor promoted**           | `origin/staging` reads `a8335dec726c4915335d4735a4967beea394fe7b` — never the gate SHA                                                                                        |
| 4   | **Hostinger has completed its deployment**             | the host has finished rebuilding **from the branch**; a chunk name from a local build is not evidence, because Hostinger rebuilds                                             |
| 5   | **Served frontend and staging configuration verified** | the served bundle carries Wave 2 content **by string**, assets return a JavaScript content type rather than the SPA HTML fallback, and the Data API exposes **`public` only** |

**Only then**, as the final step, deploy the real `public-booking` function over the gate. That
deployment is the reopening: there is no switch and no other way off the gate.

### 7.0a Containment: the Data API is NOT the boundary

**Do not treat Data API isolation as sufficient containment.** It stops PostgREST. It stops nothing
else, and three of those "nothing else" paths are live on this project:

| Path                                         | Why Data API isolation does not cover it                                                                                                                                                                                                        |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Edge Functions holding the service role**  | They connect with the service key and **bypass PostgREST entirely**. Seven functions are deployed on staging today. Turning the Data API off leaves every one of them able to read and write                                                    |
| **Direct PostgreSQL connections**            | Verified on 2026-12-24: the project's database network restriction is **`0.0.0.0/0` and `::/0`** — open to the world — and **SSL enforcement is off**. Anyone holding database credentials can connect from anywhere regardless of the Data API |
| **Scheduled jobs and external integrations** | The nightly closure workflow and the Stripe webhook reach the project by their own routes                                                                                                                                                       |

Containment during the window therefore means, in addition to Data API isolation: **the gate
answering 503 on the public surface**, no Edge Function deployment mid-migration other than the
sequenced ones, and a drained connection check before step 11. Record each separately; do not let
one stand in for the others.

### 7.1 Stale Wave 1 browser clients

A staff member with the Wave 1 bundle open during the window will hold code that calls the old
contracts. Steps 8–9 disconnect them; after step 16 a reload serves the Wave 2 bundle. **A stale tab
left open across the window can issue requests against the new schema** — the server-side guards
refuse anything invalid rather than corrupting state, but the window should be short and staff
should be told to reload.

### 7.3 CORRECTION — recovery before database mutation must use the WAVE 1 function

**An earlier revision of this package was wrong, and this corrects it.** It instructed that if gate
deployment or verification failed, the **Wave 2** `public-booking` function should be redeployed to
restore service.

**That would have broken public booking.** At that point **no migration has been applied**: the
database still carries the Wave 1 schema, whose `public_booking_create_lead` takes **9 arguments**,
while the Wave 2 function calls it with **11**. Every submission would fail on signature resolution
— a worse outcome than the 503 the gate exists to provide.

**NEVER deploy the Wave 2 eleven-argument function against the Wave 1 database, under any
circumstance, including as recovery.**

**The correct recovery, verified available:** the Wave 1 implementation is archived at
`8fcc1aca481f5c697229f3020550224a174f1434` — `supabase/functions/public-booking/index.ts`, 314
lines, 9-argument call, with its four `_shared` dependencies (`public-booking.ts`,
`public-booking-rates.ts`, `booking-lead-email.ts`, `team-email.ts`). Deploy that tree's function to
return to the pre-window state.

| Database state                                 | Compatible `public-booking` function                 |
| ---------------------------------------------- | ---------------------------------------------------- |
| Wave 1 schema, 220 migrations (before step 11) | **Wave 1 function only** (9-arg), or the gate's 503  |
| Wave 2 schema, 233 migrations (after step 11)  | **Wave 2 function only** (11-arg), or the gate's 503 |

**The gate's 503 is the only configuration safe against BOTH states.** That is why it is retained
from step 5 until the database, the `customer-phone-identity` function and the hosted frontend are
all verified compatible, and why the real Wave 2 `public-booking` is deployed only at the controlled
reopening stage (step 13b) and never earlier.

**The maintenance gate branch must never be promoted as the application branch** (§3).

### 7.2 Partial-failure handling

| Failure point                                        | Required response                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gate verification (step 6)                           | **Redeploy the WAVE 1 function** (§7.3) — never Wave 2. Abandon the window. **No database change has occurred**                                                                                                                                                                                         |
| Migration _n_ of 13 fails                            | Postgres rolls back that migration only. The ledger sits at 220 + (n−1) — a **valid forward-only state**. **STOP.** Keep containment. **Do not re-run the set** — **eight of the thirteen** are non-idempotent and will fail on a second application. Reconcile the ledger and seek fresh authorization |
| `customer-phone-identity` deployment fails (step 13) | **Keep the gate in place.** Do not promote the frontend. Public booking stays at 503, which is the designed safe state. Staff customer create and edit stay broken until it deploys                                                                                                                     |
| Frontend verification fails (§7.0 condition 5)       | **Do not deploy the real `public-booking`.** The gate stays up. Fix the frontend first; reopening on an unverified bundle is the failure this ordering exists to prevent                                                                                                                                |
| Frontend promotion or build fails                    | Database and functions are ahead of the bundle. Keep containment, fix forward                                                                                                                                                                                                                           |
| Restoration verification fails                       | Re-establish containment, preserve evidence, report. **No service reopening before verification passes**                                                                                                                                                                                                |

**Never:** destructive rollback, `supabase migration repair`, backup restoration to undo a
successful migration, or creating a recovery project — none without separate explicit authorization.

---

## 8. Outstanding owner decisions

Findings C, D, E, F, G, H, K and L are **closed on this successor** (section 6). What remains:

| #   | Decision                                                                                                                                                       | Consequence of deciding either way                                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **The maintenance window.** Public booking is unavailable from step 5 to step 13b                                                                              | Still TBC. Nothing can be scheduled without it                                                                                                            |
| 2   | **The frozen `rental_line_item_deposits` view (HIGH, section 6a).** Fix it as a separate small remediation, or fold a fourteenth migration into this candidate | Folding it in **expands a reconciled manifest and forces full recertification**. The recommendation is to keep it separate; totals are correct either way |
| 3   | **`plan_allows_public_booking` has no `public` wrapper (MEDIUM).** The plan entitlement gate for public booking is dead code                                   | Needs a wrapper migration. **Never recover this by exposing the `app` schema**                                                                            |
| 4   | **Staff-run CSV imports under a manager's window.** Today the claim requires `opened_by = actor`, so a manager must run the import themselves                  | One-predicate change. Loosening it widens who can create phone-less customers                                                                             |
| 5   | **Import-session audit attribution and a row cap** (MEDIUM, section 6a)                                                                                        | A schema change. Without it you cannot tell which customers a given authorization created                                                                 |
| 6   | **Demoted-opener window** (LOW): require current manager role in the claim, not just `opened_by`                                                               | One-predicate change                                                                                                                                      |
| 7   | **Eligibility purge clearance** (MEDIUM): an agency that has used these features cannot be purged                                                              | Blocks account closure for such agencies until a clearance capability exists                                                                              |
| 8   | **Billing-restricted agencies cannot flag a dangerous customer** (MEDIUM)                                                                                      | A safety-versus-collections trade-off that only the owner can set                                                                                         |
| 9   | **`customer_create_with_identity_decisions` is declared but unreachable** from the client                                                                      | Remove the declaration, or give it a caller                                                                                                               |
| 10  | **`booking_leads` pricing columns are frozen by judgement, not by trigger**                                                                                    | Accept, or add a guard                                                                                                                                    |

**Any source or lockfile change creates a new candidate requiring fresh certification and fresh
authorization.** Both successors are frozen and certified as they stand.

---

## 9. Status

| State                         | Application successor                                    | Maintenance-gate successor                               |
| ----------------------------- | -------------------------------------------------------- | -------------------------------------------------------- |
| Implemented                   | yes                                                      | yes                                                      |
| Independently reviewed        | **yes** - security, database/RPC, frontend/regression    | inherits the application review                          |
| **Certified**                 | **11/11 exact-SHA CI, run 51676375340**                  | **11/11 exact-SHA CI, run 51676486929**                  |
| Canonical inventory           | **323 files / 6,512 tests**, 0 failed, 0 pending, 0 todo | **324 files / 6,514 tests**, 0 failed, 0 pending, 0 todo |
| **Applied to hosted staging** | **NO**                                                   | **NO**                                                   |
| **Deployed**                  | **NO**                                                   | **NO**                                                   |
| **Owner accepted**            | **NO**                                                   | **NO**                                                   |

**Wave 1 is formally accepted (decision D-1) and deployed at `8fcc1aca`.** That acceptance does not
transfer. Wave 2 remains gated on **separate explicit release authorization naming both exact
SHAs**.

### Required authorization wording

To authorize, the owner states - with no abbreviation and no substitution:

> I authorize the Wave 2 staging release of application successor
> `a8335dec726c4915335d4735a4967beea394fe7b` and maintenance-gate successor
> `533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`, including applying the thirteen certified migrations
> listed in PEVVY_WAVE_2_MIGRATION_MANIFEST_20261224.md, deploying the `customer-phone-identity` and
> `public-booking` Edge Functions, and promoting the staging branch to
> `a8335dec726c4915335d4735a4967beea394fe7b`. The maintenance window is <state it>. The named
> recovery operator is <name>.

Authorization that names only one SHA, or an abbreviated SHA, or says "the latest" is **not
sufficient** and will not be acted on.

---

# Track D — protected reasons, reconciled (2026-12-24)

Finding F asked whether "protected reasons" was implemented. **It is — but not as the thing the
phrase suggests, and the documentation that implied otherwise was the defect.** No new
classification policy was invented, as instructed.

## What is actually protected, and where

| Surface                                                                                   | Protection                                                                                                                                     | Verified                                                                                                 |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Operational eligibility **status**                                                        | `public.customers.eligibility_state`, readable by ordinary staff                                                                               | `src/features/customers/api.ts:191` selects `id, eligibility_state`                                      |
| Eligibility **history** — reason, reason category, confidential explanation, actor, dates | `customer_eligibility_events`, **manager-only by RLS**                                                                                         | policy `customer_eligibility_events_management_read` uses `app.has_min_role(organization_id, 'manager')` |
| Table privileges                                                                          | `revoke all … from public, anon, authenticated, service_role`, then `grant select` to `authenticated` alone — the policy is the gate           | migration `20270104100000:60-61`                                                                         |
| Write paths                                                                               | No INSERT/UPDATE/DELETE grant or policy exists. Rows are written only by the eligibility RPCs, inside the same transaction as the state change | append-only by construction                                                                              |
| **Ordinary exports**                                                                      | The customer CSV module mentions **neither** `confidential_explanation` **nor** `eligibility_state`                                            | `src/features/customers/csv.ts` — no match for either                                                    |
| Re-exposure elsewhere                                                                     | `confidential_explanation` appears in **exactly one migration** — the one that creates it. No view, projection or read model re-exposes it     | repository-wide search                                                                                   |

## The separation that answers the requirement

The requirement was that **ordinary staff see operational eligibility status without gaining access
to protected management explanations**. That holds, and it holds because the two live in
**different tables with different gates**:

- Status is a column on `customers`, which staff already read.
- Everything a manager wrote _about_ a decision — the reason, its category, the confidential
  explanation, who decided and when — is in `customer_eligibility_events`, where the RLS policy is
  **row-level and whole-table**. A non-manager does not receive a redacted row; they receive **no
  rows at all**.

That is a stronger boundary than column-level redaction: there is no partially-filtered row for a
later code change to widen by accident, and the new history interface cannot leak by requesting a
column, because the server returns nothing to request it from.

## Disposition of finding F

**The implementation is consistent with the approved policy. The documentation was not.**

The earlier verification described a "six-value constrained taxonomy" and noted that no category is
itself privilege-restricted — correct on both counts, and the right observation to have made. The
error was in the framing that followed it, which implied a per-category classification scheme ought
to exist. **No established requirement calls for one**, and inventing one was explicitly out of
scope, so none was added.

`reason_category` is a **CHECK-constrained vocabulary** — `safety`, `conduct`,
`identity_verification`, `documentation`, `incident`, `other` — doubly enforced by the constraint
and by a re-check inside each RPC. Its purpose is consistency of the record, not access control.
Access control is the RLS policy above, and it protects the whole history rather than selected
categories.

**No genuine policy conflict was found, so nothing was escalated and no confidentiality boundary was
weakened.** Had the policy required category-level privilege, the correct response would have been
to escalate rather than improvise one; it does not.

## Retention and closure boundaries

The three eligibility tables are registered in `app.organization_purge_tables()` in
child-before-parent order, machine-checked by an assertion block. A **fail-closed hold** —
`app.wave2_eligibility_records_block_purge` — is wired into two independent chokepoints so a direct
service-role call cannot skip the claim guard.

**No retention period and no legal-hold clearance model exists**, and that is recorded in source as
owner-deferred rather than overlooked. The practical consequence, stated plainly: because
eligibility events are undeletable, an agency that has ever used the feature **cannot be purged**
until a hold-clearance capability is built. **No purge execution or activation is authorized or
performed here.**

---

# Non-blocking backlog registered (not implemented in this package)

| Ref  | Item                                                                                                                                                                                       | Why it is deferred                                                                                                                                                                                                                                                                                                                                                               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BL-1 | **PDF pagination** — a rental agreement can spill onto a second page carrying only signature lines                                                                                         | Cosmetic; content is correct and complete                                                                                                                                                                                                                                                                                                                                        |
| BL-2 | **Immutable signed document artifacts** — storage, retrieval, hashing, verification, versioning and retention                                                                              | A capability, not a fix. The regenerated-copy limitation must continue to be disclosed until it exists                                                                                                                                                                                                                                                                           |
| BL-3 | **Calendar Quick View checkout label** — `RentalQuickView` builds its own snapshot without deposit figures, so its link can still read "Check out" when the deposit is short               | **The underlying operation remains authoritatively protected**: it is a link to the rental page, not an action, and the page then shows the shortfall alert. The database trigger refuses the checkout regardless. Wiring the deposit position into the calendar board row is a wider change than this package covers, and the package was deliberately not expanded for a label |
| BL-4 | **Eligibility read model** — `phone_country_code` / `has_phone_identity` would sit more cleanly on `public.customer_directory`, and `customer_eligibility_events` has no read model at all | Both are currently served by extra per-row selects, which works. Moving them is a migration with its own review                                                                                                                                                                                                                                                                  |
| BL-5 | **Retention period and legal-hold clearance** for eligibility records                                                                                                                      | Owner-deferred in source. Until it exists, an agency that has used eligibility cannot be purged                                                                                                                                                                                                                                                                                  |
