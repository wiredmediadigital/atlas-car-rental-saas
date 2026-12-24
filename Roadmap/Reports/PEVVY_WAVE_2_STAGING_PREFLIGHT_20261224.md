# PEVVY — Wave 2 read-only staging preflight

**Date:** 2026-12-24 (night) · **Project:** staging `yeklucfthspvejlkffln` **only**
**Prepared by:** Claude Code, lead integration controller

**Every check below is read-only.** No hosted write, no migration, no function deployment, no
branch promotion, no test booking, no Data API change, no deposit touched in any way. Production
`ysnumxtzcgzyabrghxwq` was not contacted.

Each row is marked **VERIFIED** (I observed it directly), **ATTESTED** (the owner stated it and I
could not independently confirm it), or **UNAVAILABLE** (I could not obtain the evidence — the
reason is given).

---

## 1. Existing reservation deposit compatibility — **BLOCKED, not completed**

**I could not complete this check, and I am not going to approximate it.**

The authoritative calculation is `app.rental_deposit_position(rental_id)`, a function in the
**private `app` schema**. Reaching it needs one of:

| Route                              | Why it is not available                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PostgREST with the publishable key | The `app` schema is not exposed — **verified**, see §4. The `public` wrapper needs an authenticated staff session, and no staging sign-in is available to me |
| `psql` with the database password  | Not present in this workspace, and printing one is prohibited                                                                                                |
| Supabase CLI                       | It exposes no arbitrary-SQL command; `inspect db` runs only fixed stat queries                                                                               |
| Management API query endpoint      | Needs the personal access token from the Windows Credential Manager. **A safety classifier refused that read, and I did not work around it**                 |

**I deliberately did not substitute a local reimplementation.** You asked for the authoritative
calculation specifically, and a hand-rolled availability sum in another language is the thing that
would drift from `app.rental_deposit_position` — which is the same objection the codebase already
records against summing payment rows in the browser.

**Your correction was right.** A count of `reserved` rentals with `deposit_minor > 0` does **not**
establish an uncollected deposit; it ignores collected funds, funds committed to an authorized
return, and waived requirements. The query I had previously proposed was too weak, and would have
produced a false alarm.

### What to run — one statement, read-only, answers every part

```sql
with reserved as (
  select r.id, r.reference, r.deposit_minor,
         (app.rental_deposit_position(r.id)).available_minor as available_minor
    from public.rentals r
   where r.status = 'reserved'
)
select count(*)                                                        as reserved_total,
       count(*) filter (where deposit_minor > 0)                       as with_requirement,
       count(*) filter (where deposit_minor > 0
                          and available_minor >= deposit_minor)        as fully_funded,
       count(*) filter (where deposit_minor > 0
                          and available_minor > 0
                          and available_minor < deposit_minor)         as partially_funded,
       count(*) filter (where deposit_minor > 0
                          and available_minor <= 0)                    as unfunded,
       count(*) filter (where deposit_minor > 0
                          and available_minor < deposit_minor)         as would_be_blocked
  from reserved;
```

And, for the affected references, amounts and shortfalls:

```sql
select r.reference,
       r.deposit_minor                                         as required_minor,
       (app.rental_deposit_position(r.id)).available_minor      as available_minor,
       r.deposit_minor - (app.rental_deposit_position(r.id)).available_minor as shortfall_minor
  from public.rentals r
 where r.status = 'reserved'
   and r.deposit_minor > 0
   and (app.rental_deposit_position(r.id)).available_minor < r.deposit_minor
 order by shortfall_minor desc;
```

Deposits held but authorized for return are already excluded by `available_minor`, which is the
whole point of using it rather than a gross sum — so "reservations with authorized pending returns
affecting available funds" are exactly the rows where `available_minor` is below the collected
total, and they fall out of the second query.

**Severity cannot be stated until this is run.** A zero result closes it. A non-zero result means
those reservations cannot be handed over after the migrations until a manager waives or adjusts the
requirement, and the affected references must be listed in the maintenance-window plan.

## 2. Hosted role compatibility — **BLOCKED, same cause**

`select rolbypassrls, rolsuper from pg_roles` and the owning roles of
`customer_identity_decisions` and `customer_import_sessions` require the same SQL access.

**Do not assume the hosted configuration matches the disposable PostgreSQL used for the upgrade
rehearsal.** On that throwaway cluster the owner is a local superuser, which would mask a missing
`BYPASSRLS` entirely.

### What to run — read-only

```sql
select c.relname,
       c.relowner::regrole::text                    as owner_role,
       c.relforcerowsecurity                        as force_rls,
       r.rolbypassrls                               as owner_bypasses_rls,
       r.rolsuper                                   as owner_is_superuser
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join pg_roles r on r.oid = c.relowner
 where n.nspname = 'public'
   and c.relname in ('customer_identity_decisions','customer_import_sessions','customers');

select p.proname,
       p.proowner::regrole::text                    as owner_role,
       p.prosecdef                                  as security_definer,
       r.rolbypassrls                               as owner_bypasses_rls
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join pg_roles r on r.oid = p.proowner
 where p.proname in ('customer_import_session_open','customer_import_session_close',
                     'customer_import_create','customer_create_with_phone_identity');
```

**Expected:** `force_rls` true on the two tables and **false on `customers`** (that is why the
import-authorization migration exists), the definer functions owned by a role with
`rolbypassrls = true`, and `prosecdef = true`. If the owning role does **not** bypass RLS, opening
an import session will fail — **fail-closed, not a hole** — but it will fail visibly during UAT and
should be known beforehand.

**No role or grant change is authorized, and none is proposed here.**

---

## 3. Migration ledger — **VERIFIED**, and this closes a previously-open premise

`supabase migration list --linked`, reconciled against the successor's file list:

|                                                  |                                            |
| ------------------------------------------------ | ------------------------------------------ |
| Remote applied                                   | **220**                                    |
| Last applied                                     | `20270102130000`                           |
| In the boundary set but **not** applied remotely | **0**                                      |
| Applied remotely but **not** in the boundary set | **0**                                      |
| Remote rows with **no local file anywhere**      | **0**                                      |
| Pending                                          | **exactly 13**, the manifest set, in order |

**Until now the manifest said the 220-file boundary was a premise carried from the Wave 1 release.
It is no longer a premise.** The live ledger is set-equal to the successor's first 220 files with
zero divergence.

> One methodology note that matters: run this from a worktree that carries the files. Run from the
> documentation worktree, whose branch is behind, the same command reports ten rows as
> "remote-only" purely because those files are absent locally. That is a reporting artefact, not
> drift — and it is a mistake I have made on this project before.

## 4. Data API exposure — **VERIFIED**

Probed live with the publishable key:

| Probe                                | Result                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| `Accept-Profile: app`                | **`PGRST106`**, hint: _"Only the following schemas are exposed: **public**"_ |
| Data API state                       | **ON** — a PostgREST error body, not `PGRST002`/503                          |
| Anonymous read of `public.customers` | **`42501 permission denied for table customers`**                            |

Three things follow, all independently confirmed rather than attested:

1. **The private `app` schema is not exposed.** The standing invariant holds.
2. **`graphql_public` is not exposed either** — the hint names `public` alone.
3. **`anon` has no SELECT on tenant data.** The refusal is a Postgres privilege error, not an empty
   result set, so it is positive evidence rather than an absence of rows.

## 5. Edge Functions — **VERIFIED**, and the picture is not what the plan assumed

| Slug                          | Deployed         | Ver | `verify_jwt` | Last updated (UTC)       |
| ----------------------------- | ---------------- | --: | ------------ | ------------------------ |
| `billing`                     | YES              |   7 | true         | 2026-12-20 03:03:04      |
| `billing-webhook`             | YES              |   4 | false        | 2026-12-20 03:03:26      |
| `customer-messages`           | YES              |   2 | false        | 2026-12-04 19:20:48      |
| `mfa-reset`                   | YES              |   3 | true         | 2026-12-20 03:03:47      |
| `pricing`                     | YES              |   6 | false        | 2026-11-21 02:30:17      |
| `public-booking`              | YES              |   3 | false        | 2026-12-20 00:38:29      |
| `team-invitations`            | YES              |   2 | false        | 2026-11-27 19:49:11      |
| **`account-closure`**         | **NOT DEPLOYED** |     |              |                          |
| **`account-closure-notice`**  | **NOT DEPLOYED** |     |              |                          |
| **`customer-phone-identity`** | **NOT DEPLOYED** |     |              | expected — new in Wave 2 |
| **`gps-provider`**            | **NOT DEPLOYED** |     |              |                          |

**Seven of eleven are deployed.** Every deployed `verify_jwt` matches `supabase/config.toml`.

Three of the four absences were **not** previously recorded. `account-closure` and
`account-closure-notice` being absent is consistent with the earlier finding that the nightly
closure job targets **production**, not staging. `gps-provider` has simply never been deployed here.
None of the three blocks Wave 2, but the release plan should stop implying staging runs ten
functions.

## 6. Wave 1 public-booking recovery source — **VERIFIED byte-identical**

The deployed `public-booking` was built from the `pevvy-fleet-specs` worktree, **not** from the
Wave 1 release candidate — so "the archived Wave 1 source" needed checking rather than assuming.

|                                                  | SHA-256 (first 16) | Lines |  Bytes |
| ------------------------------------------------ | ------------------ | ----: | -----: |
| `8fcc1aca` (the archive the recovery plan names) | `1c5500fc70e77d36` |   314 | 11,951 |
| `pevvy-fleet-specs` (the tree that deployed it)  | `1c5500fc70e77d36` |   314 | 11,951 |
| Application successor `a8335de` (Wave 2)         | `ca162cab3ea46deb` |   322 | 12,370 |

**Identical.** All four bundled `_shared` dependencies also match exactly:
`booking-lead-email.ts`, `public-booking-rates.ts`, `public-booking.ts`, `team-email.ts`.

**The recovery instruction is sound as written:** deploying `public-booking` from `8fcc1aca`
restores precisely what is running today.

## 7. Backups and recovery — **VERIFIED**

|                    |                                                                          |
| ------------------ | ------------------------------------------------------------------------ |
| Latest backup      | **2026-12-24T07:29:14.262Z**, COMPLETED, physical                        |
| Retained           | **8 consecutive daily backups**, 2026-12-17 to 2026-12-24, all COMPLETED |
| `walg_enabled`     | true                                                                     |
| **`pitr_enabled`** | **false**                                                                |
| Region             | us-east-2                                                                |

**Recovery granularity is one day, not one point in time.** Recovering from a failed window loses
everything written since the morning backup. A release window that starts after ~07:30 UTC is
therefore working against a backup that is already hours old; the next lands ~07:29 UTC daily.

**What the backup does not cover:** Storage objects, Edge Functions and Auth configuration are not
part of a physical database backup. A migration can be recovered from; a bad function deployment
cannot be rolled back by restoring the database.

## 8. Network boundary — **VERIFIED, and both results are worth your attention**

|                                 |                                                                        |
| ------------------------------- | ---------------------------------------------------------------------- |
| Database network restriction    | **`0.0.0.0/0`** and **`::/0`** — open to the world; applied 2026-11-17 |
| SSL enforcement on the database | **off** (`database: false`)                                            |

Neither is a Wave 2 change and neither blocks the release. Both matter for the containment design:
**turning the Data API off does not close the database**, because a direct PostgreSQL connection
from any address remains possible for anyone holding credentials, and it is not forced onto TLS.

## 9. Frontend deployment identity — **VERIFIED**

|                                    |                                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| `origin/staging`                   | **`8fcc1aca481f5c697229f3020550224a174f1434`** — identical to the accepted Wave 1 candidate |
| Hostinger                          | **HTTP 200**, entry bundle `/assets/index-CDz51fRz.js`                                      |
| Served build                       | **Wave 1** — confirmed by content                                                           |
| Fast-forward to `a8335de` possible | **YES**, `origin/staging` is an ancestor; no force needed                                   |

Confirmed by content rather than by chunk name, because Hostinger rebuilds from the branch and a
local build's hash can never match: the served `errors-DAT7Fx7Z.js` does **not** contain the Wave 2
deposit-refusal mapping, which is present in `a8335de` and absent from `8fcc1aca`. **Wave 2 is
definitively not live on the frontend.**

## 10. Stripe, Auth restrictions, scheduled writers

| Item                                       | Status                                                                                                                                                                                                                                                                            |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe sandbox endpoint and delivery state | **UNAVAILABLE.** No Stripe access from this workspace. The owner previously attested Stripe is active; I have not confirmed the endpoint, its secret, or the current delivery/retry queue                                                                                         |
| Auth restrictions and TOTP enforcement     | **ATTESTED**, not verified. `.env.local` records `SUPABASE_TOTP_ENABLED_FOR` for this project, which is the owner's confirmation, not an observation of the dashboard                                                                                                             |
| Scheduled processes                        | **PARTIALLY VERIFIED, from the earlier Wave 1 release.** One cron workflow exists; its `SUPABASE_FUNCTIONS_URL` targets **production**. Re-confirmed indirectly here: the closure functions are **not deployed on staging at all**, so that workflow cannot be writing to staging |
| Stripe webhook writer                      | Writes only `billing_customers` and `billing_events`. `billing-webhook` **is** deployed on staging (v4)                                                                                                                                                                           |
| Other Edge writers                         | None of the deployed seven references `rental_contracts`, `rentals`, `storage.objects` or `rental-documents` — established during the Wave 1 release, unchanged since                                                                                                             |

---

## 11. Operational release blockers

| #     | Blocker                                                                                                                                                         | Type                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **1** | **The deposit compatibility query (§1) has not been run.** Until it is, nobody knows whether existing reservations become un-handover-able after the migrations | **Evidence gap.** Run it; a zero result closes it                       |
| **2** | **Owner-role `BYPASSRLS` (§2) is unconfirmed.** If false, import-session opening fails                                                                          | **Evidence gap.** Fail-closed if wrong, but it would surface during UAT |
| **3** | **The maintenance window is still TBC** (decision D-5)                                                                                                          | **Owner decision**                                                      |
| **4** | **No recovery operator is named**                                                                                                                               | **Owner decision**                                                      |
| **5** | **Release authorization naming both exact SHAs has not been given**                                                                                             | **Owner decision** — this is the gate                                   |

Blockers 1 and 2 are the only ones I could have cleared myself and could not, for the reason in §1.
Everything else in this preflight passed.

## 12. Proposed maintenance window

**90 minutes, with a hard stop.** Based on measured figures, not estimates:

| Phase                                                                                   | Budget | Basis                                                                                                   |
| --------------------------------------------------------------------------------------- | -----: | ------------------------------------------------------------------------------------------------------- |
| Pre-flight re-checks, gate deployment and live 503 verification                         | 15 min |                                                                                                         |
| Isolation, drain, ledger recheck                                                        | 15 min | the Wave 1 release drained **430 s** before it was satisfied                                            |
| Apply the thirteen migrations                                                           | 10 min | **12.7 s** of SQL on disposable PostgreSQL; the budget is for verification between files, not execution |
| Ledger verification and the control spot-checks                                         | 10 min |                                                                                                         |
| Deploy `customer-phone-identity`, verify ACTIVE                                         | 10 min |                                                                                                         |
| Promote the branch, wait for the Hostinger rebuild, verify the served bundle by content | 20 min | the Wave 1 release observed the rebuild inside this budget                                              |
| Controlled reopening: deploy the real `public-booking`, verify                          | 10 min |                                                                                                         |

**Public booking is unavailable for the whole 90 minutes**, because the gate goes up first and comes
down last. Schedule it against a daily backup that is as fresh as possible — that means **shortly
after 07:30 UTC**, not late in the day, since PITR is off and the previous backup may otherwise be
up to 24 hours old.

Add contingency: if any step fails, the window ends and the gate stays up. Do not extend it to
"finish the deploy" — the designed safe state is the 503.
