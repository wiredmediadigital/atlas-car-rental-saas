# PEVVY — Wave 2 controlled release execution directive

**Date:** 2026-12-25 · **Prepared by:** Claude Code, lead integration controller
**Status:** **PREPARED, NOT AUTHORIZED.** This document is the execution plan that a separate,
explicit, exact-SHA owner authorization would release. **It is not that authorization.**

**No hosted mutation has occurred in producing it.** Every check below is read-only.

---

## 1. The three candidates — verified 2026-12-25, remote parity confirmed

|                      | Application                                    | Maintenance gate                                  | Financial remediation                          |
| -------------------- | ---------------------------------------------- | ------------------------------------------------- | ---------------------------------------------- |
| Branch               | `integration/wave2-successor`                  | `integration/wave2-gate-successor`                | `integration/financial-view-remediation`       |
| **Commit**           | **`a8335dec726c4915335d4735a4967beea394fe7b`** | **`533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`**    | **`36d523de5044af2524d96acd9c5fb2b07829cc1c`** |
| Tree                 | `f1c31ddb7bf6f207a90822ec7572f41fd09c2cc9`     | `ed1e8accf94e2e6de3cf84e0a972b6d5cfc5e04c`        | `c3a29bd34094ac3d2371a70ba167155aa968f35a`     |
| Remote parity        | **YES**                                        | **YES**                                           | **YES**                                        |
| Worktree             | clean                                          | clean                                             | clean                                          |
| Migrations           | **233**                                        | **233**                                           | **234**                                        |
| Canonical suite      | **323 / 6,512**                                | **324 / 6,514**                                   | **324 / 6,530**                                |
| CI                   | 11/11, run 51676375340                         | 11/11, run 51676486929                            | 11/11, run 51689290292                         |
| Role in this release | **promotion target**                           | **Edge Function deployment only — NEVER promote** | **EXCLUDED from Wave 2**                       |

**The Wave 2 release boundary is 220 → 233, exactly thirteen certified migrations.** The financial
remediation's `20270114100000` is **not** part of it and must not appear in the dry run.

## 2. Preflight gate status

**CURRENT** means verified on 2026-12-25 and still true at the time of writing. **REFRESH** means it
must be re-verified immediately before the window, because it can change without anyone acting.

| #   | Gate                                                  | Status                       | Evidence                                                                                                                                                                               | Refresh?                                           |
| --- | ----------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 1   | Candidate identities, trees, remote parity            | **PASS**                     | §1                                                                                                                                                                                     | **REFRESH** — a push would change it               |
| 2   | Exact-SHA CI on all three                             | **PASS**                     | 11/11 each                                                                                                                                                                             | CURRENT                                            |
| 3   | Live ledger at 220, zero divergence                   | **PASS**                     | 220 applied; 0 boundary-missing, 0 applied-outside-boundary, 0 remote-with-no-local; pending exactly 13; last applied `20270102130000`                                                 | **REFRESH**                                        |
| 4   | All thirteen checksums vs the certified manifest      | **PASS**                     | **13 compared, 13 matched, 0 diverged**; manifest filename set == pending set                                                                                                          | CURRENT                                            |
| 5   | Physical backup                                       | **PASS, but ageing**         | latest COMPLETED **2026-12-24T07:29:14Z**, 7 retained, `walg_enabled` true, **`pitr_enabled` false**                                                                                   | **REFRESH — this is the gate the window hangs on** |
| 6   | Data API exposure                                     | **PASS**                     | `PGRST106` — _"Only the following schemas are exposed: public"_                                                                                                                        | **REFRESH**                                        |
| 7   | Anonymous tenant access denied                        | **PASS**                     | `42501 permission denied for table customers`                                                                                                                                          | **REFRESH**                                        |
| 8   | Storage protection                                    | **PASS**                     | `anon` bucket list returns `[]`; `rental-documents` answers `NoSuchBucket`. The response deliberately does not distinguish private from absent, which is the correct behaviour         | **REFRESH**                                        |
| 9   | Edge Function inventory                               | **PASS, with four absences** | 7 of 11 ACTIVE; every deployed `verify_jwt` matches `config.toml`                                                                                                                      | **REFRESH**                                        |
| 10  | Existing `public-booking` identity                    | **PASS**                     | ACTIVE v3, `verify_jwt = false`, updated 2026-12-20T00:38:29Z. Its source is **byte-identical** to `8fcc1aca`'s (`1c5500fc70e77d36…`, 314 lines) with all four `_shared` deps matching | CURRENT                                            |
| 11  | `customer-phone-identity` deployment requirement      | **CONFIRMED NOT DEPLOYED**   | absent from the live list. **New slug, no legacy fallback**                                                                                                                            | **REFRESH**                                        |
| 12  | Dependency audit                                      | **PASS**                     | `npm audit` and `--omit=dev` both **0 vulnerabilities**, all severities                                                                                                                | CURRENT                                            |
| 13  | Hostinger identity                                    | **PASS**                     | HTTP 200; entry `/assets/index-CDz51fRz.js` served as `application/x-javascript`, **not** the SPA HTML fallback; Wave 2 strings **absent** → the Wave 1 build is live                  | **REFRESH**                                        |
| 14  | `origin/staging`                                      | **PASS**                     | `8fcc1aca481f5c697229f3020550224a174f1434`; fast-forward to the successor possible without force                                                                                       | **REFRESH**                                        |
| 15  | Deposit compatibility                                 | **PASS (owner-executed)**    | §3                                                                                                                                                                                     | **REPEAT in the window**                           |
| 16  | `BYPASSRLS` prerequisite                              | **PASS (owner-executed)**    | §3                                                                                                                                                                                     | **REPEAT in the window**                           |
| 17  | Active transactions, writer inventory, scheduled jobs | **PARTIAL**                  | §4                                                                                                                                                                                     | **REFRESH — cannot be established in advance**     |
| 18  | Stripe webhook containment                            | **NOT VERIFIABLE HERE**      | §4                                                                                                                                                                                     | **OWNER ACTION**                                   |

## 3. Owner-executed staging evidence — recorded

### Deposit compatibility — PASS

| Metric                 | Value |
| ---------------------- | ----: |
| `reserved_total`       |    12 |
| `with_requirement`     | **0** |
| `fully_funded`         |     0 |
| `partially_funded`     |     0 |
| `unfunded`             |     0 |
| **`would_be_blocked`** | **0** |

**The gate question is answered: no existing reservation is blocked by the Wave 2 checkout guard.**

**What these figures do not prove, stated plainly.** `with_requirement` is **zero**, so none of the
twelve reserved rentals carries a deposit requirement at all. The remaining five figures are
therefore zero _by arithmetic_, not because funding was checked and found sufficient. **The guard is
not exercised by this data.** Two consequences:

- The staging agency's default deposit is evidently **0**, so `app.freeze_rental_deposit_default`
  will freeze zero on every confirmation until a default is configured.
- **UAT scenario W2-01 must set an agency default deposit first**, or the whole deposit chain —
  freeze, adjust, waive, the checkout gate — will silently pass by doing nothing.

### PostgreSQL role — PASS

| Field              | Value      |
| ------------------ | ---------- |
| `rolname`          | `postgres` |
| **`rolbypassrls`** | **true**   |
| `rolsuper`         | **false**  |

**This is the prerequisite, and it passes.** Worth noting: the hosted owner is **not** a superuser,
where the disposable-PostgreSQL rehearsal ran as one. The hosted configuration is the **stricter**
of the two and it still satisfies the requirement, so the rehearsal did not flatter the result.

**Both checks are to be repeated inside the window**, immediately before step 7 — the twelve
reservations are live data and can change.

## 4. What could not be verified from here

| Item                                                                | Why                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Active transactions, idle-in-transaction, live writer inventory** | Needs `pg_stat_activity`. No arbitrary-SQL route from this workspace; the Management API path was refused by a safety classifier and was not worked around. **This is a window-time check regardless** — a count taken now says nothing about the window |
| **Stripe webhook containment**                                      | No Stripe access. `billing-webhook` **is** deployed (v4) and writes only `billing_customers` and `billing_events`. Whether the sandbox endpoint is enabled, and its current delivery and retry queue, is an **owner dashboard check**                    |
| **Auth configuration**                                              | Owner-attested via `SUPABASE_TOTP_ENABLED_FOR`; the dashboard was not observed                                                                                                                                                                           |
| **Scheduled jobs**                                                  | One cron workflow exists and targets **production**. Corroborated here: the closure functions are **not deployed on staging at all**, so that workflow cannot write to staging                                                                           |

## 5. Proposed maintenance window

**The gate is a _verified_ completed physical backup — not an expected one.** The daily backup lands
at about 07:29 UTC. As of 2026-12-25 00:12 UTC the latest COMPLETED backup is
**2026-12-24T07:29:14Z**, already **16.7 hours old**.

> **Do not start on the assumption that the 2026-12-25 backup has run.** Confirm a `COMPLETED`
> physical backup dated 2026-12-25 in the live list first. If it has not completed, the window does
> not open.

| Option               | UTC                          | America/Toronto       | Backup age at start | Operator local time         |
| -------------------- | ---------------------------- | --------------------- | ------------------: | --------------------------- |
| **A — recommended**  | **2026-12-25 14:00 – 15:30** | **09:00 – 10:30 EST** |              ~6.5 h | **working hours**           |
| B — minimum exposure | 2026-12-25 08:00 – 09:30     | **03:00 – 04:30 EST** |              ~0.5 h | **the middle of the night** |

**Option A is recommended, and the reason is D-12.** The recovery operator is the project owner
personally. Every stop condition in §6 is a judgement call, and a 03:00 start asks for those
judgements at the worst hour. The cost of choosing A is that a restore would lose roughly 6.5 hours
of staging writes instead of 0.5 — and on a staging project holding 46 rentals in total, that
difference is small, where operator fatigue during a 90-minute mutation window is not.

America/Toronto is **UTC−5 (EST)** on this date; there is no DST transition in the window.

**90 minutes is a budget, not a target.** It is built from measured figures — the Wave 1 drain took
**430 s**, the thirteen migrations are **12.7 s** of SQL on disposable PostgreSQL, the Hostinger
rebuild fitted the Wave 1 budget. **If a step fails, the window ends and the gate stays up.** Do not
extend it to "finish the deploy", and do not restore access into a system that has not passed its
verification.

## 6. The controlled deployment sequence

Every step has a stop condition. **Any failure halts at that step.** Steps 1–6 are reversible;
**step 7 is the first irreversible mutation.**

| #   | Step                                                                                                                                                                                                                                                                            | Stop condition                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Refresh every REFRESH gate in §2**, and re-run the two owner checks from §3                                                                                                                                                                                                   | Any gate not PASS → **do not open the window**                                                                                                                       |
| 2   | **Deploy the certified maintenance gate as an Edge Function only**, from the gate worktree. **Do not promote the gate branch**                                                                                                                                                  | Deployment fails → abandon; **no database change has occurred**                                                                                                      |
| 3   | **Verify hosted maintenance behaviour on the real endpoint:** live POST → **503** with `Retry-After: 3600` and `Cache-Control: no-store`; `OPTIONS` → **204** with CORS; and **confirm no `booking_leads` row was created**. Record the ACTIVE version and bundle digest        | Any part fails → **recover with the WAVE 1 function archived at `8fcc1aca`, never the Wave 2 one.** Abandon the window                                               |
| 4   | **Establish effective writer containment.** Data API isolation **plus** the additional controls in §7 — isolation alone is not containment                                                                                                                                      | Containment not demonstrable → stop                                                                                                                                  |
| 5   | **Drain > 400 s**, running the **continuous detector in §7a** throughout — not a before-and-after snapshot. Capture the `pg_stat_database` tuple counters at drain start and again immediately before step 7                                                                    | Any backend connecting mid-window, any open transaction, or **any unattributable tuple delta** → extend the drain or **stop**. Tuple movement is never waved through |
| 6   | **Capture pre-migration reconciliation evidence**: counts and totals for rentals, contracts, invoices, credit notes, payments, deposits, customers, booking leads and billing rows. **This is the before-and-after baseline; without it, step 15 cannot be performed**          | Evidence not captured → **stop. Do not proceed.** This gap was a recorded limitation of the Wave 1 release and must not recur                                        |
| 7   | **Apply exactly the thirteen certified migrations** — `npx supabase db push` after `--dry-run`. Never the SQL editor, never MCP `apply_migration`. **Confirm the dry run lists exactly 13**, matching the manifest filenames and order, and that `20270114100000` is **absent** | Dry run shows anything other than those 13 → **stop**                                                                                                                |
| 8   | **Verify the ledger reads 233**, 0 missing, 0 divergent, 0 remote-only, then the control table in §8 — ownership, grants, RLS, `FORCE RLS`, triggers and commercial enforcement                                                                                                 | Any control absent → **stop, keep containment**                                                                                                                      |
| 9   | **Deploy `customer-phone-identity`**, verify **ACTIVE** and **`verify_jwt = true`**                                                                                                                                                                                             | Not ACTIVE, or JWT wrong → **keep the gate**, do not promote                                                                                                         |
| 10  | **Deploy the certified Wave 2 `public-booking`** — see §7 for the containment this requires                                                                                                                                                                                     | Containment cannot be maintained → **defer to step 13a** (§7)                                                                                                        |
| 11  | **Promote the application successor by non-force fast-forward** to `a8335dec726c4915335d4735a4967beea394fe7b`. **Never `533bd66…`**                                                                                                                                             | Non-fast-forward → **stop. Never force**                                                                                                                             |
| 12  | **Verify Hostinger**: rebuild complete, served bundle carries Wave 2 content **by string**, assets return a JavaScript content type and not the SPA HTML fallback                                                                                                               | Old build still served → wait; do not restore access                                                                                                                 |
| 13  | **Restore approved access controls in the order in §7**                                                                                                                                                                                                                         | Any verification fails → re-establish containment                                                                                                                    |
| 14  | **Verify public booking end to end** (one real submission creating exactly one lead), **authenticated customer create and edit**, and **stale-client failure behaviour**                                                                                                        | A stale Wave 1 client must fail safely, never corrupt                                                                                                                |
| 15  | **Post-release reconciliation** against the step-6 baseline: financial, document, customer, deposit, booking and billing. Plus security reconciliation — `anon` denied, `app` unreachable, auth restrictions, storage policies                                                  | Any unexplained delta → **investigate before handback**                                                                                                              |
| 16  | **Hand back the consolidated Wave 2 owner UAT guide and STOP at the acceptance checkpoint.** Do not claim acceptance                                                                                                                                                            | —                                                                                                                                                                    |

**Never:** destructive rollback, `supabase migration repair`, restoring a backup to undo a
successful migration, creating a recovery project, replaying events, or improvising a production
operation.

## 7. CORRECTION — the containment claim, and the restoration order

### 7.1 I was wrong about the transport. Verified 2026-12-25.

An earlier revision of this directive stated that `public-booking` "holds the **service role**,
connects directly and **bypasses PostgREST entirely**", and concluded that Data API isolation could
not contain it. **That was inferred from the service-role credential, not from the code, and it is
wrong.** The owner was right to challenge it.

**What the code actually does.** Every one of the eleven Edge Functions builds its client the same
way:

```ts
createClient(Deno.env.get('SUPABASE_URL'), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), …)
```

`jsr:@supabase/supabase-js@2`. **No function imports a PostgreSQL driver** — no `deno-postgres`,
no `npm:pg`, no `npm:postgres`. Verified across all eleven.

`supabase-js` sends `.from()` and `.rpc()` as **HTTP requests to `SUPABASE_URL/rest/v1/`** — that is
**PostgREST**. `public-booking` reaches the database only through `.rpc()`:
`public_booking_agency`, `public_booking_vehicles`, `public_booking_create_lead`,
`public_booking_lead_notice`.

**The service-role key bypasses RLS, not PostgREST.** PostgREST authenticates the key and sets the
database role from it. If PostgREST is not answering, the call does not reach the database at all.

### 7.2 What this changes

| Claim                                                     | Corrected status                                                                                                                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| "Edge Functions bypass PostgREST"                         | **FALSE.** All database access is through PostgREST                                                                                                                                  |
| "Data API isolation cannot contain `public-booking`"      | **FALSE.** Disabling the Data API **does** stop every Edge Function's database reads and writes                                                                                      |
| "The open database CIDR means there is no second barrier" | **STILL TRUE**, and unaffected. Anyone holding database credentials can connect directly from any address, and SSL is not enforced. That path is not contained by Data API isolation |

**Two services are NOT contained by Data API isolation**, because they are not PostgREST:

| Surface           | Used by                                                                                                  | Effect during isolation                                                  |
| ----------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Storage**       | `public-booking` calls `service.storage.from(bucket).createSignedUrls(...)` for logos and vehicle photos | Still works. It reads object metadata; it writes nothing to the database |
| **Auth / GoTrue** | `mfa-reset` (deployed) and `account-closure` (not deployed on staging) use `auth.admin`                  | Still works. Auth operations, not booking or financial writes            |

**Net effect: containment is stronger than the previous revision claimed, not weaker.** Data API
isolation is a genuine barrier for every database writer that goes through PostgREST, which is all
of them. It is still not a _complete_ barrier, for the direct-connection and Storage/Auth reasons
above — so it is recorded as one control among several, which is what step 4 asks for.

### 7.3 Restoration Option 2 — the owner's choice, and why it still stands

The owner has selected **Option 2**, and it remains the right call even though my original argument
for it was partly wrong.

The sound reason for Option 2 is **frontend compatibility, not containment**. Between the
migrations and the frontend promotion, the browser bundle Hostinger serves is still Wave 1. A lead
created in that window could not be converted by a stale Wave 1 client, because conversion calls
`convert_booking_lead` with the Wave 1 signature while the database has moved to the Wave 2 one.
Keeping the gate until the frontend is verified means the public surface never opens onto a system
whose frontend has not caught up.

> For the record: the owner's original step-10 instinct — deploy the real function early, contained
> — would in fact have been contained by Data API isolation. My objection to it was based on a
> false premise. Option 2 is still the safer ordering, for the reason above.

### 7.4 The restoration order, as authorized

| Order   | Action                                                                                                                                                                                                                  |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **13a** | **Deploy the real Wave 2 `public-booking`**, from the application successor worktree. Confirm deployment identity, ACTIVE status and `verify_jwt = false` (matching `config.toml:546-547`)                              |
| **13b** | **Restore the Data API to `public` only.** Never `app`, never `graphql_public`. Confirm by probe: `Accept-Profile: app` must answer `PGRST106` with the hint naming `public` alone                                      |
| **13c** | **Restore the remaining approved controls** established at step 4                                                                                                                                                       |
| **13d** | **Verify stale Wave 1 clients fail safely** — a stale bundle calling the 9-argument `public_booking_create_lead` or the old `convert_booking_lead` must be refused cleanly, with **no partial write and no corruption** |

**Never expose `app` or `graphql_public` as a recovery measure.** A booking page answering 503 is
not a reason to move a tenant boundary.

## 7a. Demonstrating direct-PostgreSQL writer containment

**An idle connection snapshot is not containment evidence.** It says nothing was writing at the
instant you looked. It cannot say nothing wrote between two looks, and it cannot say nothing _will_
connect — the database CIDR is `0.0.0.0/0`, SSL enforcement is off, and **no change to either is
authorized**. So containment here rests on **credential custody**, and the job of the window is to
**detect** any breach of it rather than to assume there was none.

Wave 1 recorded _"0 open transactions, 0 idle-in-transaction, no `authenticator` sessions, verified
before and after drain"_. Two snapshots are better than one. They are still snapshots.

### A — Custody enumeration, before the window

Record, as an explicit list: who or what holds direct PostgreSQL credentials for
`yeklucfthspvejlkffln`; which of those will be active during the window (the release operator's own
CLI session, and nothing else); and the owner's confirmation that no competing release, payment
test, Codex session or other staging writer is running. **This is an attestation and is recorded as
one** — it is the part that cannot be proved from inside the database.

### B — A continuous detector, not a sample

From drain start until `db push` begins, sample **every 5 seconds** and keep the whole series:

```sql
select now() as t, pid, usename, application_name, client_addr,
       backend_start, xact_start, state, left(query, 80) as q
  from pg_stat_activity
 where datname = current_database()
   and pid <> pg_backend_pid()
 order by backend_start;
```

**Exception conditions — any one of these ends the drain and is investigated, not waived:**

- a backend whose `backend_start` falls **inside** the window (something connected during it);
- any non-null `xact_start` (a transaction is open);
- any `client_addr` outside the enumerated custody list;
- any `usename` other than the expected platform and release roles.

### C — Positive write evidence, which is the part that is actually demonstrable

`pg_stat_activity` can only ever sample. **Tuple counters accumulate**, so they catch a write that
began and finished between two samples. Snapshot at **T0** (drain start) and **T1** (immediately
before `db push`):

```sql
select xact_commit, xact_rollback,
       tup_inserted, tup_updated, tup_deleted
  from pg_stat_database
 where datname = current_database();
```

**The gate is `tup_inserted`, `tup_updated` and `tup_deleted`: their T1 − T0 delta must be zero, or
fully attributable.** The sampling in B is read-only, so it raises `xact_commit` and contributes
**nothing** to the tuple counters. A non-zero tuple delta is **positive evidence that something
wrote** during a window in which nothing was supposed to.

> **Honest limits, so this is not read as more than it is.** These counters also move for platform
> background work — autovacuum and autoanalyze can touch `tup_updated`, and the platform's own
> health checks commit transactions. So the test is **"zero, or every unit accounted for"**, not
> "exactly zero". A small `xact_commit` delta with **zero** tuple movement is the expected healthy
> result. Any tuple movement is an exception to explain **before** proceeding, never a rounding
> error to wave through.
>
> `pg_stat_database` counters are cumulative since the last statistics reset. **Do not reset them**
> — take the difference. A counter that went _down_ means a reset happened mid-window and the
> measurement is void; redo it.

### D — After the migrations

Repeat C across the migration itself (**T1 → T2**). Here the tuple delta will be **large and
expected** — it is the thirteen migrations doing their work. The value of the measurement is that
it is reconciled against §6 step 6's pre-migration counts and step 15's post-migration counts, so
the write volume has a stated source rather than being assumed benign.

### What this does and does not establish

|                        |                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Establishes**        | that **no tuple was written** between drain start and migration start, positively rather than by inference; and that **no backend connected or held a transaction open** across a continuous series rather than at two instants |
| **Does not establish** | that nobody _could_ have connected. With the CIDR open and SSL unenforced, a credential holder can always reach the database. **Containment is by custody; this is the detector that proves whether custody held.**             |

**If the detector fires, stop.** A tuple delta that cannot be attributed is an uncontrolled writer,
and continuing would apply thirteen migrations to a database somebody else is changing.

## 8. Step-8 control verification table

Verify what **enforces**, not what merely appears to:

| Check                                       | Expected                                                                                                                                                                                                                |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `customers_guard_eligibility_state` trigger | present and enabled. **This is the real eligibility control** — the column-level `revoke update (eligibility_state)` does nothing, because `authenticated` holds a table-level UPDATE grant a column revoke cannot undo |
| `customers_guard_eligibility_insert`        | present                                                                                                                                                                                                                 |
| Three eligibility RPCs                      | present, **`prosecdef = true`**, granted to `authenticated`                                                                                                                                                             |
| `customer_eligibility_events`               | RLS enabled; the **only** grant is SELECT to `authenticated`; management-read policy present                                                                                                                            |
| Deposit triggers                            | `rentals_freeze_deposit_default`, `rentals_require_deposit_before_checkout`, `rentals_guard_frozen_deposit_requirement` present                                                                                         |
| `FORCE RLS`                                 | set on `customer_identity_decisions` and `customer_import_sessions`; **not** on `customers`                                                                                                                             |
| Table and function ownership                | the two `FORCE RLS` tables and the definer write functions owned by a role with `rolbypassrls = true` — re-confirm the §3 result post-migration                                                                         |
| Purge guard                                 | `app.wave2_eligibility_records_block_purge` present, not callable by `anon`, `authenticated` or `service_role`                                                                                                          |
| `customers` INSERT grant                    | **revoked** from `authenticated`                                                                                                                                                                                        |
| Eligibility enum                            | four values present                                                                                                                                                                                                     |

**Do not record "`update (eligibility_state)` revoked from all roles" as a passing check.** It is not
true and never was.

## 9. Exact-SHA authorization statement, for owner review

> I authorize the Wave 2 staging release consisting of application successor
> `a8335dec726c4915335d4735a4967beea394fe7b` and maintenance-gate successor
> `533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`.
>
> This authorizes, in the sequence set out in `PEVVY_WAVE_2_EXECUTION_DIRECTIVE_20261225.md` §6:
> deploying the maintenance gate as an Edge Function; establishing writer containment including
> Data API isolation; applying **exactly the thirteen migrations** listed in
> `PEVVY_WAVE_2_MIGRATION_MANIFEST_20261224.md`; deploying the `customer-phone-identity` and
> `public-booking` Edge Functions; promoting the staging branch by non-force fast-forward to
> `a8335dec726c4915335d4735a4967beea394fe7b`; and restoring access controls.
>
> Restoration order: **Option __** (1 or 2) of §7.
> Maintenance window: **\__________** UTC, after I have confirmed a COMPLETED physical backup dated
> that day. Recovery operator: **the project owner personally**.
>
> This does **not** authorize the financial-view remediation `36d523de5044af2524d96acd9c5fb2b07829cc1c`,
> any network restriction change, production access, Stripe configuration changes or event replay,
> billing webhook deployment, C2 activation, or any account purge.

**An authorization naming one SHA, an abbreviated SHA, or "the latest" is not sufficient and will
not be acted on.**

## 10. Confirmation

**No hosted mutation occurred in producing this directive.** No migration applied, no Edge Function
deployed, no branch promoted, no Data API change, no Stripe change, no network restriction change,
no production contact. Every hosted interaction was a read: `migration list`, `functions list`,
`backups list`, `network-restrictions get`, `ssl-enforcement get`, and unauthenticated or
publishable-key HTTP reads of the Data API, Storage and the Hostinger site.
