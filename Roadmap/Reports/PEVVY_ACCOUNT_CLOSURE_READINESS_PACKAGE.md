# Account closure — deployment readiness package

Scope: deploying `account-closure` and `account-closure-notice` to **staging
`yeklucfthspvejlkffln`**. Nothing was deployed, no secret was set, the scheduled
workflow was neither enabled nor triggered, no destructive path was executed, no
repository file was modified, and production `ysnumxtzcgzyabrghxwq` was never
contacted by this agent.

Companion files:

- `C:\Users\Oni\AppData\Local\Temp\claude\23ee9259afd0df44\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\scratchpad\ac_secret_procedure.md`
- `C:\Users\Oni\AppData\Local\Temp\claude\23ee9259afd0df44\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\scratchpad\ac_staging_acceptance_plan.md`

---

## 0. The headline finding, which changes the premise

**The scheduled workflow is not dormant. It has been draining PRODUCTION, daily and
successfully, since 2026-11-11.**

OBSERVED, read-only:

```
$ gh variable list -R wiredmediadigital/atlas-car-rental-saas
SUPABASE_FUNCTIONS_URL  https://ysnumxtzcgzyabrghxwq.supabase.co/functions/v1  2026-11-11T18:01:54Z
VITE_SUPABASE_URL       https://yeklucfthspvejlkffln.supabase.co               2026-12-18T20:38:48Z

$ gh secret list -R wiredmediadigital/atlas-car-rental-saas
ACCOUNT_CLOSURE_RUNNER_SECRET   2026-11-11T18:01:53Z
VITE_SUPABASE_PUBLISHABLE_KEY   2026-12-18T20:38:51Z

$ gh api .../actions/workflows
"Account closure" .github/workflows/account-closure.yml  state: active
```

`ysnumxtzcgzyabrghxwq` is production. Run log `50266902727` (2026-12-18 09:31 UTC):

```
FUNCTIONS_URL: https://ysnumxtzcgzyabrghxwq.supabase.co/functions/v1
account-closure-notice answered HTTP 200
account-closure            answered HTTP 200
```

The last 20 scheduled runs are all `completed success`, daily, back to 2026-11-28.

Three consequences, all of which the rest of this package depends on:

1. **The GitHub repository secret is PRODUCTION's runner secret**, not a leftover.
   It is ≥32 chars (shorter and both functions would 401), it matches a production
   Supabase secret, and both production functions are deployed and configured
   (a 404 or a 401 would have reddened the job; neither has in 20 runs).
2. **The existing value cannot be reused and must not be overwritten.** GitHub
   secrets are write-only — `gh secret list` returns name and timestamp only, the
   runner log masks it `***`, and there is no read API. And overwriting the
   repository-scoped value with a staging value would make production answer 401
   the next morning. See `ac_secret_procedure.md` §2.
3. **Prior guidance in the repo is now known to be unsafe.**
   `Roadmap/Reports/PEVVY_UNDEPLOYED_EDGE_FUNCTION_SECURITY_AND_PRIVACY_PACKAGE.md`
   recorded the GitHub side as unverified (its finding **D-9**) and recommended
   (**R7**, **OA-3**) setting the repo secret "to the same value as R3", i.e. the
   new staging value. Following that would break the production purge runner.
   That recommendation is superseded.

Incidental but worth the owner's eye: `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY` were both changed **today (2026-12-18)** to point
at **staging**, while the closure workflow still points at production. `VITE_`
values are inlined at build time, so a push to `main` from this repository would
publish a production site wired to the staging database. Outside this package's
scope, flagged because it was observed in the same listing.

---

## 1. Configuration requirements — exact names

### Staging function secrets to ADD (2 of 18)

| Name                            | Present on staging? | Required by              | Behaviour while absent                                                                                                                                                                                                                                |
| ------------------------------- | ------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ACCOUNT_CLOSURE_RUNNER_SECRET` | **NO**              | both functions           | `isAuthorizedRunner` fails closed (`secret.length < 32`). `account-closure` 401s every caller; `account-closure-notice` 401s the drain and treats every bearer as a user. `account-closure/index.ts` logs `ACCOUNT_CLOSURE_RUNNER_SECRET is not set`. |
| `CLOSURE_OPERATOR_EMAIL`        | **NO**              | `account-closure-notice` | operator notice records `not_configured`, `operatorUndelivered` increments, **runner path answers HTTP 500 every run**                                                                                                                                |

### Already present on staging and required (7 of the 16) — no action

`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`,
`TEAM_EMAIL_PROVIDER`, `TEAM_EMAIL_API_KEY`, `TEAM_EMAIL_FROM`, `TEAM_APP_URL`.

`gps-provider`, incidentally, needs **zero** new secrets — it reads only
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

### The enforced minimum and the comparison (OBSERVED)

`supabase/functions/_shared/account-closure.ts`:

```ts
export const MIN_RUNNER_SECRET_LENGTH = 32

export function isAuthorizedRunner(authorization: string | null, secret: string): boolean {
  if (secret.length < MIN_RUNNER_SECRET_LENGTH || authorization === null) return false
  const match = /^Bearer (.+)$/i.exec(authorization.trim())
  if (!match) return false
  const given = match[1]!
  let diff = given.length ^ secret.length
  for (let i = 0; i < secret.length; i += 1) {
    diff |= (given.charCodeAt(i) || 0) ^ secret.charCodeAt(i)
  }
  return diff === 0
}
```

- **Floor: 32 characters.** UTF-16 code units, so ASCII only.
- **Constant-time**: the loop always runs over the configured secret's length, and
  the length mismatch is folded into the same accumulator.
- Header form is exactly `Authorization: Bearer <secret>` (case-insensitive on
  `Bearer`, header trimmed, secret compared verbatim).

`account-closure-notice` reuses the same primitive through `resolveNoticeCaller`
(`_shared/closure-notice.ts`), with one behaviour to note: a bearer that is **not**
the runner secret is not refused — it falls through to the user path, which then
requires a live session and RLS visibility of the named agency.

**Full generation and both-sides procedure: `ac_secret_procedure.md`.** Summary:
generate 32 CSPRNG bytes as 64 lower-case hex in PowerShell
(`RandomNumberGenerator.Fill`, never `Get-Random`), never echo it, set it on
staging via the Supabase dashboard (clipboard) or a short-lived overwritten env
file, use it from a PowerShell variable interpolated into an `Invoke-RestMethod`
header object rather than a `curl` argv, and destroy it afterwards. The GitHub
repository secret is **not** touched.

---

## 2. The nine verification areas

### 2.1 Scheduling

`.github/workflows/account-closure.yml` — OBSERVED in full.

- **Cron** `17 3 * * *` (03:17 UTC daily) plus `workflow_dispatch`.
- `permissions: {}`; `concurrency: group: account-closure, cancel-in-progress: false`;
  `timeout-minutes: 15`.
- Env: `RUNNER_SECRET` ← repo secret, `FUNCTIONS_URL` ← repo variable.
- **Step 1 "Require configuration"** — exits 1 if either is empty.
- **Step 2 "Send owed closure notices"** — `POST $FUNCTIONS_URL/account-closure-notice`,
  `--max-time 120`, body `{}`, bearer = runner secret. Non-2xx (and curl failure,
  via `|| status=000`) → `::error::` + print body + `exit 1`.
- **Step 3 "Purge agencies whose grace period has ended"** — `POST
$FUNCTIONS_URL/account-closure`, `--max-time 540`, body `{}`. Guarded by
  `if: ${{ !cancelled() && steps.config.outcome == 'success' }}` so **it runs even
  when the notice step failed** ("a stuck email must not hold back a purge that is
  due") but not after a cancel or a bad configuration.

**Order is deliberate and documented in the file**: notices first, because the
operator email is what prompts the manual Stripe cancellation, and the purge
refuses an agency that is still billed.

**No retries, deliberately** — the file says so: "Do not add curl retries to the
notice step: the daily tick is the retry. A 500 there means an operator notice was
not accepted, and retrying would run the whole drain again and burn the members
channel's three attempts within minutes."

**Currently enabled?** YES — `state: active`. **Failing?** NO — the last 20
scheduled runs are `success`. **60-day disable risk?** Not currently applicable:
the repository has been committed to within days (and the workflow has run every
day). The file itself warns about it, and `RELEASE.md` item 8 repeats it. It
remains a standing operational risk for any long quiet period.

**But all of that is production.** Staging has no scheduler at all, and acquiring
one would require editing the workflow (see `ac_secret_procedure.md` §2 option B).

### 2.2 Notice delivery

- Transport: **Resend only**. `_shared/team-email.ts` `deliverMessage` — `provider`
  is lower-cased; empty or `none` → `not_configured`; anything other than `resend`
  → `failed` ("Unsupported email provider"); missing key or sender → `failed`;
  otherwise `POST https://api.resend.com/emails`.
- Env names: `TEAM_EMAIL_PROVIDER`, `TEAM_EMAIL_API_KEY`, `TEAM_EMAIL_FROM`, plus
  `TEAM_APP_URL` (→ `resolveAppOrigin`, which requires https, rejects credentials
  in the URL, query and fragment; null simply omits the restore link) and
  `CLOSURE_OPERATOR_EMAIL`.
- `accepted_by_provider` means **the HTTP call returned success — receipt is not
  confirmed** (the module says so explicitly). There is no bounce handling, no
  webhook, no read receipt. "Delivered" is not a state this system can observe.
- **Recipient unreachable:**
  - _Members channel_ — sends to whatever addresses `closure_notices_pending`
    returned. **Capped at 3 failed attempts** (`20261110100200`,
    `closure_members_notice_attempts < 3`), after which the notice is no longer
    offered and the state stays `failed`. **Zero recipients is `not_configured`,
    not `failed`, and is deliberately not counted** — otherwise three ticks would
    burn the whole budget sending nothing.
  - _Operator channel_ — **uncapped by design** (`20261110100300`: "Operator: owed
    until accepted. Deliberately no attempt limit."). It is retried every tick for
    ever. A wrong or dead address therefore produces a red run every day with no
    self-healing. The attempt counter is still recorded, as a record only.
- Rate limiting (HTTP 429) is reported as a distinct, non-leaking detail string.
- Logging discipline: fixed lines only — `no operator address configured`,
  `operator email was not accepted`, `restore email to the operator was not
accepted`, `could not verify a closure notice before sending`. **No address, no
  body, no agency name, no key.**
- Freshness: every notice is re-read for its own agency immediately before sending
  (`currentClosureNotice`, `restoreClaimHolds`); a failed re-read returns
  `'unknown'` and the notice is **not** sent — an unverified instruction is never
  issued. Restore notices are read and sent **before** closure notices so a
  retraction can never be followed by its own instruction.

### 2.3 Retention policy — promise vs implementation

Published commitments (verbatim, from the delegated evidence pass):

- `src/pages/legal/PrivacyPolicyPage.tsx:186-188` — "a closed account is suspended
  and kept for a 30-day grace period, during which it can be restored, and is
  deleted at the end of it."
- `PrivacyPolicyPage.tsx:179-184` — "A booking request that an agency never turns
  into a rental is deleted twelve months after it arrived."
- `src/pages/legal/DataProcessingPage.tsx:251` (the **binding** instrument — the page
  states at :46-49 that where it and the privacy policy overlap, "these terms are
  the binding ones") — "When you close your account, the records are kept for a
  30-day grace period and then permanently deleted."
- `DataProcessingPage.tsx:114-120` — "we delete any request you have not turned into
  a rental twelve months after it arrived."
- `DataProcessingPage.tsx:253` — the **only** backup caveat on the public surface:
  "Deletion reaches our providers too, on their own timetables for clearing
  backups." No window is named.
- `src/pages/legal/TermsPage.tsx:86, 88, 91, 92, 96-99` — grace period, no
  self-service immediate deletion, what is deleted, what is kept, and "it can be
  later if the subscription has not yet ended, because we never delete an account
  that is still being billed."

Implementation matches on every number:

- 30 days: `20261108100100:62` `closure_purge_after = now() + interval '30 days'`,
  with no parameter anywhere that shortens it.
- 12 months: `20261113100700:35` `c_retention constant interval := interval '12 months'`,
  predicate `status <> 'converted' and created_at < now() - c_retention`, batch
  `p_limit default 1000`, service_role only.

**Documents that claim a gap is CLOSED — assessment:**

`docs/security/data-retention.md:130` — `### Gap 2 — there is no account-closure
path — **CLOSED**`, supported at :135 ("a runner purges it 30 days later") and
:140-141 ("A daily scheduled workflow … drains the operator notices and runs the
purge").

- The document's own header says **"Applies to: the Pevvy production deployment"**.
  Against production, and in light of §0, this claim is **substantially true**: the
  functions are deployed there, the schedule is active, and it has run green daily.
  I am therefore **not** flagging Gap 2 as a false CLOSED, and I am explicitly
  tempering the delegated pass's "CRITICAL / breach" grading, which assumed the
  workflow targeted staging.
- What **is** fairly flagged: the document records **no deployment precondition at
  all**, so a reader cannot tell that the claim is about a deployment rather than a
  codebase, and the claim is **false of staging**, where neither function exists.
  `RELEASE.md:125-128` and `docs/superpowers/plans/2026-11-08-account-closure.md:239`
  ("Until the scheduler runs, closures suspend but never purge") both treat
  deployment as the precondition; `data-retention.md` does not. **Recommend one
  qualifying sentence naming the `RELEASE.md` item-8 precondition and the project
  the claim is made about.** (MEDIUM, documentation.)

**Genuine documentation gap — `booking_leads` is absent from `data-retention.md`
entirely.** It is in neither the §2.2 processor table (:51-64) nor anywhere else,
and `app.purge_expired_booking_leads` is never named — despite the 12-month rule
being one of only two numeric retention promises the product makes publicly, and
despite it being promised in the **binding** DPA. The document is dated 8 November
2026; the migration and the two legal pages are 13-14 November. Its own review
trigger (:6, "whenever a migration adds a table or bucket holding personal data")
was not honoured. **MEDIUM — recommend adding it.**

**`gps_positions`** (`data-retention.md:61`): "No limit while the account is open —
see Gap 1, still open; deleted when the account is purged." Accurate, and Gap 1 is
correctly left open. On **staging** the fallback is inoperative too, since nothing
purges there.

**Backups / PITR.** `PrivacyPolicyPage.tsx` contains **zero** occurrences of
"backup", "point-in-time" or "recovery" — yet its deletion language is categorical
("is deleted at the end of it"). The qualifier exists only in the DPA at :253,
addressed to the agency rather than the data subject, and names no window. Nothing
published or internal states a backup retention period. See §2.5.

### 2.4 Deletion scope

Ordered pipeline (`_shared/account-closure.ts` module comment, enforced by
`finishOrganization`):

```
claim -> collect -> sweep storage -> purge rows -> remove auth users
```

- **CLAIM FIRST** — after `app.organization_claim_purge`, `organization_restore` is
  refused. Both take the `organizations` row lock as their first statement, so a
  restore racing a half-finished purge cannot happen.
- **COLLECT BEFORE DELETING ROWS** — the rows are the only record of which Storage
  objects exist. `app.organization_purge_data` calls `organization_collect_objects`
  itself, so the order is a property of the function, not of the caller.
- **EVERY STAGE IS SKIPPABLE** — each re-reads what is outstanding.

**Tables emptied** — `app.organization_purge_tables()`, latest definition
`20261214100000_mp026_dr_d_optional_products.sql:96`, 54 tables, children before
parents: the six `gps_*`; `notification_preferences/states/events`;
`customer_messages`; `organization_team_events/invitations/members`; the five
expense tables; the six financing tables; `booking_leads`; `maintenance_documents`,
`maintenance_records`; `incident_attachments`, `incidents`; the rental assignment
and inspection family; `payment_allocations`, `rental_invoices`,
`rental_pricing_amendments`, `rental_deposit_releases`,
`rental_odometer_corrections`; `customer_documents`, `rental_condition_photos`,
`rental_contracts`; the optional-product tables; `rental_line_items`,
`rental_drivers`, `payments`, `rentals`, `customers`; `vehicle_documents`,
`vehicle_images`, `vehicles`; `organization_tax_versions`, `organization_taxes`,
`organization_settings`; `security_events`. Plus, outside the loop,
**`vault.secrets`** for GPS provider tokens ("a provider token lives in the vault,
which no cascade reaches").

**Rows anonymised, not deleted** — the `organizations` row is a tombstone and is
**never** deleted, because `billing_*` reference it `ON DELETE CASCADE` and those
are the tax records that must survive. `organization_purge_data` sets
`name = 'Closed agency'`, keeps `legal_name` (falling back to the display name),
and NULLs `tax_identifier`, `country_code`, `email`, `phone`, `website`,
`address_line1/2`, `city`, `region`, `postal_code`, `logo_path`; sets `closed_at`.
The **slug stays**, because it is frozen by `app.freeze_columns` and unique — the
one descriptive field the purge cannot clear. Legal name and slug are therefore
deliberately retained personal/business identifiers.

**Deliberately retained** — `app.organization_retained_tables()`:
`billing_checkout_sessions`, `billing_customers`, `billing_events`,
`billing_subscriptions`, `billing_webhook_events` (tax records), and
`account_closure_events`, `account_closure_objects` (closure evidence).

**Reached by NO deletion path?** — **Nothing, and this is enforced, not asserted.**
`organization_purge_data` compares both lists against every `public` table that
actually carries an `organization_id` column (`pg_catalog` query) and **raises
before deleting anything** if they disagree in either direction. Several migrations
additionally assert `app.organization_purge_lists_agree()` at migration time, so a
table added without a closure decision fails the migration, not the purge. The one
caveat: tables that hang off a purged table by cascade and carry no
`organization_id` of their own (`notification_event_recipients`,
`gps_rate_limits`) are intentionally unlisted and go with their parent.

**Storage bucket list — TS vs SQL: THEY MATCH.** `STORAGE_BUCKETS` in
`_shared/account-closure.ts` lists 10. The **latest**
`app.organization_collect_objects` (redefined at
`20261125130000_maintenance_acceptance_remediation.sql:768`) enumerates the same
10 in its `storage.objects` prefix scan and adds row-sourced keys for
`maintenance_documents` and `incident_attachments` (`kind='photo'` →
`incident-photos`, else `incident-documents`). Exactly 10 buckets are created by
any migration. **Note the trap that was avoided and must stay avoided:** the
_original_ definition (`20261108100200:238`) covered only 7. Had the TS list been
written against the newer buckets while the SQL stayed at 7 — or vice versa — the
result is the failure the TS comment names: "A bucket the collector fills but this
list omits yields rows nothing can ever sweep: the agency is reported closed with
its files still in Storage, and the run reports work pending for ever." Any future
bucket must be added in **both** places; there is no tripwire for this one, unlike
the table lists.

**Second line of defence on the sweep** — `isSweepable` returns an object only if
it is pending, in a listed bucket, under its own `<organization_id>/` prefix, and
free of `..`. `sweepStorage` additionally filters out rows belonging to another
organization (they would be judged by the wrong agency's state) and **re-reads the
agency's state from the database before every batch**, refusing unless `purging`
or `closed`. Anything rejected is counted `unsweepable` and reddens the run; it is
never retried silently.

**Auth accounts** — `removeAuthUsers` runs only once the agency is `closed` (i.e.
after memberships are gone, which is why candidates are written to the ledger
_before_ the purge). Everyone is re-checked against memberships that exist **now**,
so a person who joined another agency meanwhile is kept. Auth account goes first,
then the profile (`profiles.id` references `auth.users ON DELETE CASCADE`, so
deleting the profile first would open a crash window leaving a loginable account
with no profile). `interpretAuthDelete` treats 404 / `user_not_found` as success.

### 2.5 External storage and what survives

Ten buckets swept: `customer-documents`, `rental-documents`, `vehicle-documents`,
`vehicle-photos`, `expense-receipts`, `financing-documents`, `organization-logos`,
`maintenance-documents`, `incident-photos`, `incident-documents`. The collector
reads both the row path columns **and** `storage.objects` by `<org_id>/` prefix, so
an upload whose row was never written is still found.

**What persists afterwards:**

- **Database backups / PITR.** Not addressed anywhere — no stated retention window,
  published or internal; `data-retention.md` has no backup section. Staging's
  backup/PITR posture is recorded as unverified in
  `Roadmap/Reports/PEVVY_CORE_PRODUCT_EXECUTION_CHECKPOINT_20261209_MP026.md:127, :750`.
- **Storage objects are not in the database backups** at all
  (`Roadmap/Handover/Claude/01_PRODUCT_AND_ARCHITECTURE.md:63`). So a PITR restore
  after a purge would resurrect **rows without their objects** — a state no
  document describes and no code anticipates. Worth an owner decision, because it
  is the one scenario in which "deleted" silently becomes "partially restored".
- **The Wialon token is deleted from `vault.secrets` but is not revoked at the
  provider** — there is no revoke path in the read-only adapter. By design, but it
  means a purged agency's token remains valid upstream until the agency revokes it.
- Retained by design: `billing_*`, `account_closure_events`,
  `account_closure_objects`, the tombstone row (legal name + slug).

### 2.6 Auditability — what survives the deletion it records

`public.account_closure_events` (`20261108100100:128`), written inside the purge
transaction: `organization_id`, `organization_name` (legal name at closure, else
display name), `requested_by` (**bare user id, deliberately not a foreign key and
never an email**, because that account may itself be deleted by this very purge),
`requested_at`, `purged_at`, `table_counts` (jsonb), `created_at`.

- **Neither closure table references `organizations`** — by design, "they must
  outlive anything that happens to that row."
- **Counts, never content.** The module comment: "An evidence record that quoted
  the data would defeat its own purpose."
- `account_closure_objects` keeps the swept keys with `deleted_at` stamps — so the
  _file names_ of deleted objects survive the deletion. That is what makes the
  sweep resumable; it is also the one place a storage key outlives its object.
- Both tables: `revoke all … from anon, authenticated`, RLS on with a `using
(false)` policy that admits nobody. Service role only.
- **Not covered by the evidence record:** the Storage sweep (counts are in the run
  report, which is ephemeral — the HTTP body and the Action log, retained only as
  long as GitHub keeps the run) and the auth-user removals (same). So the durable
  audit answers "which tables lost how many rows", not "which files were deleted"
  or "which accounts were removed".

### 2.7 Retry behaviour and idempotency

**Safe to run twice: YES.** Every stage reads what is still outstanding.

- `dueForPurge` excludes anything already claimed; `resumable` picks up
  `purge_started_at is not null and closed_at is null`.
- `organization_collect_objects` is idempotent (`on conflict (bucket, storage_key)
do nothing`).
- `recordRemovalCandidates` upserts with `ignoreDuplicates`.
- `organization_purge_data` is one transaction: it completes or leaves the agency
  exactly as it was, still claimed, so it can be run again. It refuses unless the
  state is `purging`.
- A re-run after completion finds nothing due and nothing resumable.

**Resumable if interrupted part-way: YES, at every boundary.**

- **If the purge dies between the Storage sweep and row deletion** — the ledger
  rows written by `collect` survive (the table is retained), the agency is still
  `purging`, and the next run re-enters `finishOrganization`, re-collects (no-op),
  re-sweeps only what is still pending, and then purges. Nothing is lost and
  nothing is double-deleted destructively.
- **Within the sweep** — a row is marked done **only after Storage confirmed the
  removal**, so a crash between the two repeats a removal (a no-op in Storage) and
  never skips one. This is the deliberate direction of the risk.
- **Time budget** — `RUN_BUDGET_MS = 120_000`; `hasTime()` is checked between units
  and the outcome becomes `incomplete` with "Ran out of time sweeping Storage; it
  resumes next run." The workflow allows 540 s for the purge call, so the function
  self-limits well inside the HTTP timeout.
- **After the purge** — `finishOrganization` sweeps **again**, because
  `purge_data` collects a second time itself and may have found objects the first
  sweep did not know about.
- **`listClosedWithPendingWork` reads one page only, deliberately** — PostgREST has
  no DISTINCT, so a single agency with thousands of outstanding objects monopolises
  the page until it drains. The documented cost is latency for anyone queued
  behind it, never a missed agency: "nothing leaves this list except by being
  finished."

**Status semantics (important, and easy to get wrong):** `runIfAuthorized` maps
**`needsAttention`**, not `failures`, to the HTTP status. `needsAttention` is true
when an agency is blocked **and due**, or any outcome failed, or any
`unsweepableKeys > 0`, or `expiredLeadsError !== null`. A blocked agency still
inside its grace period is listed every run **by name** but does not redden it —
"Counting the second would turn the daily Action red on every ordinary closure
from the moment it was requested, and whoever watches it would learn to stop
opening it."

**Booking-lead sweep rides this run, first and non-fatally** — first because the
run has a time budget and one large purge can consume it; non-fatally because
housekeeping must not hold back a deletion that is owed. Its failure is reported
and does redden the run. There is **no other caller**: `pg_cron` is deliberately
not installed, so the 12-month promise has exactly one execution path, and it is
this function.

### 2.8 Blocking interactions

**A live billing subscription blocks the purge — in three independent places.**
`app.organization_has_live_subscription` is true for `trialing`, `active`,
`past_due`, `unpaid`, `paused`.

1. `app.organization_claim_purge` raises errcode `55000` → `interpretClaim` returns
   `'live-subscription'` → the agency is pushed to `blocked`, **not** to `outcomes`.
2. `app.organization_purge_data` makes the **same refusal again** — "deliberately
   redundant, and meant to stay", because something other than the claim could set
   `purge_started_at`.
3. The runner also reports agencies blocked while still inside the grace period
   (`due: false`), because "waiting out the date does not make an invoice for a
   read-only account acceptable."

**Pevvy never touches Stripe.** Cancelling is left to the agency (Manage billing)
with the operator as backstop in the Stripe dashboard — "one unattended process
able to delete a tenant's data and move money is a bigger blast radius than the
action it would replace." This is why `CLOSURE_OPERATOR_EMAIL` is a hard
precondition rather than a nicety.

**Does deployed `billing` v5 contain the checkout refusal? — YES. OBSERVED, not
inferred.** Supabase exposes deployed source via `supabase functions download
--use-api`; staging's `billing` v5 was downloaded read-only and read. It contains
`closureCheckoutRefusal` and its `_shared/billing-domain.ts` is byte-identical to
this worktree's. The refusal landed in commit `5f0c759` (2026-11-10, "fix: refuse
checkout for a closing agency, server and interface"); staging `billing` v5 was
created 2026-11-21 and updated 2026-11-24, i.e. after it. **The closure refusal is
live on staging.**

Three qualifications the package must carry:

- **Only `checkout` consults closure state.** The five actions are `status`,
  `checkout`, `change_plan`, `portal`, `reconcile`; `change_plan` has **no** closure
  check. Arguably correct (it does not create a live subscription where none
  existed), but it is an asymmetry, not a blanket "billing refuses a closing
  agency".
- **There is NO database backstop.** `20261110100500_closure_closes_the_ways_out.sql`
  states verbatim: "**BILLING IS NOT NARROWED.**" `billing.manage` stays exempt
  from the write gate so a _lapsed_ agency can still pay its way out, and billing
  rows are written by the service-role client from inside the function, so RLS does
  not stop them either. The Edge Function's `checkout` case is the **only** thing
  holding. The DB counterpart (`organization_has_live_subscription`) is downstream
  and defensive — it is the failure mode the refusal exists to prevent, not a
  second guard against it.
- **Deployed v5 is NOT this worktree's `billing/index.ts`.** It is from the
  billing-remediation lineage: 69 changed lines, and it imports
  `_shared/billing-platform-state.ts`, a module that does not exist in this
  worktree, which calls `public.billing_report_platform_state_service` — an RPC
  defined only by `20261122100000_billing_platform_state_service_rpc.sql`, which
  per `CLAUDE.md` lives in `E:\pevvy-billing-remediation`, is not in the staging
  source, and has never been applied to staging. **INFERRED, not verified against
  the live database:** if that RPC is genuinely absent from staging's schema, every
  staging `billing` `status`/`checkout` call that reaches `reportPlatformState`
  gets a 503 "Billing configuration could not be persisted." **Owner action: check
  this before anyone claims staging billing is healthy, and decide the lineage
  before anyone redeploys `billing` from this worktree — doing so would downgrade
  staging's `index.ts`.** (The closure refusal survives either way; it lives in
  `billing-domain.ts`, identical in both.)

### 2.9 The fourth undeployed function

**CONFIRMED: `gps-provider`.** (The four are `account-closure`,
`account-closure-notice`, `gps-provider`, `mfa-reset`; this package covers the
first two, `mfa-reset` is the third, `gps-provider` the fourth.)

**What it does.** POST-only JSON, dispatching on `body.action`: `test` (verify a
candidate Wialon token/base URL, admin), `save` (create/update
`gps_provider_connections` and store the token in **Supabase Vault**, admin),
`refresh` (coalesced position refresh with a 20 s lease, manager — updates known
devices only, never adds inventory), `sync` (full inventory, admin), `history`
(bounded track, max 31 days / 20 000 points, manager), `disconnect` (admin).
Authorization order is deliberate: the caller's JWT → an RLS-scoped client resolves
membership and role → only then is a service-role client created, used solely for
Vault reads and normalised writes.

**What it needs.** **No new secrets** — it reads only `SUPABASE_URL`,
`SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, all present. The Wialon adapter
reads no env var: base URL and token are per-connection values. The only external
requirement is **each agency's own Wialon access token** (Wialon Hosting or Wialon
Local); **no Pevvy-level provider account exists or is needed.** Credentials live
in `gps_provider_connections` + `gps_provider_credentials` (a `secret_ref` pointer
only; plaintext in `vault.secrets`, deny-all RLS, service_role grants only).

**What breaks today.** One caller: `src/features/gps/api.ts:345`
(`supabase.functions.invoke('gps-provider')`), wrapping `testConnection`,
`saveConnection`, `refreshPositions`, `syncDevices`, `fetchVehicleTrack`,
`disconnectConnection`. Everything else in that file reads Postgres directly under
RLS and works fine. A 404 from the gateway falls through the error mapping to the
generic throw at `api.ts:378`: **"The tracking service could not be reached."**
Because `test` and `save` both route through the function, **no agency can create a
GPS connection at all**, so the page sits permanently on "No tracking provider
connected" with a Connect button that fails.

**And it is NOT gated.** No plan entitlement, no feature flag. The route is
`<RequirePermission permission="gps.view">` (`AppRouter.tsx:396`) and the nav item
is `isAvailable: true` (`navigation.ts:106-111`), with `gps.view` at manager level.
**Every manager and above sees "GPS tracking" in the Fleet nav and lands on a
dead end.** It is the most user-visible of the four.

**Dependency on account closure: NONE, confirmed.** The purge deletes all six
`gps_*` tables in SQL and deletes the Vault secret directly
(`20261108100200:602-607`). It never invokes `gps-provider`. (It does not revoke
the token at Wialon — no revoke path exists in the read-only adapter.)

**Recommended disposition: DEPLOY — but AFTER the closure pair, as a separate
change.** Reasoning:

- Zero new configuration, so the deployment risk is close to nil and it cannot
  interact with the closure work.
- It is read-only upstream (sends no commands to vehicles), capped at 10 000 units
  per sync, with role checks before any service-role client is built.
- It closes the most visible of the four gaps, and the alternative — hiding the
  nav entry — is a tracked source change, i.e. more work and more risk than
  deploying the function that already exists.
- Not "deploy now" only because bundling it with the closure deployment muddies
  the acceptance evidence for a destructive feature. Ship closure, accept it, then
  ship `gps-provider` on its own.

---

## 3. Ordered deployment plan with dependencies

Nothing below has been performed. Steps marked **OWNER** need the owner's hands or
approval.

| #   | Step                                                                                                                             | Depends on | Why this order                                                                                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D0  | Confirm `supabase/.temp/project-ref` == `yeklucfthspvejlkffln` and that the owner has named staging as the target                | —          | OBSERVED already true, but `CLAUDE.md` requires it before every remote command                                                                                                                   |
| D1  | `npx supabase migration list --linked` — confirm the closure migrations are applied to staging and nothing is pending either way | D0         | Deploying the functions against a schema with no `closure_requested_at` makes every closure request fail at the first call (`RELEASE.md` item 8)                                                 |
| D2  | **OWNER** — decide the staging scheduler option (A manual / B GitHub environment / C rejected)                                   | —          | Determines whether anything in `.github/` changes at all. Recommend **A**.                                                                                                                       |
| D3  | **OWNER** — name the `CLOSURE_OPERATOR_EMAIL` mailbox (shared/monitored)                                                         | —          | Blocks D5; the notice function 500s without it                                                                                                                                                   |
| D4  | **OWNER** — generate `ACCOUNT_CLOSURE_RUNNER_SECRET` (≥32 ASCII; 64 hex recommended) and set it on staging **only**              | D0         | `ac_secret_procedure.md` §3. **Do not touch the GitHub repo secret.**                                                                                                                            |
| D5  | **OWNER** — set `CLOSURE_OPERATOR_EMAIL` on staging                                                                              | D3         |                                                                                                                                                                                                  |
| D6  | `npx supabase functions deploy account-closure-notice`                                                                           | D1, D4, D5 | **Notices before the runner**: the operator email is the only prompt for the Stripe cancellation the purge waits on. Deploying the runner first means a purge could be blocked with nobody told. |
| D7  | `npx supabase functions deploy account-closure`                                                                                  | D6         |                                                                                                                                                                                                  |
| D8  | Smoke: AC-0a…AC-0e in `ac_staging_acceptance_plan.md` (401s, 405, then one authorized run with no closing agency)                | D6, D7     | Completely non-destructive; proves auth, wiring and the booking-lead sweep                                                                                                                       |
| D9  | **OWNER** — the single scoped `closure_purge_after` UPDATE per fixture, with sign-off                                            | D8         | §2 of the acceptance plan. The one thing the product cannot do.                                                                                                                                  |
| D10 | Run the acceptance matrix, fresh synthetic fixture per destructive case                                                          | D9         |                                                                                                                                                                                                  |
| D11 | **OWNER** — resolve the `billing` lineage question (§2.8) before any `billing` redeploy                                          | —          | Independent of D6/D7; do not bundle                                                                                                                                                              |
| D12 | `npx supabase functions deploy gps-provider` as a **separate** change                                                            | D10        | Zero new secrets; keep it out of the closure acceptance evidence                                                                                                                                 |

**Explicitly NOT in the plan:** touching the GitHub workflow, the repository secret
or the repository variable; redeploying `billing`; applying any migration; any
production action.

---

## 4. Owner actions and owner decisions

### Actions (hands-on, only the owner can do them)

| #    | Action                                                                                                                                 | Where                                              |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| OA-1 | Generate `ACCOUNT_CLOSURE_RUNNER_SECRET`, ≥32 ASCII chars, never echoed                                                                | PowerShell, `ac_secret_procedure.md` §3            |
| OA-2 | Set it as a **staging** Supabase function secret                                                                                       | Supabase dashboard, project `yeklucfthspvejlkffln` |
| OA-3 | Set `CLOSURE_OPERATOR_EMAIL` on staging                                                                                                | same                                               |
| OA-4 | Approve and run the single scoped `closure_purge_after` UPDATE, one fixture id at a time, with the `name like 'ZZ-AC-FIXTURE-%'` guard | staging SQL editor                                 |
| OA-5 | Approve the two further scoped fixture UPDATEs for AC-12/AC-13 (`purge_started_at`, `account_closure_objects.deleted_at`)              | staging SQL editor                                 |
| OA-6 | Check whether `public.billing_report_platform_state_service` exists in staging's schema                                                | staging SQL editor, read-only                      |
| OA-7 | Create the throwaway accounts/agencies and seed the synthetic fixtures                                                                 | staging product UI                                 |

### Decisions

| #    | Decision                                                                                                                                                                                         | Recommendation                                                                                                                                                                                                                                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OD-1 | Staging scheduler: manual / GitHub environment / none                                                                                                                                            | **Manual (A).** Staging does not need an unattended daily purge, and it is the only option that cannot disturb production.                                                                                                                                                                                                  |
| OD-2 | Which mailbox for `CLOSURE_OPERATOR_EMAIL`                                                                                                                                                       | **A shared, monitored mailbox**, not a personal address. Rationale in `ac_secret_procedure.md` §4 — the channel is uncapped, it is the only Stripe-cancellation prompt, and a personal address is a joiner/leaver liability. **The owner must name it; this agent has not guessed one and has not read one from any file.** |
| OD-3 | Whether to correct `docs/security/data-retention.md` (qualify Gap 2 CLOSED with its deployment precondition and target project; add `booking_leads` + `app.purge_expired_booking_leads` to §2.2) | **Yes, both.** No edits made.                                                                                                                                                                                                                                                                                               |
| OD-4 | `billing` lineage: keep remediation v5 on staging, or converge this worktree onto it                                                                                                             | **Resolve before any `billing` redeploy.** Redeploying from this worktree would downgrade staging's `index.ts`.                                                                                                                                                                                                             |
| OD-5 | `gps-provider` disposition                                                                                                                                                                       | **Deploy, separately, after closure acceptance.**                                                                                                                                                                                                                                                                           |
| OD-6 | Whether a published statement is needed about PITR/backups after deletion, and about restores resurrecting rows without their Storage objects                                                    | Owner/legal call. Currently unaddressed anywhere.                                                                                                                                                                                                                                                                           |
| OD-7 | The `VITE_*` repo variables now pointing at staging while the closure workflow points at production (§0)                                                                                         | Out of scope here, but should not sit unexamined before the next push to `main`.                                                                                                                                                                                                                                            |

---

## 5. What could not be verified, and why

| #    | Not verified                                                                                                    | Why                                                                                                                                                                                                                              |
| ---- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NV-1 | The **value** of the GitHub `ACCOUNT_CLOSURE_RUNNER_SECRET`, and whether production's Supabase secret equals it | GitHub secrets are write-only; no read API. **Inferred equal** from 20 consecutive green runs — a mismatch would be a daily 401.                                                                                                 |
| NV-2 | Production's deployed function list, versions and secrets                                                       | Production is out of bounds and was not contacted. Deployment is **inferred** from HTTP 200 (a missing function would be 404 → red run).                                                                                         |
| NV-3 | Whether any agency has ever actually been purged in production                                                  | The run reports are not in the logs (the body is printed only on failure) and the logs show only the status line. Green runs prove the functions answer and `needsAttention` is false; they do not prove a purge has occurred.   |
| NV-4 | Whether `public.billing_report_platform_state_service` exists in staging's database                             | Would require a SQL query against staging; not run. The 503 consequence in §2.8 is **inferred** from deployed v5's code path. → OA-6                                                                                             |
| NV-5 | Staging backup / PITR configuration and retention window                                                        | Not readable from the repository; recorded as unverified in `Roadmap/Reports/PEVVY_CORE_PRODUCT_EXECUTION_CHECKPOINT_20261209_MP026.md:127, :750`                                                                                |
| NV-6 | Any runtime behaviour of `account-closure` / `account-closure-notice`                                           | They are not deployed on staging and nothing was deployed. Every behavioural statement in §2 is read from source and migrations, not observed running.                                                                           |
| NV-7 | The current `CLOSURE_OPERATOR_EMAIL` value in production, and whether it is a personal address                  | Not read. `Roadmap/Reports/PEVVY_UNDEPLOYED_EDGE_FUNCTION_SECURITY_AND_PRIVACY_PACKAGE.md:848` records that `INFRASTRUCTURE.md` says it is personal; that file was not opened and no address is quoted anywhere in this package. |
| NV-8 | Whether email is actually _delivered_ (as opposed to accepted by Resend) in any environment                     | The system cannot observe this — `accepted_by_provider` means only that the HTTP call succeeded. No bounce handling exists.                                                                                                      |
| NV-9 | `mfa-reset` (the third undeployed function)                                                                     | Out of scope for this package; not investigated.                                                                                                                                                                                 |
