# PEVVY - Consolidated Owner Decision Register

## 2026-12-25 (morning) - D-28 to D-31. Wave 2 window re-opened; all four confirmations received.

The 24 December window authorized under D-24 **lapsed unused**. The authorization named that date,
so it expired with it. The lapse was raised to the owner rather than treated as a formality, every
gate was re-measured from scratch, and the owner re-opened the window on 25 December from 11:30 EST.

| # | Decision | Record |
| --- | --- | --- |
| **D-28** | **Wave 2 deposit control limitation** | **ACCEPTED AND RELEASED.** The control covers every path the product itself uses; the uncovered path requires an already-authenticated member of the agency with elevated rights, is not cross-tenant, moves no money, and predates Wave 2. The certified SHAs stand unchanged. Mechanism deliberately not committed - see §0.11 of the execution directive |
| **D-29** | **Maintenance window** | **RE-OPENED, 2026-12-25 from 11:30 EST, 90 minutes.** D-24's 24 December window is spent. Recovery point is the **25 December 07:29:09Z** physical backup, accepted by the owner with no PITR and one lost sign-in as the entire exposure |
| **D-30** | **Sensitive documentation** | **REDACT HARDER, THEN COMMIT.** Mechanism, trigger names, file references and reproduction are withheld from anything pushed to a remote while the weakness is live. The analysis is held locally and available on request |
| **D-31** | **Agency Settings certification run** | **RUN BEFORE WAVE 2.** The owner directed the clean integrated run take precedence over the release window. It runs serially; nothing in Wave 2 starts while it holds the machine |

**The four confirmations, in the owner's own terms:** Stripe *"looks fine"*; the refreshed recovery
exposure explicitly accepted; recovery-operator availability confirmed for the opened window; and
*"proceed with the Wave 2 window"* as the GO, reaffirmed once the lapsed date was raised.

**What is still not claimed.** Nothing here records a completed mutation. Each step's outcome is
recorded against that step in §6 of the execution directive, with the time it ran, or it is not
recorded at all.

---

## 2026-12-25 - Agency Settings & Protection: implemented, NOT certified. Lead decisions recorded.

**Six commits on `integration/agency-settings-protection`. Development only; no deployment is
authorized and none has occurred.** The Wave 2 candidates are untouched and `origin/staging` is
unmoved at `8fcc1aca`.

**Still outstanding before this can be offered for review:** the lead's own clean integrated run,
the `scripts/test-baseline.json` reconciliation, the independent review of the **integrated**
candidate, remote CI certification and browser verification. Track B measured 329 files / 6627
tests / 0 failures, but that is a track's measurement taken in a shared worktree and **is not the
certification run**.

### Lead decisions taken inside the approved scope

| | Decision | Reasoning |
| --- | --- | --- |
| **L-6** | **`rental_check_out` keeps its five-argument signature** | A sixth parameter with a default makes the existing five-positional calls ambiguous (`function ... is not unique`), breaking early handover at runtime. `20261218100000:535` also resolves the function by exact signature. The decision is recorded by its own RPC and the transition guarded by a trigger - which is required anyway, since a trigger catches direct PostgREST writes and an in-RPC check would not |
| **L-7** | **Protection decision trigger sorts after the deposit guard** | Triggers on the same event fire in name order, so the deposit refusal arrives first and the two stay tellable apart. Deterministic, not a race |
| **L-8** | **Mutual exclusion is a posting-time refusal, never a constraint** | Two staging rentals already hold two live protection lines **and are `completed`**, so their protection cannot be reversed by anyone. A retroactive uniqueness constraint would be unsatisfiable |
| **L-9** | **Acceptance is derived from the ledger, not asserted by a column** | Ratified a track's deviation from the contract the lead issued. A single source of truth beats a column that can disagree with the line. Confirmed in three directions: derived through every posting path, cannot coexist with a contrary staff statement, and returns to `not_recorded` on removal |
| **L-10** | **The amendment fingerprint excludes the five decision columns and `updated_at`** | Ratified a track's deviation from the lead's preferred fix. Every financial consequence is hashed elsewhere - selling protection posts a line, and the line term hashes it - so an acceptance still invalidates a quote while a decline does not. `updated_at` is a mirror of "something changed" that adds no detection power and was producing false positives |
| **L-11** | **The checkout guard is exempt inside the early-handover SIMULATION only** | **Rejected** the proposal to relay "record the decision, then preview" to the frontend. A quote is not a handover, and the only way to satisfy that ordering is to write a decision when a dropdown changes - recording a customer's decision, with a staff name and server timestamp, for handovers that never happen. The directive requires *the actual customer decision* |

### What the owner should know about the work itself

**Four defects were found that nobody asked us to look for**, and one is customer-facing: the
handover quote printed *"Protection: declined"* for rentals that were **never offered** protection -
a false statement read aloud at the desk. Also five unmapped refusal sentences, **one of them
hidden by a test still asserting the superseded string**, so the suite passed green over a live
defect. Full detail in `PEVVY_AGENCY_SETTINGS_PROTECTION_IMPLEMENTATION_20261225.md`.

**Nothing was fabricated in the backfill.** `declined` and `not_applicable` are 0 by migration
assertion; the 6 rentals carrying legacy insurance lines stay `not_recorded`; the multi-protection
rentals land as `accepted` with a NULL package, readable as "acceptance is not in doubt, which
package is".

**Two residuals are carried rather than half-fixed:** free-text protection under a non-insurance
charge kind, and a manual insurance charge path that has never been able to post. Both are recorded
with reasons; the second is pre-existing and now has a loud test against it.

---

## 2026-12-25 - D-25 Agency Settings Reorganization & Protection Lifecycle authorized (development only)

**The owner authorizes implementation, local integration, automated testing, independent review and
certification on an isolated development branch. No staging or production deployment is
authorized.** The Wave 2 release process continues uninterrupted; its three certified candidates
are preserved without modification.

| # | Decision | Value |
| --- | --- | --- |
| **D-25** | Programme | **AUTHORIZED for development only.** Branch `integration/agency-settings-protection`, worktree `E:\pevvy-agency-settings`, based on the certified Wave 2 candidate `a8335de…` |
| **D-26** | Migration identifiers | Start at **`20270117100000`**. `20270114100000` (financial view), `20270115100000` (public-booking entitlement) and `20270116100000` (customer-import authorization) remain **reserved** |
| **D-27** | Contractual wording | **All seven clause fields remain under Contract terms.** "Policies" is renamed **"Contractual policy clauses"**. Rental policies is structured operational configuration only |

### Lead decisions taken within the approved scope

These are implementation decisions, taken rather than escalated because the directive authorizes
proceeding autonomously on approved implementation details.

| | Decision | Reasoning |
| --- | --- | --- |
| **L-1** | **Rental policies receives the Wave 2 default deposit and nothing else** | The directive forbids introducing cancellation, late-return, minimum-duration or other unapproved policy functionality. The orphaned operational columns are registered as **E-5**, not built |
| **L-2** | **No Protection & waivers placeholder** | "Do not introduce empty or nonfunctional settings controls." The nav entry appears only when the page works. A marked integration point is left in the section table |
| **L-3** | **Settings navigation state is preserved as-is** | The directive requires preserving navigation state and supported deep links. All nine existing hashes keep working; `replace: true` is unchanged. Registered as **E-6** |
| **L-4** | **The reorganization itself is migration-free** | Taxes and optional products are already self-contained components; relocating them is composition. Any schema need must be escalated to the lead, not written by a track |
| **L-5** | **No defensive `terms_version` bump** | `app.bump_terms_version()` fires only on the seven clause columns. A Rental policies save writes `default_deposit_minor` alone and must not create a terms version. Pinned by test |

### Escalation standing

Genuinely new commercial or legal policy decisions are escalated, not invented. Specifically: the
product does not represent PEVVY as an insurer, does not assume an agency is authorized to sell
insurance, and **invents no default coverage, excess amounts or legal terms** - those fields ship
empty for the agency to author. Contractual damage waivers are kept distinct from regulated
insurance products.

---

## 2026-12-25 - D-24 WINDOW REVISED to tonight. Recovery exposure presented. Still NOT STARTED.

**The owner has revised the maintenance window to tonight, 24 December 2026 EST**, 90 minutes,
commencing only after the owner confirms operational readiness and gives an **explicit GO**. The
December 25 backup requirement is **superseded**.

| # | Decision | Value |
| --- | --- | --- |
| **D-24** | Maintenance window | **REVISED - tonight, 2026-12-24 EST, 90 minutes, start on explicit GO.** D-16's Option A (2026-12-25 14:00-15:30 UTC) is withdrawn |
| | Recovery point | **The 2026-12-24 physical backup**, subject to the owner accepting the exposure |
| | Candidates, boundary, restoration | **UNCHANGED** - `a8335de…`, `533bd66…`, 220 -> 233, Option 2 |
| | All other gates, containment, stop conditions, exclusions | **UNCHANGED** |

### The backup - verified independently, not taken on report

**Backup 2658541948, status COMPLETED, taken 2026-12-24T07:29:14.262Z** = 02:29:14 EST. Physical.
Seven backups retained, 2026-12-18 through 2026-12-24, all COMPLETED. **`pitr_enabled` is FALSE.**

### Recovery exposure, measured rather than estimated - AWAITING EXPLICIT ACCEPTANCE

Measured across all 98 dated tables in `public`, `auth` and `storage`. Written since the backup:

| Where | Rows | Effect of a restore |
| --- | --- | --- |
| **`public` business data** | **0** | nothing lost |
| `public.billing_webhook_events` | **2** | two audit rows, both `ignored_unknown_customer`, no downstream effect |
| `auth` sessions, refresh tokens, users | 7 rows, one person | that person signs in again |
| `storage.objects` | **0** | nothing lost; metadata and files are in sync |

**The binding limitation is not the backup's age - it is that there is no PITR.** A restore returns
the 02:29 EST state and nothing finer, and it reverts **only the database**: Edge Function
deployments, storage objects and platform settings are not restored and must be recovered by hand.

### A real finding - Stripe is writing to staging and will write during the window

`billing-webhook` is deployed (v4, ACTIVE) and received two sandbox events tonight, at 00:53:15Z
and 01:53:54Z, both `ignored_unknown_customer`. **With the Data API off, its writes will fail and
Stripe will retry.** That is expected, not a defect, but the owner's Stripe delivery and retry
state should be **captured before the window** so the two can be told apart afterwards. **No Stripe
change and no replay is authorized.**

### Gates still outstanding, all of them the owner's

1. **Accept the recovery exposure above.**
2. Capture the Stripe sandbox endpoint, delivery and retry state - **before** the window.
3. Confirm presence as recovery operator.
4. Give the explicit GO, naming the start time.

Inside the window, two further actions are the owner's because they are dashboard-only: **disabling
the Data API** at step 4 and **restoring it to `public` only** at step 13b. A workspace safety
control refuses to let me read the Supabase access token, so I have no Management API write path. I
did not work around it. Read-only SQL is unaffected and runs through the CLI's own connection.

---

## 2026-12-25 - D-23 PRE-MUTATION HOLD maintained. Awaiting the owner's go.

**The D-15 conditional authorization stands.** It remains conditional on every mandatory gate
passing **within** the authorized window of **2026-12-25 09:00-10:30 EST / 14:00-15:30 UTC**.

**No hosted mutation has occurred.** Verified again at the time of writing: ledger **220**, last
applied `20270102130000`; **seven** Edge Functions, `public-booking` still **v3**; `origin/staging`
still `8fcc1aca481f5c697229f3020550224a174f1434`.

| #        | Item                                   | State                                           |
| -------- | -------------------------------------- | ----------------------------------------------- |
| **D-23** | Pre-mutation hold                      | **MAINTAINED.** No automatic continuation       |
|          | Corrected PostgREST transport analysis | **ACCEPTED by the owner**                       |
|          | Restoration Option 2                   | **RETAINED**, on frontend-compatibility grounds |

### Four things required from the owner before any mutation

1. Fresh backup confirmation - a **COMPLETED** physical backup dated 2026-12-25.
2. Recovery operator confirmation - the owner present.
3. Stripe dashboard evidence - sandbox endpoint state and delivery/retry status.
4. **Explicit instruction to proceed, within the authorized window.**

### D-22 revised - the UAT deposit instruction was wrong and is withdrawn

The owner directed that P6 be reconciled with W2-01's **intentional zero-default step**. On
checking, **my P6 was wrong and would have broken the scenario.**

W2-01 step (a) sets the agency default to **0 deliberately**; steps (b) and (d) depend on it. My
precondition told the tester to set $300 first, which would have falsified step (b)'s expected
empty state and collided with the 500.00 the guide itself sets at step (c). **Withdrawn.**

**The guide already proves all three things, separately, and already uses positive amounts** - so
no new figure was needed and none was introduced:

|                                               | Proved where                                                                            | Amount     |
| --------------------------------------------- | --------------------------------------------------------------------------------------- | ---------- |
| **Zero-default compatibility**                | W2-01 (a)(b), plus the pre-release check (0 of 12 reserved rentals carry a requirement) | 0          |
| **Positive-default freezing**                 | W2-01 (c)(d) for non-backfill; **W2-04 (f)(g)** for the freeze itself                   | **500.00** |
| **Positive-requirement checkout enforcement** | W2-02 (b)(e)(f)(j) - `Check out` withheld at 100.00 available, permitted at 300.00      | **300.00** |

P6 is now a **caution, not a task**: do not pre-set a default, because the scenarios set every
amount they need in order. **Documentation only - no application change and no certification
cycle**, as directed.

### Direct-PostgreSQL writer containment - now demonstrable

Per the owner's instruction that containment not rest on an idle connection snapshot, the execution
directive gains **section 7a**:

- **custody enumeration** before the window - who holds direct credentials, recorded as the
  attestation it is;
- a **continuous detector** sampling `pg_stat_activity` every 5 s through the drain, with explicit
  exception conditions (a backend connecting mid-window, any open transaction, an unexpected
  `client_addr` or `usename`);
- **positive write evidence** from `pg_stat_database` tuple counters at drain start and immediately
  before `db push`. Tuple counters **accumulate**, so they catch a write that began and finished
  between two samples - which is exactly what a snapshot cannot do. The sampling is read-only and
  contributes nothing to them.

Recorded with its honest limit: this proves **whether custody held**, not that nobody _could_ have
connected. With the CIDR open and SSL unenforced, containment is by custody; 7a is the detector.

---

## 2026-12-25 - D-15 CONDITIONAL Wave 2 authorization GIVEN. Window NOT yet open.

### D-15 - conditional exact-SHA authorization

The owner has authorized the controlled Wave 2 staging release of project `yeklucfthspvejlkffln`,
consisting **exclusively** of:

|                            |                                                |
| -------------------------- | ---------------------------------------------- |
| Application successor      | **`a8335dec726c4915335d4735a4967beea394fe7b`** |
| Maintenance-gate successor | **`533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`** |

**Conditional on every mandatory technical and operational safety gate passing during the approved
window.** The gate branch must **never** be promoted to staging.

| #        | Decision                       | Value                                                                                                                                                                  |
| -------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **D-16** | Maintenance window             | **Option A - 2026-12-25 14:00-15:30 UTC / 09:00-10:30 EST**                                                                                                            |
| **D-17** | Restoration sequence           | **Option 2** - the gate stays up through migrations, `customer-phone-identity`, promotion and Hostinger verification; the real `public-booking` is deployed at **13a** |
| **D-18** | Recovery operator              | **The project owner personally**                                                                                                                                       |
| **D-19** | Remediation integration order  | **D-7 -> D-9 -> D-8**                                                                                                                                                  |
| **D-20** | Reserved migration identifiers | D-7 `20270114100000` (existing), D-9 **`20270115100000`**, D-8 **`20270116100000`**. **Sequencing and timestamp allocation only** - not implementation or deployment   |
| **D-21** | D-10 database CIDR             | Remains a **separate** infrastructure remediation. No change authorized                                                                                                |
| **D-22** | UAT default deposit            | **$300.00** positive agency default, or an equivalent documented amount                                                                                                |

**Identifier reservation verified 2026-12-25:** `20270115100000` and `20270116100000` occur **zero**
times across every ref in the repository; `20270114100000` occurs exactly once, on the financial
remediation branch. The highest identifier anywhere is `20270114100000`, so both reservations
preserve a coherent forward lineage.

### STATUS: NOT STARTED. The window has not opened and gate 1 cannot yet be met.

**At 2026-12-25 00:36 UTC there is no COMPLETED physical backup dated 2026-12-25.** The live list
holds zero backups for that date; the latest is `2026-12-24T07:29:14Z`, **17.1 hours old**. The
daily backup lands at about 07:29 UTC.

**Mandatory pre-mutation gate 1 therefore fails, and no hosted mutation has begun.** Gate 2 - the
owner present as recovery operator - also cannot be established at 19:36 EST on 2026-12-24 for a
09:00 EST window. Gate 4, Stripe sandbox endpoint state, is an owner dashboard action and is
outstanding.

### A correction the owner forced, and was right to force

The owner directed: _"Verify the actual database transport used by public-booking and other
relevant Edge Functions. Do not infer PostgREST bypass solely from service-role credentials."_

**I had inferred exactly that, and it was wrong.** All eleven Edge Functions use
`jsr:@supabase/supabase-js@2` `createClient(SUPABASE_URL, SERVICE_ROLE_KEY)` and reach the database
only through `.from()` and `.rpc()` - **HTTP calls to PostgREST**. **No function imports a
PostgreSQL driver.** The service-role key bypasses **RLS**, not PostgREST.

**So Data API isolation does contain every Edge Function's database access.** Containment is
stronger than my earlier documents claimed, not weaker. What it does not cover, and still needs its
own control: direct PostgreSQL connections (the CIDR is open, SSL unenforced - that part stands),
Storage, and Auth/GoTrue. Full detail in the execution directive section 7.1.

Option 2 remains correct, but for **frontend compatibility** rather than containment: between the
migrations and the frontend promotion the served bundle is still Wave 1, and a lead created then
could not be converted by a stale client.

---

## 2026-12-25 - D-7 to D-14 recorded. Wave 2 deployment still NOT authorized

**Recorded by:** Claude Code, lead integration controller.
**Nothing in this entry is a deployment authorization**, and approval of a _disposition_ is recorded
below as approval of that disposition only - not as permission to implement, certify or deploy it.

### D-7 to D-10 - the four approved remediation dispositions, as previously recommended

Each row restates the **precise disposition that was recommended** and that the owner has now
approved. No disposition has been reinterpreted or widened.

| #        | Item                                                                       | The disposition as recommended, now approved                                                                                                                                                                                                                                                                                                                                                                                    | What this does NOT authorize                                                                                                                                               |
| -------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **D-7**  | **R-3 frozen `rental_line_item_deposits` view** (HIGH)                     | **Fix it as a separate remediation candidate, NOT folded into Wave 2.** A new forward migration recreating the view with an explicit column list; the Wave 2 boundary stays at thirteen migrations                                                                                                                                                                                                                              | Deployment. The candidate is certified at `36d523d` and **undeployed**                                                                                                     |
| **D-8**  | **R-2 public-booking entitlement fails open** (MEDIUM)                     | **A `public` wrapper following the CLAUDE.md pattern**: invoker rights (never `security definer`), `set search_path = ''`, delegating to `app.plan_allows_public_booking`, revoked from `public, anon`, granted to `authenticated`, with a `do $$ ... $$` assertion block. Plus a test that the wrapper is not `security definer` and not granted to `anon`, and a test of the upgrade-notice branch. **NEVER schema exposure** | Implementation has not started. No migration written                                                                                                                       |
| **D-9**  | **R-1 demoted-manager import window** (MEDIUM, raised from LOW)            | **One predicate added to `app.customer_import_session_claim`**: `and app.has_min_role(p_organization_id, 'manager')`, so the claim re-checks the opener's _current_ role rather than only `opened_by`. Recommended **fixed before production**, not before this staging release                                                                                                                                                 | Implementation has not started. **See the conflict note below**                                                                                                            |
| **D-10** | **R-14 open database CIDR / SSL enforcement off** (MEDIUM, infrastructure) | **Narrow the allowlist** from `0.0.0.0/0` and `::/0`, **only after validating legitimate connectivity requirements and an authorized recovery path**                                                                                                                                                                                                                                                                            | **No network restriction change is authorized by the current directive.** Changing it without validating connectivity could lock out the CLI, the pooler, CI and the owner |

### D-11 to D-14 - owner confirmations

| #        | Confirmation                                                                                               | Status                                                                                                          |
| -------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **D-11** | **Maintenance window:** the next suitable 90-minute window following a **fresh completed physical backup** | Recorded. A proposal is in section 5 of the execution directive, expressed in UTC and America/Toronto           |
| **D-12** | **Recovery operator: the project owner personally**                                                        | Recorded. This constrains the window: the operator must be awake and present for every stop condition           |
| **D-13** | **Existing deposit compatibility: PASS**                                                                   | Owner-executed. Results in section 3 of the preflight, with a caveat about what the figures do and do not prove |
| **D-14** | **Hosted PostgreSQL `BYPASSRLS` prerequisite: PASS**                                                       | Owner-executed. `postgres` holds `rolbypassrls = true`, `rolsuper = false`                                      |

### CONFLICT NOTICE - read before scheduling any remediation

**None of D-7 to D-10 requires modifying either Wave 2 candidate, and neither candidate has been
modified.** The Wave 2 release boundary remains **220 to 233, exactly thirteen migrations**.

But two sequencing conflicts exist between the approved dispositions themselves, and they must be
resolved before more than one is implemented:

1. **D-8 and D-9 each need a new migration, and so did D-7.** All three branch from the same
   certified successor `a8335de`, whose last migration is `20270113110000`. The financial-view
   remediation has already taken **`20270114100000`**. If D-8 and D-9 are written independently
   they will each try to be "the next migration" and will collide on ordering the moment two of
   them are integrated. **They need distinct, agreed timestamps and a defined integration order
   now**, before implementation, not at merge time.
2. **D-9 cannot ship inside Wave 2.** Its one-predicate change is to
   `app.customer_import_session_claim`, which Wave 2 migration 12 (`20270113100000`) creates.
   Changing it means a _fourteenth_ migration, which the Wave 2 boundary excludes by this
   directive. So the approved disposition - _fix before production_ - is satisfied by a separate
   candidate applied after Wave 2, not by amending Wave 2. **That is consistent with the approved
   disposition; it is recorded here so nobody later reads "fix before production" as "fix before
   this release".**

**Recommended integration order, for approval:** D-7 (already certified at `20270114100000`), then
D-9 (the privilege fix, before production), then D-8 (the entitlement wrapper). D-10 is
infrastructure and independent of all three.

### Status

**Wave 2 deployment is NOT authorized.** No hosted mutation has occurred. Release remains gated on a
separate explicit exact-SHA authorization naming both Wave 2 candidates.

---

## 2026-12-24 (late) - preflight results and the decisions they change

**Nothing in this entry is an authorization.** Candidates unchanged: `a8335de` / `533bd66`.

### Decisions these findings now inform

| #   | Decision                                           | What the preflight changed                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Maintenance window** (D-5, open)                 | A duration is now **proposed: 90 minutes**, built from measured figures - the Wave 1 drain took 430 s, the thirteen migrations take 12.7 s of SQL, the Hostinger rebuild fitted the Wave 1 budget. **Public booking is down for the whole window**, because the gate now goes up first and comes down last. Schedule **shortly after 07:30 UTC**: PITR is off, so a window late in the day runs against a backup up to 24 hours old |
| 2   | **Recovery operator** (open)                       | Unchanged, still needed                                                                                                                                                                                                                                                                                                                                                                                                             |
| 3   | **R-3 frozen financial view** (HIGH)               | Separate remediation now in progress on its own branch. **Recommendation stands: do not fold it into Wave 2**                                                                                                                                                                                                                                                                                                                       |
| 4   | **R-2 public-booking entitlement** (MEDIUM)        | Bounded remediation **proposed in full**: a `public` wrapper with invoker rights, empty `search_path`, assertion block and tests. **Never schema exposure.** One further decision inside it: whether a genuine lookup failure should keep failing open                                                                                                                                                                              |
| 5   | **R-1 demoted-manager import window**              | **Raised from LOW to MEDIUM** and elevated for review. Recommended fixed **before production**, not before this staging release. One predicate, but it needs a migration                                                                                                                                                                                                                                                            |
| 6   | **R-14 open database CIDR and SSL off**            | **New.** `0.0.0.0/0` / `::/0` and SSL enforcement off, applied 2026-11-17. Pre-existing and not a Wave 2 change, but it is why Data API isolation cannot be called containment. **Narrowing the allowlist is your decision; no change was made**                                                                                                                                                                                    |
| 7   | **R-13 four Edge Functions undeployed on staging** | **New.** `gps-provider` has never been deployed to staging, so any UAT touching vehicle tracking will fail there. Decide whether to deploy it before UAT or mark those scenarios out of scope                                                                                                                                                                                                                                       |

### Two checks that must be run before the release is acted on

Neither could be completed from this workspace, and **neither was approximated**:

1. **Deposit availability for existing reservations.** Your correction was right - a count of
   reserved rentals with `deposit_minor > 0` does **not** establish an uncollected deposit. The
   authoritative statement, using `app.rental_deposit_position`, is in the preflight §1.
2. **Owner-role `BYPASSRLS`** for the two `FORCE RLS` tables. Statement in preflight §2.

### Status

**Nothing is deployed.** Release remains gated on a separate explicit authorization naming both
exact SHAs.

---

## 2026-12-24 (night) - D-1 to D-6 discharged; ten decisions now outstanding

**Recorded by:** Claude Code, lead integration controller. **Nothing in this entry is an
authorization.**

### Decisions given and how each was discharged

| #       | Owner decision                                                                   | How it was discharged                                                                                                                                                                                                                                                                                                                            |
| ------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **D-1** | **YES - Wave 1 formally accepted** at `8fcc1aca481f5c697229f3020550224a174f1434` | Recorded. Wave 1 is accepted and deployed; 220 migrations applied. **This acceptance does not transfer to Wave 2**                                                                                                                                                                                                                               |
| **D-2** | **ENFORCE** mandatory phone at the server/API boundary                           | Migration `20270113100000` makes the CSV import run inside a **manager-opened, caller-scoped, expiring session**. Independently verified: a second user cannot ride a session, it cannot be reopened or replayed, it is single-organization, and the claim is atomic. Finding D **closed**                                                       |
| **D-3** | **YES** - regenerate database TypeScript types                                   | Types corrected against the migrated schema and **pinned by `supabase/tests/wave2-type-contract.test.ts`** (30 tests) which replays all 233 migrations and compares against `information_schema`. Hand-authored form retained deliberately: the generator emits permissive Insert/Update for all 14 `Insert: never` tables. Finding C **closed** |
| **D-4** | **NO** to blanket deferral of findings E-L                                       | All of E, F, G, H, K and L are **closed**; I and J remain as recorded operational and cosmetic notes                                                                                                                                                                                                                                             |
| **D-5** | Maintenance window **TBC**                                                       | **Still outstanding** - see below                                                                                                                                                                                                                                                                                                                |
| **D-6** | **NO** to deploying the then-current candidate; prepare a corrected successor    | Two successors prepared, certified and independently reviewed. `1909b4a2` and `70c10c40` are **withdrawn**                                                                                                                                                                                                                                       |

### The sequencing defect the owner found in my own package - corrected

The owner identified that my authorization package instructed redeploying the **Wave 2**
`public-booking` function if the gate failed. At that point no migration has run, so the Wave 2
eleven-argument function would fail against the nine-argument Wave 1 database. **Corrected** in
section 7.3 with a compatibility matrix; recovery uses the Wave 1 function archived at `8fcc1aca`.

### Ten decisions now outstanding

| #   | Decision                                                                        | Why it needs the owner                                                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **The maintenance window** (D-5, still open)                                    | Public booking is unavailable from gate deployment to its removal. Nothing can be scheduled without it                                                                                                                                                                             |
| 2   | **`rental_line_item_deposits` frozen view (HIGH, pre-existing)**                | A below-estimate distance reconciliation is never classified as a reversal on screen though the database counts it that way. Totals are unaffected. Fixing it means a fourteenth migration and mixes a Wave 1 financial fix into a Wave 2 release. **Recommended: fix separately** |
| 3   | **`plan_allows_public_booking` has no `public` wrapper (MEDIUM, pre-existing)** | The plan entitlement gate for public booking is dead code. It fails open, so nothing breaks, but no agency is ever shown the upgrade notice. **Never recover this by exposing `app`**                                                                                              |
| 4   | **Staff-run CSV imports under a manager's window**                              | Today the claim requires `opened_by = actor`, so a manager must run the import themselves. Loosening it widens who can create phone-less customers                                                                                                                                 |
| 5   | **Import-session audit attribution and a row cap (MEDIUM)**                     | Imported rows are not linked to the authorization that allowed them. You cannot tell which customers a given session created                                                                                                                                                       |
| 6   | **Demoted-opener window (LOW)**                                                 | A manager demoted to staff keeps import authority for up to 8 hours                                                                                                                                                                                                                |
| 7   | **Eligibility purge clearance (MEDIUM)**                                        | An agency that has ever used identity or eligibility features **cannot be purged**. Fail-closed and correct, but there is no clearance path                                                                                                                                        |
| 8   | **Billing-restricted agencies cannot flag a dangerous customer (MEDIUM)**       | A safety-versus-collections trade-off only the owner can set                                                                                                                                                                                                                       |
| 9   | **`customer_create_with_identity_decisions` is declared but unreachable**       | Remove the declaration, or give it a caller                                                                                                                                                                                                                                        |
| 10  | **`booking_leads` pricing columns frozen by judgement, not trigger**            | Accept, or add a guard                                                                                                                                                                                                                                                             |

### Two read-only staging checks that may change the plan

Neither can be settled from the repository, and both are `select`-only:
~~`select count(*) from rentals where status = 'reserved' and deposit_minor > 0;`~~ **(SUPERSEDED on 2026-12-24 - this query is too weak and does not establish an uncollected deposit; use the `app.rental_deposit_position` statement in the staging preflight §1 instead)** (legacy reserved
rentals would be blocked at handover by the new checkout guard until waived), and
`select rolbypassrls from pg_roles where rolname = 'postgres';` (the two `FORCE RLS` tables are
written only by definer functions).

### Status

**Nothing is deployed.** No migration applied to hosted staging, no Edge Function deployed, no
branch promoted, no production access. Wave 2 release requires **separate explicit authorization
naming both exact SHAs** - wording in section 9 of
`PEVVY_WAVE_2_FINAL_RELEASE_AUTHORIZATION_PACKAGE_20261224.md`.

---

## 2026-12-21 — Later execution authority and Wave 1 status (supersedes assessment-only header for approved packages)

The initial assessment-only statement below is historical and does not override subsequent explicit owner directives. Wave 1 implementation was authorized on 2026-12-21. Its exact integrated local candidate is `0583840d3fa539ea22942ee8b1b92e547571e876`; local technical certification passed, but no staging promotion or hosted mutation was authorized or performed. Final evidence is 304/304 canonical files, 6,237/6,237 tests, native PostgreSQL 8/8 files and 74/74 tests with a 217-migration replay, and a guarded 222-file artifact. See [Wave 1 implementation and certification](PEVVY_WAVE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT_20261221.md).

F1/F3 deposit/lifecycle corrections, the three bounded rental UX improvements, and webhook contract-test coverage are implemented locally. No new commercial deposit policy was adopted; F2 remains excluded. The webhook runtime incident remains high severity and unresolved because the historical HTTP 500 root cause is not established. Controlled staging authorization and focused owner UAT remain required. Marketing/Broker remain ON HOLD; C2 remains separate; production remains unauthorized.

**Execution date:** 2026-12-20
**Workstream:** Programme governance
**Assigned agent:** Lead orchestrator
**Execution authority:** ASSESSMENT ONLY — no decision here is approved, and nothing has been
implemented.
**Repository:** `wiredmediadigital/atlas-car-rental-saas`
**Worktree:** `E:\pevvy-master-integration`
**Branch:** `integration/master-roadmap`
**Full commit SHA:** `213008b88c8447845655f89550d2a56c3f2c7d5f`

---

## How to use this

Decisions are ordered **blocking first**, and within that by how much they unblock. Every row names
the packages it gates, so you can answer the minimum set rather than all of them.

**You are not asked to repeat anything already settled.** The settled commercial principles in
`PEVVY_DR_A_COMMERCIAL_POLICY_DECISION_REGISTER.md` §2 stand and are not reopened here. Where that
register already holds a question, this file **cross-references its ID** rather than replacing it.

**Status values:** Pending owner decision · Approved · Rejected · Deferred · Previously settled ·
Superseded.

**A warning about the existing register.** Its header states _"Eight of the fifteen questions are
marked BLOCKING."_ Verified: it contains **18 distinct questions**, of which **7** are marked
blocking and 11 are not — and at least one of the "not blocking" entries is explicitly conditional
on its own recommendation being accepted (_"BLOCKS implementation: NO (if the answer is the
recommended one)"_). Treating those as settled would convert a recommendation into policy without
you deciding anything. They are surfaced below.

---

## TIER 1 — Blocking. Nothing in the affected package can start without these.

### Group A — DR-A eligibility and identity (11 decisions)

| ID            | Decision                                                                        | Recommendation and why                                                                                                                                                                                                       | Gates               |
| ------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| **A1**        | What is the eligibility state set? (`Q1.1`)                                     | The four proposed states. It is the table's primary column and everything else keys on it                                                                                                                                    | All DR-A            |
| **A2**        | What does each state _do_? (`Q1.2`)                                             | Can rent: normal. Flagged: display only — **note a warning cannot be enforced server-side at all**, so `flagged` is strictly a display state. Restricted: manager approval with recorded reason. DNR: refuse new commitments | All DR-A            |
| **A3**        | Does eligibility cover the hirer only, or drivers too? (`Q1.3`)                 | **Both.** Otherwise a restricted person is added as an additional driver and the gate is decorative                                                                                                                          | Enforcement scope   |
| **A4**        | Role thresholds for flag / restrict / DNR (`Q2.1`)                              | Manager to flag and restrict; owner or admin for DNR, matching `vehicle_take_off_road`'s manager floor for a lesser act                                                                                                      | Authorization model |
| **A5**        | Who may reinstate, and how? (`Q2.2`)                                            | A separate, explicit, audited operation — never an edit of the current state. Expensive because it changes a live RPC signature                                                                                              | Reinstatement       |
| **A6**        | How are existing confirmed reservations handled? (`Q3.1`)                       | **Show them; change nothing.** Settled principle S3 already protects existing obligations                                                                                                                                    | Lifecycle           |
| **A7**        | How is a public request handled when it matches a restricted customer? (`Q3.2`) | Accept the request; refuse at conversion. **Never reveal the restriction to the requester.** Note this question's own text misdescribes the matcher — see Corrections below                                                  | Public booking      |
| **A8 (new)**  | Does DR-A gate customer/driver **reassignment**, not just creation?             | **Yes.** This decides `BEFORE INSERT` versus `BEFORE INSERT OR UPDATE` and whether a column grant is revoked                                                                                                                 | Trigger shape       |
| **A9 (new)**  | May a `public.customers` INSERT be **refused**, or only annotated?              | **Annotate, not refuse.** A refusing trigger reverses documented policy and would break CSV import. Keep the gate on the _rental_, keyed on identity                                                                         | Customer creation   |
| **A10 (new)** | Does telephone capture become mandatory, with a country selector?               | **Yes if E.164 matching is wanted** — it is impossible without a country context. But see B1: this is a four-layer change                                                                                                    | Identity matching   |
| **A11 (new)** | Does `convert_booking_lead` gain `p_customer_id`?                               | **Yes** — it is the only way conversion can reuse an existing customer. Same expense class as A5: a live RPC signature with two defaulted overloads                                                                          | Conversion          |

### Group B — Deposits (4 blocking)

| ID     | Decision                                                                                                                                         | Recommendation and why                                                                                                                                                                                                                                                                                                                                                                                                     | Gates          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| **B1** | Agency default only, or the full vehicle → category → agency hierarchy?                                                                          | **Agency default only in release 1.** The hard parts — freeze point, provenance, gate, arithmetic — are identical at every tier. **Category is not expressible**: `vehicles.category` is nullable free text with no enum, FK or index, and CSV import aliases `category`, `segment` and `class` onto it. Keying money on it would fail silently. Per-vehicle in release 2, **only if provenance is recorded from day one** | Deposit policy |
| **B2** | **The freeze question.** If an agency raises its default from €500 to €900 next month, do reservations already taken at €500 still require €500? | **Yes — freeze at the contractual point.** Anything else silently rewrites an agreement. This single answer decides whether the proposed lifecycle is right                                                                                                                                                                                                                                                                | Deposit policy |
| **B3** | Is collection before handover mandatory, and who may waive or adjust?                                                                            | Mandatory when a requirement exists; waiver and adjustment at manager with a recorded reason                                                                                                                                                                                                                                                                                                                               | Checkout gate  |
| **B4** | Deposit satisfaction arithmetic — confirm the consequences                                                                                       | `required = 0 OR available ≥ required`. **It must exclude the cumulative collected total** (monotonic — a refund would leave it satisfied with nothing held). Consequence to accept: a pre-handover application, or an authorized but unsettled release, both correctly _un-satisfy_ the requirement                                                                                                                       | Checkout gate  |

### Group C — Security and release (3 blocking)

| ID     | Decision                                                                 | Recommendation and why                                                                                                                                                                                                                                             | Gates           |
| ------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| **C1** | Deploy the certified invoice hardening `2c4def5`?                        | **Yes.** One migration, **zero** function deployments, byte-identical frontend, self-asserting verification block. It closes the only confirmed cross-tenant write primitive. Lowest-risk release available                                                        | Core security   |
| **C2** | Authorize the account closure lineage merge?                             | **Yes.** One conflicted file (the baseline, which is centrally owned), resolving to **304 / 6,230**. The closure lineage adds **zero migrations** — Edge Function and workflow only. **Deployment additionally needs `CLOSURE_NOTICE_ENVIRONMENT` set in staging** | Closure         |
| **C3** | Retrieve the API-gateway log for `Content-Profile: app` from 2026-11-24? | **Today, or not at all.** Retention is days. This is the only item in the programme that degrades with delay. The confirmed exposure window 2026-11-24 → 2026-12-08 is probably already gone                                                                       | Incident record |

### Group D — Fleet and workflow (2 blocking)

| ID     | Decision                                                                      | Recommendation and why                                                                                                                                                                                                                 | Gates               |
| ------ | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| **D1** | Supply or approve the **canonical identifiers** for the 75 equipment features | The labels are settled; the machine identifiers are not. **Enum values are a one-way door** — PostgreSQL has no `DROP VALUE`. A derivation rule is acceptable, but the resulting list must be reviewed before the migration is written | Equipment expansion |
| **D2** | Which stage-2 requirements become **mandatory** in the guided workflow?       | Start with **none mandatory** — ship the derived indicator read-only. It needs no migration, no stored rows, and no backfill, and it is independently valuable                                                                         | Guided workflow     |

---

## TIER 2 — Schema-shaped. Not blocking to start, but they change the tables, so answering late is expensive.

| ID           | Decision                                                                    | Note                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **E1**       | Reason categories and their visibility (`Q4.1`, `Q4.2`)                     | **Reclassified from deferrable to schema-shaped.** `src/features/customers/export.ts` already exports a `Notes` column from the `security_invoker` `customer_directory` view. If the DR-A explanation lands in that view it is exported on day one with no role check, and "tighten it in slice 2" does not retract a downloaded file. The explanation must live in a separate manager-scoped view the export does not read |
| **E2**       | Optional rental and incident references (`Q4.3`)                            | Marked non-blocking **conditional on its own recommendation** — surfaced so it is a decision, not an assumption                                                                                                                                                                                                                                                                                                             |
| **E3**       | Expiry and review dates (`Q5.1`, `Q5.2`)                                    | Prefer authorized manual reinstatement over automatic expiry; a lapse should be read-time, not a silent state change                                                                                                                                                                                                                                                                                                        |
| **E4 (new)** | Is a "different person" determination a **persisted record**?               | It must be, or the same ambiguity is re-litigated at every conversion                                                                                                                                                                                                                                                                                                                                                       |
| **E5**       | Purge or retain MFA operation records, and DR-A history, on agency closure  | **`security_events` is in the purge list today** — verified. A closing agency's security audit trail is deleted. Whatever is decided must be decided deliberately, and any new tenant-scoped table must be registered or `app.organization_purge_tables()` will refuse the migration                                                                                                                                        |
| **E6**       | Does the public equipment projection withhold GPS tracking and dash camera? | **Yes, and the filter must live in the SQL function.** The projection returns the equipment array and the Edge Function passes rows through verbatim — zero references to equipment. Either the projection change ships with the expansion, or those two identifiers are withheld until it does                                                                                                                             |

---

## TIER 3 — Deferrable. Real decisions, but nothing waits on them.

`Q1.4` automation of restriction from financial state (recommend: no) · `Q2.3` · `Q5.3` ·
`Q6.1`–`Q6.3` · public card equipment display (4 of 75 with "+38 more") · private agency vehicle
templates · WP8 D13–D15 · approved display rule for `draft` contracts in rental history · Platform
Administration first-release scope · vehicle catalogue data sourcing beyond the licensing position
already established.

---

## Corrections to documents currently in circulation

Recorded so a decision is not taken on a false premise. Each was verified directly.

| Claim                                                                      | Correction                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DR-A register header: "eight of the fifteen questions are marked BLOCKING" | **18 questions; 7 marked blocking**, 11 not — at least one conditional on its own recommendation                                                                                                                                                              |
| DR-A register `Q3.2`: the matcher uses "email/phone/**name**"              | **No name branch exists.** Three branches only: documents, email, phone. `display_name` is returned, never matched on                                                                                                                                         |
| A finding that `rentals.customer_id` is "ungated at every layer"           | **Overstated.** `app.guard_rental_pricing_inputs` raises for non-draft rentals. The real hole is **INSERT**, not UPDATE — a gate must bind `BEFORE INSERT OR UPDATE`                                                                                          |
| "No migration uses `ALTER TYPE`"                                           | **11 migrations use `ALTER TYPE … ADD VALUE`.** Adding enum values is well-trodden here                                                                                                                                                                       |
| "WP9 provides a `rental_exceptions` table"                                 | **No such table.** The file named `rental_exceptions.sql` creates `rental_odometer_corrections`, a `no_show_at` column and two RPCs                                                                                                                           |
| "A backlog of retried Stripe events will arrive"                           | **No backlog.** `trial_end` 2026-12-08 15:48:49; last webhook the first real charge at 16:49:26; `current_period_end` 2027-01-08. The corollary matters more: **the webhook fix is unproven and will not be exercised by ordinary traffic until ~2027-01-08** |
| Closure merge baseline 303 / 6,209                                         | **304 / 6,230** against `2c4def5`. The old figure would fail the inventory reconciliation gate                                                                                                                                                                |
| `rental_confirm` is SECURITY DEFINER                                       | **It is INVOKER**, and performs no role or billing check of its own                                                                                                                                                                                           |

---

## Defects awaiting a decision to fund, not to debate

Each is **static preconditions verified, not executed**. None should be treated as an observed defect
until a read-only probe or a PGlite test confirms it — but each is specific enough to settle in
minutes.

| ID           | Severity | Defect                                                                                                                                                                                                    | Decision needed                                                                                       |
| ------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **S-1**      | Critical | `app.assign_invoice_number` — definer, granted `authenticated`, zero authorization in body                                                                                                                | Covered by **C1**                                                                                     |
| **F1**       | High     | `rentals.deposit_held_minor` lost its write guard when DR-D R3 rewrote `app.guard_rental_derived_amounts`. It is the ceiling for refunds, applications and release authorizations                         | **Fund the restoration.** It is a restoration, not new policy, and every deposit decision rests on it |
| **F3 / INS** | High     | No INSERT trigger constrains `rentals.status`; a row can be inserted already `active` with arbitrary handover columns                                                                                     | Fund as part of whichever gate lands first                                                            |
| **F2**       | High     | `convert_booking_lead` passes a literal `0` for the deposit, so converted public bookings can never carry one                                                                                             | Fund with the deposit package                                                                         |
| **S-4**      | High     | MFA ordering defect persists; staging holds **zero** `factor_removed` rows                                                                                                                                | Two-phase design, or accept the residual                                                              |
| **VD-1**     | High     | `vehicles.odometer` is `integer not null default 0`, so "not recorded" is unreachable and a blank CSV cell becomes a recorded `0 km`                                                                      | Caption change recommended over a schema change                                                       |
| **GOV-1**    | High     | Your two security runbooks contradict each other: one requires **no human** holds the service-role key, the other requires **service-key access to the SQL editor**. The first is a quarterly audit check | This is the strongest argument for the admin portal — its purpose would be to make the first true     |

**A pattern, not three incidents:** the two integrity-bearing columns in this product —
`deposit_held_minor` and `pdf_sha256` — are **both unguarded while the prose around them asserts
protection**. That argues for a systematic guard-coverage test rather than individual patches.

---

## The minimum set to authorize the first package

Answer **C1** alone and the invoice hardening can be deployed: one migration, no function
deployments, byte-identical frontend.

Answer **C1 + C3** and you additionally preserve the only forensic evidence that is still
perishable.

Answer **C1 + C2 + C3** and Core stabilization completes.

Nothing in Group A, B or D is required for any of that.

---

## Verification limitations

Every correction in this file was verified directly against source, CI logs or staging data. The
defect severities are **reasoned from source and not demonstrated**. Acceptance statuses are yours to
assert. No decision here is approved, and no implementation has begun.

## Exact next action

Answer **C1 and C3**. C3 expires; C1 unblocks the lowest-risk release available.

---

## 2026-12-20 Codex release-state addendum — historical, superseded 2026-12-21

The owner selected Option 1 and restored the staging Data API. This is an operational restoration, **not C1 release authorization**. Read-only verification confirms project `yeklucfthspvejlkffln` is reachable through public REST, `app` and `graphql_public` remain unexposed (`PGRST106`), signup is disabled and anonymous sign-in is disabled. C1's migration remains pending and its deployed function remains pre-fix. The C1 decision row remains Pending until the owner supplies the consolidated fresh release clearance described in `PEVVY_C1_INVOICE_HARDENING_STAGING_RELEASE_REPORT_20261220.md`.

Current read-only backup inventory lists seven completed physical backups, latest `2026-12-20T07:29:15.370Z`; PITR is off. Owner must freshly confirm the named recovery operator and separately named staging-project restore readiness, plus any cost/subscription implications. The previously reported drain is historical and cannot be reused. Storage write freeze is technically not applicable to this function-only migration (no table/row/object/policy changes), subject to explicit owner acknowledgment in the release clearance.

The earlier report text calls C1 owner-approved in its header while this register and the release report's own outstanding-gate table say owner action remains. Keep the evidence conflict visible; the current Codex authority is documentation/read-only until a fresh explicit C1 authorization.

---

## 2026-12-21 — C1 final conditional release clearance

The owner has now approved exact C1 migration and non-force promotion, subject to recovery readiness and fresh live release gates. This supersedes the preceding C1-pending-authorization note. It does not authorize disabling the Data API before recovery readiness, nor does it waive Stripe, writer, competing-release, isolation or drain checks.

Fresh read-only checks show: project `yeklucfthspvejlkffln`; Data API ON/public-only; Auth signup and anonymous sign-in OFF; 215 migrations applied with exactly one pending C1 migration; certified candidate and migration hashes unchanged; latest CLI-observed physical backup `2026-12-20T07:29:15.370Z`, completed, PITR off. Recovery operator, backup suitability, separate-project restore access/eligibility and cost remain unverified.

The exact owner Dashboard steps are in `PEVVY_C1_INVOICE_HARDENING_STAGING_RELEASE_REPORT_20261220.md`. No project creation, restore, subscription change, isolation or migration has occurred.

The owner has separately approved C2 integration/certification work. That approval does not establish technical certification or authorize staging deployment/account-closure activation. C3 historical evidence retrieval remains distinct from incident closure: the new owner log exports are bounded supplementary data, and no forensic all-clear is issued.

## 2026-12-21 C1 recovery-clearance update

Owner recovery readiness is established by direct Dashboard inspection, as summarized in the C1 release report: designated operator is the owner; seven completed physical backups, latest 2026-12-20 07:29:15 UTC; Restore to New Project available without subscription upgrade; estimated incremental compute $9.68/month, disk $0; no restore is authorized or tested. No Data API isolation or migration has occurred. Fresh release facts still needed are current Stripe delivery/no-payment-test status, absence of external/direct/service-role staging writers, and current Hostinger staging auto-deploy/recovery controls. C1 remains pending those operational confirmations and subsequent isolation/migration gates. The original assessment-only status paragraphs above are historical and superseded by owner approvals and this addendum.

## 2026-12-21 — staging billing webhook delivery failures (new high-severity integrity finding; C1 held)

### Owner-supplied Stripe evidence

The owner inspected Stripe Dashboard in sandbox mode. Endpoint `PevvyStaging` is active, points at the approved staging project, subscribes to 14 event types, and reports a 100% error rate. Visible deliveries from December 17–18 include `invoice.paid` and `customer.subscription.updated`, each returning HTTP 500 with `{"ok":false}`. One selected December 18 event says all delivery attempts failed. This is owner-attested dashboard evidence; the event IDs and full delivery-attempt export were not supplied in this record.

### Targeted deployed-function inspection

A project-scoped read-only `supabase functions list` reports staging `billing-webhook` ACTIVE, version 4, `verify_jwt=false`, bundle `ezbr_sha256=f84cffd4fbe3dc1d40bf1a6b64369649efc27c9a8f924ff64a291a951b128b20`. A read-only `functions download` was stored outside Git at `E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\billing-webhook-readonly-20261221`. Its entrypoint and relevant shared files hash-identically to the release worktree; the `index.ts` SHA-256 is `3c3527db88a855375c4408b26f620f182bc8604523e198180358f73429441919` and `_shared/billing-webhook-processing.ts` is `251ed4ba8137046aafb98b88ed295b32c7dbd9036bf414023f3663e3654e39c5`.

The deployed handler verifies configuration/signature/mode before calling `processStripeEvent`. It calls `service.rpc('billing_claim_webhook_event', ...)` using the public schema wrapper, not `.schema('app')`. `processStripeEvent` claims the event before its processing `try` block. If the claim RPC errors, `claimEvent` throws and the outer handler returns exactly HTTP 500 `{"ok":false}`. Other exceptions can produce the same body if failure-ledger recording itself throws; failures after a successful claim can therefore also be represented. The normal structured domain-failure path returns a body including `outcome`, unlike the observed bare response.

Staging catalog inspection confirms public wrapper functions for claim/finish/fail/apply-invoice/apply-subscription exist. `service_role` can execute them; `anon` and `authenticated` cannot. The wrapper functions are owned by `postgres`, SECURITY INVOKER, pinned `search_path=""`; the internal `app` functions are SECURITY DEFINER with the same pinned search path and are executable by `service_role`. Thus the private `app` schema being unexposed is not by itself the confirmed cause for deployed v4; the public wrappers intentionally preserve that boundary. No obvious wrapper-grant mismatch was found. This does not establish that runtime RPCs are succeeding.

### Staging database evidence and limits

A fresh read-only aggregate shows the webhook ledger has 8 rows total, 0 open, 0 failure-marked, maximum attempts 2, with the latest persisted row at `2026-12-08 16:49:27.648895+00`. The requested event-type/time-window aggregate has no rows for `invoice.paid` or `customer.subscription.updated` received from Dec 16 through Dec 20. The observed Dec 17–18 failures therefore have no corresponding records in this ledger window. This is consistent with failure before or while claiming/persisting the event, but without the Stripe event IDs and exact delivery timestamps it cannot be conclusively matched to those rows or exclude a persistence rollback/record-cleanup explanation.

A separate aggregate shows one test-mode subscription projection, status `active`, `latest_invoice_status='paid'`, no payment-failure marker, and latest projected event/sync around `2026-12-20 04:48 UTC`. That is a current database snapshot, not proof it agrees with the Stripe objects or that the failed Dec 17–18 events were applied. Billing state may have been stale after those failures and may have been updated later through another path; exact staleness is **not verified**. The current database evidence does not establish an all-clear.

### C1 release impact

C1's certified migration only replaces `app.assign_invoice_number` and restates its execute grants. It does not change `billing-webhook`, the public wrapper contract, subscription/invoice projections or the webhook ledger. It contains no Edge Function change. However, the approved C1 isolation disables the Data API, which would make the webhook's public PostgREST RPCs unavailable during the isolation interval and could produce further 500 deliveries or retries. With a 100% endpoint error rate and incomplete current retry-state evidence, C1 remains **HELD BEFORE ISOLATION**. Do not disable the Data API, apply the migration, push or deploy until current delivery/retry status and competing-writer conditions are confirmed. Any billing-webhook remediation or billing-state reconciliation must be separate from the certified C1 candidate.

### Classification

- Finding: **STAGING BILLING WEBHOOK DELIVERY FAILURE / POSSIBLE BILLING PROJECTION STALENESS**.
- Severity: **High**; staging billing state and the release isolation boundary are affected.
- Confirmed: owner-reported 100% error rate and named failed deliveries; active deployed v4; deployed-source match to the C1 release checkout; response-code path in source; no ledger records since Dec 8 in the read-only aggregate.
- Not established: exact failing RPC/exception, exact event-to-ledger correlation, whether current projection is stale relative to Stripe, whether the selected failure is terminal versus other deliveries still retrying, and external competing-writer state.
- No event was resent; no billing record, webhook, function, Stripe setting, migration or deployment was mutated.

## 2026-12-21 — supplementary webhook event and proportionate C1 control

The owner confirms Stripe test keys and no active payment processing/payment testing. No further historical event screenshots or JSON payloads are requested. A supplied sandbox subscription-update event was checked read-only: exact event absent from staging webhook ledger; supplied organization and subscription IDs absent from staging; associated legacy lookup key absent. Customer ID was not supplied, so direct customer mapping is not verified. Full event identifiers and owner evidence are in the restricted evidence directory, with checksum recorded in its manifest. `pending_webhooks=1` is not treated as scheduled-retry proof.

**Release decisions still outstanding:** current Stripe delivery/retry disposition and competing staging writers/schedulers must be established. If retry visibility remains uncertain, the owner may explicitly authorize a short-lived disablement of only the staging `PevvyStaging` endpoint during C1 isolation, accepting that this is a Stripe configuration change and may leave a reconciliation gap. It is not performed or implicitly authorized; keep C1 held if not explicitly approved. After restoration, re-enable and conduct read-only billing projection reconciliation before deciding on any replay (replay remains unauthorized). This proposal does not change the separate high-severity webhook remediation package.

Current owner-attested no-payment activity is accepted. Current external/direct writers and Hostinger control-plane settings remain unverified. Repository workflow/public-site checks are not substitutes. C1 has not entered isolation; the certified candidate and migration are unchanged.

### Repository scheduler evidence refinement

A daily account-closure workflow is scheduled on repository `main`; a recent run completed and its secret name is configured. Its Functions URL was compared privately and does not match the approved staging project's URL; no endpoint was invoked and the value is not reproduced. This narrows the repository scheduler concern but does not verify runtime effects or exclude independent external staging schedulers/writers. Hostinger branch/auto-deploy/recovery settings still require current confirmation.

## 2026-12-21 — C1 fresh preflight and isolation action

Fresh project-scoped preflight passed for the exact certified C1 candidate and authorized migration: clean release worktree at `2c4def5666582f2edd61794f0aa58e9091ddb796`; remote staging baseline exact; 215 applied through `20261230100000`; exactly `20261231100000` pending; migration checksum unchanged; latest completed backup `2026-12-20T07:29:15.370Z`; zero active/idle-in-transaction sessions at the point-in-time sample. Data API is ON/public-only, signup is disabled, and anonymous sign-in is owner-attested OFF. Current preflight details and limitations are in the C1 release report.

Owner-approved current conditions: test Stripe keys, no active payment processing/testing, no external scripts or cron jobs to owner's knowledge, Hostinger staging branch/auto-deploy/history/recovery controls confirmed, and owner-designated separate-project database recovery with the previously recorded cost and limitations. These are owner attestations where not independently observable.

The owner authorized temporary disablement of only `PevvyStaging`, accepting a potential sandbox event gap. The endpoint has not yet been reported disabled. **Historical status superseded by the execution addendum below.**

## 2026-12-21 — C1 release execution superseding status

The owner subsequently cleared the release and reports PevvyStaging disabled and Data API OFF/saved. Data API OFF was independently observed through safe read-only checks. The authorized migration is applied; staging has 216 applied through `20261231100000`; exact certified source `2c4def5666582f2edd61794f0aa58e9091ddb796` is the remote `staging` SHA. The fresh drain exceeded 400 seconds. GitHub Verify run `50732629590` passed. Scoped hosted page/asset and indexing checks passed. Hostinger's source-specific dashboard deployment record is still awaiting owner confirmation. Data API restoration is also awaiting owner dashboard action; no normal-access status is claimed until independent readback. PevvyStaging disablement and timestamp are owner-attested (timestamp unavailable). C1 owner UAT remains pending. Billing-webhook delivery failures stay a separate high-severity issue; no Stripe events were replayed.

## 2026-12-21 — C1 post-deployment restoration checks

Owner Hostinger dashboard evidence says repository `atlas-car-rental-saas`, branch `staging`, status Completed and Current, prefix `2c4def56`, displayed time `2026-12-21 00:05:49` (timezone not supplied). The full authenticated remote SHA independently matches the certified candidate. Owner reports Data API ON. Public-client read-only probes confirm public REST is reachable but anonymous table access is denied (`42501`); `app` and `graphql_public` are rejected as unexposed (`PGRST106`). Auth settings independently show signup disabled and `external.anonymous_users=false`. Migration parity is 216/216 with no pending, remote-only or divergent entries. Page, robots and Storage read checks passed. Next owner action is to re-enable only `PevvyStaging` and provide the actual saved timestamp; after that, read-only billing reconciliation remains required. No events were replayed or billing state changed.

## 2026-12-21 — post-webhook-restoration reconciliation

Owner reports `PevvyStaging` is active at the approved staging URL; the exact restoration timestamp remains unavailable because the supplied value was a placeholder, and Stripe-side status is not independently readable here. Read-only database snapshot: 9 ledger rows, zero open/failed, max attempts 2. Latest receipt is an `invoice.paid` event classified `ignored_unknown_customer`; no basis to associate it with the isolation interval or classify it as a billing update. One active test subscription projection reports invoice paid and no payment-failure timestamp; latest event/sync remain Dec 20 04:48Z. A malformed aggregate expression was corrected; it had reported a Boolean false as a non-null marker, while the corrected query confirms zero payment-failure markers. Historical HTTP 500 delivery cause, retry state and Stripe/projection consistency remain unresolved. No replay or billing mutation. C1 owner UAT is pending. C2 integration/certification is the next bounded package; deployment and activation remain unauthorized.

## 2026-12-21 — C2 integration authority and remaining release boundary

The owner authorized C2 account-closure environment-isolation integration and certification only. Candidate `00a03c81ac2565f8363d1beee1282e151c090bde` passed exact-candidate GitHub Verify 50827545982 (304/304 files, 6,230/6,230 tests, 216-migration native PostgreSQL replay, 8/69 concurrency tests, guarded build). This does not authorize C2 staging deployment, notice-function deployment, closure activation, schedules, or purge. Before any C2 release, obtain separate deployment/activation authorization and complete that release window's isolation/recovery checks. C1 authenticated UAT is still open. The billing-webhook remediation remains separate and needs its own bounded implementation/deployment authorization; no historical replay is authorized. No new commercial policy decision was introduced by C2.

## 2026-12-21 — C1 owner financial UAT evidence (no new policy decision)

The owner completed the focused authenticated financial UAT on `RNT-2026-00043`. Read-only backend values confirm the standalone $120 concession, $408 replacement closure credit with no second obligation reduction, $576 replacement invoice, $456 adjusted obligation, separately preserved $500 rental receipt / $44 rental refund, and separate $300 deposit collection/refund with zero held. No new commercial policy is inferred from the observed collection of a voluntary deposit when the agreed amount was zero.

A role-at-action historical evidence conflict remains and is not a new policy request: an exact lead query and one reviewer found no active actor membership/auth row; one reviewer reported an active owner row. Keep authorization status unverified until reconciled. C1 formal acceptance stays pending. See the dated C1 verification report for source, evidence and PDF qualifications.

## 2026-12-21 C1 final acceptance and deposit finding reconciliation

C1 owner financial UAT for RNT-2026-00043 is PASS for the demonstrated scenario. No repetition is requested absent a defect affecting the evidence. Formal C1 acceptance remains pending.

The actor discrepancy was caused by a UUID transcription error in the earlier read-only membership query. The corrected exact persisted actor join found an Auth user and active owner membership in the rental organization, with membership timestamps earlier than authorization. This strongly supports authorization at the time; no evidence shows unauthorized action. It is not a complete historical event-sourced audit. Exact identifiers and query results remain in restricted evidence.

Deposit findings are now classified as follows:

- F1: direct staff write to derived deposit_held_minor is a confirmed high-severity integrity vulnerability.
- F3/INS: direct staff INSERT of an already-active rental with handover facts is a confirmed lifecycle bypass; medium technical severity, although the earlier register rated it high.
- F2: public lead conversion defaults the deposit to zero and there is no post-commit supported amendment. This is a confirmed functional behavior with commercial-policy implications, not authorization to mandate or automatically collect deposits.

The minimum proposed technical package is a forward-only F1/F3 guard correction with native PostgreSQL authorization, rollback and concurrency tests. This is not implemented or approved by this reconciliation. F2 remains separate until commercial policy is explicitly settled. The successful voluntary collection with agreed deposit zero on RNT-2026-00043 does not decide future deposit policy.

The mixed-basis invoice replacement warning is a confirmed moderate UI presentation defect; backend $48 difference is correct. Proposed Core Rental UX planning now includes a responsive three-column Optional Products catalogue with search/category filtering, compact cards, expandable price/tax details, aligned quantity/price/action, per-product Add, collapsible catalogue, and preserved custom-charge action. No pricing, tax, lifecycle or eligibility policy changes are proposed.

## 2026-12-21 — Wave 1 conditional release and Wave 2 decisions

The owner's conditional authorization for the original Wave 1 candidate is held before staging isolation because the native security check found a GUC-spoofable exception in the derived amount guard. This does not change settled commercial deposit policy and does not authorize F2. A forward-only local correction candidate is being tested; no hosted mutation occurred. Exact-candidate remote CI for the original source was absent.

At the time of this initial decision-register entry, Wave 2 Expenses was at `c5b7593e33b3e0a49bee86c38a9d464d63c4e9a2` and its full run and responsive evidence were pending. The final local certification is recorded in the later addendum below; no Wave 2 staging deployment is authorized.

The Wave 2 owner-decision package is `PEVVY_WAVE_2_OWNER_DECISIONS_20261221.md`. It consolidates unresolved DR-A states/effects, roles/reinstatement, driver/reassignment, public lead conversion/identity resolution, phone context and data governance; and the separate F2 deposit scope/freeze/collection/satisfaction choices. Existing settled principles remain controlling; recommendations are not approvals.

The billing webhook is a separate high-severity package. Current deployed handler source file matches the inspected local source SHA; multiple source paths can yield bare 500 responses, but no event-specific historical cause was established. No replay or function change occurred.

## 2026-12-21 — Wave 2 commercial policy approval

The owner approved without changes the four consolidated commercial policy packages: W2-D Automatic Deposits; W2-E Customer Eligibility and DNR; W2-I/W2-P International Telephone, Identity and Public Booking/Conversion; and W2-G Eligibility Data Governance. This supersedes their prior “pending decision” status in the Wave 2 decision package. The binding decision is in `Roadmap/Prompts/PEVVY_WAVE_2_COMMERCIAL_POLICY_APPROVAL_AND_IMPLEMENTATION_20261221.md`.

Approval authorizes local implementation/integration/certification only. It does not authorize staging/production deployment, hosted migrations, Stripe replay, Edge deployment, C2 activation or account closure. Agency-closure retention/deletion remains deferred. Marketing/Broker remain on hold and production unauthorized. Track implementation, certification, deployment and owner acceptance as separate statuses.

## 2026-12-21 — Wave 1 and Wave 2 implementation disposition

The original conditional Wave 1 release source `0583840d3fa539ea22942ee8b1b92e547571e876` is held and must not be promoted because native PostgreSQL reproduced a service-role direct-write bypass of GUC-protected derived values. Narrow correction source `476f6e1ab2cd1bfd436d03b000722ce2993398fa` is locally certified: canonical 304 files/6,237 tests; inventory guard; native 9/75 over 218 migrations; TypeScript, focused lint, formatting, whitespace, independent review; guarded artifact 222 files, SHA-256 `fa6ce65523151944fe4eddcab251acaa280878a3f233ce3207795f7aaab18f16`. The correction is an additional forward migration with SHA-256 `EA094D95735E0A6B06ABBE77C03BF5DDE51794E1AE36B7DB876E92552EFF9833`. No staging changes occurred. Exact-candidate remote CI and fresh release authorization remain required; the original one-migration authorization is superseded.

Wave 2 Expenses `62bfa429c346a92e3ea614e60357a7e7995dabb8` is locally certified (304 files/6,238 tests, inventory, types/lint/format and guarded build), but it descends from the held original Wave 1 guard and requires integration with the correction and recertification before release consideration. Responsive Expenses screenshots remain outstanding. The Optional Products and four-stage lifecycle responsive synthetic screenshots are present. Billing webhook failures remain a separate high-severity issue with no runtime fix or event replay.

## 2026-12-21 — Wave 1 derived-guard release hold

The conditional staging clearance for `0583840` is held. Differential PostgreSQL 17 evidence confirms caller-set GUCs on a service-role direct write bypass the original `amount_paid_minor` and `customer_obligation_credit_minor` guard. The `authenticated` role is denied direct table UPDATE under current grants. Local narrow correction candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` has a new migration `20270102100000_wave1_nested_derived_guard.sql` (SHA `EA094D95735E0A6B06ABBE77C03BF5DDE51794E1AE36B7DB876E92552EFF9833`) and native regression. Full native PostgreSQL is 9/9 files, 75/75 tests, full 218-migration replay. At the time of this register entry the canonical run was in progress; the final passing result is recorded in the addendum below. No push, remote CI, isolation or staging mutation occurred. A fresh exact-source/migration release authorization is required before promotion. The correction is technical and does not adopt F2 commercial deposit policy.

## 2026-12-22 UTC — Wave 1 remote certification and Wave 2 policy approval

Exact corrected Wave 1 source `476f6e1ab2cd1bfd436d03b000722ce2993398fa` was published only to its dedicated branch and passed exact-SHA GitHub Verify run `50955877998`: 304/304 test files, 6,237 tests, native PostgreSQL 9/9 files/75 tests, static analysis and guarded artifact for the staging project. The staging branch remains unchanged at `2c4def5666582f2edd61794f0aa58e9091ddb796`. Live DB migration parity and current operational release gates remain outstanding; no staging change occurred.

Owner approved W2-D, W2-E, W2-I/W2-P and W2-G policy packages without changes, authorizing local implementation and technical certification only. See the approved directive and Wave 2 commercial report. Closure retention/deletion stays deferred. No deployment or hosted mutation is approved.

## 2026-12-22 — Wave 2 implementation status correction

The four commercial packages remain APPROVED; this status is separate from implementation, certification, deployment, and owner acceptance. Current exact evidence is in `PEVVY_WAVE_2_COMMERCIAL_IMPLEMENTATION_AND_CERTIFICATION_REPORT_20261221.md`. W2-D is committed but lacks native PostgreSQL and guarded-build evidence. W2-E/W2-G is committed at `9aa99b97c02fa20de6bd7a2d67e2fb1a8114a340`; focused 32/32 tests and TypeScript pass, and independent source review found no material issue in the reviewed insert, checkout or approval paths. Its new organization-scoped audit and approval tables remain deliberately unclassified in closure purge/retention inventories; account-closure validation therefore fails closed until the separately deferred retention/deletion policy is resolved. W2-I remains in implementation; W2-P remains lead-owned and not yet implemented. Expenses is a separate candidate. No candidate is staging deployed or owner accepted.

## 2026-12-22 — Expenses exact-candidate certification checkpoint

Expenses candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7` completed 306/306 test files and 6,247/6,247 tests with no test failures. The inventory guard correctly reports the still lead-owned baseline at 304/6,238 (+2 files/+9 tests); do not claim the guard passed until the combined-candidate baseline is reconciled. TypeScript, scoped ESLint, formatting and whitespace pass. Seven synthetic desktop/tablet/mobile/200%-zoom and single/populated screenshot states are retained in `E:\pevvy-wave2-expenses-corrected\e2e-artifacts\expenses-breakdown\`. Guarded build and final independent review remain pending. No staging deployment or owner acceptance.

## 2026-12-22 — Wave 2 commercial implementation checkpoint

The four Wave 2 commercial policy packages remain approved without changes. Integrated local candidate: `c47e81e4d20e19110690926fe414c5ef25eee398` on `codex/wave2-commercial-integrated`, descended from corrected Wave 1 `476f6e1ab2cd1bfd436d03b000722ce2993398fa`. All ten Wave 2 migrations are listed with SHA-256 values in the current commercial implementation report; total inventory is 228.

Implementation of deposits, eligibility/DNR, international phone/identity, public lead conversion and eligibility governance is integrated locally. Full canonical certification is BLOCKED: 309 files/6,277 tests executed, 6,246 passed and 31 failed across four account-closure tests because `customer_eligibility_commitment_approvals`, `customer_eligibility_events` and `customer_identity_decisions` have no approved agency-closure retention/deletion treatment. Existing closure preflight fails closed. No retention, purge or anonymization policy is inferred. Native PostgreSQL is unavailable locally (all 11 concurrency files/86 tests skipped); the guarded build passed with 225 files and SHA-256 `d3de72ea295ed6920fc9b13e941ecd1a435ddf7ba12ff33fde16c6e7d743f95c`. No Wave 2 deployment or owner acceptance occurred. See the report for detailed migration hashes and limitations.

## 2026-12-22 — E5 final agency purge decision

The owner approved permanent deletion of exactly `customer_eligibility_commitment_approvals`, `customer_eligibility_events` and `customer_identity_decisions`, only during authorized final agency purge and subject to applicable legal retention obligations and holds. This supersedes the prior deferred status for these three tables only. Records remain during ordinary operation, suspension, subscription cancellation, customer archiving, closure initiation and recovery. This does not authorize purge execution, closure activation, retention-period changes, cross-agency retention or C2 deployment. The implementation records the tables in dependency-safe purge order and fails closed when E5 rows exist because the current architecture has no applicable hold/retention resolver.

## 2026-12-22 — integrated Wave 2 candidate and current certification

The approved W2-D/E/I/P/G packages, E5 implementation and Expenses changes are integrated at `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` on `integration/wave2-final-certification`. The candidate was published only to its dedicated non-deployment branch. Exact-SHA Verify run `51091730008` is the current final candidate gate; results and remaining limitations are in `PEVVY_WAVE_2_FINAL_INTEGRATION_AND_CERTIFICATION_REPORT_20261222.md`.

No Wave 2 deployment or owner acceptance is claimed. E5 closure/purge remains fail-closed when applicable legal holds/retention cannot be resolved. Wave 1 remains separate and held for a fresh release preflight and explicit authorization. The separate billing-webhook candidate and historical HTTP 500 finding remain unresolved; no replay or hosted billing mutation occurred.

## 2026-12-22 — final exact-SHA certification result (supersedes pending-run wording)

Exact candidate `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` passed GitHub Verify run `51091730008`: 311/311 canonical files and 6,291/6,291 tests, inventory reconciliation PASS, full 229-migration disposable native PostgreSQL replay PASS, 11/11 native concurrency files and 86/86 tests PASS, static analysis and formatting/whitespace PASS, guarded staging build PASS (226 files; content SHA-256 `efd7eef33cbee2a64ba8304497dafadb477143dcf25feb9943dcad44626f9ea4`). CI manifest identifies project `yeklucfthspvejlkffln`. Wave 2 remains undeployed and owner UAT pending. Authenticated integrated browser verification is NOT VERIFIED because local Docker Desktop is unavailable; the synthetic screenshot set covers Expenses only. The full commercial authenticated UI scenarios remain in the consolidated owner UAT guide for a separately authorized staging release.

## 2026-12-22 — Wave 1 controlled-release authorization and conditional hold

The owner explicitly authorized candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa`, only the two certified Wave 1 migrations, temporary Data API isolation, non-force staging promotion and restoration checks, conditional on all final safety gates. Stripe sandbox isolation/restoration is allowed only if required; event replay is not. The approved target is project `yeklucfthspvejlkffln`; expected starting source is `2c4def5666582f2edd61794f0aa58e9091ddb796`; expected migration transition is 216 to 218. This records the release approval; it does not waive safety gates.

Preflight confirmed the full staging SHA, candidate ancestry/tree and exact-SHA Verify run `50955877998`, plus live 216/216 migration parity and exact two migration Git-blob hashes. Owner Dashboard evidence records the December 22 07:29:11 UTC completed backup, recovery operator, active PevvyStaging endpoint with no owner-observed pending retries, Hostinger branch/auto-deploy/rollback state and no known external writers. Read-only database evidence shows no active transaction in the 18:44:14 UTC sample, no visible cron extension/schema/job relation, and seven active Edge Functions. Invocation logs remain unavailable; the snapshot is not continuous containment.

**Current binding hold:** the exact candidate lockfile pins production `react-router@7.18.2`. The app uses `BrowserRouter` and declarative `Routes`; the high-severity route-matching ReDoS advisory covers browser/declarative mode. This vulnerability predates Wave 1 but remains a material release blocker. The owner-supplied Hostinger notice says 37 vulnerabilities, while the repository lockfile audit reports 14 and no itemized Hostinger details are available. Data API and Stripe were not isolated; no drain, migration, promotion or restoration occurred. No dependency upgrade or candidate mutation was performed.

Next required evidence/decision: provide the Hostinger itemized 37-finding export/screenshot and explicitly authorize or decline a separate dependency-hardening candidate and exact recertification. The original Wave 1 release authorization remains recorded but cannot be executed until the material security blocker and current writer-containment gate are resolved. See `PEVVY_WAVE_1_STAGING_RELEASE_EXECUTION_REPORT_20261222.md`.

## 2026-12-22 — dependency remediation decision and release boundary

The owner-authorized dependency remediation workstream is complete for local technical certification. Final non-deployment candidates are Wave 1 `b111b7b1a5230f7c7219eebb3d966f2d11191858` (Verify `51185958106`) and Wave 2 `b1065fcdd82c9ba0884eb5e725c869e4b19a4b57` (Verify `51186159954`). Both npm full and production-only audits return zero findings. The original certified candidates remain preserved and unchanged. This approval did not authorize staging or production operations and does not transfer the previous Wave 1 source-specific release authorization to the new SHA.

The remaining release evidence gate is the unitemized Hostinger 37-vulnerability notice; Hostinger's exact Node minor also needs confirmation (`hashery@3.0.6` in the dev/build chain requires Node >=22.18). Current recovery, writer, scheduler, Stripe and deployment evidence must be refreshed in a release window. No Dashboard mutation, staging isolation, hosted migration, promotion, Edge Function deployment, Stripe replay or production access occurred in this remediation.

## 2026-12-22 — Owner deployment and acceptance priority

Clear the [outstanding releases and acceptance queue](PEVVY_OUTSTANDING_FEATURE_DEPLOYMENT_AND_ACCEPTANCE_PLAN.md) before new major work. PEVVY Payments research, architecture and implementation are on hold until further authorization. Stripe Connect remains selected. Existing billing integrity remains a separate open incident.

Staging remains C1 at 216 versions. Preserve bounded C1 and demonstrated financial PASS, with broader acceptance pending. Fleet is already in the lineage. Wave 1 b111b7b1a5230f7c7219eebb3d966f2d11191858 is certified and blocked before isolation on Hostinger and operational gates plus fresh exact-source authority. Wave 2 b1065fcdd82c9ba0884eb5e725c869e4b19a4b57 is certified, with local maintenance gate checks passed. It requires Wave 1 acceptance and separate release authority. Neither wave is deployed or accepted. C2 remains certified separately and inactive. No hosted changes authorized.

## 22 December 2026 | Itemized security decision superseding earlier release instructions

**Both waves blocked before isolation.** The [37-row review](PEVVY_HOSTINGER_37_FINDINGS_RECONCILIATION_20261222.md) supersedes requests for the itemized list and any inference of security clearance from npm. The owner supplied every item. Both certified locks retain jsdom → undici 7.30.1 with 19 affected rows including eight high. Seventeen rows are fixed and one Go advisory is inapplicable to the npm JavaScript path. The prior release targets remain preserved for evidence. No successor is approved yet.

Request owner approval for the compatible Undici lock correction on separate successors and full recertification before requesting release authority. Confirm Hostinger build and bundled runtime versions, patch status, scan paths and revision. Refresh recovery, external schedules, writer containment and Stripe state during the actual window. No general release clearance, automatic patch or isolation now. Wave 1 acceptance must precede separate Wave 2 authorization. Payments and new product work stay deferred.

## 22 December 2026 | Current successor decision

Supersedes earlier requests for remediation approval and old application release targets. Owner approved the bounded fix and certification only. [Final certification and release packet](PEVVY_FINAL_SECURITY_REMEDIATION_AND_RELEASE_READINESS_REPORT_20261222.md) records both published successors. Wave 1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 passed Verify 51225313310. Wave 2 6bc89ad54ee7317aa237e51e628a4142f1f90adb passed Verify 51225313423. No inventory or migration changes. Undici 7.30.4 clears the 19 remaining npm rows. Neither successor is deployed or owner accepted. Wave 1 remains blocked before isolation on provider and operational evidence. Fresh exact-source authorization required. Wave 2 requires Wave 1 acceptance and separate clearance. Payments and new scope remain deferred.

## 22 December 2026 EST | Controlled staging decision and pre-isolation checkpoint

The owner explicitly authorized Wave 1 only, codex/undici-wave1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, project yeklucfthspvejlkffln. Authority covers the certified pair from 216 to 218, temporary staging Data API and if needed PevvyStaging sandbox isolation, non-force promotion and restoration. Supersedes earlier requests for fresh Wave 1 approval. **Authorized, held before isolation on current operational checks. Neither wave has been deployed or accepted.**

Temporary owner risk acceptance applies only to this staging programme. Hostinger Node and embedded Undici version and backport verification, provider rescan, scanner revision, paths, workload and residual infrastructure uncertainty remain OPEN and deferred. Do not wait for support or reintroduce this gate solely for Wave 2. No exception for new material application vulnerabilities or production. All recovery and operational controls remain mandatory. No Payments, C2, purge, billing deployment, replay, Marketing or Broker activity.

### Wave 1 resumption | 23 December 2026 UTC, 22 December local

Owner reconfirmed staging-only authority for 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, with prior provider risk exception unchanged. Live staging still 2c4def5666582f2edd61794f0aa58e9091ddb796 at 216 migrations. Linked CLI dry run from exact Git bytes selected only 20270101100000 and 20270102100000, no roles or seeds. No isolation, drain, application, promotion or restoration yet. Await current recovery-point suitability, continuous writer and scheduler freeze, Stripe and Hostinger deployment controls. No additional release approval required. Wave 1 UAT pending. Wave 2 remains held.

### Wave 1 | Current window cleared for owner-operated isolation, 23 December 2026 UTC

The owner confirmed backup suitability and separate-project availability, an exclusive window with no known competing activity, sandbox PevvyStaging with no pending retries or active testing, and Hostinger staging branch, automatic deployment and recovery controls. These are owner attestations. The staging-only infrastructure deferral remains in force. Authorized target 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310. Certified, not yet deployed or accepted.

At 02:46:16 UTC the linked project remained at 216 versions through 20261231100000. No other active transaction, prepared transaction, privileged client, enabled subscription or installed cron/net extension observed. Remote staging still 2c4def5666582f2edd61794f0aa58e9091ddb796. No GitHub run in progress. The two staged SQL payload hashes still match. Require continuous exclusive window, temporary PevvyStaging pause to prevent new automated deliveries during the API outage, then staging Data API OFF. Preserve public-only exposure and disabled signup and anonymous sign-in. Await saved-state evidence before beginning the independently timed drain. No isolation timestamp, migration, promotion or restoration recorded yet.

### Wave 1 migration and promotion | 23 December 2026 UTC

Owner confirmed sandbox PevvyStaging disabled, Data API saved OFF and exclusive window maintained. Exact operator toggle times unavailable. Independently observed REST 503/PGRST002 at 02:49:25 UTC and again 02:55:22 with Auth restrictions preserved. Eleven quiet linked database samples spanned 02:49:49.091979–02:56:39.244661 UTC (410.152682 seconds). Applied only 20270101100000 and 20270102100000 from the certified Git bytes. Verified 218/218 at 02:57:16. Non-force staging push started 02:57:55 from 2c4def5666582f2edd61794f0aa58e9091ddb796 to 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2. Full remote SHA confirmed. At promotion time the previous assets still served. Keep controls in place until hosting verification. UAT and formal acceptance pending. No Wave 2 authority.

**Restoration checkpoint, 02:59 UTC.** Wave 1 served assets verified. New index-B5ab4tKN.js and index-BuaUd2P9.css, RentalDetailPage-sN5X8RLL.js containing lifecycle, catalogue and gross comparison markers, and env-B5obPimh.js with the approved project. Checked 19 asset responses and MIME types. Ordinary root, /rentals and /book/uat-preflight shell requests served the same entry with noindex. Entry, rental and environment asset hashes matched fresh requests. HTML retains nofollow/noarchive and robots rules were preserved. Scoped checks only. No whole-build equivalence claim. GitHub did not supply the Hostinger deployment record. Owner to confirm staging revision 6e202a1b Completed/Current and restore public-only Data API first. Keep Stripe paused until live API verification. Operational reopening, authenticated UAT and acceptance pending.

## Wave 1 | 2026-12-23 03:02 UTC | Data API restored

Owner confirmed Hostinger 6e202a1b Completed and Current. Independent checks passed for staging 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, 218/218 migrations, public-only REST, anonymous rental denial, signup and anonymous sign-in disabled, and 19 scoped hosted assets. PevvyStaging is owner-confirmed disabled and ready for sandbox reactivation only. Record Active status and restoration time, then reconcile the ledger read-only. No replay. Historical billing failures remain open. Authenticated UAT and formal acceptance pending. Wave 2 remains on hold.

## Wave 1 deployment execution CLOSED | 2026-12-23 03:10 UTC | Owner UAT pending

Implemented, certified, deployed and operationally restored on staging at 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 (Verify 51225313310, 218/218). Owner confirmed PevvyStaging Active at the approved sandbox destination. No replay. Exact Stripe toggle times and current provider retry queue unavailable. Historical billing failures and the staging-only provider security deferral remain open. No authenticated acceptance inferred. Use the nine-case guide at the top of [the owner checklist](PEVVY_WAVE_1_WAVE_2_CONSOLIDATED_OWNER_ACTION_CHECKLIST_20261222.md). Preserve the demonstrated C1 financial PASS. Stop for owner acceptance. Wave 2 and all excluded operations remain unauthorized.

---

## 2026-12-24 — Wave 1 staging release authorized and executed

|                                      |                                                                                                                                                                                                                                                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Decision                             | Authorize controlled staging release of `8fcc1aca481f5c697229f3020550224a174f1434`                                                                                                                                                                                                             |
| Owner confirmations supplied         | Recovery operator = project owner; backup 2026-12-23 07:29:09 UTC; exposed schemas `public` only; Storage containment classification accepted; Edge runtime evidence limitation acknowledged; Stripe endpoint active with no pending retries; Hostinger Node 22.x; embedded undici unconfirmed |
| Dashboard actions performed by owner | Data API disabled before mutation; re-enabled after verification with `public` as sole exposed schema                                                                                                                                                                                          |
| Outcome                              | **Deployed to staging and operationally restored.** 220/220 ledger; frontend verified by content; all restoration gates passed                                                                                                                                                                 |
| **Owner acceptance**                 | **NOT GIVEN** — targeted UAT outstanding                                                                                                                                                                                                                                                       |
| Scope held                           | Production never contacted. Wave 2, maintenance gate, C2, purge, billing webhook remediation and Stripe replay all unauthorized and untouched                                                                                                                                                  |

Two owner-attested items remain unverified from this side and are recorded as attestations, not
evidence: the Stripe endpoint state (no Stripe credential exists here) and the Hostinger Node
version. The embedded undici version remains **unavailable**.

---

## 2026-12-24 (evening) — Wave 1 UAT outcome and Wave 2 decisions pending

**Wave 1:** all seven targeted checks **PASS**; transaction-level financial reconciliation complete.
**Formal owner acceptance is NOT recorded** — it remains the owner's to give.

**Decisions now awaiting the owner:**

| #   | Decision                                                                                                                                                                                                                                                                                                                                                          | Consequence                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| D-1 | **Formal Wave 1 acceptance**                                                                                                                                                                                                                                                                                                                                      | Gates everything in Wave 2                                         |
| D-2 | **Mandatory phone on the import API path.** `customer_import_create` is `security definer`, granted to `authenticated`, and inserts a null identity pair; the policy that appears to forbid it is inert because `public.customers` has no `force row level security`. Role and billing checks still apply, so this is a **product-rule gap, not a security hole** | Enforcing it **creates a new candidate requiring recertification** |
| D-3 | Regenerate `src/types/database.ts` for Wave 2                                                                                                                                                                                                                                                                                                                     | Also a new candidate                                               |
| D-4 | Accept findings E–L as post-release backlog                                                                                                                                                                                                                                                                                                                       | —                                                                  |
| D-5 | Maintenance window — public booking is unavailable from gate deployment until the Wave 2 function is deployed                                                                                                                                                                                                                                                     | —                                                                  |
| D-6 | Separate explicit **Wave 2 release authorization**                                                                                                                                                                                                                                                                                                                | Wave 1's does not transfer                                         |

**Backlog accepted as out of scope:** BL-1 PDF pagination; BL-2 immutable signed document artifacts.
