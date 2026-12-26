# PEVVY — Wave 2 controlled release execution directive

**Date:** 2026-12-25 · **Prepared by:** Claude Code, lead integration controller
**Status:** **APPLIED TO STAGING. OWNER UAT OUTSTANDING. ACCEPTANCE NOT CLAIMED.** Steps 1-15 are
complete and recorded in §6a with the time each ran. The ledger reads **233**, the Wave 2 frontend
is live on staging and verified by string, and post-release reconciliation shows **no financial
movement at all** beyond the single lead created deliberately at step 14. Step 16 stops here:
**authenticated customer create and edit has not been exercised**, because it needs a signed-in
staff session. Acceptance is the owner's to give and is not claimed.

**Original status line, kept for the record:** **AUTHORIZED, ALL FOUR CONFIRMATIONS RECEIVED, WINDOW OPEN.** The owner has given
exact-SHA authorization conditional on every gate. The 24 December window lapsed unused; the owner
re-opened a 90-minute window on **25 December 2026, from 11:30 EST**, after accepting the refreshed
recovery exposure — see **§0.12**.

Every check recorded in §0 is read-only. Any hosted mutation is recorded in §6 against its step,
with the time it ran; nothing is claimed as done here that is not recorded there.

---

## 0. REVISED WINDOW - refreshed preflight and recovery exposure

**First refreshed 2026-12-25 02:08-02:36 UTC = 2026-12-24, 21:08-21:36 EST. Re-refreshed in full
2026-12-25 16:07-16:12 UTC = 11:07-11:12 EST**, because the 24 December window lapsed unused and a
lapsed authorization is not a licence to proceed. Every figure below is from the second measurement.

The December 25 backup requirement had been **superseded** when no December 25 backup existed. One
now does, so the recovery point is the **December 25 physical backup** — better than the exposure
the owner was originally asked to accept, not worse.

Everything else in this directive is unchanged: the same two candidates, the same 220 -> 233
boundary, Restoration Option 2, the same gates, stop conditions and exclusions.

### 0.1 The backup - VERIFIED COMPLETED, independently

| | |
| --- | --- |
| Backup id | **2668395162** |
| Status | **COMPLETED** |
| Taken | **2026-12-25T07:29:09.994Z** = 2026-12-25, 02:29:09 EST |
| Type | Physical (`is_physical_backup: true`) |
| Age at re-refresh | **8.7 hours** |
| Retention held | **8 backups**, 2026-12-18 through 2026-12-25, all COMPLETED |
| Superseded point | 2658541948, 2026-12-24T07:29:14.262Z, still retained |
| `walg_enabled` | true |
| **`pitr_enabled`** | **FALSE** |
| Region | us-east-2 |

Read directly from the project, not from the dashboard and not from the owner's report.

### 0.2 Recovery limitations - the part that constrains the window

**1. There is no point-in-time recovery.** `pitr_enabled` is **false**. The 07:29:14Z backup is the
*only* restore point. There is no restoring to "the moment before step 7". A restore lands at
**02:29:14 EST on 2026-12-24** and discards everything after it.

**2. That prediction has now resolved, in the owner's favour.** The next automatic backup was
expected at about 2026-12-25T07:29Z, after the 24 December window. The window lapsed, the backup
landed, and it is **verified COMPLETED above**. The release therefore runs behind a recovery point
**8.7 hours old instead of 28**, with the 24 December backup still retained behind it.

**3. A physical restore does not revert anything outside the database.** It does not undo an Edge
Function deployment, it does not restore files in object storage, and it does not revert platform
settings - Data API exposure, the CIDR allow list, SSL enforcement, auth settings. Concretely:

- if the window has deployed the maintenance gate or the Wave 2 `public-booking`, a database
  restore leaves those deployed. Step 3's stop condition already requires recovering the **Wave 1**
  function archived at `8fcc1aca`, and that remains the only way back for function state;
- if the window has left the Data API disabled, a restore does not re-enable it;
- a file uploaded to storage during the window survives a restore as an **orphan**, because the
  metadata row in `storage.objects` is restored but the object itself is not.

**4. The migration ledger is inside the database**, so a restore does roll it back cleanly from 233
to 220. That part is sound.

**5. A restore is an owner dashboard action** and takes the project offline while it runs.

### 0.3 Material staging changes since the backup - MEASURED

Measured across **all 98 tables in `public`, `auth` and `storage` that carry a dated column**,
counting rows written after 2026-12-24T07:29:14.262Z.

| Where | Rows since the backup | Newest |
| --- | --- | --- |
| `auth.refresh_tokens` | 5 | 2026-12-25 02:10:28Z |
| `auth.sessions` | 1 | 2026-12-25 02:10:28Z |
| `auth.users` | 1 (a sign-in touch, not a new user) | 2026-12-25 02:10:28Z |
| **`public.billing_webhook_events`** | **2** | **2026-12-25 01:53:54Z** |
| Everything else in `public` | **0** | - |
| `storage.objects` | **0** | - |

**One person is signed in to staging right now** - a single distinct user, `aal2` (second factor
satisfied), one live refresh token, session last refreshed 02:10:28Z. That session will be drained
by step 5 and the person will have to sign in again.

**Corroboration:** no table in `public` has been autovacuumed or autoanalyzed since the backup. The
most recent is 2026-12-24 05:10:21Z, *before* the cut. Autoanalyze fires on accumulated changes, so
its silence is consistent with no churn.

**Limits of this measurement, stated plainly.** Dated columns catch inserts and updates. They do
**not** catch deletes. Of the 72 base tables in `public`, **18 carry no dated column at all**; of
those 18, twelve are empty, three more (`optional_product_taxes` 12 rows, `plan_vehicle_limits` 6,
`notification_event_recipients` 5) hold static reference or fan-out rows, and the remaining three
do carry a usable date, which I used: `organization_team_events.occurred_at` (0 since),
`rental_pricing_amendments.amended_at` (0 since, newest 2026-12-24 05:19:54Z) and
`billing_webhook_events.received_at` (**2 since**). **I cannot positively exclude a delete** that
left no other trace. Nothing observed suggests one.

### 0.4 The one real finding - Stripe is writing to staging, and will during the window

`billing-webhook` **is deployed on staging** (v4, ACTIVE) and is receiving live sandbox events.

| Received | Event | Result | Attempts |
| --- | --- | --- | --- |
| 2026-12-25 00:53:15Z | `customer.subscription.updated` | `ignored_unknown_customer` | 1 |
| 2026-12-25 01:53:54Z | `invoice.paid` | `ignored_unknown_customer` | 1 |

Both were **ignored**: the Stripe customer maps to no staging organization, so neither touched
`billing_customers` or `billing_events`. The only trace is the audit row itself. That is why §0.3
shows zero elsewhere.

**Two events arrived in the 100 minutes before the refresh, the latest 35 minutes before it.**

> **Corrected at 03:08Z, and the correction weakens my own earlier claim.** I first wrote that more
> deliveries were *likely* during the window. **Re-checked 75 minutes later: no further event has
> arrived.** Two events an hour apart, then silence, reads as a single subscription billing cycle -
> `customer.subscription.updated` followed by its `invoice.paid` - **not** an hourly heartbeat. So
> the probability of a delivery landing inside a 90-minute window is **low, not likely**. The
> preparation below is still worth doing, because one arriving is possible and the cost of being
> surprised by it is higher than the cost of capturing the delivery state first. But it should be
> read as a contingency, not an expectation.

This matters for three reasons:

1. **Containment will break these deliveries.** `billing-webhook` reaches the database through
   PostgREST like every other Edge Function (§7). With the Data API off, its write fails. Stripe
   will see a failure and retry with backoff.
2. **The owner's Stripe gate will therefore look worse after the window than before it**, and that
   is expected, not a defect. Gate 4 should record the delivery and retry state **before** the
   window so that the two can be told apart afterwards.
3. **Nothing of value is at risk**, because these events are already being ignored. **No Stripe
   configuration change and no event replay is authorized** - if endpoint isolation starts to look
   necessary, that is an owner decision requested in advance, never taken here.

### 0.5 Recovery exposure - FOR THE OWNER'S EXPLICIT ACCEPTANCE

**Restoring the 2026-12-24T07:29:14Z backup would discard, in total:**

| | |
| --- | --- |
| Business data | **Nothing.** Zero rows written in `public` since the backup, apart from the two ignored webhook audit rows |
| `billing_webhook_events` | **2 audit rows**, both `ignored_unknown_customer`, no downstream effect |
| Authentication | **one person's sign-in state** - 1 session, 5 refresh-token rows. Effect: that person signs in again |
| Storage | **Nothing.** Zero object writes; metadata and files are in sync |
| Migrations | the ledger returns to **220**, which is the intended outcome of a restore |
| Edge Functions | **nothing is reverted** - see §0.2 point 3 |
| Platform settings | **nothing is reverted** - see §0.2 point 3 |

**So the exposure of a 19-hour-old backup is, on measurement, close to nil for business data, and
the whole of it is one person's session plus two ignored webhook rows.** The real constraint is not
the age of the backup - it is **the absence of PITR**, which means any restore gives back the
02:29 EST state and nothing finer, and that **function and platform state must be recovered
separately, by hand.**

**This is the exposure the owner is asked to accept explicitly before any mutation.**

### 0.6 Gate status at the refresh

| # | Gate | State |
| --- | --- | --- |
| 1 | Fresh COMPLETED physical backup | **PASS** - 2658541948, COMPLETED, 2026-12-24T07:29:14.262Z, verified directly. Superseding the Dec 25 requirement is the owner's decision; the exposure is §0.5 |
| 2 | Recovery operator present | **OWNER** - attestation outstanding |
| 3 | Candidates unchanged | **PASS** - `a8335de…` tree `f1c31dd…`, `533bd66…` tree `ed1e8ac…`, both clean, both at remote parity, CI `success` on the exact SHAs (runs 51676375340, 51676486929) |
| 4 | Stripe sandbox endpoint and delivery state | **OWNER** - dashboard, outstanding. See §0.4: capture it **before** the window |
| 5 | Staging baseline preserved | **PASS** - ledger **220**, last `20270102130000`, read from `supabase_migrations.schema_migrations` itself; **7** Edge Functions, all ACTIVE, `public-booking` **v3**, **none redeployed since 2026-12-20**; `origin/staging` = `8fcc1aca…` |
| 6 | `app` schema unexposed | **PASS** - live probe returns `PGRST106`, hint names **`public`** alone |
| 7 | `anon` denied | **PASS** - live probe returns `42501 permission denied for table customers` |
| 8 | Frontend still Wave 1 | **PASS** - the staging host serves `index-CDz51fRz.js` and `errors-DAT7Fx7Z.js`, unchanged; **by content**, the three Wave 2 deposit-refusal strings are absent from the served bundle and present in `a8335de` |
| 9 | Deposit compatibility | **PASS, and now measured against the trigger predicate.** The guard fires only on `reserved -> active` with `deposit_minor > 0`. Staging holds **12 reserved rentals, 0 with a deposit requirement**; the one rental carrying a deposit is already `active` and cannot re-enter the transition. `draft` is empty |
| 10 | No BYPASSRLS leak | **PASS** - `anon`, `authenticated`, `authenticator` all `rolbypassrls false`; `service_role` and `postgres` true, `rolsuper` **false** for every one |
| 11 | Reserved identifiers unused | **PASS** - **zero** migration files named `20270115100000` or `20270116100000` on any ref. The six string hits are this repository's own documentation |
| 12 | Network boundary | **UNCHANGED** - CIDR `0.0.0.0/0` and `::/0`, applied 2026-11-17. No change authorized |
| 13 | Statistics counters usable | **PASS** - `pg_stat_database.stats_reset` = 2026-11-13 21:12:45Z. No reset today, so the §7a deltas are valid |

**`pg_stat_database` reference capture, 2026-12-25 02:20:22Z:** `xact_commit` 2430519,
`xact_rollback` 3654, `tup_inserted` 36397, `tup_updated` 14699, `tup_deleted` 6041. This is a
reference, **not** the T0 of §7a - T0 is taken at drain start inside the window.

**Baseline counts for step 6:** 220 ledger rows, 7 auth users, 4 organizations, 50 storage objects
in 10 buckets, rentals 48 live (12 reserved, 3 active, 14 completed, 19 cancelled), 167 rental line
items, 107 rental invoices, 11 billing webhook events, 37 rental pricing amendments.

### 0.7 Remaining actions that are the owner's, not mine

| | Action | Why it cannot be mine |
| --- | --- | --- |
| 1 | **Confirm the recovery exposure in §0.5** | The owner asked for it explicitly, and it is the premise of the window |
| 2 | **Capture the Stripe sandbox endpoint, delivery and retry state** - before the window | No Stripe access from this workspace |
| 3 | **Confirm presence as recovery operator** for the whole window | Attestation |
| 4 | **Disable the Data API** at step 4, and **restore it to `public` only** at step 13b | **Dashboard or Management API only.** The CLI has no command for it, and my Management API path is blocked - see §0.8 |
| 5 | **Read back auth settings** - TOTP on, sign-up disabled, anonymous sign-in disabled | Attested in `.env.local`, never observed by me. A read-back is a dashboard action |
| 6 | **Give the explicit GO**, naming the start time | Required by the owner's own instruction |

Items 1-3 and 6 gate the window. Items 4 and 5 happen inside it.

### 0.8 A capability limit the owner should know about

A safety control in this workspace **refuses to let me read the Supabase personal access token from
the Windows credential store.** I did not work around it. The consequence is narrow but real:

- **Read-only SQL against staging works**, through the Supabase CLI's own authenticated connection
  (`supabase db query`). Everything measured above was taken that way. **§7a's detector and tuple
  counters are therefore fully executable by me**, which was an open question in the previous
  revision;
- **Management API writes are not available to me at all.** Disabling and restoring the Data API is
  consequently an **owner dashboard action**, at step 4 and step 13b. This is the one place where
  the sequence needs the owner's hands rather than mine, and it should be planned for rather than
  discovered mid-window.

The outstanding housekeeping item is unchanged: **`del E:\q_tmp.mjs`**, left by a review agent
outside every worktree. A filesystem safety control refused the removal and I did not bypass it.

---


### 0.9 Step-6 reconciliation reference — captured 2026-12-25 02:5x UTC, read-only

This is the **pre-window reference**, not the step-6 capture itself. Step 6 must be re-run inside
the window, after the drain, so that step 15 compares like with like. It is recorded here so the
window does not spend time composing the query, and so any drift between now and the window start
is visible rather than assumed.

The ready-to-run statement is saved at
`C:\Users\Oni\AppData\Local\Temp\claude\23ee9259afd0df44\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\scratchpad\recon2.sql`
— 30 tables across rentals, contracts, invoices, payments, deposits, customers, booking leads,
billing and vehicles.

> **Operational gotcha, found the hard way:** `supabase db query` parses a statement beginning with
> a `--` SQL comment as a command-line flag and fails with `UnrecognizedOption`. The statement must
> start with `select`. The saved file already does.

| Table | Rows |
| --- | --- |
| `billing_checkout_sessions` | **2** |
| `billing_customers` | **2** |
| `billing_events` | **8** |
| `billing_plans` | **6** |
| `billing_platform_state` | **1** |
| `billing_subscriptions` | **1** |
| `billing_webhook_events` | **11** |
| `booking_leads` | 0 |
| `customers` | **18** |
| `financing_payments` | 0 |
| `organization_settings` | **4** |
| `organizations` | **4** |
| `payment_allocations` | **4** |
| `payments` | **147** |
| `rental_assignment_backfill_anomalies` | 0 |
| `rental_assignment_corrections` | 0 |
| `rental_condition_photos` | 0 |
| `rental_contracts` | **35** |
| `rental_deposit_releases` | **13** |
| `rental_drivers` | **48** |
| `rental_invoices` | **107** |
| `rental_line_item_optional_products` | **53** |
| `rental_line_item_tax_snapshots` | **157** |
| `rental_line_items` | **167** |
| `rental_odometer_corrections` | 0 |
| `rental_pricing_amendments` | **37** |
| `rental_vehicle_assignments` | **16** |
| `rental_vehicle_inspections` | **9** |
| `rentals` | **48** |
| `vehicles` | **50** |

**Zero `booking_leads`** is worth noting for step 14: a successful public-booking submission must
take that count from 0 to exactly 1.


### 0.10 A scheduled job fires inside the window — verified harmless, but know it is there

`.github/workflows/account-closure.yml` runs on `schedule: cron '17 3 * * *'` — **03:17 UTC daily**.
A 90-minute window starting at 03:10 UTC contains it.

**It cannot touch staging, and this is now verified directly rather than inferred.**

| Check | Result |
| --- | --- |
| Repository variable `SUPABASE_FUNCTIONS_URL` | **`https://ysnumxtzcgzyabrghxwq.supabase.co/functions/v1`** — the **production** project |
| Closure functions on staging | **NOT DEPLOYED.** Staging holds exactly seven: `billing`, `billing-webhook`, `customer-messages`, `mfa-reset`, `pricing`, `public-booking`, `team-invitations` |

So there are **two independent reasons** it cannot write to `yeklucfthspvejlkffln`: it points at a
different project, and the functions it calls do not exist on this one. The earlier preflight
recorded this as *partially verified, from the Wave 1 release*; it is now read from the repository
variable itself.

**Why it is still worth naming.** The job will run, against production, while the staging window is
open. If it fails for its own unrelated reasons it produces a workflow notification during the
window, and a notification arriving mid-window is easy to misread as fallout from the release.
**It is not. Do not react to it, and do not let it trigger a rollback decision.**

The companion `account-closure-staging.yml` — the one carrying a `purge` input — is
**`workflow_dispatch` only**. It cannot fire on a schedule and nothing in this release invokes it.
**No account purge is authorized.**

> Also confirmed from the same listing: repository variable `VITE_SUPABASE_URL` is
> **`https://yeklucfthspvejlkffln.supabase.co`**, so the Hostinger frontend build at step 12 points
> at **staging**, which is what step 12 must verify rather than assume.


### 0.11 A Wave 2 control limitation — raised, and accepted by the owner

Found while independently reviewing a separate programme, verified against this repository, and
raised because **the owner was being asked to accept this control as part of the release.**

**The finding, stated without its mechanism.** The Wave 2 deposit control, and the pre-existing
rental lifecycle guard alongside it, do not cover every write path that reaches the database. The
deposit is enforced on every path the product itself uses. It is not enforced on one path outside
the product's own screens, available to an already-authenticated member of the agency.

**No mechanism, trigger name, file reference or reproduction is recorded in this document.** This
document is pushed to a remote and the limitation is live. The analysis is held locally and is
available on request; ask for it directly rather than having it committed.

### What this is, and what it is not

| | |
| --- | --- |
| **Is** | A real limitation on the coverage of a control released in this wave |
| **Is not** | A regression introduced by Wave 2. The shape predates it by four months; Wave 2 inherited the pattern rather than creating it |
| **Is not** | Reachable anonymously. It requires an already-authenticated member of the agency with elevated rights |
| **Is not** | A cross-tenant hole. RLS still confines the actor to their own organization |
| **Is not** | A path that moves money out. It permits a handover without a collected deposit; it transfers nothing |

**Before Wave 2 there was no deposit enforcement at all**, so the release strictly improves on the
previous position. The honest claim is simply narrower than "the deposit is enforced": **the deposit
is enforced on every path the product itself uses.**

### The owner's decision — D-28

The Wave 2 candidates were left untouched while this was outstanding. Closing the gap would have
meant changing a certified migration or adding a fourteenth, either of which forces recertification
and produces a new SHA, against the owner's standing instruction:

> *"If an approved remediation disposition requires modifying either Wave 2 candidate before
> release, identify that conflict explicitly and stop at the authorization boundary. Do not
> silently substitute a new SHA."*

So it was identified and stopped at, not fixed. Three dispositions were put to the owner on
2026-12-25: accept and release · release and register the gap as a separate remediation · close it
before release, forfeiting the window.

**The owner chose to accept and release.** The certified SHAs stand unchanged, the release proceeds,
and this section is the record that the limitation was known, disclosed and accepted before
mutation rather than discovered afterwards.

The identical shape affected a new guard in the separate Agency Settings programme, where it **has**
been closed, because those columns are not under Wave 2 authorization. That fix is not carried into
Wave 2.

### 0.12 The 25 December re-refresh, and the four confirmations

The 24 December window **lapsed unused**. The owner's authorization named that date, so it expired
with it; the lapse was raised rather than treated as a formality, and the owner re-opened the
window on 25 December. **No gate figure was carried over.** Everything below was measured again
between 16:07 and 16:12 UTC.

| Gate | Re-measured | Verdict |
| --- | --- | --- |
| Candidate SHAs | `a8335de` · `533bd66` · `36d523d`, all `dirty=0` | unchanged |
| Migration ledger | **220**, last `20270102130000` | unchanged |
| Reserved identifiers | `20270115100000`, `20270116100000` absent from the ledger | still free |
| Edge Functions | **7**, all ACTIVE, none redeployed since 2026-12-20; `public-booking` v3, `billing-webhook` v4 | unchanged |
| `app` schema | `PGRST106` — *"Only the following schemas are exposed: public"* | not exposed |
| `anon` read of `customers` | `42501 permission denied` | refused |
| BYPASSRLS | false for `anon`, `authenticated`, `authenticator`; `rolsuper` false for every role checked | unchanged |
| Deposit compatibility | 12 reserved, **0 carrying a deposit requirement**; 3 active (1 past the transition), 14 completed, 19 cancelled | **PASS** |
| Staging frontend | `index-CDz51fRz.js` / `errors-DAT7Fx7Z.js`; all three Wave 2 deposit strings **absent from the served bundle** | still Wave 1, by content |
| Branch tips | `origin/staging` `8fcc1aca`, `origin/main` `31383a97` | unchanged |

**Material change since the recovery point**, measured across all 98 dated tables in `public`,
`auth` and `storage`: **zero rows in `public`, zero in `storage`**, and in `auth` a single sign-in —
one user, one session, two refresh tokens, all at `16:07:24Z`. Every step-6 reconciliation count is
identical to the earlier baseline: rentals 48, line items 167, invoices 107, payments 147,
customers 18, vehicles 50, organizations 4, booking leads 0, webhook events 11, line-item optional
products 53. **Staging has not moved.**

The same blind spot still applies and is not papered over: dated columns do not see deletes, and 18
of 72 public base tables carry no dated column — 12 empty, three static, and the three with usable
dates checked directly.

### The four confirmations, and what each one actually was

| Required | Given |
| --- | --- |
| Stripe delivery and retry state | Owner: *"Stripe looks fine"* |
| Recovery exposure, explicitly accepted | Owner accepted the **25 December 07:29:09Z** restore point, no PITR, with one lost sign-in as the whole exposure |
| Recovery operator availability | Owner confirmed availability for the 90 minutes opened |
| Explicit GO | Owner: *"proceed with the Wave 2 window"*, reaffirmed against the lapsed date |

**The §0.11 disposition was also settled before any mutation:** the owner chose to **accept and
release**, so the certified SHAs stand unchanged. That decision is recorded as **D-28**.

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

> **SUPERSEDED BY §0.6.** This section records the gate status as it stood before the window was
> revised. It is kept as evidence of the earlier measurement, not as the current position. **§0.6
> is the live gate table.**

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

> **SUPERSEDED BY §0.** The owner has revised the window to **tonight, 24 December 2026 EST**, 90
> minutes, commencing on an explicit GO. The Option A window below (2026-12-25 14:00-15:30 UTC /
> 09:00-10:30 EST) **no longer applies**, and with it the requirement for a December 25 backup.
> The December 24 backup is the recovery point and its exposure is set out in **§0.5**.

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

## 6a. EXECUTION LOG — what actually ran, with times

**Window re-opened 2026-12-25 and extended by the owner when the original 90 minutes lapsed. All
times UTC.** Nothing is recorded here that was not measured; a step with no outcome recorded has
not run.

| # | Step | Ran at | Outcome |
| --- | --- | --- | --- |
| 1 | Refresh every REFRESH gate, repeat the two owner checks | 17:45–17:50 | **PASS.** 13 gates re-measured from scratch; none carried over |
| 2 | Deploy the maintenance gate, Edge Function only | **17:52:57** | **DONE.** `public-booking` ACTIVE **v4**, `verify_jwt=false`, bundle `5a6458e400a5643e2cbfda6a8749f1e95b54828331b888454fef0d4dd339154f`. Exactly two assets uploaded. **The gate branch was not promoted** |
| 3 | Verify hosted maintenance behaviour | 17:53–17:55 | **PASS.** POST → 503 with `Retry-After: 3600` and `Cache-Control: no-store`; OPTIONS → 204 with CORS; lead-shaped POST → 503 and `booking_leads` **0** |
| 4 | Establish writer containment | owner, ~00:38 | **DONE, owner dashboard action.** REST moved from answering in-database errors to `PGRST002` / 503 — PostgREST can no longer reach the database at all. Schema list untouched |
| 5 | Drain > 400 s with a continuous detector | 00:43:17–00:52:31 (**554 s**) | **PASS.** 31 samples, 0 failed. **0 open transactions.** 12 backends started inside the drain, all `authenticator` from `::1` — PostgREST retrying because containment is on. Tuple delta attributed, not waived: see 6b |
| 6 | Capture pre-migration reconciliation evidence | 00:56 | **CAPTURED.** Counts and totals, 17 entities — the step-15 baseline |
| 7 | Apply exactly the thirteen certified migrations | dry run **00:58:12**, push **00:58:33** | **DONE.** Dry run listed exactly 13 in manifest order, `20270114100000` absent, `seeds: []`, `roles: []`. All 13 applied |
| 8 | Verify ledger 233 and the control table | 00:59–01:01 | **PASS.** Ledger **233**, last `20270113110000`, 0 missing / 0 divergent / 0 remote-only. Full control table verified |
| 9 | Deploy `customer-phone-identity` | **01:01:38** | **DONE.** v1 **ACTIVE**, `verify_jwt = true`, matching `config.toml` |
| 10 | Deploy the Wave 2 `public-booking` | — | **DEFERRED TO 13a**, as Restoration Option 2 requires. The gate stays up until the frontend is verified |
| 11 | Promote the application successor | **01:02:53** | **DONE.** `origin/staging` `8fcc1ac..a8335de`, **fast-forward, not forced**. `533bd66` confirmed absent from the lineage |
| 12 | Verify Hostinger | **01:04:01** | **PASS.** Rebuilt in 40 s to `index-uLmtO_GL.js` (359,472 B) / `errors-K2xfMUdo.js` (35,835 B), both `application/x-javascript`. All four Wave 2 deposit strings present in the served bundle, absent before. A nonexistent asset returns `200 text/html`, proving the SPA fallback exists and is **not** what is being served |
| 13a | Deploy the real Wave 2 `public-booking` | **01:05:03** | **DONE.** ACTIVE **v5**, `verify_jwt=false`, bundle `3997bb20b724ec407887eec47fbe9446433eb73ebd30402c062967bb6c615b62` — different from the gate's. Six assets, versus the gate's two. **Gate lifted after 7.2 hours** |
| 13b | Restore the Data API to `public` only | owner, ~01:07 | **PASS.** `Accept-Profile: app` → `PGRST106` with the hint naming **`public` alone**; `graphql_public` also refused; GraphQL endpoint 406 |
| 13c | Restore the remaining step-4 controls | 01:08 | **PASS, and there were none to restore.** Network restrictions unchanged: `0.0.0.0/0` + `::/0`, applied 2026-11-17. The Data API was the only control altered |
| 13d | Verify stale Wave 1 clients fail safely | 01:09 | **PASS on the safety property, with a correction — see 6d** |
| 14 | Public booking end to end | **01:12** | **PASS (public path).** One real submission to `pevvy-qa-tenant-a` → **201**, reference `REQ-EKZ9ET6Q`, **exactly one** lead created (0 → 1), `phone_e164 = +14155552671`, `phone_country_code = US`, status `new`, quoted total 14,000 minor. **Authenticated customer create and edit is NOT done — it needs a signed-in staff session and is owner UAT** |
| 15 | Post-release reconciliation | 01:14 | **PASS.** Across 17 entities the **only** delta is `booking_leads` +1 row / +14,000 minor — the lead deliberately created at step 14. Every financial total unchanged through thirteen migrations. Security: `anon` → `42501` on all seven tenant tables, `app` unreachable, storage unchanged |
| 16 | Handback, stop at the acceptance checkpoint | — | Owner UAT outstanding. **Acceptance is not claimed and is not mine to give** |

### 6d. CORRECTION — the stated reason for Restoration Option 2 was wrong

§7.3 says a stale Wave 1 client "could not convert" a lead because `convert_booking_lead` moved to
the Wave 2 signature. **Measured against the live database, that is not what happens.**

| Stale path | Actual behaviour |
| --- | --- |
| `public_booking_create_lead` with 9 arguments | **ABSENT.** Refused cleanly, no partial write — as described |
| `convert_booking_lead` with the old signatures | **All three overloads exist** (2, 3 and 5 arguments). `20270107100000` deliberately recreates them as shims: the 3-argument form delegates to the 5-argument form with nulls, the 2-argument form delegates further. It then revokes each from `public, anon` and grants execute to `authenticated`, with an assertion block enforcing exactly that |

So a stale authenticated client is **not refused** — it is routed through the Wave 2 implementation
by an intentional compatibility shim. Verified live: `anon` cannot execute **any** of the three;
`authenticated` can.

**The safety property 13d asks for still holds** — no partial write, no corruption, and the public
role cannot reach conversion at all. **Option 2 was still the right choice**, because it avoids the
stale-frontend window entirely rather than relying on a shim being correct. But the justification
recorded in §7.3 did not survive measurement, and this is the **second** time a claim in this
document was inferred rather than measured — §7.1 was the first, and the owner caught that one.


### 6b. The drain tuple delta, attributed rather than waived

`tup_updated` moved **+12** between T0 and T1, and §7a says tuple movement is never waved through.

| Finding | Evidence |
| --- | --- |
| No dated table in `public`, `auth` or `storage` moved | The 98-table sweep run against T0 returned **nothing** |
| The entire delta is one system catalog | Two per-table snapshots 90 s apart: **`pg_catalog.pg_authid`, 1 update, nothing else in the database** |
| It changes nothing the release depends on | `anon`, `authenticated`, `authenticator` all still `rolbypassrls=false` and not superuser; 31 roles, none added |

The cause is Supabase platform credential rotation on its own internal roles. **A 1:1 coincidence was
rejected on the evidence:** there were also exactly 12 new `authenticator` backends during the drain,
which looked like the explanation and was not.

### 6c. A scheduler gate that had been missed

Gate 17 checked GitHub Actions cron and **not** schedulers inside the database. The drain series
surfaced `pg_cron scheduler` and `pg_net` backends. Checked before step 7 rather than after:
**neither extension is installed** — only `supabase_vault` — so there is no job table and no async
HTTP queue, and nothing in-database could fire during the migration. `cron.job` does not exist.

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
