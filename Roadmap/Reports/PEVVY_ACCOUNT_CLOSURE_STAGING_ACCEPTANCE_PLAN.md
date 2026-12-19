## 2026-12-18 — Staging configured; two preconditions newly met, one new blocker found

Staging Supabase `yeklucfthspvejlkffln` was confirmed the only linked project before every
remote command, and every command was additionally pinned with an explicit
`--project-ref yeklucfthspvejlkffln`. Production `ysnumxtzcgzyabrghxwq` was **not contacted**.
No GitHub secret or variable was touched. No Edge Function was deployed, no migration applied,
and no scheduled processing activated.

### Configured on staging Supabase today

Both secrets were **absent** before (16 secrets present); there are now 18.

| Name | Verification |
|---|---|
| `ACCOUNT_CLOSURE_RUNNER_SECRET` | Generated `openssl rand -hex 32` — **64 characters, 256 bits**, double the enforced `MIN_RUNNER_SECRET_LENGTH = 32`. Applied via `secrets set --env-file` so the value never entered `argv`, never entered the repository and was never echoed. The scratch file was overwritten from `/dev/urandom` and deleted; `git status` is clean. The round-trip digest matches the digest computed locally of the generated value, so the write landed intact. |
| `CLOSURE_OPERATOR_EMAIL` | Set to the owner-approved `hello@pevvy.io`. Its digest equals `sha256("hello@pevvy.io")`, confirming the exact value landed. |

No secret value appears in this document, in any report, or in any log.

### The runner secret is deliberately unrecoverable — and that has a consequence

Supabase function secrets are write-only; `secrets list` returns only a digest. The value set
today **was never printed and cannot be read back by anyone, the owner included.**

That is the correct security posture — staging now holds a secret unrelated to production's,
so neither environment can drive the other — but **it cannot be used to drive the acceptance
run**, whose driver needs the secret in hand. When acceptance is authorized, the owner should
generate their own value in their own session per §3 of
`PEVVY_ACCOUNT_CLOSURE_SECRET_PROCEDURE.md` and re-set it **on staging Supabase only**. That
overwrites today's value and touches nothing else.

Until then the state is fail-safe: **staging is configured but undriveable.**

### NEW BLOCKER — a staging operator notice is indistinguishable from a production one

`supabase/functions/_shared/closure-notice.ts` builds operator subjects at `:350`, `:420` and
`:320` from `PRODUCT_NAME = 'Pevvy'`, a fixed constant in `_shared/email-layout.ts:333`. A
search for `ENVIRONMENT|APP_ENV|DEPLOY_ENV|PEVVY_ENV` across `supabase/functions/` returns
**nothing**: there is no environment concept anywhere in the Edge Function surface.

A staging closure notice arriving at `hello@pevvy.io` would therefore carry the same subject
form, the same sender identity and the same body as a production one. The body instructs the
operator to *"cancel it in Stripe so the deletion can proceed"*. **The realistic harm is an
operator acting on a staging notice by cancelling a real customer's Stripe subscription.**

The only distinguishing signal today would be the synthetic agency's name — a human-judgement
control, not a technical one.

**Two corrections, proposed and NOT implemented:**

1. **Zero code.** Set staging's `CLOSURE_OPERATOR_EMAIL` to a plus-addressed alias such as
   `hello+staging@pevvy.io` — same mailbox, filterable, self-labelling. Smallest possible
   change, but it deviates from the literal address the owner approved and needs a one-line
   confirmation.
2. **One optional environment variable.** Add `CLOSURE_NOTICE_ENVIRONMENT_LABEL`, read once
   beside `operatorAddress` in `account-closure-notice/index.ts` and prefixed to the two
   operator subjects when non-empty, giving `[STAGING] Account closure: …`. Set on staging
   only. **Unset on production means production behaviour is byte-identical**, so no
   production change is required; it fails open to today's behaviour.

This gates the *acceptance run*, not today's configuration: `account-closure-notice` is not
deployed on staging, so no email can be sent from staging by any route today.

**Recommendation: treat this as a precondition for any notice-sending acceptance case, not as
a follow-up.**

### Scheduler isolation — CONFIRMED SAFE, now with defence in depth

- `.github/workflows/` holds exactly two files. A search for `cron:` across all workflows
  returns **one** line: `account-closure.yml:33` — `'17 3 * * *'`.
- That workflow is driven entirely by `vars.SUPABASE_FUNCTIONS_URL` and
  `secrets.ACCOUNT_CLOSURE_RUNNER_SECRET`, both repository-scoped and **both production's**.
  There is no `environment:` key, so no staging dimension exists. Left untouched.
- **Production cron → staging: impossible.** The URL points at production; and even if it were
  repointed, production's secret no longer matches staging's, so `isAuthorizedRunner` would
  fail the constant-time compare and staging would answer **401** — failing the job red rather
  than draining staging. **This safe-fail property did not exist before today**, because
  staging had no secret at all.
- **Staging → production: impossible.** Staging has no scheduler. `pg_cron` appears only in a
  migration *comment* saying it is deliberately not installed; `create extension … pg_cron`
  and `cron.schedule` return **nothing** across all migrations and functions.

### Open item — `TEAM_APP_URL` origin not determined

On staging, `TEAM_APP_URL` and `BILLING_APP_URL` share a digest, so they are the same value.
Its origin could not be identified: a bounded sweep of twelve plausible candidates produced no
match, and the sweep was stopped rather than continue guessing at configuration.

This matters because `TEAM_APP_URL` becomes the **"Open Settings to restore" link** in the
members email (`closure-notice.ts:197-204`). **If staging's value is the production site, a
staging test email would link a tester into production.**

**The owner should read it in the staging dashboard and confirm it is not `pevvy.io` before
any members-notice acceptance case is run.**

### Precondition status

| # | Precondition | Status |
|---|---|---|
| P1 | Linked ref is `yeklucfthspvejlkffln` | **Met** — verified today |
| P2 | `ACCOUNT_CLOSURE_RUNNER_SECRET` set, ≥ 32 chars | **Met today** (64 hex) — but see the unrecoverability note above; the owner must re-set a value they hold before driving |
| P3 | `CLOSURE_OPERATOR_EMAIL` set | **Met today** — `hello@pevvy.io` |
| P4 | `TEAM_EMAIL_*` present | **Met** — all three |
| P5 | Both closure functions deployed ACTIVE on staging | **NOT MET** — `account-closure` and `account-closure-notice` remain undeployed. Deployment is not authorized. **This is the single hard blocker on the whole acceptance run.** |
| P6 | Closure migrations applied to staging | **Not verified** — out of scope today |
| P7 | No GitHub workflow pointed at staging | **Met** — `.github/` untouched, verified production-pointing and left alone |
| P8 | Environment marker on operator notices | **NOT MET** — new blocker above |
| P9 | `TEAM_APP_URL` confirmed not production | **NOT MET** — open item above |

### Synthetic-agency rules for the run, when it is authorized

1. Every fixture is a **disposable synthetic agency** created through the product interface by
   a throwaway owner account, so rows are shaped exactly as real ones. Never an agency with a
   real customer, vehicle or rental, on any project.
2. Give each an **unmistakably synthetic name** carrying a date and case id, e.g.
   `ZZ-ACCEPT-20261218-01 (SYNTHETIC — DO NOT ACTION)`. Until P8 is corrected, the name is the
   only thing distinguishing the operator email from a production one, so it must do that work
   explicitly.
3. Use **disposable member addresses**. Resolve P9 first so testers are not linked into
   production.
4. **One fresh fixture per destructive case.** No fixture is reused after a purge.
5. **Record identifiers before any purge** — organization id, member user ids, storage keys.
   The purge destroys the rows that are the only record of what existed.
6. **Non-destructive authorization cases run first** and need no fixture: no bearer → 401;
   garbage bearer → 401; a valid user session attempting the drain → must not reach the drain
   path. These exercise the authorization helpers with zero data at risk.
7. **Drive by explicit request against the staging URL only.** Pass the secret in a headers
   object, never in `argv`. Clear it afterwards. **No scheduler is to be created on staging and
   `.github/` is not to be edited.**
8. **Destructive scheduled processing is NOT activated by any of this.** Every destructive step
   is a deliberate, attended, manual invocation.
9. The grace period is shortened **one fixture at a time**, never with an unbounded `WHERE`.
   That SQL step still needs its own explicit owner sign-off.
10. **Out of scope by design:** anything touching Stripe, production, or the GitHub workflow.

### Stripe — verification only

Stripe-related secret **names** present on staging: `BILLING_STRIPE_SECRET_KEY`,
`BILLING_STRIPE_WEBHOOK_SECRET`, `BILLING_PLAN_CATALOGUE`, `BILLING_TRIAL_DAYS`,
`BILLING_APP_URL`. Nothing was rotated or modified.

Per the owner's statement, production and staging intentionally both use Stripe **test-mode**
credentials, so matching digests between environments are **expected and not a finding**.
Transition to live Stripe credentials is recorded as a **production launch requirement**.

Noted from the code: `_shared/account-closure.ts:18-23` — the closure job **never touches
Stripe** by design; cancellation is always a human action in the dashboard. That is exactly
why the operator email in P8 carries real-world consequence.

---

# Staging acceptance plan — account-closure / account-closure-notice

Target: **staging `yeklucfthspvejlkffln` only**. Production `ysnumxtzcgzyabrghxwq`
is out of bounds and is never contacted by any step here.

Rule for the whole plan: **every destructive case runs against a fresh, disposable,
synthetic organization created for that one case, and against nothing else.** No
case is run twice against the same fixture; no case touches an organization that a
human has ever used. There is no "clean up afterwards" step, because the purge is
the cleanup and the fixture exists only to be destroyed.

Nothing in this plan is executed by this agent.

---

## 0. Preconditions

| #   | Precondition                                                                  | How confirmed                          |
| --- | ----------------------------------------------------------------------------- | -------------------------------------- |
| P1  | `supabase/.temp/project-ref` == `yeklucfthspvejlkffln`                        | OBSERVED, already true                 |
| P2  | `ACCOUNT_CLOSURE_RUNNER_SECRET` set on staging, >= 32 chars                   | `ac_secret_procedure.md` §3            |
| P3  | `CLOSURE_OPERATOR_EMAIL` set on staging to a mailbox the tester can read      | owner names it                         |
| P4  | `TEAM_EMAIL_PROVIDER=resend`, `TEAM_EMAIL_API_KEY`, `TEAM_EMAIL_FROM` present | already in the 16                      |
| P5  | Both functions deployed and ACTIVE on staging                                 | `npx supabase functions list`          |
| P6  | Closure migrations applied to staging                                         | `npx supabase migration list --linked` |
| P7  | No GitHub workflow has been pointed at staging                                | nothing changed in `.github/`          |

Driver for every call (PowerShell, from `ac_secret_procedure.md` §3.5):

```powershell
$base    = "https://yeklucfthspvejlkffln.supabase.co/functions/v1"
$headers = @{ Authorization = "Bearer $secret"; 'Content-Type' = 'application/json' }
# notices
Invoke-RestMethod -Method Post -Uri "$base/account-closure-notice" -Headers $headers -Body '{}'
# purge
Invoke-RestMethod -Method Post -Uri "$base/account-closure"        -Headers $headers -Body '{}'
```

---

## 1. Fixture recipe — one per destructive case

Create each fixture through the **product**, signed in as a throwaway owner, so the
rows are shaped exactly as real ones are. Only the two items marked SQL are not
reachable through the UI.

1. **Throwaway owner account** — a mail-alias address the tester controls
   (`+ac1@`, `+ac2@`, …). Enrol TOTP (mandatory; the DB enforces it).
2. **Agency** named `ZZ-AC-FIXTURE-<n>` so it is unmistakable in any list.
   _Record the organization id now_ — after the purge, `name` becomes
   `'Closed agency'` and nothing else identifies it.
3. **A second throwaway member** in one fixture only, who is _also_ a member of a
   second fixture agency — this is the "kept user" for AC-10.
4. **Synthetic tenant data**, all obviously fake: 2 vehicles, 2 customers with
   invented names/ID numbers, 1 rental with a contract, 1 expense, 1 financing
   agreement with one payment, 1 maintenance record, 1 incident, 1 booking lead.
5. **Junk files in every one of the ten buckets.** Use small generated files
   (e.g. a 1 KB text file renamed, a 1 px PNG) — never a real document. Upload via
   the product where the UI allows it; for buckets the UI cannot reach in a short
   session, upload directly under the fixture's own `<organization_id>/` prefix:

   `customer-documents`, `rental-documents`, `vehicle-documents`, `vehicle-photos`,
   `expense-receipts`, `financing-documents`, `organization-logos`,
   `maintenance-documents`, `incident-photos`, `incident-documents`

   This list is exactly `STORAGE_BUCKETS` in `_shared/account-closure.ts` and
   exactly the bucket list in `app.organization_collect_objects`
   (`20261125130000`). Seeding all ten is what proves the two agree in practice.

6. **No billing subscription**, except in AC-4 where one is the point.

### Identifiers to record BEFORE any purge

The purge destroys the only way to find these again. Capture into a local notes
file (ids and counts only — no customer data):

- organization id (uuid)
- the two member user ids
- for each bucket: the full storage key of every seeded object
- the booking lead id and its `created_at`
- a `select count(*)` per purged table, as a before-picture

---

## 2. The one SQL exception — and it needs explicit owner sign-off

**OWNER SIGN-OFF REQUIRED — DECISION D-3.**

The 30-day grace period **cannot be shortened through the product**. OBSERVED,
`supabase/migrations/20261108100100_account_closure_actions.sql:33-67`:

```sql
create or replace function public.organization_request_closure(p_organization_id uuid)
...
     set closure_requested_at = now(),
         closure_requested_by = (select auth.uid()),
         closure_purge_after  = now() + interval '30 days'
```

and the file header, lines 7-11: _"THE WINDOW IS ALWAYS THIRTY DAYS.
organization_request_closure takes only the organization id; there is no parameter
and no code path by which a caller can shorten the window. … A self-serve immediate
purge was the most dangerous capability this product could have had, and removing
it beats guarding it."_

So proving the purge on staging requires one direct UPDATE, run by the owner, in
the staging SQL editor:

```sql
-- STAGING yeklucfthspvejlkffln ONLY. ONE fixture organization. Owner-approved.
update public.organizations
   set closure_purge_after = now() - interval '1 minute'
 where id = '<FIXTURE-ORGANIZATION-UUID>'   -- literal uuid, pasted, never a subquery
   and name like 'ZZ-AC-FIXTURE-%'          -- second, independent guard
   and closure_requested_at is not null
   and closed_at is null;
-- expect: UPDATE 1 . Anything else: ROLLBACK and stop.
```

Rules that make this safe, and which the owner should confirm are being followed:

- **Never an unbounded `WHERE`.** No `where closure_requested_at is not null` alone,
  no `where true`, no date-range predicate. A literal single uuid, every time.
- **The `name like 'ZZ-AC-FIXTURE-%'` guard is deliberately redundant** — it makes a
  mistyped uuid update zero rows instead of somebody's agency.
- **Run it inside `begin; … ; commit;`** and verify `UPDATE 1` before committing.
- One statement **per fixture, per case**. Never one statement covering several.
- This bypasses `app.guard_organization_closure_columns`, which refuses closure-column
  writes from `authenticated`/`anon` but permits `postgres` — which is why it works
  in the SQL editor and cannot be done from the product. That is the entire reason
  it needs sign-off rather than being routine.

The same sign-off covers the two other scoped fixture UPDATEs used by AC-7/AC-8
(`purge_started_at`, `account_closure_objects.deleted_at`), which carry the same
single-uuid and name-guard rules.

---

## 3. Test matrix

### Authorization (non-destructive, no fixture needed — run first)

| #     | Case                                       | Call                     | Expect                                                                                                            |
| ----- | ------------------------------------------ | ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| AC-0a | No `Authorization` header                  | both functions           | `401`, empty-ish body, **no** information about state                                                             |
| AC-0b | `Authorization: Bearer wrong-but-64-chars` | `account-closure`        | `401`                                                                                                             |
| AC-0c | Same wrong bearer                          | `account-closure-notice` | **not** 401 — falls to the user path, then `401` from `auth.getUser()`. Confirms `resolveNoticeCaller` behaviour. |
| AC-0d | Correct bearer, `GET`                      | `account-closure`        | `405`                                                                                                             |
| AC-0e | Correct bearer, no due agencies            | both                     | `200`, `outcomes: []`, `blocked: []`                                                                              |

AC-0e is the **first deployment smoke test** and is completely safe: with no closing
agency on staging it does nothing but run the booking-lead sweep.

### Notices

| #    | Fixture | Action                                                          | Expect                                                                                                                                                                                                              |
| ---- | ------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-1 | F1      | Owner requests closure in the UI                                | browser calls the notice function → `200`; owner+admin email arrives; operator email arrives at `CLOSURE_OPERATOR_EMAIL`; `closure_members_notice_state` / `closure_operator_notice_state` = `accepted_by_provider` |
| AC-2 | F1      | Runner drain immediately after                                  | `200`, `operatorUndelivered: 0`, **no duplicate emails** (nothing still owed)                                                                                                                                       |
| AC-3 | F2      | Request closure with `CLOSURE_OPERATOR_EMAIL` temporarily unset | runner drain answers **`500`**, `reason: "operator notice not accepted"`; log line `no operator address configured`; state `not_configured`; **attempt counter NOT incremented**                                    |
| AC-4 | F2      | Restore `CLOSURE_OPERATOR_EMAIL`, drain again                   | `200`; operator email now arrives — proves `not_configured` is not terminal                                                                                                                                         |
| AC-5 | F3      | Member addresses deliberately undeliverable; drain 3×           | members state `failed`, `closure_members_notice_attempts` reaches 3, then the members notice is **no longer offered**; operator channel keeps being offered (uncapped, `20261110100300`)                            |
| AC-6 | F4      | Request closure, then **restore** from Settings                 | operator receives the _restore_ notice; owners/admins receive **nothing**; closure columns cleared                                                                                                                  |

### Purge — destructive, one fresh fixture each

| #     | Fixture | Setup                                                                                          | Expect                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----- | ------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-7  | F5      | Full fixture, no subscription. §2 UPDATE. Run purge.                                           | `200`; outcome `closed`; `objectsDeleted` == seeded object count; every seeded key gone from Storage (spot-check each of the 10 buckets); every table in `app.organization_purge_tables()` has 0 rows for the id; `organizations` row **still exists** with `name='Closed agency'`, `legal_name` retained, `tax_identifier/email/phone/website/address*/logo_path` all NULL, `closed_at` set; one `account_closure_events` row with per-table counts and **no content** |
| AC-8  | F6      | Fixture **with** a live `billing_subscriptions` row (`status='active'`). §2 UPDATE. Run purge. | **`500`**; `blocked[]` names the agency with `due: true`; `outcomes` empty for it; **nothing deleted**; log line `BLOCKED … Cancel it in the Stripe dashboard`. Then cancel the subscription row and re-run → purges normally. This is the single most important negative case.                                                                                                                                                                                         |
| AC-9  | F7      | Fixture with a live subscription but **inside** the grace period (no §2 UPDATE)                | `200` (not 500) — `blocked[]` lists it with `due: false`. Proves the "alarm vs noise" rule in `runAccountClosure`.                                                                                                                                                                                                                                                                                                                                                      |
| AC-10 | F8 + F9 | User U1 only in F8; user U2 in both F8 and F9. Purge F8.                                       | `usersRemoved: 1` (U1 gone from `auth.users` and `profiles`), `usersKept: 1` (U2 still signs in and still sees F9)                                                                                                                                                                                                                                                                                                                                                      |
| AC-11 | F10     | After a successful purge, run the purge **again**                                              | `200`, no outcome for F10, nothing changes. Idempotency.                                                                                                                                                                                                                                                                                                                                                                                                                |

### Resumability / interruption

| #     | Fixture | Setup (scoped SQL, same sign-off as §2)                                                                                                                                                                        | Expect                                                                                                                                                                |
| ----- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-12 | F11     | Set `purge_started_at = now()` on the fixture **without** calling the claim, leave `closed_at` null — simulates "claimed, then the run died"                                                                   | the next run picks it up via `resumable()` and completes; no second claim needed                                                                                      |
| AC-13 | F12     | After a successful purge, set `deleted_at = null` on a handful of that fixture's `account_closure_objects` rows whose Storage objects are already gone — simulates "crash between Storage remove and markDone" | the next run re-removes (a no-op in Storage), marks them done, completes `200`. Proves the deliberate ordering is safe.                                               |
| AC-14 | F13     | Insert one `account_closure_objects` row naming a key **outside** the fixture's `<org_id>/` prefix (e.g. `00000000-…/evil.txt`) in a valid bucket                                                              | the key is **never** deleted; `unsweepableKeys >= 1`; run answers **`500`**; the foreign file still exists afterwards. Proves `isSweepable`'s second line of defence. |
| AC-15 | F14     | Insert a ledger row with a bucket **not** in `STORAGE_BUCKETS`                                                                                                                                                 | same as AC-14 — reported, never swept                                                                                                                                 |

### Booking-lead retention (non-destructive to any agency)

| #     | Setup                                                                                                                                                                                | Expect                                                                                                                                                                                                                                            |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-16 | On a fixture, seed 3 booking leads: (a) unconverted, `created_at` 13 months ago, (b) unconverted, 1 month ago, (c) **converted**, 13 months ago. Run the purge function (any state). | `expiredLeadsRemoved: 1`; only (a) is gone; (b) and (c) remain; `expiredLeadsError: null`                                                                                                                                                         |
| AC-17 | Revoke execute on `app.purge_expired_booking_leads` from `service_role` temporarily (scoped, reversible)                                                                             | `expiredLeadsError` non-null, run answers **`500`**, but the closure outcomes in the same run still completed — proves housekeeping is non-fatal to the purge but does redden the run. _Optional; only if the owner wants the alarm path proven._ |

### Run-budget

| #     | Setup                                                | Expect                                                                                                                                                                                                                           |
| ----- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-18 | A fixture seeded with several thousand small objects | first run returns `incomplete` with `detail: "Ran out of time sweeping Storage; it resumes next run."`; a second run completes. Proves `RUN_BUDGET_MS` (120 s) degrades to resumption, not to loss. _Optional — slow to set up._ |

---

## 4. Evidence to capture per case

For each case, keep: the request (method, path, **never** the bearer), the HTTP
status, the full JSON report body, the Supabase function log lines for that
invocation, and the before/after row counts and storage key lists. The report body
is already designed to be safe to keep — `_shared/account-closure.ts` states
"NOTHING HERE LOGS A KEY, A FILE NAME, OR A PERSON'S DETAILS", and
`account_closure_events` holds counts only.

---

## 5. What this plan deliberately does NOT do

- It does not run any destructive case against a real agency, on any project.
- It does not touch production, and does not enable, edit or trigger the GitHub
  workflow (which targets production).
- It does not shorten the grace period for more than one fixture at a time, and
  never with an unbounded `WHERE`.
- It does not test "what happens if the subscription is cancelled in Stripe",
  because nothing in Pevvy cancels Stripe — that is an operator action in the
  Stripe dashboard, by design (`_shared/account-closure.ts`: "THIS JOB NEVER
  TOUCHES STRIPE").
