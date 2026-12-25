# Feature tracker

## 2026-12-25 - all three tracks landed; certification NOT started

| Item | Status |
| --- | --- |
| **Branch** | `integration/agency-settings-protection`, **six commits**, tree clean |
| Track A - settings architecture | **COMPLETE** - `1ebabeb`, `c8be8e0` |
| Track C - checkout and lifecycle | **COMPLETE** - `65cc276`, `41f08c3` |
| Track B - protection schema and enforcement | **COMPLETE** - `b551466`, `74e2e7e` |
| Migration | **`20270117100000`** alone. Reserved ids untouched. Every function change used patch-and-assert; no earlier body re-issued |
| `format:check` | **PASS** (lead's own run, exit 0) |
| `typecheck` | **PASS** (lead's own run, exit 0) |
| `lint` | running |
| **Full suite** | **NOT YET RUN BY THE LEAD.** A track measured 329 files / 6627 tests / 0 failures; that is not the certification run |
| `scripts/test-baseline.json` | **UNTOUCHED** - no track was permitted to edit it. Deltas to apply: files 323 -> 329, tests 6512 -> 6627, pending the lead's own measurement |
| Guarded staging build | Fails locally on missing env - **environmental**; the certified Wave 2 candidate fails the same guard. CI holds the variables |
| Independent review | **NOT STARTED** - must review the **integrated** candidate, not individual tracks |
| Remote CI certification | **NOT RUN** |
| Browser verification, screenshots | **NOT DONE** |
| Deployment | **NOT AUTHORIZED, NOT PERFORMED** |
| **Wave 2** | **UNTOUCHED** - `a8335de`, `533bd66`, `36d523d` clean; `origin/staging` `8fcc1aca`; ledger 220 |

## 2026-12-25 - Track A complete; a certification lesson worth keeping

### Track A - Settings architecture - COMPLETE (development only, not deployed)

Two commits on `integration/agency-settings-protection`: **`1ebabeb`** (the reorganization) and
**`c8be8e0`** (the rejected-deposit message). Twelve files, all its own, staged explicitly by path.
`scripts/test-baseline.json` untouched, as instructed - the lead reconciles the inventory at
integration from a real run.

| | |
| --- | --- |
| Navigation | Four groups: Agency / Rental operations / Preferences & security / Administration |
| Split out of Contract terms | Taxes, Optional products, Rental policies (the Wave 2 deposit default) |
| Kept in Contract terms | **All seven clause fields.** "Policies" renamed **"Contractual policy clauses"** |
| `SettingsPage.tsx` | **588 -> 251 lines**; largest new file 355. Nothing near the 800 ceiling |
| Tests in its files | **6 -> 34** |
| Deep links | All nine legacy hashes still resolve; unknown falls back to General |
| Protection & waivers | **Still unbuilt and unlisted**, per the owner's rule against nonfunctional controls. `sections.ts` carries the integration point and a test asserts the id is absent, so adding it later is deliberate |

**Two judgements worth recording, because both were the harder choice.** It caught that
`npm run verify 2>&1 | tail -60` reports `tail`'s exit code rather than npm's, and re-measured
instead of reporting the convenient zero. And asked to fix a padding expression, it found the
removal *was* the fix and left the code alone rather than editing it to look changed.

### A certification lesson - concurrent test runs starve the workers

Track A's full-suite run produced **four `Timeout waiting for worker to respond` errors**, and one
of them **dropped `src/pages/SettingsPage.test.tsx` out of the report entirely**. Re-run alone it
passed 10/10.

The cause is contention: `vite.config.ts` already caps workers to a quarter of the cores because
PGlite exhausts memory, and three agents were running suites in one worktree at once.

**The gate holds, and this was checked rather than assumed.** `scripts/check-test-files-ran.mjs`
exists for exactly this: its own header names the case *"a worker can fail to start, taking its
file out of the run, while vitest still exits 0"*, and `findMissingTestFiles` fails the run. So the
canonical inventory **cannot silently under-report**.

**The operational rule that follows:** the integrated certification run happens with **no agent
active and nothing else running**. A measured count taken while tracks are working is not a
measurement.

## 2026-12-25 - window revised to tonight; preflight refreshed; exposure presented

| Item | Status |
| --- | --- |
| **Window** | **REVISED to tonight, 2026-12-24 EST**, 90 minutes, **start on explicit GO**. D-16 Option A withdrawn |
| **Release execution** | **NOT STARTED. No hosted mutation** |
| Backup gate | **PASS** - 2658541948 COMPLETED 2026-12-24T07:29:14.262Z, verified directly. **No PITR** |
| Recovery exposure | **PRESENTED, awaiting explicit acceptance.** Zero business rows written since the backup; 2 ignored webhook audit rows; one person's auth session |
| **New finding** | **Stripe writes to staging.** `billing-webhook` v4 received 2 sandbox events tonight, both `ignored_unknown_customer`. Containment will fail their writes and Stripe will retry - capture delivery state **before** the window |
| Candidates | `a8335de`, `533bd66` **unchanged**, remote parity, CI `success` on the exact SHAs |
| Baseline | **PRESERVED** - ledger 220 (read from the ledger table itself), 7 Edge Functions, `public-booking` v3, none redeployed since 2026-12-20, `origin/staging` = `8fcc1aca` |
| Deposit compatibility | **PASS, now measured against the trigger predicate** - 12 reserved, **0** with a requirement; the one deposit-bearing rental is already `active` |
| BYPASSRLS | **PASS** - `anon`/`authenticated`/`authenticator` all false; `rolsuper` false everywhere |
| Frontend | **Wave 1 confirmed by content** - the three Wave 2 deposit strings absent from the served bundle |
| Reserved ids | **PASS** - zero migration files use `20270115100000` or `20270116100000` |
| **Capability limit** | Management API writes unavailable to me (credential-store read refused, not worked around). **Data API disable at step 4 and restore at step 13b are owner dashboard actions.** Read-only SQL works via the CLI |
| Outstanding | Owner: accept exposure, Stripe state, operator confirmation, explicit GO |

## 2026-12-25 - pre-mutation hold maintained; UAT deposit instruction corrected

| Item                      | Status                                                                                                                                                                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hold**                  | **MAINTAINED.** No hosted mutation. No automatic continuation                                                                                                                                                                                                                   |
| Staging baseline          | **PRESERVED AND RE-VERIFIED** - 220 migrations, 7 Edge Functions, `origin/staging` = `8fcc1aca`                                                                                                                                                                                 |
| Candidates                | `a8335de`, `533bd66` **unchanged**; `36d523d` unchanged and out of scope                                                                                                                                                                                                        |
| D-15 authorization        | **Stands, conditional** on the window gates                                                                                                                                                                                                                                     |
| Transport analysis        | **Owner accepted the correction.** Edge Functions reach the database via PostgREST; isolation contains them                                                                                                                                                                     |
| Restoration               | **Option 2 retained**, on frontend-compatibility grounds                                                                                                                                                                                                                        |
| **P6 / W2-01 conflict**   | **RESOLVED.** My P6 was wrong - it told testers to set $300 before W2-01 step (a), which sets 0 **on purpose**. Withdrawn                                                                                                                                                       |
| Deposit coverage          | **Three things now distinguished explicitly:** zero-default compatibility (W2-01 a/b, 0), positive-default **freezing** (W2-04 f/g, **500.00**), positive-requirement **checkout enforcement** (W2-02, **300.00**). No new amount introduced; no app change; no recertification |
| **Direct-PG containment** | **NOW DEMONSTRABLE** - directive section 7a: custody enumeration + continuous 5 s detector + `pg_stat_database` tuple-counter deltas giving **positive** write evidence rather than an idle snapshot                                                                            |
| Out of this release       | D-7, D-8, D-9, D-10, billing webhook remediation, C2, and all unrelated deployment work                                                                                                                                                                                         |
| Awaiting                  | Backup confirmation, operator confirmation, Stripe evidence, explicit go                                                                                                                                                                                                        |

## 2026-12-25 - conditional authorization received; release NOT STARTED

| Item                        | Status                                                                                                                                                          |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-15 Wave 2 authorization   | **GIVEN, CONDITIONAL** on the window gates. `a8335de` + `533bd66`                                                                                               |
| **Release execution**       | **NOT STARTED. No hosted mutation.**                                                                                                                            |
| **Blocker: gate 1**         | **No COMPLETED backup dated 2026-12-25.** Zero for that date; latest 2026-12-24T07:29:14Z, 17.1 h old. Daily backup lands about 07:29 UTC                       |
| Blocker: gate 2             | Owner presence cannot hold at 19:36 EST on 12-24 for an 09:00 EST 12-25 window                                                                                  |
| Blocker: gate 4             | Stripe sandbox endpoint and delivery/retry state - **owner dashboard action**                                                                                   |
| D-16 window                 | **2026-12-25 14:00-15:30 UTC / 09:00-10:30 EST**                                                                                                                |
| D-17 restoration            | **Option 2** - real `public-booking` at step 13a                                                                                                                |
| D-19 / D-20 remediation     | **D-7 -> D-9 -> D-8**; `20270114100000` / **`20270115100000`** / **`20270116100000`**, both new ids **verified unused across every ref**                        |
| **Edge Function transport** | **CORRECTED.** All eleven use supabase-js over **PostgREST**; none imports a PostgreSQL driver. The service-role key bypasses **RLS, not PostgREST**            |
| **Data API isolation**      | **DOES contain Edge Function database access.** My earlier claim was wrong. Uncovered: direct PostgreSQL connections (open CIDR, SSL off), Storage, Auth/GoTrue |
| UAT deposit                 | **P6 added: positive agency default $300.** At zero the deposit scenarios pass without exercising anything                                                      |
| Candidates                  | All three **verified unchanged**, remote parity                                                                                                                 |

## 2026-12-25 - decisions recorded, execution directive prepared, NOT authorized

| Item                            | Status                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Application `a8335de`           | **VERIFIED UNCHANGED**, remote parity, 233 migrations, 323/6,512                                                           |
| Gate `533bd66`                  | **VERIFIED UNCHANGED**, remote parity, 233, 324/6,514. **NEVER promote**                                                   |
| Financial remediation `36d523d` | **VERIFIED UNCHANGED**, remote parity, 234, 324/6,530. **EXCLUDED from Wave 2**                                            |
| Wave 2 boundary                 | **220 to 233, exactly 13 migrations.** `20270114100000` excluded                                                           |
| Migration checksums             | **13 compared, 13 matched, 0 diverged** against the certified manifest                                                     |
| Live ledger                     | **220, zero divergence**, pending exactly 13                                                                               |
| D-7 financial-view remediation  | **APPROVED** as a separate candidate. Certified, **undeployed**                                                            |
| D-8 booking entitlement wrapper | **APPROVED.** `public` wrapper, invoker rights, assertion block, never schema exposure. **Not implemented**                |
| D-9 demoted-manager window      | **APPROVED.** One predicate in `app.customer_import_session_claim`. **Cannot ship inside Wave 2** - needs a 14th migration |
| D-10 database CIDR              | **APPROVED** only after validating connectivity and a recovery path. **No change authorized now**                          |
| Remediation sequencing conflict | **FLAGGED.** D-8 and D-9 would collide on migration ordering; agreed timestamps needed before implementation               |
| D-11 window                     | Next suitable 90 min after a **verified** fresh backup                                                                     |
| D-12 recovery operator          | **The project owner personally** - drives the window recommendation                                                        |
| D-13 deposit compatibility      | **PASS**, 0 of 12 blocked. Caveat: `with_requirement` is 0, so the guard is untested by this data                          |
| D-14 `BYPASSRLS`                | **PASS** - `rolbypassrls` true, `rolsuper` false                                                                           |
| Data API / anon / storage       | **PASS** - `public` only; `42501` on customers; `anon` sees zero buckets                                                   |
| Edge Functions                  | 7 of 11 deployed; `customer-phone-identity` confirmed **absent**                                                           |
| Dependency audit                | **0 vulnerabilities**, all severities, prod and dev                                                                        |
| Hostinger                       | Wave 1 build live, real JavaScript served, **not** the SPA fallback                                                        |
| Restoration order               | **RESOLVED.** Data API isolation cannot contain `public-booking`; recommendation is gate-until-frontend-verified           |
| Proposed window                 | **2026-12-25 14:00-15:30 UTC = 09:00-10:30 EST**                                                                           |
| Wave 2 authorization            | **NOT GIVEN.** Statement ready for review in the execution directive                                                       |

## 2026-12-24 (night, final) - financial remediation certified; Wave 2 candidates unchanged

| Item                                             | Status                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Wave 2 candidates                                | **UNCHANGED AND UNTOUCHED** - `a8335de` / `533bd66`, both 11/11                                                                                                                                                                                                                                                                                                                      |
| **Financial remediation**                        | **CERTIFIED, NOT DEPLOYED.** `integration/financial-view-remediation`, head **`36d523d`**, **CI 11/11, run 51689290292**, 324 files / 6,530 tests, 0 failed/pending/todo, reconciled true. Also green at `335162f` (run 51688458435) before the two review fixes. The migration replay job passed on the final head, so the hardened anon assertion is exercised, not merely written |
| R-3 frozen `rental_line_item_deposits` view      | **REMEDIATED.** Recreated with an explicit 19-column list; `drop ... restrict` + `create` because `create or replace` can only append                                                                                                                                                                                                                                                |
| R-3a second half I had missed                    | **FIXED.** The books exclude **both** `'reconciliation'` and `'correction'` from discounts; `pricing.ts` named only one. A negative `correction` would still have read as a discount after the view fix                                                                                                                                                                              |
| R-12 `RentalDistanceRole` missing `'correction'` | **CLOSED** by the same change                                                                                                                                                                                                                                                                                                                                                        |
| Independent review                               | **Would certify. No CRITICAL, no HIGH.** Column list verified independently at 19; security posture across the drop confirmed identical to the original                                                                                                                                                                                                                              |
| Review findings acted on                         | **2 fixed, not registered:** the `anon` assertion now checks **effective privilege** (a `PUBLIC` grant would have slipped past a name lookup), and a `database.ts` comment that was wrong about INSERT                                                                                                                                                                               |
| New residual findings                            | R-16 discount-reversal divergence, R-17 reversal bucket labels, R-18 `rental_board_deposits` same hazard, R-19 PGlite cannot reproduce Supabase default grants                                                                                                                                                                                                                       |
| Forward-only                                     | **Verified.** 1 `A` vs the successor, 14 `A` vs staging head, zero `M`, zero `D`                                                                                                                                                                                                                                                                                                     |
| Hosted contact                                   | **NONE.** This migration has never been applied to any real project                                                                                                                                                                                                                                                                                                                  |

## 2026-12-24 (late) - staging preflight and release-instruction corrections

| Item                                 | Status                                                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Certified candidates                 | **UNCHANGED** - `a8335de` / `533bd66`, both 11/11                                                          |
| Live migration ledger                | **VERIFIED 220**, set-equal to the boundary, **0 divergent**, pending exactly 13. No longer a premise      |
| `app` schema exposure                | **VERIFIED NOT EXPOSED** - `PGRST106`, "Only the following schemas are exposed: public"                    |
| Anonymous tenant access              | **VERIFIED DENIED** - `42501 permission denied for table customers`                                        |
| Wave 1 recovery source               | **VERIFIED byte-identical** to the deployed bundle, plus all four `_shared` deps                           |
| Backups                              | **VERIFIED** 8 daily, latest 2026-12-24T07:29:14Z, **PITR off**                                            |
| `origin/staging`                     | **VERIFIED `8fcc1aca`**; fast-forward to `a8335de` possible without force                                  |
| Hostinger                            | **VERIFIED serving the Wave 1 build** (Wave 2 strings absent). Wave 2 is not live                          |
| Edge Functions deployed              | **7 of 11.** `gps-provider`, `account-closure`, `account-closure-notice`, `customer-phone-identity` absent |
| Database network restriction         | **`0.0.0.0/0` and `::/0`** - open. SSL enforcement **off**. Pre-existing                                   |
| Deposit compatibility check          | **NOT COMPLETED** - needs arbitrary SQL. Statement supplied. No reimplementation substituted               |
| Owner-role `BYPASSRLS`               | **NOT COMPLETED** - same cause. Fail-closed if wrong                                                       |
| Reopening order                      | **CORRECTED** - the gate is now removed last, after the served frontend is verified                        |
| Containment wording                  | **CORRECTED** - Data API isolation is explicitly not containment                                           |
| `eligibility_state` revoke claim     | **CORRECTED** in three places, including a checklist step that verified the wrong control                  |
| Residual findings register           | **PUBLISHED** - 15 findings, 4 evidence gaps                                                               |
| Demoted-manager import window        | **RAISED to MEDIUM** as a residual privilege issue                                                         |
| Public-booking entitlement fail-open | **Bounded remediation proposed** - `public` wrapper, never schema exposure                                 |
| Documentation branch                 | **PUBLISHED** to `origin/docs/master-roadmap`; no CI triggered; secret scan clean                          |
| Frozen financial view (R-3)          | **Separate remediation in progress** on `fix/rental-line-item-deposits-view`                               |

## 2026-12-24 (night) - Wave 1 ACCEPTED; Wave 2 successors certified and reviewed, not deployed

| Item                                                  | Status                                                                                                                                                                      |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wave 1 formal acceptance                              | **GIVEN** (decision D-1) at `8fcc1aca`                                                                                                                                      |
| **Application successor `a8335de`**                   | **Certified 11/11** (run 51676375340), **NOT deployed.** 233 migrations, **323 files / 6,512 tests**, 0 failed/pending/todo                                                 |
| **Gate successor `533bd66`**                          | **Certified 11/11** (run 51676486929), **NOT deployed.** 324 / 6,514. Carries a 503 stub - **must never be promoted**; `DO-NOT-PROMOTE-THIS-BRANCH.md` is in its tree       |
| Superseded candidates                                 | `1909b4a2`/`70c10c40` (declined, D-6); `a118c9a8`/`fce789df` (**measurement runs, failed by design**); `5d66f04`/`467542d` (green, superseded)                              |
| Baseline measurement                                  | **Measured from one completed integrated run**, not summed from agent results                                                                                               |
| Migration manifest                                    | **Published.** 220 to 233, 13 pending, SHA-256 per file, disposable-PostgreSQL upgrade from the 220 boundary **SUCCEEDED**                                                  |
| Non-idempotent migrations                             | **8 of 13** - corrected from the earlier "2 of 11"                                                                                                                          |
| Finding C - database types                            | **CLOSED.** Pinned by `wave2-type-contract.test.ts` (30 tests) against `information_schema` after replaying all 233                                                         |
| Finding D - mandatory phone on import                 | **CLOSED** (D-2 ENFORCE). Manager-opened, caller-scoped, expiring session; verified not a standing bypass                                                                   |
| Finding E - eligibility history surface               | **CLOSED**                                                                                                                                                                  |
| Finding F - protected reasons                         | **CLOSED** as a documentation defect (Track D)                                                                                                                              |
| Finding G - deposit regression tests                  | **CLOSED** (24 tests)                                                                                                                                                       |
| Findings H, K, L                                      | **CLOSED**                                                                                                                                                                  |
| Legacy customer-edit regressions                      | **CORRECTED.** Form no longer promises what the server refuses; refusals carry the server's own sentence and status                                                         |
| `rental_line_item_deposits` frozen view               | **HIGH, CONFIRMED, pre-existing.** Reversal classification never fires on screen; totals unaffected. **Registered, not folded in**                                          |
| `plan_allows_public_booking` missing `public` wrapper | **MEDIUM, CONFIRMED, pre-existing.** Entitlement gate is dead code; fails open. Registered                                                                                  |
| Import-session audit attribution                      | **MEDIUM**, registered - rows not linked to the authorization                                                                                                               |
| Eligibility purge clearance                           | **MEDIUM**, owner-deferred - such agencies cannot be purged                                                                                                                 |
| Wave 2 owner UAT guide                                | **Corrected to the certified successor.** 14 scenarios + 4 regressions, 3 rentals / 4 customers / 2 drafts; steps (j) and (k) added to W2-08, §1.4a new. **No new fixture** |
| Wave 2 release authorization                          | **NOT GIVEN** - required wording is in §9 of the authorization package                                                                                                      |

## 2026-12-24 (evening) — Wave 1 UAT PASS; Wave 2 prepared, not deployed

| Item                                                  | Status                                                                                                                          |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Wave 1 targeted UAT                                   | **All 7 checks PASS** (RNT-2026-00048, RNT-2026-00049)                                                                          |
| Financial reconciliation                              | **Complete.** $1,220.75 reproduced exactly; $250.95 preserved; no double counting; invoice replacement nets to one live invoice |
| UAT-04 calculation change                             | **Presentation-only**, proven by source diff                                                                                    |
| Wave 1 formal acceptance                              | **NOT GIVEN** — owner decision outstanding                                                                                      |
| BL-1 PDF pagination / BL-2 immutable signed artifacts | **Registered backlog**, out of scope                                                                                            |
| Wave 2 candidate `1909b4a2`                           | **Certified 11/11, NOT deployed.** 231 migrations, 314 files / 6,312 tests                                                      |
| Maintenance gate `70c10c40`                           | **Certified 11/11, NOT deployed.** Carries a 503 stub — **must never be promoted**                                              |
| Wave 2 Edge Functions                                 | `customer-phone-identity` **new, never deployed**; `public-booking` 9→11 arg contract                                           |
| Mandatory phone on import path                        | **NOT enforced** — `customers` lacks FORCE RLS, so the policy is inert for the definer RPC. Owner decision                      |
| Wave 2 refusal messages                               | **Not mapped client-side** — affects UAT interpretation                                                                         |
| Wave 2 owner UAT guide                                | **Written** — 12 Wave 2 scenarios + 4 justified regressions, batched into 3 rentals                                             |

## 2026-12-24 — Wave 1 DEPLOYED to staging; owner UAT pending

| Item                          | Status                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Wave 1 candidate `8fcc1ac`    | **DEPLOYED to staging.** 220/220 ledger, frontend verified by content, services restored                            |
| Six UAT remediations          | **Live on staging.** UAT-02/03/04/06 markers confirmed in the served bundle                                         |
| Document evidence protections | **Installed and exercised live** - marker on the new version only, `signed_at` server-set, drawn signature accepted |
| Signed-agreement delete guard | **Installed** - trigger and function present                                                                        |
| Schema exposure               | **`public` only.** `app` and `graphql_public` both refused with PGRST106                                            |
| Anonymous access              | **Denied** (42501); signup and anonymous sign-in off                                                                |
| Billing                       | 9 webhook events, **0 unprocessed**; 1 subscription. Stripe untouched, no replay                                    |
| Financial preservation        | **Reconciled against dated pre-release evidence**, not a before/after diff - limitation retained                    |
| **Owner acceptance**          | **NOT GIVEN.** Targeted UAT outstanding                                                                             |
| Wave 2 / maintenance gate     | Certified, **undeployed**, gated on Wave 1 acceptance                                                               |

## 2026-12-23 (evening) — Release preparation, Wave 2 reconciliation, AI-00, Wave 3 (NOTHING DEPLOYED)

| Item                                 | Status                                                                                                                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wave 1 release authorization package | **Prepared.** `8fcc1ac`, 220 migrations, 11/11 CI, live ledger reconciled 218+2. Awaiting a single owner authorization naming the SHA                                                                           |
| Wave 1 concurrency question          | **Closed.** Same 9 files / 76 tests in both runs; the one failure was instrumentation writing to a hard-coded path, not an assertion or teardown                                                                |
| Wave 1 dependency clearance          | **Verified.** Manifests byte-identical to deployed staging; react-router already patched at 7.18.5 on staging                                                                                                   |
| Immutable stored signed PDF artifact | **Does not exist.** Not claimed. Recorded as a separate future enhancement                                                                                                                                      |
| Wave 2 candidate                     | **Certified, not deployed.** `1909b4a`, 231 migrations, 314/6312, 11/11 CI, Wave 1 lineage preserved                                                                                                            |
| Public booking maintenance gate      | **Was absent from Wave 2, and its own CI had failed.** Now certified on the correct lineage as `integration/wave2-maintenance-gate` (315/6314). **Not deployed.** Has no switch, and zero Edge runtime evidence |
| Wave 2 coordinated deployment plan   | **Contains two statements now known false** — the gate is pushed, and its remote CI ran and failed                                                                                                              |
| AI-00 architecture and governance    | **Assessment only.** Two documents. Provider list prices verified; usage assumptions remain illustrative                                                                                                        |
| AI MVP                               | **Proposed, not approved.** Model routing identified as the dominant cost lever (~40x input spread)                                                                                                             |
| Wave 3 equipment and duplication     | **Specified.** Blocked on OD-1, the 75 canonical identifiers, which are a one-way door                                                                                                                          |
| Equipment public exposure            | **Verified risk.** The public booking projection returns equipment unfiltered; GPS tracking and Dash camera would be publicly readable on creation                                                              |
| Deployment                           | **None.** Production, C2, purge, billing webhook and Stripe replay untouched                                                                                                                                    |

## 2026-12-23 — Wave 1 owner UAT remediation integrated (local candidate, NOT deployed)

Branch `integration/wave1-uat-remediation`, built from deployed staging `6e202a1b` by merging the
amendment lineage `673eb13` (UAT-01, 03, 04) and the document lineage `ff14fce` (UAT-02, 05, 06).
Migration inventory 218 applied on staging to **219** locally, plus **220** with the delete guard
below. Nothing is deployed and nothing is owner accepted.

| Item                                             | Status                                                                                                                                                                                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UAT-01 non-taxed product crashes amendment       | Root cause **reproduced** on native PostgreSQL, not inferred. Fixed at the parser boundary; end-to-end regression passes through preview, confirm, persisted totals, agreement snapshot, invoice replacement and extension                                    |
| UAT-02 missing signature in downloaded agreement | Implemented and **visually verified** in rendered PDFs, typed and drawn. No stored _signed_ artifact exists; the signed copy is regenerated from frozen terms plus recorded evidence and says so on its face                                                  |
| UAT-03 combined tax labelled as one tax          | Implemented. A breakdown is shown only if it reconciles exactly to the recorded total; otherwise the aggregate reads "Total tax"                                                                                                                              |
| UAT-04 misleading Fleet revenue terminology      | Implemented. Naming only — "Rental settlements", "Settlements less direct costs". $250.95 is unchanged. No accrual model or revenue-recognition policy introduced                                                                                             |
| UAT-05 missing explicit agreed daily rate        | Implemented and visually verified (`4 days × $105.00 = $420.00`). A latent string-quantity defect that silently disabled it was found and fixed during integration                                                                                            |
| UAT-06 EV battery labelled Fuel                  | Implemented and visually verified ("Battery 55%"). Legacy "Fuel" snapshots preserved                                                                                                                                                                          |
| `20270102120000` document evidence migration     | **Reviewed and accepted** with three findings recorded, not accepted merely as drafted                                                                                                                                                                        |
| `20270102130000` signed-agreement delete guard   | **New.** An independent security review raised, and a database probe confirmed, that a manager could delete a rental and destroy its signed agreement through the cascade. Fixed and regression-covered; the account purge is unaffected and that was checked |
| Three test defects                               | Corrected. Each was a test that could not have failed for the reason it claimed                                                                                                                                                                               |
| Browser regression                               | 17/17 against the locally built artifact, including "no privileged credential in the browser" and 13 viewports                                                                                                                                                |
| Targeted owner retest                            | Guide completed at `Roadmap/Reports/PEVVY_WAVE_1_TARGETED_OWNER_RETEST_GUIDE_20261222.md` — **outstanding**                                                                                                                                                   |
| Deployment                                       | **Not authorized, not performed.** A new deployment candidate requires separate owner authorization                                                                                                                                                           |

## 2026-12-21 — Wave 1 accelerated implementation (local candidate, not deployed)

| Package                             | Implemented                                           | Certified                                                | Deployed       | Owner accepted         | Current disposition                                                                     |
| ----------------------------------- | ----------------------------------------------------- | -------------------------------------------------------- | -------------- | ---------------------- | --------------------------------------------------------------------------------------- |
| F1/F3 deposit and lifecycle guards  | Yes, additive migration on `codex/wave1-financial-c1` | Full integrated canonical/native PostgreSQL suite passed | No             | No separate Wave 1 UAT | Candidate requires controlled staging authorization; F2 deposit policy remains excluded |
| Optional Products catalogue UX      | Yes, `codex/wave1-rental-ux-c1`                       | Full suite and synthetic responsive screenshots          | No             | Pending                | Owner UAT needed; individual Add actions retained due mutation contract                 |
| Invoice replacement warning         | Yes, equivalent gross comparison                      | Regression tests + full suite                            | No             | Pending                | Financial settlement and eligibility unchanged                                          |
| Advisory rental lifecycle indicator | Yes, derived from existing facts                      | Component/full suite                                     | No             | Pending                | Advisory only; no new gates or state machine                                            |
| Stripe webhook failure handling     | Tests only, `codex/wave1-webhook-c1`                  | Contract tests + full suite                              | No runtime fix | No                     | Historical staging failures remain a separate high-severity unresolved package          |

Integrated candidate: `0583840d3fa539ea22942ee8b1b92e547571e876`; 217 local candidate migrations, with new migration SHA-256 `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996`. Final exact-candidate canonical result: 304/304 files and 6,237/6,237 tests PASS; native PostgreSQL 8/8 files and 74/74 PASS; guarded staging artifact 222 files, SHA-256 `fa6ce65523151944fe4eddcab251acaa280878a3f233ce3207795f7aaab18f16`. Full evidence and screenshot checksums: [Wave 1 report](../Reports/PEVVY_WAVE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT_20261221.md). No staging or production mutation occurred.

## 2026-12-21 — C1 conditional release clearance (historical; deployed state supersedes this entry)

C1 release was subsequently executed. The latest recorded deployed source is `2c4def5666582f2edd61794f0aa58e9091ddb796`, with 216 applied migrations through `20261231100000`. The December 21 authenticated financial UAT for RNT-2026-00043 passed for the demonstrated scenario; formal C1 acceptance remains pending. See the [C1 release report](../Reports/PEVVY_C1_INVOICE_HARDENING_STAGING_RELEASE_REPORT_20261220.md) and owner UAT report.

The owner separately approved C2 integration/certification work; this does not authorize deployment or account-closure activation. C3 owner exports and current public-only REST check do not support a forensic all-clear. The C1 report discloses one read-only organization project-metadata listing; no production DB/API operation or mutation occurred.

## 2026-12-20 — C1 post-restoration status correction (historical, superseded 2026-12-21)

The owner restored staging Data API; a read-only request confirmed public REST availability and expected anonymous denial, with `app` and `graphql_public` still unexposed and Auth signup/anonymous sign-in restrictions still disabled. C1 invoice hardening remains **implemented and certified; migration not applied; source not deployed; fresh owner release authorization pending**. Candidate `2c4def5666582f2edd61794f0aa58e9091ddb796` is two commits beyond staging baseline `6f9299d7c17cfe020484fac6dd0e5f514544fd7e`; migration `20261231100000_invoice_number_authorization.sql` is the only pending version. Current recovery operator/separate-project restoration readiness and cost implications need confirmation. Earlier Data API-off and drain states are historical; the drain must be repeated for a newly authorized window. Do not mark owner acceptance from CI evidence.

## 2026-12-19 (late night) — Verified status matrix

Four states kept strictly apart. **Deployed** below means _the source is on `origin/staging`_;
actual application of migrations and deployment of Edge Functions to Supabase cannot be read from
git, and where it was measured directly that is said. **Certified** means a remote CI run passed.
**Owner-accepted** means the owner confirmed it manually — a green workflow is not acceptance.

| Workstream                          | Implemented                        | Certified              | Deployed           | Owner-accepted                 | Note                                                                                       |
| ----------------------------------- | ---------------------------------- | ---------------------- | ------------------ | ------------------------------ | ------------------------------------------------------------------------------------------ |
| MP-026 invoice lifecycle + taxation | Yes                                | Yes                    | Yes                | Yes, qualified                 | One item owner-observed only, no DB verification claimed                                   |
| DR-A Customer Eligibility / DNR     | **No — zero code**                 | —                      | —                  | —                              | Audited directly; see below                                                                |
| DR-B international tax foundation   | Yes                                | Yes                    | Yes                | **Not separately established** | Only covered incidentally by MP-026 taxation acceptance                                    |
| DR-C1 credit allocation             | Yes                                | Yes                    | Yes                | **Policy only**                | 12-invoice classification policy approved; explicitly _not_ production compliance approval |
| DR-C2 jurisdictional compliance     | **No**                             | —                      | —                  | —                              | Docs and code agree: not started                                                           |
| DR-D optional products R1→R4.3      | Yes                                | **Mixed**              | Yes                | **No**                         | A concurrency gate is recorded INVALIDATED with no re-run recorded — unresolved            |
| Fleet                               | Yes                                | Yes                    | **Yes, `c64f674`** | **No**                         | Browser verification not done; EV-SPEC import not run                                      |
| WP8 profitability                   | Pre-existing surface only          | Revoked claim          | No                 | No                             | GATED — 4 of 12 decisions blocking; the activation text is revoked outright                |
| WP9 rental exceptions               | Yes                                | No WP9-specific claim  | Claimed            | No                             | The roadmap itself says "not re-verified against live staging"                             |
| WP10 customer communications        | Yes                                | No WP10-specific claim | Yes but **inert**  | No                             | Rejects every caller until a runner secret is set                                          |
| Account closure                     | Yes, **split across two branches** | Yes at `08d0adf`       | **No on staging**  | No                             | See the stranded-fix entry in the master roadmap                                           |
| Document Integrity                  | **No — assessment only**           | —                      | —                  | —                              | Three load-bearing claims re-verified in code; assessment is accurate                      |
| Edge Function integrity             | Yes                                | Yes, run 50565815634   | **No**             | —                              | Zero live `.schema('app')` call sites remain; only comments                                |
| Marketing integration               | **No — on hold**                   | —                      | —                  | —                              | Five references preserved                                                                  |

### Verified counts

- `origin/staging` tree carries **214** migrations; the candidate carries **215**. The 215th
  (`20261230100000`) is not applied anywhere.
- Canonical test inventory **302 files**, confirmed by CI, not by a glob.

### DR-A: nothing exists

Searched migrations, `src/` and tests for do-not-rent, DNR, blocklist, banned/barred/blocked
customer, risk flag, customer status, eligibility, restriction and watchlist. **Every hit is one of
three unrelated things**: billing restriction (the SaaS subscription state), vehicle off-road
restriction, or product/invoice/tax eligibility. No eligibility table, column, enum, constraint, RLS
policy, function, trigger, form field, component or test exists. The only customer-level states today
are `customers.archived_at` and a computed licence badge.

**What is reusable, and it is a lot:**

- `public.vehicle_take_off_road` / `vehicle_return_to_service` is a complete, tested template for
  exactly this shape — definer, pinned search path, `select … for update`, `has_min_role(org,
'manager')`, a **mandatory reason**, refusal when already restricted or an active rental exists, a
  paired release action, and a write guard that refuses direct PostgREST writes. DR-A slice 1 is this
  pattern pointed at `customers`.
- `app.lock_driver_commitment` already provides deadlock-safe per-customer advisory locking, taken in
  `customer_id` order behind a deferred trigger — the mechanism a DR-A in-transaction recheck needs.
- `public.security_events` is the append-only history precedent; `app.has_min_role` already requires a
  verified second factor.
- `DriverEligibility` in `src/features/customers/identity.ts` is an existing customer badge concept —
  advisory only. Its own comment calls an expired licence "a person who must not be handed keys", a
  claim **the code does not enforce anywhere**.

**Two constraints that shape the work:**

1. An RPC-only gate is bypassable — `rentals_insert` lets any staff member with a second factor
   insert a rental row directly through PostgREST. The gate must be a **trigger**, with the RPCs
   raising the friendly message first.
2. The account-closure purge self-check raises if any `public` table carrying `organization_id` is
   missing from its purge/keep lists, so both new DR-A tables must be registered regardless of the
   retention decision.
3. `convert_booking_lead` **unconditionally inserts a new customer every time** rather than matching
   an existing one — so a barred customer re-booking through the public page arrives as a fresh
   record and any customer-id gate passes. This changes the shape of the package.

## 2026-12-19 (evening) — Fleet UAT remediation DEPLOYED to staging; public booking fixed

| Item                                                        | Status                                                                       |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Fleet UAT remediation package                               | **DEPLOYED to staging** at `c64f674` (was `89ba78d`)                         |
| Migration `20261229100000` (public booking wrappers)        | **APPLIED** to `yeklucfthspvejlkffln`; additive, 10 grants added, 0 removed  |
| Edge Function `public-booking`                              | **DEPLOYED**, v3, from certified source `c64f674`                            |
| Frontend (Hostinger)                                        | **SERVED**; staging CI reproduced build hash `9c36d89a…` (222 files)         |
| Public booking — nonexistent slug                           | **FIXED**: HTTP 404 (was 503 / PGRST106)                                     |
| Public booking — enabled agency                             | **WORKS**: HTTP 200, 4 of 30 vehicles, opt-in enforced                       |
| Public booking — disabled agency                            | Correct: 404, indistinguishable from unknown                                 |
| Public booking — private data exposure                      | **NONE**: no plate, VIN, odometer, acquisition, notes                        |
| Public booking — browser verified (anonymous)               | **PASS**: direct navigation, refresh, filters, pricing, no console errors    |
| Complete vehicle rental history                             | Deployed; fixtures confirmed in staging data                                 |
| Clickable contract numbers / contract navigation            | Deployed (`rentalDetailPath`, existing contract page)                        |
| Search, filtering, server-side pagination                   | Deployed                                                                     |
| Empty state "No active or upcoming contracts"               | Deployed, confirmed in served bundle                                         |
| "No supporting documents recorded"                          | Deployed, confirmed in served bundle                                         |
| Tab overflow / identity header / "Record summary"           | Deployed, confirmed in served bundle                                         |
| CSV pricing compatibility + `Inspection expires` alias      | Deployed                                                                     |
| Booking request submission (POST) end to end                | **NOT TESTED** — awaiting an approved test email address                     |
| Fleet browser verification (authenticated)                  | **NOT DONE** — no staging sign-in available to the agent                     |
| EV-SPEC sample import                                       | **NOT RUN** — needs an authenticated session; sample verified collision-free |
| Edge Function integrity audit                               | **COMPLETE**: 35 `.schema('app')` sites across 5 functions                   |
| `billing` / `billing-webhook` / `mfa-reset`                 | **BROKEN on staging**; remediation implemented, NOT deployed                 |
| `account-closure`, `account-closure-notice`, `gps-provider` | Defective in code but **NOT DEPLOYED** to staging                            |
| Migration `20261230100000` (Edge Function wrappers)         | Implemented on a separate branch; **NOT APPLIED**                            |
| CSV provenance round-trip                                   | Implemented on a separate branch; **NOT DEPLOYED**                           |
| DR-D A1 formal acceptance                                   | **BLOCKED** on owner confirming sign-in and TOTP                             |
| Production                                                  | **NO ACCESS**. Unchanged.                                                    |

## 2026-12-19 — Fleet on staging; UAT remediation certified, not deployed

| Item                                                                                | Status                                                                                     |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Combined Fleet package (Doors, specifications, equipment, CSV)                      | **DEPLOYED to staging** at `89ba78d`                                                       |
| Vehicle rental history + contract navigation                                        | Implemented, certified at `c64f674`, NOT deployed                                          |
| Fleet presentation corrections (empty states, documents, tab strip, Record summary) | Implemented, certified, NOT deployed                                                       |
| CSV export round-trip correction                                                    | Certified at `c16ed0b`, folded into `c64f674`, NOT deployed                                |
| Public booking                                                                      | Root cause found (PGRST106, `app` not exposed). Wrappers in `20261229100000`, NOT deployed |
| Inspection-expiry alias data loss                                                   | Fixed in `c64f674`, NOT deployed                                                           |
| Account closure environment isolation                                               | Certified, undeployed, five owner configuration items outstanding                          |
| DR-D owner acceptance                                                               | A1 visual criteria confirmed; formal acceptance awaits owner sign-in + TOTP confirmation   |
| Document Integrity / DR-A / WP8 / Marketing                                         | Gated or on hold, unchanged                                                                |

Remediation candidate needs migration `20261229100000` **and** a `public-booking` function deploy.
Neither authorized. `origin/staging` remains `89ba78d`.

## 2026-12-19 (later) — Fleet candidate FROZEN; account closure environment isolation certified; TEAM_APP_URL resolved

**The Fleet candidate is frozen at `0361ab2` and nothing from this wave entered it.** Its SHA was
re-checked after every commit below. Tree `2e42ed966e30ecfa1383d3b9abec816f29f26abe`, 211
migrations, CI `50457023971`. The migration hash and both DR-D R4.3 blob hashes were re-verified
against the candidate today rather than carried forward from the previous entry.

### Promotion applies exactly one migration — read, not inferred

`npx supabase migration list --linked` returns all 210 recorded migrations matching local to
remote, applied tip `20261225100000`. The candidate carries 211. The delta is
`20261226100000_fleet_vehicle_doors_read_model.sql` and nothing else: a single
`create or replace view public.vehicle_fleet`, a `comment on view`, and the existing
`revoke`/`grant` pair. **No table DDL, no data migration, no index build, no backfill.**

The view gains one column at the end, so it is additive for every existing reader: the bundle
currently served on staging keeps working against the new view, and the new bundle needs it.
**Migration first, deployment second** — the reverse order gives a window where every fleet list
request fails. `create or replace view` is not self-reversing, so `pg_get_viewdef` must be
captured before anything is applied; a rollback is a new, later-dated migration, never an edit.

Noted for whoever promotes: the local `staging` branch is **205 commits behind** `origin/staging`.
Promote against `origin/staging`.

### Account closure can no longer confuse staging with production

`integration/master-roadmap` is now `08d0adf`, certified by run **`50508775380`**; the isolated
branch was certified first by **`50508278979`** at `e5b3035`, eleven gates green, **277 files and
5687 tests** reconciled. The guarded staging build came back **216 files, SHA-256
`7fc5283b0a4c01ff897baffd4b8f2817033e0be64a93347c21dff4660f0e3bb6`** — byte for byte the bundle
this lineage already built, which is the expected result and the evidence that none of this work
enters the frontend.

The environment comes from `CLOSURE_NOTICE_ENVIRONMENT`, a function secret, resolved once in the
shim and passed down as config. **Never from the request body**: a caller who could name its own
environment could ask production to send a notice marked TEST ONLY so a real closure is ignored.
Unset, blank and `production` in any casing all resolve to null, which is the message production
has always sent; the two accepted closure test files were pinned to `environment: null` so they
keep asserting production's wording. Anything else is non-production, so **a typo marks a
deployment as a test environment rather than promoting it to production**.

Off production the subject carries `[<ENV> - TEST ONLY]`, every message leads with a banner
forbidding customer and subscription operations, and the operator message **replaces** the Stripe
instruction rather than prefixing it — an operator who skims to the instruction never reads a
banner.

**Run `50507629301` failed first, and correctly**: the inventory reconciliation refused 277 files
against 276 recorded, because a test file had been added without accounting for it in
`scripts/test-baseline.json`. The baseline was updated with the reason and the run repeated. A
gate that catches the integration controller is a gate that works.

### Scheduler isolation — verified against the actual configuration

`SUPABASE_FUNCTIONS_URL` is **production** (`ysnumxtzcgzyabrghxwq`), `ACCOUNT_CLOSURE_RUNNER_SECRET`
is production's and runs nightly, and **zero GitHub environments exist**. One name for each, so
driving staging would have meant reusing them. Safe isolation was possible and is built:
`.github/workflows/account-closure-staging.yml`, its own concurrency group,
`STAGING_ACCOUNT_CLOSURE_RUNNER_SECRET` and `STAGING_SUPABASE_FUNCTIONS_URL`. **No schedule**, and
the purge step is off unless a dispatcher ticks it. It refuses twice before the first call if the
staging URL equals the production variable or names the production ref. `account-closure.yml` is
unchanged, byte for byte.

Staging cannot reach production structurally: there is **no hardcoded Supabase URL anywhere in
`supabase/functions/`**, so every client is built from the platform-injected URL of the project the
function is deployed in.

### TEAM_APP_URL — RESOLVED, by digest, without reading a secret

Supabase's secret listing returns a SHA-256 of each value. The algorithm was validated by hashing
`SUPABASE_URL`, whose value was independently known, and matching the digest exactly. Then:

| Secret                   | Established value                                            | Verdict        |
| ------------------------ | ------------------------------------------------------------ | -------------- |
| `TEAM_APP_URL`           | `https://quantum-lavenderblush-buffalo-97.hostingersite.com` | staging, exact |
| `BILLING_APP_URL`        | identical digest, so the same staging origin                 | staging        |
| `CLOSURE_OPERATOR_EMAIL` | `hello@pevvy.io`                                             | as approved    |

No variant of `pevvy.io` matches. **A staging invitation, members email or leads link cannot
direct anyone into production.** P8 is closed.

`TEAM_APP_URL` has three consumers, not one. `account-closure-notice` and `team-invitations` both
go through `resolveAppOrigin`; **`public-booking` does not** — it concatenates the raw variable,
skipping the https-only, no-credentials and no-query checks. Not exploitable today because the
value is correct; recorded as **P18**, a missing guard rather than a live defect.

Staging's Auth Site URL and redirect allow-list are dashboard settings with no read-only CLI
command, so they remain an owner dashboard read. `supabase/config.toml` carries
`site_url = "http://localhost:5173"`, which is the local value and what `config push` would write.
Nobody should run that against staging.

### Document integrity — the signature model is the larger finding

Inspecting the signature model directly turned up something not in the brief: **the signature never
reaches the document.** The rendered PDF prints `renter.display_name` from the snapshot into a blank
ruled box; it does not print `renter_signature_name` and embeds no image. A contract re-rendered
after signing is indistinguishable from the same contract re-rendered before signing.

Signing is a staff-operated counter form: a typed name, an optional drawn PNG, an optional
countersigner name, and **a timestamp from the browser clock**. No signer user id, no email, no IP,
no user agent, no audit row. The UI already says it is not a qualified electronic signature.

`app.guard_contract_immutability()` **silently restores** ten columns rather than raising, and its
only hard refusal is `signed -> issued`. Every signature column and every `pdf_*` column is freely
rewritable by any staff member through PostgREST. `agency_signature_path` is **dead** — never
written, because there is no agency signature pad. `pdf_sha256` is written and never compared.
Thirteen modules sit on the render path and nothing records which renderer version produced a
document.

Proposal: **R1** retrieve the original and verify it against the recorded hash, showing a mismatch
as a mismatch and never silently serving a re-render as the original — **no migration**. **R2**
make the signature and `pdf_*` columns append-once, after R1, one new migration. No versioning
subsystem, no fabricated evidence, no change to the historical Fuel label. Invoices and credit
notes do not share the weakness: recommended ruling **no change, by design**. The null-`pdf_path`
cohort is still unmeasured and that measurement should precede authorization.

### Two scoping corrections that matter for scheduling

**`HandoverDialog.tsx` is 1,139 lines only on the Fleet lineage.** On `origin/staging` and
`integration/master-roadmap` it is 790 and already under the ceiling. The decomposition item belongs
to `integration/fleet-candidate`. Proposed split reaches ~630 lines; `submit` stays whole as a named
exception; the governing risk is that `acceptedQuoteToken` is withdrawn from **eight** write sites
and dropping one silently breaks the R4.3 fingerprint guarantee. No test asserts that typing into
the reading boxes withdraws an accepted quote — only the copy path — so those two tests come first.

**Tab accessibility is worse than previously recorded.** `role="tabpanel"` appears **zero times** in
the mainline: not one of the five tablists has a panel at all, so `aria-controls` and
`aria-labelledby` cannot exist either. All five are hand-rolled; there is no tabs primitive and no
Radix tabs dependency. `VehicleTabs` exists only on the Fleet candidate. Recommended fix is a
**behaviour-only** shared component, because the five are two visual families, done on the Fleet
lineage after the merge by promoting `VehicleTabs`.

### Housekeeping

44 screenshots, 6 harness generators and **29 generated scene files** preserved at
`E:\pevvy-evidence`; the scene files and Vite screenshot config had not been preserved before.
`E:\pevvy-shots`, `E:\pevvy-shots-before`, `E:\e\pevvy-fleet-details`, `E:\e\pevvy-fleet-readings`
and `E:\e` removed after confirming by `git merge-base --is-ancestor` that all four commits are
already in `0361ab2`. Both agent branches kept; only the checkouts are gone.

**A near miss worth recording:** both shots worktrees had `node_modules` as a **directory junction
pointing at the main checkout's real `node_modules`**. A recursive delete would have followed the
junction and destroyed the main dependency tree; `git worktree remove` refusing them is what saved
it. Each junction was deleted as a link, the target confirmed intact, and only then the directories
removed. Two stale Vite servers from the screenshot harness were stopped by PID after confirming
each command line named `pevvy-shots`; eight unrelated node processes were identified and left
running.

### Still gated

Fleet promotion is **NOT AUTHORIZED** and was not performed. Closure function deployment to staging
is **NOT AUTHORIZED** — the hard blocker on the closure acceptance run. DR-A (eight decisions) and
WP8 (four) remain gated. `gps-provider` remains undeployed. **No production access occurred.**
`origin/staging` remains at `2bf0ff7`.

---

## 2026-12-19 — Consolidated Fleet UI and vehicle lifecycle package CERTIFIED; CI architecture integrated; two new security blockers

**`integration/fleet-candidate` at `0361ab2` is fully certified, locally and remotely.** Remote
run **`50457023971`**, all eleven gates green, reconciling **"all 284 test files ran, 5818 tests
executed, report consistent, baseline accounted for."** Guarded staging build: **219 files,
SHA-256 `634a28cf28fcddb8f427f93b2d173e1891c6d04c96f3fc4551112a1b2192aa32`**.

**It is NOT promoted.** Core retains the staging slot through DR-D owner acceptance, and Fleet
promotion is separately authorized. `staging` remains at `2bf0ff7`.

### The CI architecture is now in the central lineage

`feat/ci-certification-architecture` merged at `5e4d1d3` on `integration/master-roadmap`
(certified by run `50444706118`) and propagated to the fleet candidate. **The five-file
formatting exception is retired, not extended** — the mechanical commit came with the merge, and
its claim to be mechanical was verified rather than trusted: stripping whitespace and prettier's
wrap-induced trailing commas, the token stream of each of the five files hashes identically
before and after. `format:check` exits 0 and the remote static-analysis gate is green.

### Inventory, measured not assumed

|            | Before | Now       |
| ---------- | ------ | --------- |
| Test files | 280    | **284**   |
| Tests      | 5,719  | **5,818** |

Accounted exactly: four new test files (27 + 21 + 20 + 19 = 87 cases) plus `energy.test.ts`
growing 11 → 23 as the shared presentation helper gained the icon choice and an exhaustive sweep
of the fuel-type enum (+12). 87 + 12 = 99. Migrations unchanged at **211**, strictly ordered,
nothing renumbered. **Both DR-D R4.3 migration blobs re-checked by hash after every merge and
unchanged.** `src/types/database.ts` untouched by either workstream.

### What was built

**Vehicle Details** was restructured from one 2,032px page into a tabbed 1,260px one — a 38%
reduction in the default view with four operational metrics added above it. Six tabs, a compact
identity header, an icon-based specification grid carrying **Doors**, and a two-column Overview.

**The authoritative readings module** answers what a desk could not see before: the last recorded
odometer and Fuel/Battery percentage, each with its own timestamp and provenance. The odometer
is `public.vehicles.odometer`, maintained in the same transaction as every event that moves a
car. The percentage is **the most recent RETURN reading, never a pickup** — because
`rental_swap_vehicle` moves `rentals.vehicle_id` to the replacement while leaving
`pickup_fuel_percent` holding the reading taken on the vehicle that broke down. Verified in the
migration, not assumed. **No schema was added.**

**The checkout dialog's misleading defaults are gone.** The percentage box showed a greyed-out
`100` — which on a screen reads as a value already there — and the odometer box opened pre-filled
with a historical reading, so the fastest way through was to confirm a number nobody had looked
at. Both removed. What was last written down is a note; what is true now is typed, or copied
across deliberately through an action that **will not overwrite something already typed without a
second, explicit press**.

**The agreement still says Fuel.** Zero occurrences of "Battery" in the template, and the
regression pin is green.

### Two new security blockers, on account closure

1. **A staging operator notice is indistinguishable from a production one.** Subjects come from a
   fixed `PRODUCT_NAME` constant; there is no environment concept anywhere in the Edge Function
   surface. The body tells the operator to cancel a Stripe subscription, so **a tester's notice
   could cost a real customer their subscription.** Two corrections proposed, neither
   implemented.
2. **`TEAM_APP_URL`'s origin on staging could not be determined.** It becomes the "Open Settings
   to restore" link in the members email; if it is the production site, a staging test links a
   tester into production.

Both staging secrets were configured on staging Supabase only, verified by digest round-trip and
never printed. The runner secret is **unrecoverable by design**, so staging is configured but
undriveable — fail-safe. `account-closure` and `account-closure-notice` remain **undeployed**, the
single hard blocker on the acceptance run.

### Document Integrity — the weakness is missing retrieval, not missing versioning

An issued agreement is re-rendered from its snapshot on every view, and the stored PDF is **never
read back by anything**. Three findings beyond the brief: no signed artifact exists as a file
anywhere (both signature-path columns are write-only); the template-drift surface is ten modules,
not one file; and the lazy backfill stamps today's render with an issue-time-looking hash.
Invoices and credit notes do not share this — they store nothing, deliberately. Full assessment
in `PEVVY_DOCUMENT_INTEGRITY_ASSESSMENT.md`. Not authorized, not implemented.

### Findings recorded rather than fixed

- **`HandoverDialog.tsx` is now 1,139 lines**, over the project's 800-line soft ceiling. Splitting
  it would refactor the file carrying every DR-D R4.3 safeguard, in the same change as a feature.
  Bounded follow-up.
- **Five of the six tablists in this codebase keep no keyboard contract.** Only the new
  `VehicleTabs` implements arrow-key navigation, `aria-controls`, a `tabpanel` and roving
  `tabIndex`; the other five declare `role="tab"` and then do nothing when a screen-reader user
  presses an arrow. Pre-existing. The new component is the model for lifting them.

### Still gated

DR-A (eight decisions) remains **NOT AUTHORIZED**; WP8 (four) remains **GATED**. `gps-provider`
remains undeployed and deliberately unscheduled. **No production access occurred.**

---

## 2026-12-18 — Fleet integration candidate certified locally; agreement immutability resolved

### Agreement immutability — REVERTED, and why

The owner's ruling was: use an existing immutable-rendering or template-version mechanism if
one exists; otherwise revert the agreement label change and keep the operational UI
correction; and do not build a versioning subsystem for a one-word improvement.

**No such mechanism exists, and the investigation found something sharper than its absence.**
An issued agreement is **re-rendered from its snapshot on every view**. `ContractPanel.generate()`
renders the PDF first, uploads it only when `pdf_path` is still empty, and hands the user the
freshly rendered bytes every time. Nothing in `src/` ever reads `pdf_path` back — the only
references are the `!contract.pdf_path` guard, the write in `storage.ts`, and type declarations.

So a word changed in `contract-document.tsx` changes the wording of every agreement **already
issued and already signed**, and desynchronises it from the `pdf_sha256` recorded at issue —
which `storage.ts` documents as the way to answer "is this the document we issued?".

Four candidate mechanisms were examined and all rejected: `rental_contracts.version` is an
amendment counter; `terms_version` tracks an agency editing its own terms text, so gating on it
would flip the label arbitrarily per agency; `app.current_terms_version()` is the platform's
Terms-of-Service date for acceptance tracking; and `ContractSnapshot` freezes facts including
`vehicle.fuel_type` but carries no template or presentation version field.

**Disposition: reverted.** `contract-document.tsx` is restored to its `2bf0ff7` state. The
operational UI corrections are kept in full — the handover and return dialog, the rental detail
inspection rows, and the vehicle doors row. Battery remains for `electric` and
`plug_in_hybrid` only.

No test asserted the PDF label, so nothing had to be deleted. **One was added** that renders an
electric vehicle's agreement and asserts the page says Fuel and never Battery, so the next
attempt at this must answer the immutability question rather than rediscover it.

**A latent issue found and deliberately not fixed:** `pdf_sha256` is recorded at issue and never
checked against anything, and the download path never serves the stored file, so the checksum
does not currently answer the question it exists to answer. Serving the stored PDF — with a
fallback for contracts where `pdf_path` is null — would be the real fix for agreement
immutability, and would make "new agreements say Battery" achievable later. That is bounded,
schedulable work, not something to do under a one-word label change.

### The integration candidate

|                 |                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Branch          | `integration/fleet-candidate`, worktree `E:\pevvy-fleet-integration`                                                            |
| Tip             | `005e8d1`                                                                                                                       |
| Cut from        | `a5ed4bd` on `integration/master-roadmap`                                                                                       |
| Merge           | **clean, no conflicts**; 19 files, +866/-3                                                                                      |
| Feature branch  | `feat/fleet-doors-and-battery-label`, now `d2028a2` after the revert                                                            |
| Fleet migration | `20261226100000_fleet_vehicle_doors_read_model.sql`, SHA-256 `6cf2d754b517115e4930337667a4ea61cc26b4903d68f05a7dc3e66cb8023e3f` |

### DR-D R4.3 preservation, verified rather than assumed

- The two R4.3 migrations are **byte-identical** to central — git blob hashes compared directly,
  not inspected by eye. The only migration added is `20261226100000`; ordering
  `…1224 → …1225 → …1226` is intact and nothing was renumbered.
- `useRentalCommencement` still returns true for both `active` and `completed`.
- `20261225100000` is self-asserting: it rewrites the guard and then **fails outright** unless the
  active-or-completed predicate is present, the stale active-only predicate is absent, and both
  the cancelled-rental and audited-correction bypasses survive. It is unmodified and replayed
  green on fresh PostgreSQL.
- Behavioural evidence from `supabase/tests/optional-products.test.ts` (26/26), which replays
  every migration — including the completed case, the active case, the timeline, the authorized
  correction pathway and the cancellation settlement.

### Certification — full canonical standard, locally

| Check                | Result                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canonical inventory  | **280/280 files ran, 5,719/5,719 tests passed**, 0 failed, 0 pending, 0 todo                                                                                  |
| Inventory accounting | the repository's own `test-files-ran-lib.mjs` applied to the merged six-shard report — every file ran, none silent, report self-consistent, no baseline drift |
| TypeScript           | exit 0                                                                                                                                                        |
| Lint                 | exit 0 — 0 errors, 14 warnings, all pre-existing in kind                                                                                                      |
| Formatting           | fails on **exactly** the five known pre-existing files and nothing else; run twice with identical results                                                     |

**One re-run, disclosed rather than buried.** The first batched run exited 1 on batch 6 — _not_
a test failure. Vitest reported `Failed to start forks worker … Timeout waiting for worker to
respond`, with that shard showing 45 files passing and one file never started. The machine had
3.7 GB free of 32 GB, and the pressure was not from this workstream. Shard 6 was re-run alone
with an identical invocation and the same environment: 46 files, 848 tests, all passing. Shards
1–5 were untouched and green on the first pass. The accounting is over all six reports, using
the repository's own standard.

### Shared resources, centrally reconciled

- `scripts/test-baseline.json` → **280 files, 5,719 tests**, measured rather than assumed.
  Arithmetic: 276 + 4 new test files; 5,676 + 39 (four new files) + 3 (`view-contract.test.ts`
  4 → 7 cases) + 1 (the agreement-immutability guard). Cross-checked independently by globbing
  `TEST_INCLUDE` against disk, which counts 280. The previously reported "+42" is confirmed as
  39 + 3; the extra test is the one added during the revert.
- `src/types/database.ts` — exactly one addition, `doors: number | null` on `VehicleFleetRow`,
  and nothing else in the file.

### A scope note worth recording

The branch added a `>= 1` floor to the shared `optionalWholeNumber` helper. That is correct for
`doors`, but it **also newly refuses `0` for `seats`** — a second field's validation changing in
a doors change. It is defensible, because `vehicles.seats` carries the same `between 1 and n`
check so `0` previously reached PostgreSQL and returned an unreadable constraint string. It is
recorded here rather than left to be discovered.

### Remote certification — blocked on a lineage decision, not on the work

`integration/fleet-candidate` carries the **old 70-line `verify.yml`**, because it was cut from
the integration lineage and the validated certification architecture lives only on
`feat/ci-certification-architecture`. GitHub runs a workflow from the pushed ref's own files, so
pushing the candidate would run the old workflow, not the validated one.

Certifying the candidate remotely therefore requires bringing the CI workflow into the
integration lineage. Cherry-picking only the workflow and its scripts would not work either: the
five pre-existing formatting failures would turn the static-analysis gate red, so the formatting
commit must come with it. That is one merge, and it is a release-controller decision rather than
something to do silently.

The candidate is certified locally to the full canonical standard in the meantime, which is what
`run-tests-batched.mjs` exists to make possible.

### Not done

Nothing pushed. No migration applied — `20261226100000` exists only as a file. No promotion to
the staging deployment branch; Core retains that slot through DR-D owner acceptance. No Doors
CSV import column, because `vehicles_import_batch` would silently discard the values; teaching
the RPC that column is a bounded follow-up needing its own migration identifier.

## 2026-12-18 — DR-D R4.3 promoted to staging; Wave 1 workstreams activated

**DR-D R4.3 is deployed to staging and is NOT accepted.** The two authorized migrations
`20261224100000` and `20261225100000` were applied to `yeklucfthspvejlkffln`, taking the
staging ledger to **210 applied, 0 pending, 0 remote-only**, and the certified candidate
`2bf0ff7` was promoted to the `staging` branch by non-force fast-forward from `eb94c5c`.
The guarded artifact rebuilt bit-identically at 216 files and SHA-256 `d788bd6e…b44503`.
Full release evidence is in
`Roadmap/Reports/PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md`.

Targeted owner UAT remains outstanding. Deployment is not acceptance, and no production
action is authorized. Production `ysnumxtzcgzyabrghxwq` was not accessed.

**Four analysis packages are now recorded as authoritative documents**, replacing the
situation in which these registers existed only in session transcripts:

| Document                                                                         | What it settles                                                                                  |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Roadmap/Reports/PEVVY_DR_A_COMMERCIAL_POLICY_DECISION_REGISTER.md`              | Fifteen DR-A questions, eight of them blocking. DR-A implementation remains NOT AUTHORIZED.      |
| `Roadmap/Reports/PEVVY_WP8_ACCOUNTING_DECISION_REGISTER.md`                      | Twelve WP8 decisions, four of them blocking. WP8 remains GATED.                                  |
| `Roadmap/Reports/PEVVY_FLEET_GAP_ANALYSIS.md`                                    | The fleet backlog narrowed to two items, with exclusions stated.                                 |
| `Roadmap/Reports/PEVVY_UNDEPLOYED_EDGE_FUNCTION_SECURITY_AND_PRIVACY_PACKAGE.md` | Ten local Edge Functions, six active, four undeployed — the fourth identified as `gps-provider`. |

**One correction to the Edge Function record.** The fourth undeployed function was
previously unnamed in this roadmap. It is **`gps-provider`**, confirmed independently by a
live `supabase functions list` against staging and by three historical documents. The four
undeployed functions are `account-closure`, `account-closure-notice`, `gps-provider` and
`mfa-reset`. None was deployed; deploying them is not authorized.

**Two privacy commitments are published but not operative on staging**, because the code
that would honour them is correct and simply not running: account closure never purges, and
the twelve-month booking-lead retention never executes. These are missing deployments, not
implementation defects, and they are recorded in the Edge Function package with the exact
privacy-policy wording they fail to meet.

**`mfa-reset` is the highest-severity gap.** Mandatory TOTP is enforced in the database and
applied on staging, and `mfa-reset` is the only route back for a user who loses their
authenticator. It requires no new secret to deploy.

### Workstream status after this entry

| Workstream                    | Status                                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| DR-D R4.3                     | Deployed to staging; owner UAT outstanding; not closed                                                                                          |
| CI certification architecture | Isolated on `feat/ci-certification-architecture`; remote validation authorized; must not merge to `staging` without release-controller approval |
| Fleet (two items)             | Implementation package being prepared on an isolated branch; migration identifier `20261226100000` allocated centrally                          |
| Owner acceptance campaign     | Being consolidated against the 210-migration candidate                                                                                          |
| DR-A                          | Decision package recorded; implementation NOT AUTHORIZED                                                                                        |
| WP8                           | Decision package recorded; GATED                                                                                                                |
| Edge Function deployment      | Four undeployed; deployment NOT AUTHORIZED                                                                                                      |
| Marketing                     | Untouched and on hold; candidate preserved at `7b75274`                                                                                         |

## 2026-12-18 — Status reconciliation against verified source

**Documentation correction only.** No code, migration, deployment or acceptance action
accompanies this entry. Historical sections below are a record and are preserved; where
they disagree with this one, **this one is current**. The _Evidence_ column distinguishes
what was **verified** by reading source in this worktree from what is **claimed** by a
named document.

| Item                                         | Corrected status                                                           | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Supersedes                                                                                                                                                          |
| -------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **WP9 — Rental Exceptions**                  | **BUILT, DEPLOYED TO STAGING 2026-12-04 — OWNER ACCEPTANCE OUTSTANDING**   | **Verified:** `supabase/migrations/20261203101000_rental_exception_kinds.sql`, `supabase/migrations/20261203101100_rental_exceptions.sql`. **Claimed:** `PEVVY_MASTER_EXECUTION_STATE.md` (primary checkout, 2026-12-05) — ledger 183/183, last applied `20261205120000`, later than both files.                                                                                                                                                                                                                                                        | Every earlier record treating WP9 as not begun, including the "WP9 has not begun" note at `MASTER_ROADMAP.md:402`.                                                  |
| **WP10 — Customer Communications**           | **BUILT AND DEPLOYED — OWNER ACCEPTANCE OUTSTANDING — SENDER INERT**       | **Verified:** `supabase/migrations/20261203101200_customer_communications.sql`, `20261203101300_deposit_release_message.sql`, `supabase/functions/customer-messages/index.ts`, `src/features/communications/`. **Claimed:** same document records `customer-messages` deployed 2026-12-04 with **no runner secret**, answering 401 to every caller.                                                                                                                                                                                                     | Nothing contradicts it; row 551 below ("WP10 public booking catalogue integration — NOT AUTHORIZED") concerns the _catalogue_ integration only and remains correct. |
| **Public booking**                           | **IMPLEMENTED AND DEPLOYED — NO LIVE END-TO-END SUBMISSION EVER EXECUTED** | **Verified:** `supabase/functions/public-booking/index.ts`, `supabase/migrations/20261113100400_public_booking_request.sql`, `src/features/booking/`. **Claimed, by two independent documents:** `PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md` §1.8 step 4 and its outstanding-scenarios table, and `PEVVY_MASTER_EXECUTION_STATE.md`. Automated checks ran inside a rolled-back transaction, so no request was submitted and no acknowledgement sent.                                                                                                        | Any reading of a green automated check as end-to-end proof.                                                                                                         |
| **WP8 — Fleet Profitability and Reporting**  | **GATED. No activation, no authorization.**                                | **Verified in document:** `MASTER_ROADMAP.md:477` records a 2026-12-06 "WP8 activation"; `MASTER_ROADMAP.md:500` and `:508`, both 2026-12-11, revoke it as historical text that does not authorize execution.                                                                                                                                                                                                                                                                                                                                           | The 2026-12-06 activation text. It is revoked, not qualified.                                                                                                       |
| **DR-C2 jurisdictional document compliance** | **DEFERRED — NOT STARTED**                                                 | **Verified:** no implementation in `src/` or `supabase/`. Consistent with row 472 and row 552 below.                                                                                                                                                                                                                                                                                                                                                                                                                                                    | —                                                                                                                                                                   |
| **Customer analytics**                       | **PROPOSED BACKLOG — NOT AUTHORIZED**                                      | **Verified:** the word appears nowhere in this tracker or in `MASTER_ROADMAP.md`. Sole source is `../Reports/PEVVY_POST_MP026_ROADMAP_AND_ARCHITECTURE_ASSESSMENT.md:441`.                                                                                                                                                                                                                                                                                                                                                                              | Any treatment of it as scheduled work.                                                                                                                              |
| **Production obligations register**          | **CARRIED FORWARD — NONE REMEDIATED**                                      | React Router advisories; **four undeployed Edge Functions** (ten deployable locally — **verified** by listing `supabase/functions/`, excluding `_shared` and `tests` — against six reported active on staging, a remote figure **not** re-read here); build-command separation; artifact provenance (Hostinger rebuilds from branch); `noindex` is not access protection; 14 pre-existing ESLint warnings; `scripts/**` outside Prettier.                                                                                                               | Nothing; restated because it has not moved since `MASTER_ROADMAP.md:500`.                                                                                           |
| **Fleet `doors`**                            | **THE "DOORS IS MISSING" CLAIM IS WRONG**                                  | **Verified:** `doors smallint` exists at `supabase/migrations/20260813090300_fleet.sql:34`; surfaced in `20261113100300_public_booking_reads.sql` and `20261202100500_public_booking_pricing_terms.sql`; consumed in `src/features/booking/api.ts`, `src/features/booking/components/VehicleCard.tsx`, `src/types/database.ts`. **The gap is the staff UI:** `src/features/vehicles/` has zero `doors` references, `VehicleForm.tsx` included. There is no `src/features/fleet/` directory, so a spot-check phrased against that path searched nothing. | `../Reports/PEVVY_POST_MP026_ROADMAP_AND_ARCHITECTURE_ASSESSMENT.md` lines 390 and 441.                                                                             |
| **"4 of 10 work packages"**                  | **STALE — DO NOT QUOTE**                                                   | Appears at `MASTER_ROADMAP.md` lines 329, 384, 409, 441, 474. It predates the December program that built WP6–WP10. No replacement count is asserted: nothing past WP5 has an owner acceptance record.                                                                                                                                                                                                                                                                                                                                                  | All five occurrences.                                                                                                                                               |
| **Gating artefacts**                         | **RECOVERED — NOT MISSING**                                                | Both are untracked files at `E:\pevvy-car-rental-saas-main\Roadmap\Reports\MasterCompletionProgram\`, dated 2026-12-05. They are in **no commit on any branch**. `Roadmap/` is entirely untracked on `main`; `integration/master-roadmap` tracks 124 `Roadmap/` files, five under `Reports/MasterCompletionProgram/`, but never these two.                                                                                                                                                                                                              | `../Reports/PEVVY_CORE_PRODUCT_EXECUTION_CHECKPOINT_20261209_MP026.md` lines 46 and 131.                                                                            |

### Consolidated owner acceptance campaign — proposed, not authorized

This is **owner testing of functionality already deployed**, not a new implementation
cycle. Nothing here proposes rebuilding WP9, WP10 or public booking; no confirmed defect
in them was found during this reconciliation.

**Every item must be run by a person in a browser.** Automated browser acceptance is
unavailable because the second factor is owner-blocked — the automated browser cannot
complete TOTP enrolment or challenge (recorded as MP-009 and in the "What this plan does
not cover" table of `PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md`). A passing test suite, an
HTTP 200, or a staging migration is **not** acceptance.

| Group                                 | Source                           | Items | Note                                                                    |
| ------------------------------------- | -------------------------------- | ----- | ----------------------------------------------------------------------- |
| A — Pricing and distance (WP5A)       | Acceptance plan Part 1, §1.1–1.7 | 7     | Retest of UAT-001 to UAT-004                                            |
| B — Public booking                    | Acceptance plan §1.8             | 5     | Contains the **first ever live submission**; use an address you control |
| C — Invoicing (WP6)                   | Acceptance plan Part 2           | 3     | Drift notice and credit-and-reissue                                     |
| D — Payment reconciliation (WP7)      | Acceptance plan Part 3           | 5     | Allocation, reversal, outstanding, exports                              |
| E — Profitability and incidents (WP8) | Acceptance plan Part 4           | 3     | **Run only if WP8 is ungated** — it is currently GATED                  |
| F — Rental exceptions (WP9)           | Acceptance plan Part 5           | 2     | No-show, return-reading correction                                      |
| G — Customer communications (WP10)    | Acceptance plan Part 6           | 4     | Message **log** only; the sender is inert                               |

The ordered, executable checklist with per-item acceptance evidence is held in the
recovery report accompanying this entry and in `PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md`
itself. Scenarios are ordered so each leaves the data the next one needs; the whole
campaign is roughly 90 minutes if nothing is wrong. Record **Pass**, **Fail** (with a
screenshot) or **Blocked** (with what stopped you) and nothing else. A scenario whose
figure is wrong is a **Fail** even when the screen is otherwise fine.

## 2026-12-18 — MP026-DR-D R4.3 final certification

| Item                                  | Status                                           | Notes                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DR-D R4.3 package                     | **IMPLEMENTED — LOCAL CERTIFICATION INCOMPLETE** | Canonical inventory reaped for low memory at 13 files, 0 failures. Repository lint not re-run. Guarded staging build not run. Migration inventory 209 to 210.                                                                                                                                                                                                                                        |
| **A — optional product commencement** | **REMEDIATED, THEN CORRECTED**                   | `20261225100000` closes a regression R4.3 introduced: `status = 'active'` stopped applying once a rental was completed, so protection and commenced services came off a completed rental by ordinary reversal. Handover is now the active and completed states together, in `app.guard_optional_product_reversal` and `rental_optional_product_timeline`, with `useRentalCommencement` following.    |
| Lifecycle verification                | **PASS — 17/17 on real PostgreSQL**              | Future and historical Reserved on all four bases, active, historical active with no `picked_up_at`, returned awaiting completion, completed, cancelled, and the audited correction.                                                                                                                                                                                                                  |
| Customer custody verification         | **PASS**                                         | Explicit `search_path`, `is_org_member` plus staff minimum, revoked from `public` and `anon`, in the reserved-definer inventory. Four new database cases, plus the cross-tenant and anon enumerations. A returned vehicle cannot conceal one still out. Reported: `staff` is the lowest role, so the staff minimum denies no member; membership and the `authenticated` grant are the real boundary. |
| Native PostgreSQL concurrency         | **PASS 7/7, 52/52 — INVALIDATED**                | Ran before the correction, so it cannot certify this source and must be re-run. Used the harness's sanctioned `PEVVY_PG_TEST_URL` path on native PostgreSQL 17.12 because Docker's daemon is wedged carrying another workstream's deployment. The earlier `0xC0000142` did not recur.                                                                                                                |
| Coverage baseline                     | 5,671 to **5,676** (+5)                          | File count unchanged at 276. The lifecycle walk lives in `concurrency/`, outside this inventory.                                                                                                                                                                                                                                                                                                     |
| Deployment                            | **NOT AUTHORIZED**                               | No push, remote migration, setting change or deployment performed.                                                                                                                                                                                                                                                                                                                                   |

## 2026-12-18 — MP026-DR-D R4.3 consolidated remediation

| Item                                   | Status                                                                         | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DR-D R4.3 package                      | **IMPLEMENTED AND LOCALLY CERTIFIED — PROMOTION AND OWNER ACCEPTANCE PENDING** | Two reviewable commits: database corrections, then frontend. Migration inventory 208 → 209.                                                                                                                                                                                                                                                                                                                                                      |
| **A — optional product commencement**  | **REMEDIATED**                                                                 | `20261224100000` aligns `rental_add_optional_product`, `capture_optional_product_line` (product **and** manual insurance paths), `rental_optional_product_preview`, `guard_optional_product_reversal` (protection and standard) and `rental_optional_product_timeline` to actual handover. Frontend `useRentalCommencement` and a shared `isOptionalProductCommitted` helper mirror the guard. Prospective service start deliberately unchanged. |
| **E — replacement eligibility**        | **REMEDIATED**                                                                 | `rental_invoice_reissue_preview` now calls `app.invoice_credit_plan` before building the preview and before inserting a quote. Refusal persists no quote and mutates nothing. Confirm-time gate unchanged and separately asserted. No historical attribution reconstructed.                                                                                                                                                                      |
| **D — preview subtotal labels**        | **REMEDIATED**                                                                 | Base hire rows retained; the duplicate "Subtotal before tax" pair replaced with all charges before tax (`total − tax`) from the same authoritative quote. Both pricing paths covered.                                                                                                                                                                                                                                                            |
| **B — returned vehicle presentation**  | **REMEDIATED**                                                                 | Rental state description, customer activity and due-back line now read `returned_at`. New tenant/staff-checked `customer_active_rental_returned_at`; recorded in the reserved-definer allowlist. No new status, no automatic completion, no availability or conflict policy change. Multi-rental customers still read as renting.                                                                                                                |
| **C — financial summary layout**       | **REMEDIATED**                                                                 | Auto-placement replaces fixed column counts, so the final row fills at every width and metric count. No figure or conditional metric changed. Closes the R4.1-03 remainder.                                                                                                                                                                                                                                                                      |
| **F — service period labels**          | **REMEDIATED (presentation only)**                                             | Per-rental and per-unit rows read "Period recorded when selected"; per-day rows unchanged. No stored date altered.                                                                                                                                                                                                                                                                                                                               |
| **G — agreement daily rate**           | **DEFERRED AND RECORDED**                                                      | Rate row emitted only for usage-based pricing. Accepted agreement figures correct. Signature pagination accepted for the tested fixture only.                                                                                                                                                                                                                                                                                                    |
| Driver-specific early handover refusal | **EVIDENCE OUTSTANDING**                                                       | Mapped and regression-covered; not owner-observed. Earlier booking-time Driver Availability acceptance is not transferable.                                                                                                                                                                                                                                                                                                                      |
| Deployment                             | **NOT AUTHORIZED**                                                             | Migration-first plan, writer quiescence, compatibility and recovery prepared. No push, remote migration, setting change or deployment performed.                                                                                                                                                                                                                                                                                                 |

## 2026-12-17 — MP026-DR-D R4.2 owner UAT reconciliation

| Item                                        | Status                                                                              | Notes                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DR-D R4.2 owner UAT                         | **RECONCILIATION COMPLETE — FINAL REMEDIATION SCOPE AND FORMAL ACCEPTANCE PENDING** | Both pricing paths committed exactly their accepted preview. RNT-2026-00038 $670.73 then $1,040.68; RNT-2026-00039 $956.68 then $1,177.39.                                                                                                                                                                                                                                                       |
| R4.1-01 Early handover                      | **ACCEPTED**                                                                        | Keep-price and reprice both exercised end to end, including re-acceptance after a rate change and extension at the negotiated rate.                                                                                                                                                                                                                                                              |
| R4.1-04 / -05 / -06 / -07 / -08 / -10 / -14 | **ACCEPTED**                                                                        | Adjusted obligation, original tax labels, account-transfer labels, keep-on-account, selected-charge credit, product pricing bases and actual last-returned date all reconciled in UAT.                                                                                                                                                                                                           |
| R4.1-09                                     | **ACCEPTED (carried)**                                                              | Previously accepted; correctly not retested.                                                                                                                                                                                                                                                                                                                                                     |
| R4.1-02                                     | **ACCEPTED (carried)**                                                              | Not exercised this round; no known discrepancy.                                                                                                                                                                                                                                                                                                                                                  |
| R4.1-15 Orphan-signature PDF                | **ACCEPTED FOR THIS FIXTURE**                                                       | Labels and lines together on page two of the RNT-2026-00039 agreement. No universal pagination correctness claimed.                                                                                                                                                                                                                                                                              |
| R4.1-17 Historical Reserved products        | **PARTIALLY ACCEPTED**                                                              | Add path accepted on RNT-2026-00037. Removal path did not move with it — see observation A.                                                                                                                                                                                                                                                                                                      |
| R4.1-11 Committed product restrictions      | **SUPERSEDED BY A**                                                                 | Restrictions active, but the boundary itself is the defect.                                                                                                                                                                                                                                                                                                                                      |
| **A — Reserved product commitment**         | **CONFIRMED DEFECT (lifecycle)**                                                    | `20261221100000` patched `rental_add_optional_product`, `app.capture_optional_product_line` and `rental_optional_product_preview` only. `app.guard_optional_product_reversal()` and `rental_optional_product_timeline` keep `(status='active' or now() >= starts_at)`, so protection is unremovable before handover and the UI asserts commencement. Manager correction pathway still available. |
| **E — Reissue preview eligibility**         | **CONFIRMED DEFECT (sequencing)**                                                   | `rental_invoice_reissue_preview` never calls `app.invoice_credit_plan`; attribution fires only at confirm, after a quote row is persisted. Safeguard intact; no incorrect financial outcome reachable. Does not contradict R4.1-17, which describes the Optional Products path.                                                                                                                  |
| **D — Preview subtotal labels**             | **CONFIRMED DEFECT (financial presentation)**                                       | `rentals.subtotal_minor` is base hire only; products land in `extras_minor`. Labelled "Subtotal before tax". Values correct and not duplicated. Frontend-only fix.                                                                                                                                                                                                                               |
| R4.1-03 Financial overview                  | **PARTIALLY SATISFIED**                                                             | Wrapping and tabular figures hold. Fixed `lg:grid-cols-4` against a variable metric count orphans Agency costs when `count mod columns == 1`. Auto-placement is the coherent fix.                                                                                                                                                                                                                |
| R4.1-12 Domain refusals                     | **PARTIALLY ACCEPTED**                                                              | Vehicle availability refusal and future-timestamp field message accepted. Driver-specific early-handover variant mapped and regression-covered but not owner-observed.                                                                                                                                                                                                                           |
| **B / F / G**                               | **PRESENTATION IMPROVEMENT — DEFERRED**                                             | Custody copy on three status-keyed surfaces; service-period label reading as coverage while facts are correctly preserved; agreement omitting the negotiated rate for non-usage-based pricing.                                                                                                                                                                                                   |
| R4.1-16 Advisory readiness                  | **DEFERRED**                                                                        | Roadmap-only, by decision.                                                                                                                                                                                                                                                                                                                                                                       |
| Remediation scope                           | **TWO COMMITS PROPOSED — NOT IMPLEMENTED**                                          | One additive migration (A1, A2, E; confirm-side gate retained) plus one frontend-only label fix (D). New regressions required for pre-handover removal, reissue preview eligibility and the subtotal labels.                                                                                                                                                                                     |

## 2026-12-17 — MP026-DR-D R4.2 frontend-only staging promotion

| Item                                     | Status                                                                       | Notes                                                                                                                                                                                                                                                                      |
| ---------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DR-D R4.2 staging release                | **STAGING PROMOTED AND OPERATIONALLY VERIFIED — TARGETED OWNER UAT PENDING** | `61258b3349…` → `eb94c5cc11861917b5526a54d65691f967224241`, non-force fast-forward. Application tree byte-identical to certified commit `f90c924a44c9e2a80613dc86d1cd5797494fa3d6`.                                                                                        |
| Frontend-only classification             | **ESTABLISHED BY DIFF**                                                      | Zero changes under `supabase/` outside tests; zero in CI, build scripts, dependencies, vite config or `index.html`. Two files reach the browser. Migration-first isolation procedure correctly not repeated.                                                               |
| Live migration parity                    | **208 / 0 / 0 / 0**                                                          | Verified fresh before and after the push from `supabase migration list --linked`; latest `20261223100000`.                                                                                                                                                                 |
| Hosted bundle identity                   | **SCOPED MATCH — WHOLE-SITE EQUIVALENCE NOT CLAIMED**                        | Hostinger rebuilds from branch. `errors-DAT7Fx7Z.js` and `env-B5obPimh.js` byte-match the certified artifact; entry, CSS and rental-detail chunks differ in hash with R4.2 content verified by marker.                                                                     |
| Early-handover quote security coverage   | **COVERED — EARLIER R4.2 GAP CLAIM WITHDRAWN**                               | Actor binding, expiry and direct fingerprint rejection at `concurrency/mp026-invoice-lifecycle.concurrency.test.ts:1087`; single-use and concurrent confirmation at `:1457`; no quote persisted on a refused rate at `:953`. All executed in the 7/7-file, 52/52-test run. |
| Future-timestamp tolerance               | **DELIBERATE, DOCUMENTED**                                                   | Client refuses beyond `now + 60 s`; the window exists for minute precision and clock skew. Inside it the server refuses, the refusal is actionable and field-attributed, no quote row is persisted, and confirmation stays disabled. No server validation bypassed.        |
| Regression inventory                     | **21 / 9 / 4 = 34**                                                          | `errors.test.ts` 21 (the earlier "20" is corrected), `HandoverDialog.test.tsx` 9, `driver-availability.test.ts` 4. Canonical 276 files, 5,650 tests.                                                                                                                       |
| R4.1-03, R4.1-15, fresh PDFs             | **VISUAL ACCEPTANCE PENDING**                                                | Not claimed resolved. Requires owner inspection on staging.                                                                                                                                                                                                                |
| Storage policy inventory, webhook ledger | **NOT RE-READ THIS RELEASE**                                                 | Needs a database credential this session does not hold. Unchanged by construction: no file under `supabase/` outside tests changed.                                                                                                                                        |

## 2026-12-17 — MP026-DR-D R4.2 consolidated remediation (local)

| Item                                    | Status                                                              | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R4.1-01 Early handover                  | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING**                   | The observed staging failure was a legitimate SQLSTATE 23P01 driver availability refusal, preserved unchanged. The amendment's own rental identity remains unconfirmed and was not inferred. A successful eligible early-handover UAT is still outstanding.                                                                                                                                                                                     |
| R4.1-12 Actionable domain errors        | **CONFIRMED IMPLEMENTATION DEFECT — CORRECTED — OWNER UAT PENDING** | No DR-D domain refusal was mapped in `src/lib/supabase/errors.ts`; all fell through to SQLSTATE fallbacks. Twenty-four mappings added, plus reconstruction of the driver conflict's driver, rental reference, vehicle and overlapping period from authorised server facts.                                                                                                                                                                      |
| Future-dated early handover             | **CONFIRMED IMPLEMENTATION DEFECT — CORRECTED**                     | Newly recorded. The client never refused a handover time later than now although the server does. Field-level refusal added, scoped to the early-handover amendment, with a clock that re-reads while the dialog is open.                                                                                                                                                                                                                       |
| Preview error-state coverage            | **CONFIRMED TEST COVERAGE GAP — CLOSED**                            | Newly recorded. `HandoverDialog.test.tsx` had set `isError: false` in every case, so the refusal path was untested in a suite of 5,616 tests.                                                                                                                                                                                                                                                                                                   |
| Full local certification                | **COMPLETE**                                                        | Canonical 276/276 files and 5,650/5,650 tests single-worker; inventory guard accounted for at the updated 5,650 baseline (file count unchanged at 276). Native PostgreSQL concurrency 7/7 files and 52/52 tests in an isolated disposable container. Complete ordered 208-migration replay, no new or modified migration. TypeScript, repository-wide ESLint (0 errors, 14 pre-existing warnings), changed-file formatting and whitespace pass. |
| Guarded staging artifact                | **PRODUCED — NOT DEPLOYED**                                         | 216 files, SHA-256 `0ec677c0a7de8863def295bb9f7c44c3367f04e1a2661d3f82990c93205c757e`, manifest project `yeklucfthspvejlkffln`, `noindex, nofollow, noarchive`, zero production references. Supersedes `b4958edd…` for this candidate.                                                                                                                                                                                                          |
| Early-handover quote lifecycle coverage | **RESIDUAL GAP — REPORTED**                                         | Actor binding, 15-minute expiry, single-use consumption and concurrent confirmation are verified in the deployed function source but have no direct automated test. Closing this is new coverage, not a regression correction, and needs a separate decision.                                                                                                                                                                                   |
| Remote verification                     | **OUTSTANDING**                                                     | `origin/staging` and live migration parity were read from a cached tracking reference last fetched 2026-12-13. Fresh authenticated verification is required before promotion and is not claimed here.                                                                                                                                                                                                                                           |
| Staging promotion                       | **NOT AUTHORIZED — NOT PERFORMED**                                  | Frontend-and-test change only; no migration is required. Promotion requires separate owner authorization.                                                                                                                                                                                                                                                                                                                                       |

The full R4.1-01 to R4.1-17 audit, the captured staging response and the regression inventory are in the DR-D implementation report. No staging preview or confirmation RPC was invoked, no staging record or configuration changed, nothing was pushed or deployed, and production was not accessed. DR-D is not formally closed.

## 2026-12-17 — MP026-DR-D R4.1 final operational status

| Work package                           | Current status                                                               | Evidence / next boundary                                                                                                                                                                                                                                                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DR-D R4.1 staging release              | **STAGING DEPLOYED AND OPERATIONALLY VERIFIED — TARGETED OWNER UAT PENDING** | Exact source `61258b3349fbeff4c4f87fcf85f9b7bffe83695e`; 208 migrations through `20261223100000`, zero pending/divergent/remote-only. Data API restored and read-only verified; Storage RLS and original 30-policy inventory intact; release barriers absent.                                                                |
| Early-handover quote-table security    | **REVIEWED — NO UNAUTHORIZED PATH FOUND**                                    | Private `app` table is not PostgREST-exposed (`Accept-Profile: app` returns `PGRST106`), grants no direct table rights to API roles, and is accessed only through actor/tenant/staff/billing-checked security-definer functions. Rental and actor FKs cascade during purge/deletion. RLS-off matches private-schema pattern. |
| Operational qualifications             | **RECORDED**                                                                 | Backup/recovery and Stripe delivery status are owner-attested; ledger has 6 applied + 2 ignored, no pending/processing/failures. Function invocation logs and Hostinger deployment records unavailable. Entry/style and five relevant chunks return HTTP 200; scoped asset comparison only.                                  |
| Integrated owner UAT and rendered PDFs | **PENDING — REQUIRED BEFORE FORMAL CLOSURE**                                 | Authenticate to staging and verify changed financial, early-handover, Optional Products and document flows. No DR-D closure implied.                                                                                                                                                                                         |

This final operational status supersedes the earlier local-only/promotion-required R4.1 row below. Marketing remains ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-17 — MP026-DR-D R4.1 final local certification

| Work package                                             | Current status                                                                                                                | Evidence / next boundary                                                                                                                                                                                                                               |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DR-D R4 staging release                                  | **DEPLOYED AND OPERATIONALLY VERIFIED — OWNER UAT PENDING**                                                                   | Prior deployed source `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`; do not conflate with the local R4.1 candidate.                                                                                                                                       |
| DR-D R4.1 local remediation                              | **LOCAL TECHNICAL CERTIFICATION COMPLETE — CONTROLLED STAGING PROMOTION AUTHORIZATION REQUIRED — TARGETED OWNER UAT PENDING** | Source `61258b3349fbeff4c4f87fcf85f9b7bffe83695e`; canonical 276/5,616, native PostgreSQL 7/52, TypeScript, lint, formatting, whitespace and guarded staging build PASS.                                                                               |
| Historical Reserved-rental Optional Products             | **REMEDIATED LOCALLY**                                                                                                        | `20261221100000` permits eligible additions before actual handover, starts new service prospectively for past scheduled starts, and fails safely on unsupported issued-invoice tax allocation. UI consolidates the rental-wide warning.                |
| Customer actual return / current obligation presentation | **REMEDIATED LOCALLY**                                                                                                        | `20261222100000` adds actual-return projection and security-invoker obligation view; old scheduled dates and original financial charges remain preserved.                                                                                              |
| R4.1-01 early-handover repricing                         | **REMEDIATED LOCALLY**                                                                                                        | Explicit keep-agreed or reprice choice; accepted rate bound to authoritative single-use quote; complete original/revised financial settlement preview; exact preview-to-commit rate consistency verified in PostgreSQL and frontend interaction tests. |
| Authenticated browser / rendered database PDFs           | **OWNER-APPROVED STAGING UAT DEFERRAL**                                                                                       | Local Docker/Auth and PDF visual limitations remain; actual integrated browser and rendered-document acceptance are required before closure.                                                                                                           |

The detailed R4.1-01 to R4.1-17 register and test/build evidence are in the existing DR-D implementation report. Three local migrations are unapplied relative to the previously verified 205-migration R4 staging baseline; no fresh live parity check was authorized. No shared staging migration, financial mutation, push, deployment or production access occurred. This local status does not replace the R4 deployed-staging record below. Authenticated browser and database-backed PDF visual acceptance remain targeted staging owner UAT. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-17 — MP026-DR-D R4 controlled staging release

| Work package                  | Current status                                                                 | Evidence / next boundary                                                                                                                                                                                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MP026-DR-D R4                 | **STAGING DEPLOYED AND OPERATIONALLY VERIFIED — INTEGRATED OWNER UAT PENDING** | 205 applied through `20261220100000`, zero pending/divergent/remote-only; exact source `cc82cd343e76a6a7a290aef0970ceadef85bb5ea` on `origin/staging`. Data API ON is owner-confirmed and read-only verified; Storage barriers absent and RLS/policy inventory intact. Focused authenticated owner UAT and actual database-backed PDF review remain. |
| MP-026 International Taxation | **COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED**                           | Preserved; unchanged.                                                                                                                                                                                                                                                                                                                                |
| Marketing                     | **ON HOLD**                                                                    | No Marketing worktree or release activity.                                                                                                                                                                                                                                                                                                           |
| WP8                           | **GATED**                                                                      | No activation.                                                                                                                                                                                                                                                                                                                                       |
| DR-A                          | **DEFERRED**                                                                   | No implementation.                                                                                                                                                                                                                                                                                                                                   |
| Production                    | **UNAUTHORIZED**                                                               | No access or deployment.                                                                                                                                                                                                                                                                                                                             |

The current DR-D release record supersedes the earlier Data API restoration-pending and 2026-12-16 local-only R4 statuses below. The detailed migration checksums, isolation observations and served-asset qualification are in the existing implementation report. DR-D is not formally closed.

## 2026-12-16 — MP026-DR-D R4 final local certification status

| Feature                                      | Status                                                                                                                          | Evidence                                                                                                                                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MP026-DR-D R4 local implementation           | **LOCAL TECHNICAL CERTIFICATION COMPLETE — CONTROLLED STAGING PROMOTION AUTHORIZATION REQUIRED — INTEGRATED OWNER UAT PENDING** | Source `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`; replacement, atomic early handover and frozen optional-product extension after repricing. No shared staging changes.                             |
| Canonical / inventory                        | **PASS**                                                                                                                        | Final full run and inventory guard: 274/274 files, 5,603/5,603 tests, baseline accounted. Two earlier worker-start retries are superseded by this complete run.                                     |
| Real PostgreSQL and migration chain          | **PASS**                                                                                                                        | 205/205 disposable migrations; concurrency 7 files / 49 tests, including the sequential early-handover → extension correction.                                                                      |
| Static checks and build                      | **PASS**                                                                                                                        | TypeScript; ESLint 0 errors / 14 existing warnings; changed-file formatting and whitespace; guarded artifact 216 files, SHA-256 `3bd2d83686cf03b636a6f2a06fee2d6e9e57cc0fcb9c2e7f3e7006556c2992c2`. |
| Integrated browser / rendered PDF acceptance | **OWNER-APPROVED STAGING UAT DEFERRAL**                                                                                         | Six synthetic snapshot PDFs are text-checked only; authenticated integrated browser and actual DB-backed rendered documents remain required before formal DR-D closure.                             |
| Handover/completion readiness                | **PROPOSAL ONLY — NOT IMPLEMENTED**                                                                                             | Advisory proposal remains deferred; no new payment, invoice, signature, agreement or deposit gate authorized.                                                                                       |

Staging source baseline supplied by owner: `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`; approved project `yeklucfthspvejlkffln`. Five migrations remain locally pending against the owner-supplied 200-version staging baseline; live staging was not checked. This final row supersedes interim R4 `IN PROGRESS` and `BLOCKED` labels. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized. See the current R4 section of the existing DR-D implementation report.

## 2026-12-16 — MP026-DR-D R3 historical disposition (superseded)

| Feature                                     | Status                                                        | Evidence                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MP026-DR-D R3 Optional Products remediation | **BLOCKED — EXACT TECHNICAL REQUIREMENTS REMAIN; LOCAL ONLY** | Source `d814d0d3f95ae6c26dd4c8d0f9f139d8b078b8dc`; credit intent/provenance and adjusted obligation implemented locally; migration `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql` unapplied. Safe concession-preserving invoice replacement, atomic early handover and authoritative extension preview remain incomplete. See R3 section of the existing implementation report. |
| Standalone customer-credit settlement       | **PARTIALLY IMPLEMENTED — REPLACEMENT FAILS CLOSED**          | Durable new credit intent; historical credits remain `historical_unknown`; settlement/refund use adjusted obligation; unsupported invoice replacement cannot carry the concession safely.                                                                                                                                                                                                  |
| Early handover amendment                    | **POLICY APPROVED — IMPLEMENTATION OPEN**                     | Require committed schedule/pricing/product/availability amendment before handover; no atomic operation or preview yet.                                                                                                                                                                                                                                                                     |
| Extension financial preview                 | **TECHNICAL REMEDIATION OPEN**                                | Full quote is not yet bound to the server commit operation.                                                                                                                                                                                                                                                                                                                                |
| Handover/completion readiness               | **PROPOSAL ONLY — NOT IMPLEMENTED**                           | Advisory checklist only; no new payment, document, signature or deposit gate authorized.                                                                                                                                                                                                                                                                                                   |

Verification: focused UI suites 43/43; focused affected database/document suites 141/141; final canonical suite 274/274 files / 5,596/5,596 tests and inventory guard PASS; real PostgreSQL concurrency 7 files / 31 tests; TypeScript PASS; ESLint 0 errors / 14 existing warnings; changed source/test formatting and Git whitespace PASS. The guarded staging build was blocked before compilation because `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` were absent from the executing process. No staging mutation, migration, push or deployment occurred. MP-026 taxation remains accepted; Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-16 — MP026-DR-D R2 historical disposition

| Feature                                     | Status                                                                            | Evidence                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MP026-DR-D R2 Optional Products remediation | **BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED; LOCAL ONLY** | Local R2 fixes cover booking keep/reprice sequencing, negotiated-rate preservation, explicit credit scope, lifecycle feedback and frozen pricing-basis timeline labels. Migration `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` is unapplied. Canonical suite 273/5,580; PostgreSQL concurrency 7/31; guarded build 216 files. See existing DR-D implementation/certification report. |
| R2 credit-note settlement intent            | **SUPERSEDED — OWNER POLICY APPROVED IN R3**                                      | R3 distinguishes standalone obligation-reducing customer credit from invoice-replacement credit and charge-ledger correction; safe replacement representation remains technically open.                                                                                                                                                                                                     |
| R2 early handover pricing                   | **SUPERSEDED — OWNER POLICY APPROVED IN R3; IMPLEMENTATION OPEN**                 | Early handover requires an explicit schedule/pricing/product amendment before handover; atomic implementation remains open.                                                                                                                                                                                                                                                                 |
| R2 authoritative extension preview          | **TECHNICAL REMEDIATION OPEN**                                                    | Current base preview and server product/tax commit do not share an authoritative quote contract.                                                                                                                                                                                                                                                                                            |
| Handover/completion readiness               | **PROPOSAL ONLY — NOT IMPLEMENTED**                                               | Advisory four-stage checklist; no new payment, document, signature or deposit gate authorized.                                                                                                                                                                                                                                                                                              |

This R2 section is historical. R2 superseded the R1 “owner UAT pending” label at its time; the R3 status above is now current. R1 deployed staging state and accepted owner observations are preserved. No R2 or R3 staging changes occurred. Marketing remains ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

**R2 status when recorded (historical): BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED.** Local R2 source `bf44cb1bd90be36b1b907575ca0b50d8114bb1e1`; migration `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` is unapplied. R1 staging source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` and owner UAT evidence remain preserved. The owner decisions were resolved in R3; current technical blockers are listed above. Production unauthorized; Marketing ON HOLD; WP8 GATED; DR-A deferred.

| Feature                                               | Status                                                                                                                 | Evidence                                                                                                                                                      |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Maintenance Management                                | Corrective integration implemented; migrations applied; live entrypoint published and authenticated acceptance pending | `977e32e`, `20261125120000_maintenance_fleet_status_integration.sql`                                                                                          |
| Driver availability                                   | Manual acceptance 9/9 PASS; independent concurrency outstanding                                                        | Prior staging evidence                                                                                                                                        |
| Incident Management                                   | Preserved                                                                                                              | Staging baseline                                                                                                                                              |
| Billing                                               | Preserved                                                                                                              | Base `112cc994`                                                                                                                                               |
| Rental Financial Adjustments                          | **FUNCTIONALLY ACCEPTED — CLOSED** (scenarios 30-35)                                                                   | `Reports/PEVVY_RENTAL_FINANCIAL_ADJUSTMENTS_IMPLEMENTATION.md`                                                                                                |
| MP-026 Invoice lifecycle, credit and Void eligibility | **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**                                                             | `Reports/PEVVY_MP026_FINAL_CLOSURE_REPORT.md`; accepted staging SHA `22bffd9f0442e710d432e3f114d71da941415266`; migrations `20261206100300`, `20261206100400` |
| MP-026 International Taxation                         | **COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED**                                                                   | `Reports/PEVVY_MP026_INTERNATIONAL_TAXATION_FINAL_OWNER_UAT_ACCEPTANCE_REPORT.md`; source `ee6653a8175f295a4c236824215049b04b96eb83`; targeted acceptance 8/8 |

Roadmap identifiers P3-05 (maintenance work orders), P3-06 (repair expenses),
and P3-07 (vehicle downtime) are implemented locally and database-validated;
manual staging acceptance remains open. P0-02 and P0-04 remain gated by their
existing production-readiness requirements.

## Post-MP-026 roadmap reconciliation — 2026-12-11

| Requirement                                                           | Status                                                                             | Evidence / placement                                                                                                                                                                                                          |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MP-026 invoice lifecycle, credit and Void eligibility                 | **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**                         | `Reports/PEVVY_MP026_FINAL_CLOSURE_REPORT.md`; accepted staging SHA `22bffd9f0442e710d432e3f114d71da941415266`                                                                                                                |
| `MP026-DR-A` Customer Rental Eligibility & Do Not Rent                | **DEFERRED — ARCHITECTURE ASSESSED, NOT IMPLEMENTED**                              | Post-MP-026 assessment; WP9 Rental Exceptions or separately authorized Core Product package                                                                                                                                   |
| `MP026-DR-B` International Tax Configuration & Charge Tax Integration | **DEFERRED — ARCHITECTURE ASSESSED, NOT IMPLEMENTED**                              | Backward-compatible multi-tax foundation; ordinary, cancellation and no-show charges use one shared tax contract                                                                                                              |
| `MP026-DR-C` Financial Document Tax Compliance                        | **DEFERRED — ARCHITECTURE ASSESSED, NOT IMPLEMENTED**                              | Extend immutable contract/invoice/credit-note snapshots with explicit product and tax components                                                                                                                              |
| `MP026-DR-D` Agency Products & Fees Catalogue                         | **LOCAL IMPLEMENTATION — TECHNICAL CERTIFICATION PARTIAL; STAGING NOT AUTHORIZED** | Phase 1 local catalogue and staff rental integration are in progress; see `../Reports/PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md`. The accepted staging baseline and taxation closure are unchanged. |

Assessment: `Reports/PEVVY_INTERNATIONAL_TAX_PRODUCTS_AND_FINANCIAL_ARCHITECTURE_ASSESSMENT.md`. The prior independent cancellation/no-show tax-settings proposal is superseded. Marketing remains **ON HOLD**, production **UNAUTHORIZED**, and WP8 **GATED** pending separate owner authorization. These rows do not activate a work package or authorize implementation.

## 2026-12-11 — MP026-DR-B2 charge-level tax integration

Under separate owner authorization, DR-B2 is implemented and locally technically
certified in source candidate `e9ab3adad07fea920e0b16acd07eb78f212ce566`. The
existing rental line ledger remains authoritative; selected tax identities resolve
server-side to immutable versions and signed line tax snapshots. Ordinary charges,
new rentals, cancellation fees, no-show fees, system-generated amendments and
reversals use the shared server contract, with legacy compatibility preserved.

Evidence is 265/265 test files and 5,500/5,500 tests PASS, DR-B2 4/4 PASS, focused
compatibility/security/permission/purge 211/211 PASS, disposable PostgreSQL
concurrency 5 files/26 tests PASS, TypeScript PASS, ESLint 0 errors and 14 existing
warnings, changed-file formatting PASS and whitespace PASS. The guarded build is
blocked by absent approved local staging inputs. Report:
`Reports/PEVVY_MP026_DR_B2_CHARGE_TAX_INTEGRATION_IMPLEMENTATION_REPORT.md`.

DR-B2 is **PASS locally / BLOCKED and NOT AUTHORIZED for staging deployment**. No
push, hosted migration, production, Marketing, Edge Function or WP8 action occurred.
Marketing remains ON HOLD, production remains UNAUTHORIZED and WP8 remains GATED.

The approved architecture now derives maintenance-related effective vehicle
status from maintenance records and operational restrictions, not a standalone
manual maintenance toggle. Incident Details provides the primary Create
maintenance workflow; incident association remains optional.

## Maintenance acceptance remediation — 2026-11-26

| Feature                      | Status                                                                                            | Evidence                                                           |
| ---------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Maintenance Management       | Acceptance failures remediated in source; staging deployment blocked; owner acceptance not re-run | `ac9f48f`, `20261125130000_maintenance_acceptance_remediation.sql` |
| Standard rental lifecycle    | Availability regression corrected; 14 previously failing tests now pass                           | `supabase/tests/maintenance-acceptance.test.ts`                    |
| Vehicle operational status   | No longer editable; restrictions applied and released by named actions                            | `app.guard_vehicle_status`                                         |
| Account closure              | Extended to maintenance and incident tables and their three private buckets                       | `supabase/tests/account-closure-purge.test.ts`                     |
| Driver availability          | Manual acceptance 9/9 preserved; independent concurrency outstanding                              | Unchanged by this package                                          |
| Incident Management          | Reverse relationship, resolution warning and lifecycle independence completed                     | `RelatedMaintenance.tsx`                                           |
| Billing                      | Preserved; eleven ungated write RPCs reported, not changed                                        | Owner decision outstanding                                         |
| Rental Financial Adjustments | **ACCEPTED — CLOSED**                                                                             | Scenarios 30-35                                                    |

The owner's acceptance baseline of 11 passed, 11 failed and 4 pending is the
historical record and is not superseded by any automated result here.

## Maintenance Management — 2026-11-26

| Field               | Value                                                            |
| ------------------- | ---------------------------------------------------------------- |
| Status              | Deployed to staging; **awaiting owner manual acceptance**        |
| Staging commit      | `caf6cd1452ed1060e010ebdd1f30daf737f364eb`                       |
| Migration           | `20261125130000_maintenance_acceptance_remediation.sql`, applied |
| Automated coverage  | `supabase/tests/maintenance-acceptance.test.ts`, 22 tests        |
| Acceptance baseline | 11 passed / 11 failed / 4 pending — **unchanged, not re-run**    |
| Production          | NO-GO                                                            |

Related: incident/maintenance integration, vehicle restriction actions
(`vehicle_take_off_road`, `vehicle_return_to_service`,
`vehicle_resolve_legacy_maintenance`), preventive servicing, maintenance documents and
expense links, and the CSV import restriction safeguard.

## Preventive servicing deployment closure — 2026-11-26

| Area                         | State                                                                                  | Evidence                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Preventive servicing         | Correction deployed to staging; **scenario 19 awaiting owner acceptance**              | `dd01c82`, `20261126120000_maintenance_service_plan_advancement.sql` applied |
| Maintenance dashboard        | Deployed; downtime tile operational; **scenario 28 awaiting owner acceptance**         | `maintenance_fleet_downtime` live, `42501` probe                             |
| Fleet CSV export             | `Next service` column now reads the authoritative plan; contract unchanged, 33 columns | `src/features/vehicles/export.ts`, 7 new tests                               |
| Migration ledger             | 141 local / 141 applied / zero drift                                                   | `supabase migration list --linked`                                           |
| Rental Financial Adjustments | **ACCEPTED — CLOSED**                                                                  | Scenarios 30-35                                                              |

| Field               | Value                                                         |
| ------------------- | ------------------------------------------------------------- |
| Status              | Deployed to staging; **awaiting owner manual acceptance**     |
| Staging commit      | `dd01c82c2e1da56edcb143c9186d9b6f3feae323`                    |
| Deployed artifact   | `e4c58644…`, 199 files, verified by content                   |
| Acceptance register | 26 passed / 1 failed / 0 untested — **unchanged, not re-run** |
| Production          | NO-GO                                                         |

The owner's acceptance baseline of 11 passed, 11 failed and 4 pending remains the
historical record and is not superseded by any automated result here.

## Maintenance Management — FUNCTIONALLY ACCEPTED, CLOSED (2026-11-26)

| Field                   | Value                                                                |
| ----------------------- | -------------------------------------------------------------------- |
| Status                  | **FUNCTIONALLY ACCEPTED — CLOSED**                                   |
| Owner final acceptance  | **28 scenarios / 28 passed / 0 failed / 0 pending**, no observations |
| Last two confirmed      | Scenario 19 preventive servicing; scenario 28 dashboard              |
| Accepted staging commit | `131ac9a0fbb8f82787c0a17079d042c7c5bb37d0`                           |
| Migrations              | through `20261126120000`, 141 applied, zero drift                    |
| Scope                   | **Frozen** — not reopened without an identified regression           |
| Production              | **NO-GO** — functional acceptance is not deployment authorization    |

| Area                                    | State                 | Evidence                                                        |
| --------------------------------------- | --------------------- | --------------------------------------------------------------- |
| Authoritative service plan architecture | Accepted              | `src/lib/compliance/service.ts`, `maintenance_set_service_plan` |
| Maintenance Management dashboard        | Accepted              | scenario 28 PASS                                                |
| Maintenance expense integration         | Accepted              | preserved through the servicing work                            |
| Fleet availability integration          | Accepted              | `app.maintenance_restriction_range`                             |
| Incident Management dashboard           | **Next package**      | design reference: the accepted Maintenance dashboard            |
| Rental Financial Adjustments            | **ACCEPTED — CLOSED** | Scenarios 30-35                                                 |

The owner's interim 11 passed / 11 failed / 4 pending baseline is superseded by this final
acceptance and is preserved as history in `Handoff/KNOWN_ISSUES_AND_ACCEPTANCE.md`.

## Incident Management dashboard — 2026-11-26

| Field                           | Value                                                          |
| ------------------------------- | -------------------------------------------------------------- |
| Status                          | Deployed to staging; **scenario 29 awaiting owner acceptance** |
| Staging commit                  | `b163cc63d3375d4e606e152d5a1e48cabb21fb7a`                     |
| Deployed artifact               | `ff41ee11…`, 199 files, verified by content                    |
| Migration                       | **none** — frontend only                                       |
| Accepted incident functionality | **not reopened**                                               |
| Production                      | NO-GO                                                          |

| Area                         | State                                                                    | Evidence                                    |
| ---------------------------- | ------------------------------------------------------------------------ | ------------------------------------------- |
| Incident dashboard summary   | Six figures, period vs current state distinguished                       | `src/features/incidents/dashboard.ts`       |
| Incident records table       | Eight columns, business identifiers, responsive                          | `IncidentTable.tsx`                         |
| Search and filtering         | Reference, vehicle, rental, customer, free text; seven filters; All time | `IncidentToolbar.tsx`                       |
| Maintenance integration      | Counts per incident, outstanding flagged, lifecycles independent         | `fetchIncidentMaintenanceLinks`             |
| Tenant isolation             | Proved in both directions for both new reads                             | `supabase/tests/incident-dashboard.test.ts` |
| Rental Financial Adjustments | ****ACCEPTED — CLOSED****                                                | Scenarios 30-35                             |

## Incident Management — FUNCTIONALLY ACCEPTED, CLOSED (2026-11-26)

| Field                   | Value                                                             |
| ----------------------- | ----------------------------------------------------------------- |
| Status                  | **FUNCTIONALLY ACCEPTED — CLOSED**                                |
| Owner result            | **Scenario 29 PASS**, 13/13 verification items, no observations   |
| Accepted staging commit | `b163cc63d3375d4e606e152d5a1e48cabb21fb7a`                        |
| Deployed artifact       | `ff41ee11…`, 199 files, verified by content                       |
| Migration               | **none** — frontend only                                          |
| Scope                   | **Frozen** — not reopened without an identified regression        |
| Production              | **NO-GO** — functional acceptance is not deployment authorization |

| Area                                      | State                                              |
| ----------------------------------------- | -------------------------------------------------- |
| Maintenance Management                    | ACCEPTED — CLOSED, 28/28, frozen                   |
| Incident Management incl. dashboard       | ACCEPTED — CLOSED, scenario 29 at 13/13, frozen    |
| Driver availability / conflict prevention | Accepted 9/9; independent concurrency still a gate |
| Rental Financial Adjustments              | ****ACCEPTED — CLOSED** (scenarios 30-35)**        |

## Final hardening corrections — 2026-11-27

| Item                                        | State                                       |
| ------------------------------------------- | ------------------------------------------- |
| Rental return recorded once                 | **Corrected**, not applied                  |
| Return correction workflow                  | **Does not exist.** Owner decision required |
| Amendment revision scheme                   | **Verified, no defect**                     |
| Deterministic evidence enforcement          | **Covered**                                 |
| `incident_update` six conditions            | **Verified behaviourally**                  |
| Maintenance link visible on expense screens | **Corrected**, not applied                  |
| Maintenance expense integrity coverage      | **Added** — there was none                  |
| Hosted read-only preflight                  | **Performed**, nothing written              |
| Fresh guarded staging build                 | **Blocked** on the staging publishable key  |
| WP5–WP10 definitions                        | **Preserved in full**                       |
| Work Package 5                              | **Not begun**                               |

## Staging release — 2026-11-28

| Item                      | State                                               |
| ------------------------- | --------------------------------------------------- |
| Five hardening migrations | **APPLIED to hosted staging**, 148/148, zero drift  |
| Hosted verification       | **73 checks passed**                                |
| Published commit          | `5198e0e` on `origin/staging`                       |
| Deployed site             | verified as this release, 174 files, no credentials |
| Owner manual acceptance   | **outstanding — six checks**                        |
| Work Package 5            | **not begun**                                       |
| Production                | **NO-GO**                                           |

## WP5 — Security Deposit Management — 2026-11-28

| Item                                                | State                 |
| --------------------------------------------------- | --------------------- |
| Required deposit, agency default                    | **Already existed**   |
| Deposit collection, full and partial, multiple      | **Already existed**   |
| Held balance, authoritative and concurrency-safe    | **Already existed**   |
| Refund, with over-refund refused                    | **Already existed**   |
| **Deposit deduction against a charge**              | **Added**             |
| **Gross collected / applied / refunded**            | **Added**             |
| **Refund authorization separate from payment**      | **Added**             |
| **Derived settlement status (11 states)**           | **Added**             |
| **Per-charge deduction ceiling**                    | **Added**             |
| **Charge-reversal integrity**                       | **Added**             |
| **Internal transfers excluded from cash reporting** | **Added**             |
| **Agency-level unsettled deposit list**             | **Added**             |
| **Deposit panel in the Financials tab**             | **Added**             |
| **PaymentDialog `agreed − held` defect**            | **Corrected**         |
| Per-charge payment allocation                       | **WP7, not built**    |
| Accrual revenue recognition for applied deposits    | **WP8, not answered** |
| Hosted application                                  | **Not applied**       |
| Owner acceptance                                    | **Not performed**     |

## WP5 — deployed to staging — 2026-11-28

| Item                                             | State                                                   |
| ------------------------------------------------ | ------------------------------------------------------- |
| Five migrations                                  | **APPLIED**, 153 / 153, zero drift                      |
| Hosted structural verification                   | **47 of 48** — one finding below                        |
| Hosted behavioural verification                  | **33 of 33**, as real signed-in roles                   |
| Published commit                                 | `86542e6` on `origin/staging`                           |
| Deployed site verified as this release           | **yes**, six markers, 174 files, zero fallbacks         |
| Deployed artifact scan                           | **clean** — no production reference, no credentials     |
| Unused write grants on `rental_deposit_releases` | **open** — RLS denies writes; needs a `revoke`          |
| Hosted cross-tenant probe                        | **not run** — RLS hid the other agency; covered locally |
| Visual / responsive verification                 | **not performed by anyone**                             |
| Owner acceptance                                 | **not performed**                                       |
| WP6                                              | not begun                                               |

## WP5 — owner acceptance, first pass — 2026-11-28

| Scenario                | Result                                   |
| ----------------------- | ---------------------------------------- |
| 1 — No deposit required | **PASS**                                 |
| 2 — Deposit collection  | **BLOCKED**, remediated, awaiting retest |
| 3–10                    | not tested                               |

**Defect found by acceptance:** the deposit panel shipped with **no actions wired**, so
collection, application, authorization, refund recording and cancellation were all
unreachable. Corrected; no database change. The verification that preceded it asserted what
the panel displayed and never that an operator could act on it.

## 2026-12-11 — MP026-DR-B1 controlled local certification addendum

The earlier `MP026-DR-B` row records the status at the time of the architecture assessment.
Under the separately authorized `MP026-DR-B1 International Tax Foundation` directive, the
foundation is now **implemented and locally certified** on `integration/master-roadmap`; it
is **not deployed to staging** and does not activate the remaining DR-B2 charge-level
integration.

Evidence and implementation report:
`Reports/PEVVY_MP026_DR_B1_INTERNATIONAL_TAX_FOUNDATION_IMPLEMENTATION_REPORT.md`.
The local candidate provides agency-owned exact `rate_ppm` tax definitions, immutable
versions, guarded configuration RPCs/UI, line-item snapshot infrastructure and
backward-compatible DR-B2 stop conditions. Final local evidence is 264/264 test files and
5,496/5,496 tests PASS, with 8 focused files/247 tests and 5 PostgreSQL concurrency
files/26 tests PASS. Staging remains separately unauthorized; Marketing is ON HOLD,
production is UNAUTHORIZED and WP8 is GATED. DR-B2, DR-B3 and DR-D remain deferred and
require their own owner authorization.

## 2026-12-12 — MP026-DR-B3 International Tax Document Integration

| Requirement                                                               | Status                            | Evidence                                                                                                                    |
| ------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Authoritative multi-tax document facts and immutable historical snapshots | IMPLEMENTED AND LOCALLY CERTIFIED | DR-B3 migration, 4/4 database integration tests, invoice/contract PDF assertions                                            |
| Rental Financials, booking conversion and document presentation           | IMPLEMENTED AND LOCALLY CERTIFIED | Component tests, booking conversion and canonical regression suite                                                          |
| Full credit-note historical attribution                                   | IMPLEMENTED AND LOCALLY CERTIFIED | Exact full-credit regression; partial multi-tax credit remains fail-closed                                                  |
| Partial multi-tax credit allocation                                       | BLOCKED BY OWNER DECISION         | Requires an approved DR-C allocation policy                                                                                 |
| Coordinated staging release                                               | BLOCKED / NOT AUTHORIZED          | Hosted migration, authenticated staging verification, browser/manual acceptance and owner release authorization remain open |

Source candidate: `5ca78d4`. Local certification evidence is 266/266 test files,
5,509/5,509 tests, DR-B3 PostgreSQL integration 4/4, DR-B3 real-PostgreSQL
concurrency 2/2, TypeScript PASS, ESLint 0 errors/14 warnings, and guarded local
staging artifact verification PASS. Marketing remains ON HOLD, production is
UNAUTHORIZED, WP8 is GATED and DR-D remains deferred. No hosted migration,
deployment or push occurred. Full evidence is in
`Roadmap/Reports/PEVVY_MP026_DR_B3_INTERNATIONAL_TAX_DOCUMENT_INTEGRATION_AND_CERTIFICATION_REPORT.md`.

## 2026-12-12 — MP026-DR-B3-R1 review remediation reconciliation

Independent review findings were remediated in source commit `34315f1`. The
final local gate is **PASS for the exercised scope**: 266/266 test files and
5,518/5,518 tests, all files accounted for by the test-run integrity check,
DR-B3 integration 12/12, TypeScript PASS, ESLint PASS, and supported-file
formatting/whitespace PASS. Mutation-oriented tax helpers are private,
tax-selection reads are invoker-scoped under tenant RLS, credit-note source
boundaries are enforced, and tax snapshots are deleted declaratively with their
line.

Full DR-B3 certification remains **PARTIAL / BLOCKED**: only 2/10 DR-B3
concurrency families were exercised, and browser, raster-PDF, hosted migration,
authenticated staging acceptance and owner release authorization remain open.
Staging is **BLOCKED / NOT AUTHORIZED**; no push, hosted migration or deployment
occurred. See
`Roadmap/Reports/PEVVY_MP026_DR_B3_INTERNATIONAL_TAX_DOCUMENT_INTEGRATION_AND_CERTIFICATION_REPORT.md`.

## International taxation clearance — 12 December 2026

**BLOCKED** at local source 2b203f9ea8c5964d8e465fb3138f86a1460952c1. Replacing a previously partially credited invoice exhausted gross value without attributable tax. DR-C owner decision and retest required. The partial multi-tax refusal remains mandatory. Five migrations pending, no promotion or hosted change. See Roadmap/Reports/PEVVY_INTERNATIONAL_TAXATION_FINAL_STAGING_RELEASE_CLEARANCE_REPORT.md.

MP-026 CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS. Marketing ON HOLD. WP8 GATED. DR-D deferred. Production UNAUTHORIZED.

## 2026-12-12 · MP026-DR-C1 credit allocation and replacement

MP-026 remains CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS. DR-B1, DR-B2 and DR-B3 are locally implemented. C1 source `b464391448b91ac77fdb64ee7519801af2627109` supports positive line allocation, successive partial credits and exact residual replacement. Canonical 267 files / 5526 tests and separate PostgreSQL concurrency 6 files / 28 tests passed. Guarded local staging build passed. Six migrations remain pending.

**BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED**. Historical partial credits without original tax attribution still prevent ordinary replacement. Signed and zero-net handling requires owner direction. Final review and authenticated UAT remain release gates. See `Roadmap/Reports/PEVVY_MP026_DR_C1_CREDIT_ALLOCATION_AND_REPLACEMENT_INTEGRITY_REPORT.md`.

DR-C2 financial document compliance deferred. DR-D Products & Fees Catalogue deferred until the taxation release checkpoint. Terminal 2 and Marketing ON HOLD. WP8 GATED. Production UNAUTHORIZED. No push, hosted migration, deployment or staging acceptance. Await separate controlled staging authorization.

## DR-C1 staging clearance status — 2026-12-12

**BLOCKED** pending currency-specific signed-line assessment, effective staging write gate and owner recovery risk acceptance/operator. Historical credit cohort is fully credit-exhausted per owner aggregate results. Prior restore validation could not be substantiated. See `../Reports/PEVVY_MP026_DR_C1_FINAL_OWNER_POLICY_AND_STAGING_CLEARANCE_REPORT.md`.

## DR-C1 final financial cohort — 2026-12-13

Six confirmed USD negative-line invoices have 151000 minor units remaining and incomplete attribution. Two tax-component flags need privacy-safe classification. The broader 12-candidate screen includes six not confirmed as negative-line records. Global staging write isolation, recovery operator and explicit synthetic-data recovery risk acceptance remain open. See `../Reports/PEVVY_MP026_DR_C1_FINAL_OWNER_POLICY_AND_STAGING_CLEARANCE_REPORT.md`.

## DR-C1 final clearance continuation — 2026-12-13

| Gate                                 | Status                                 | Evidence / remaining action                                                                                                                                                                                                                                                 |
| ------------------------------------ | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1/B2/B3/C1 source certification     | **PASS locally; retained**             | Candidate `b464391448b91ac77fdb64ee7519801af2627109`; 267 regression files / 5,526 tests; 28 PostgreSQL concurrency tests; guarded staging build PASS; six migrations pending. No repeat run.                                                                               |
| Targeted financial classification    | **PARTIAL / BLOCKED**                  | Six actual USD negative-line invoices confirmed; two component-tax flags and the other six broad-screen invoices need owner execution of the privacy-tokenized query. No historical records or tax components may be reconstructed.                                         |
| Historical credit/replacement limits | **QUALIFIED / ENFORCED**               | No further credit beyond remaining gross; unattributed prior credits remain blocked absent original evidence; partial signed/zero/discount line allocation requires complete original line/component facts; full/residual correction only where attribution is established. |
| Synthetic staging recovery           | **PROPOSED / OWNER DECISION REQUIRED** | Daily physical backups, no paid PITR, accepted synthetic loss window, Storage exclusion; prior restore validation unverified. Name operator and accept policy. Production recovery is separate.                                                                             |
| Temporary staging write isolation    | **NOT ACTIVATED / BLOCKED**            | Supabase Data API disable is the smallest candidate control after live inventory; verify scheduled/direct writers and Edge Function database failures. Hostinger auto-deployment pause is deployment-only.                                                                  |
| Staging deployment                   | **BLOCKED / NOT AUTHORIZED**           | Owner query, recovery decisions, live infrastructure verification, controlled isolation authorization/verification, hosted UAT, and separate deployment authorization remain outstanding. Terminal 2 ON HOLD.                                                               |

## Final owner policy and infrastructure status — 2026-12-13

| Gate                                       | Status                                           | Evidence / remaining action                                                                                                                                                                                                                                                                             |
| ------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Targeted 12-invoice financial screening    | **COMPLETE; OWNER ACCEPTED WITH QUALIFICATIONS** | Six negative-line invoices and six without negative lines; combined gross 472600, tax 72100, net 400500 minor units; prior credits zero. Two component-tax flags remain unresolved, not reconciled. No repeat broad audit.                                                                              |
| Historical credit/replacement restrictions | **OWNER APPROVED FOR SYNTHETIC STAGING**         | Preserve issued records and financial facts; refuse unsupported partial allocation; full credit/replacement only with established original attribution; no fabricated/reconstructed tax facts or historical mutation. Include representative refusal in hosted UAT. Not production compliance approval. |
| Synthetic staging recovery policy          | **OWNER APPROVED; LIVE EVIDENCE OPEN**           | Daily physical backup, no paid PITR, potential synthetic loss after selected point, Storage objects excluded; prior restore validation unverified. Verify current backup/retention/target and owner operator permissions plus any second approver. Production recovery separate.                        |
| Supabase infrastructure inventory          | **PARTIAL / BLOCKED**                            | Project ref verified; six Edge Functions deployed; pg_cron/pg_net and application cron jobs absent. Function source parity, external schedule target, direct/dormant writers and current Data API control state unverified.                                                                             |
| Temporary write isolation                  | **NOT ACTIVATED / NOT YET PROVEN EFFECTIVE**     | Data API OFF is the smallest documented database REST/RPC barrier but does not stop Edge Function routes, Auth, Storage, direct PostgreSQL or external effects. Verify/contain all writers and test before later authorized use.                                                                        |
| Hostinger deployment controls              | **UNVERIFIED**                                   | Dashboard unavailable. Verify staging identity, repo/branch, deployed source, auto-deploy, exact certified artifact promotion, rollback, cache purge and owner permissions.                                                                                                                             |
| Staging deployment and hosted UAT          | **BLOCKED / NOT AUTHORIZED**                     | Separate isolation/deployment authorization, current recovery evidence, writer controls, six migrations, schema/security/invariant verification, artifact provenance, synthetic UAT and formal owner acceptance remain.                                                                                 |

See `../Reports/PEVVY_MP026_DR_C1_FINAL_OWNER_POLICY_AND_STAGING_CLEARANCE_REPORT.md` for the exact runbook and consolidated owner dashboard checklist. Certified source `b464391448b91ac77fdb64ee7519801af2627109` and retained B1/B2/B3/C1 certification remain unchanged; 267 regression files, 5,526 passing tests, 28 PostgreSQL concurrency tests, guarded staging build PASS, six migrations pending. No application source, hosted control, migration or deployment changed. Terminal 2 ON HOLD; Production UNAUTHORIZED; Marketing ON HOLD; WP8 GATED.

## Controlled taxation staging deployment preflight — 2026-12-13

**BLOCKED BEFORE ISOLATION.** The certified source `b464391448b91ac77fdb64ee7519801af2627109` is fast-forward from the verified staging baseline; six pending migrations and latest available physical backup were verified. Five active Edge Function bundles match local source; `billing` has a narrow wrapper/error-path difference. Account-closure scheduled workflow targets a non-staging project. Auth signup and authenticated Storage object mutations remain outside the Data API barrier; temporary reversible controls and verification are specified in the final clearance report. The served staging HTML responds but does not reveal the Supabase project ref; verify Hostinger build environment. No isolation, migration, push or deployment occurred.

## Controlled taxation staging release result — 2026-12-13

| Gate                            | Status                                           | Result / remaining action                                                                                                                                                                                                           |
| ------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Temporary isolation             | **ACTIVE; CONTROLLED REOPENING PENDING**         | Data API OFF; signup restrictions retained; named restrictive Storage INSERT/UPDATE/DELETE policies active. Anonymous REST/Storage and synthetic public-booking probes failed before data/external effects; no active transactions. |
| Six migrations                  | **APPLIED / IN PARITY**                          | Exact approved order applied; linked migration list has zero pending. Targeted schema, grants, RLS and key RPC privileges verified. Historical financial records were not rewritten by migration installation.                      |
| Certified source promotion      | **PUSHED**                                       | Non-force push from `22bffd9f0442e710d432e3f114d71da941415266` to `b464391448b91ac77fdb64ee7519801af2627109`. `origin/staging` equals certified source SHA.                                                                         |
| Hostinger artifact              | **SERVING; DEPLOYMENT RECORD CONFIRMATION OPEN** | New 211-file artifact, approved project ref, HTTP 200 and noindex metadata. Owner should confirm the exact successful hPanel deployment SHA is `b464391448b91ac77fdb64ee7519801af2627109`.                                          |
| Authenticated smoke / owner UAT | **PENDING**                                      | Data API remains OFF. Owner to reopen in a controlled window; retain storage write restrictions through taxation UAT. Complete synthetic manual checklist before acceptance.                                                        |

Do not remove the temporary Storage policies or restore Auth settings until successful owner UAT. No formal taxation acceptance; Terminal 2 ON HOLD; Production UNAUTHORIZED; Marketing ON HOLD; WP8 GATED.

## 2026-12-13 — taxation UAT remediation candidate (local only)

Tax configuration usability, charge tax defaults, quote tax breakdown, cancellation/no-show settlement presentation and historical credit instructions have a local remediation candidate. Archived-tax restore requires additive migration `20261213100000_mp026_restore_archived_tax.sql`. Historical INV-00019 full-credit eligibility remains blocked pending component-attribution enforcement and regression coverage. This candidate is not staged or deployed, and manual owner acceptance remains open.

## 2026-12-13 — historical credit eligibility follow-up

**MP-026 taxation — local candidate; hosted promotion not authorized.** Added a server-side original frozen tax attribution eligibility gate shared by credit preview, issuance and replacement. Aggregate invoice totals alone no longer authorize a taxed full credit. Read-only staging inspection confirms INV-00019 lacks a frozen tax document/components and must be refused. Disposable PGlite targeted suite passes 19/19; the full existing PostgreSQL concurrency suite passes 28/28, with focused real PostgreSQL refusal/atomicity verification in progress. Two local migrations are pending in order: archived-tax restore, then historical tax attribution gate. Owner manual verification is still required; taxation is not formally accepted. DR-D Optional Products remains next product development phase.

**Final historical credit remediation checks — 2026-12-13:** 268/268 automated test files passed, 5,537/5,537 tests; PGlite credit/tax suite 19/19; full PostgreSQL harness 28/28; focused real PostgreSQL lifecycle 4/4, including atomic full-credit/replacement refusal and unchanged payment/deposit attribution. TypeScript, lint and changed-file formatting pass; full format check retains five pre-existing unrelated files. Guarded staging build passed (211 files). INV-00019 remains unsupported because its frozen source has no tax components. Two migrations remain pending in order: archived-tax restore, historical attribution gate. No hosted promotion occurred. Taxation acceptance remains OPEN pending separately authorized migration-first staging promotion and owner UAT. DR-D Optional Products next; Terminal 2 ON HOLD; production unauthorized.

**Authorized final staging promotion — 2026-12-13:** Candidate `7c1723975c8f19ef2c2d498331d60686db9375e3` is on `origin/staging` by non-force fast-forward from `b464391448b91ac77fdb64ee7519801af2627109`. Applied `20261213100000_mp026_restore_archived_tax.sql` then `20261213110000_mp026_historical_credit_tax_attribution_gate.sql`; linked ledger has zero pending. Latest completed physical backup is `2026-12-13T07:29:25.983Z`. INV-00019 has no frozen tax attribution; read-only partial/full previews refuse, and replacement shares that gate. Existing owner-tested invoice/credit/payment/balance records were rechecked unchanged. Hostinger serves a new 211-file staging artifact at HTTP 200 with correct project ref and indexing restrictions. No temporary Storage policy or API setting was changed. Formal taxation acceptance awaits focused owner UAT. DR-D Optional Products next; Terminal 2 ON HOLD; production unauthorized.

**2026-12-14 — targeted taxation UAT remediation (local candidate):** Confirmed invoice INV-00039 has complete immutable tax attribution; the VAT warning was a presentation false positive because the migrated tax identity retains the reserved `legacy` compatibility code. Corrected overview/PDF classification without data or schema changes. Simplified PDF totals and registration display, clarified the two tax selectors and removed a trailing configuration separator. Owner UAT and separate staging promotion authorization remain required. DR-D Optional Products remains the next phase.

**2026-12-14 local candidate `1e2961ada62b9ec714753556e12850c3c693fcb1`:** Closed the false VAT attribution warning through frozen-fact classification; INV-00039's staged tax facts are complete. Simplified invoice/agreement tax presentation, separated registration identifiers, clarified base versus charge tax selectors and removed the dangling tax configuration separator. Full suite 269 files / 5,542 tests, typecheck, changed-file format and guarded staging build pass; lint has 0 errors and 14 existing warnings. No migration or hosted changes. Taxation owner acceptance is still open pending separate staging promotion authorization and focused verification. DR-D Optional Products remains next.
**2026-12-14 — authorized MP-026 targeted remediation promotion:** Candidate `1e2961ada62b9ec714753556e12850c3c693fcb1` is confirmed on `origin/staging` by non-force fast-forward. Hostinger verification is blocked: the site remains HTTP 200/noindex and references the prior `index-C_mEOSFQ.js`; candidate `index-BfU6Cx3o.js` is not served as JavaScript. The served environment chunk points to approved staging project `yeklucfthspvejlkffln`, without a production reference. No migration, hosted mutation or setting change occurred. Local certification retained (269 files / 5,542 tests, typecheck, lint 0 errors/14 existing warnings, changed-file formatting, guarded build SHA-256 `6ec45bdc73afd327cc5bba7ae72eb526676769189839419d9ee0111601d2d160`). **Status: branch promoted; hosted deployment not verified; final owner UAT pending.** Owner action: confirm completed Hostinger staging deployment at the exact source SHA, then complete the five focused checks in the existing clearance report. Do not formally accept taxation; DR-D Optional Products remains next only after separate authorization.
**2026-12-14 — MP-026 final document correction (local candidate):** INV-00040 frozen facts are correct; its PDF subtotal omitted frozen extras because `subtotal_minor` represented vehicle hire only. PDF subtotal now uses frozen base plus extras and discounts remain separate. Unique frozen tax registrations now appear beneath agency contact details on invoice, credit note, and agreement PDFs; long values wrap and empty/duplicate registrations are omitted. Existing records and stored PDFs unchanged; no migration. Actual PDF regression suite passed 42/42 (final agreement page-layout test 10/10); full suite 269 files / 5,546 tests and inventory guard pass. TypeScript, changed-file format and Git whitespace pass; lint 0 errors / 14 existing warnings; guarded build passes (212 files; SHA-256 `0f6976c69e045f03e0cc7a27353365731853e9ede25430e0f180e91011588b2f`). Candidate `ee6653a`, local only. Public hosted assets remain older than the candidate despite owner cache-flush/dashboard evidence; approved project and noindex are present. Await separate staging promotion and focused invoice/registration UAT; taxation acceptance remains OPEN. DR-D Optional Products remains next subject to separate authorization; Terminal 2 ON HOLD; WP8 GATED; production unauthorized.
**2026-12-14 — MP-026 final document correction promoted:** `ee6653a8175f295a4c236824215049b04b96eb83` is confirmed on `origin/staging` after authenticated preflight and non-force push. Supabase linked project is `yeklucfthspvejlkffln`; migrations are in parity with zero pending. Fresh served HTML is HTTP 200 and noindex/nofollow/noarchive; active invoice and agreement routes reference document chunks byte-identical to the certified local artifact. No database or hosted financial mutation; no production access. **Status: DEPLOYED TO STAGING — FINAL TARGETED OWNER DOCUMENT ACCEPTANCE PENDING.** Owner: verify a fresh synthetic invoice subtotal $400.00 / gross $548.93 and tax registration header placement on fresh invoice, credit note and agreement PDFs, including long/multiple values. Preserve INV-00040 and RNT-2026-00026 artifacts. Terminal 2/Marketing ON HOLD; WP8 GATED; DR-D remains next but unauthorized.
**2026-12-14 — MP-026 International Taxation closed:** Owner accepted targeted staging UAT for deployed source `ee6653a8175f295a4c236824215049b04b96eb83` / project `yeklucfthspvejlkffln`. Acceptance matrix 8/8 PASS, 0 FAIL, 0 outstanding targeted tests, 0 new defects. Lifecycle, selective tax, extension, invoice subtotal/totals, and invoice/agreement/credit-note registration rendering are documented in `Reports/PEVVY_MP026_INTERNATIONAL_TAXATION_FINAL_OWNER_UAT_ACCEPTANCE_REPORT.md`. INV-00042 snapshot behavior is recorded as owner-observed only, without a DB-level verification claim. **MP-026 CLOSED — INTERNATIONAL TAXATION COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED. Production NOT AUTHORIZED.** Terminal 2 Marketing ON HOLD; WP8 GATED; DR-D awaits separate authorization.

## 2026-12-14 — current post-taxation status and next planned work

| Requirement                                   | Current state                                        | Evidence / next boundary                                                                                                                                                            |
| --------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MP-026 International Taxation                 | **COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED** | Source `ee6653a8175f295a4c236824215049b04b96eb83`; final owner UAT 8/8 PASS; `Reports/PEVVY_MP026_INTERNATIONAL_TAXATION_FINAL_OWNER_UAT_ACCEPTANCE_REPORT.md`.                     |
| `MP026-DR-D` Optional Products                | **NEXT PLANNED — IMPLEMENTATION NOT AUTHORIZED**     | Reuse existing catalogue, charge, tax and rental-document architecture; resolve the owner decisions in the post-MP-026 roadmap assessment before a scoped implementation directive. |
| `MP026-DR-A` Rental Eligibility / Do Not Rent | **DEFERRED / PROPOSED — NOT IMPLEMENTED**            | Separate WP9-aligned assessment/authorization; driving licence compliance is not rental eligibility.                                                                                |
| WP8                                           | **GATED**                                            | Existing reports remain governed by separate financial/reporting authorization.                                                                                                     |
| WP10 public booking catalogue integration     | **LATER PHASE / NOT AUTHORIZED**                     | Existing request/lead flow is preserved; no DR-D Phase 1 public booking integration.                                                                                                |
| DR-C2 and platform/release obligations        | **DEFERRED / SEPARATE GATES**                        | Track jurisdictional document compliance and platform readiness independently from product feature work.                                                                            |

Earlier dated status rows remain historical. The December 14 final owner acceptance supersedes previous taxation-pending statuses. Marketing remains ON HOLD; production remains NOT AUTHORIZED.

## 2026-12-15 — MP026-DR-D Phase 1 R1 status

| Requirement                          | Current state                                                         | Evidence / next boundary                                                                                                                                                                                                                            |
| ------------------------------------ | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MP-026 International Taxation        | **COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED**                  | Preserved at accepted staging source `ee6653a8175f295a4c236824215049b04b96eb83`, final owner matrix 8/8 PASS.                                                                                                                                       |
| MP026-DR-D Phase 1 Optional Products | **LOCALLY IMPLEMENTED AND TECHNICALLY CERTIFIED — OWNER UAT PENDING** | Source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`; 270/270 files, 5,564/5,564 tests; PostgreSQL concurrency 7/31; guarded build PASS. Two migrations pending in the existing report order. No staging authorization or owner acceptance is implied. |
| DR-D visual inspection               | **NOT VERIFIED IN AUTHENTICATED BROWSER**                             | Authenticated local browser session/screenshots unavailable; owner staging UAT remains required after separate migration-first promotion authorization.                                                                                             |
| MP026-DR-A                           | **DEFERRED / NOT IMPLEMENTED**                                        | Separate authorization required.                                                                                                                                                                                                                    |
| WP8                                  | **GATED**                                                             | No activation or reporting-semantic changes.                                                                                                                                                                                                        |
| Terminal 2 Marketing                 | **ON HOLD**                                                           | Isolated Marketing worktrees remain untouched.                                                                                                                                                                                                      |
| Production                           | **NOT AUTHORIZED**                                                    | No production access or deployment.                                                                                                                                                                                                                 |

The R1 status supersedes earlier DR-D PARTIAL verification rows. The accepted MP-026 taxation closeout remains unchanged.

## 2026-12-15 — DR-D R1 staging promotion preflight

**DR-D Phase 1 R1: LOCAL SOURCE CERTIFIED — STAGING PROMOTION BLOCKED BEFORE HOSTED MUTATION.** Candidate `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`; documentation baseline `b7e099194019343dd8c640e005aa80b4af97f437`; live remote staging remains `ee6653a8175f295a4c236824215049b04b96eb83`. Dry-run lists the two approved migrations only, in order. Current completed physical backup observed; PITR off. Awaiting owner dashboard verification of recovery permissions/target, Hostinger deploy and rollback controls, and no competing release. No hosted isolation, migration, push or deployment occurred. See the DR-D implementation report for the full evidence and owner checklist.

## 2026-12-15 — R1 owner blocker clearance and isolation gate

Owner recovery, Hostinger and no-competing-release confirmations accepted. Live migration history is reconciled at 198 applied plus exactly two authorized pending migrations, with no remote-only/divergent entries. Release remains **BLOCKED BEFORE ISOLATION / HOSTED MUTATION** because the current Data API/Auth state is not verified, Storage mutation policies are absent, and active Edge Function writers/external effects are not yet contained. No hosted change occurred; see the DR-D report for owner action needed.

## 2026-12-15 — DR-D Phase 1 R1 staging execution

This record supersedes the preceding blocked status. Migrations `20261214100000_mp026_dr_d_optional_products.sql` and `20261215100000_mp026_dr_d_phase1_certification_fixes.sql` applied in order; 200 versions reconcile through `20261215100000`, zero pending/divergent. Exact certified source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` is current on `origin/staging`. Hostinger served fresh entry and DR-D feature/document chunks with HTTP 200 and the approved staging project reference; see the implementation report for exact asset checks and non-equivalence qualifications. Temporary Storage policies were removed after verification; RLS and unrelated policies remain intact. **Status: STAGING DEPLOYED — DATA API RESTORATION PENDING — OWNER UAT PENDING.** Owner action: restore Enable Data API to ON for staging; leave signup and anonymous sign-in OFF. Product-specific invoice/agreement PDF and authenticated owner UAT remain required before DR-D closure. Production unauthorized; Marketing ON HOLD; WP8 GATED.

## 2026-12-15 — DR-D R1 final post-restoration verification

Owner restored Enable Data API to ON. A valid-key read-only REST request reaches PostgreSQL with the expected anonymous `42501` table-privilege denial. Auth settings report signup disabled; anonymous sign-in remains OFF by owner confirmation. No authorized authenticated browser session was available. Storage read-only version and bucket-list endpoints return HTTP 200; the three temporary restrictions are absent and unrelated policy counts remain intact. No object was created. The webhook ledger shows 8 rows, zero failed/unprocessed; external Stripe queue and invocation logs are unavailable and no test events were sent.

Migration parity is 200 applied, zero pending/divergent through `20261215100000`. `origin/staging` remains `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`. **Current: MP026-DR-D PHASE 1 R1 — DEPLOYED TO STAGING — OWNER UAT PENDING.** This supersedes all earlier pre-release and Data API-pending statuses. Authenticated application and product-specific invoice/agreement PDF acceptance remain open. See the implementation report for the owner checklist. Production unauthorized; Marketing ON HOLD; WP8 GATED; DR-A deferred.

## 2026-12-16 — MP026-DR-D R4 final local certification status

| Requirement                                | Status                                                                                                                          | Evidence / boundary                                                                                                                                                                                                                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DR-D R4 local remediation                  | **LOCAL TECHNICAL CERTIFICATION COMPLETE — CONTROLLED STAGING PROMOTION AUTHORIZATION REQUIRED — INTEGRATED OWNER UAT PENDING** | Candidate `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`; concession carry, atomic early handover, and frozen optional-product extension after repricing.                                                                                                                                                           |
| Canonical / inventory                      | **PASS WITH RUNNER QUALIFICATION**                                                                                              | Baseline 274 files / 5,603 tests. Retained full suite + guard passed; latest revalidation ran 273/274 (5,592), then omitted `help/frontmatter.test.tsx` passed 11/11 separately. `help-search.test.tsx` also passed 15/15 after an earlier worker timeout. Latest aggregate guard accurately reported omission. |
| Real PostgreSQL                            | **PASS**                                                                                                                        | Complete local disposable migration replay 205/205; concurrency 7/7 files / 49/49 tests.                                                                                                                                                                                                                        |
| Static / guarded build                     | **PASS**                                                                                                                        | TypeScript; ESLint 0 errors / 14 existing warnings; changed-file formatting and whitespace; staging artifact 216 files, SHA-256 `3bd2d83686cf03b636a6f2a06fee2d6e9e57cc0fcb9c2e7f3e7006556c2992c2`.                                                                                                             |
| Integrated browser / PDF visual acceptance | **OWNER-APPROVED STAGING UAT DEFERRAL**                                                                                         | Six adapter-generated synthetic PDFs text-checked, not DB-backed or visually accepted. Authenticated integrated browser and actual DB-backed PDF visual checks remain required for formal closure.                                                                                                              |
| Promotion / formal closeout                | **NOT AUTHORIZED / OPEN**                                                                                                       | No R4 staging migration, financial mutation, push, deployment or production access.                                                                                                                                                                                                                             |

This final status supersedes the R4 interim `FINAL CERTIFICATION BLOCKED` row above. Five local migrations remain pending against the owner-supplied 200-version staging baseline; staging was not rechecked. See the current R4 report for exact migration checksums, migration-first compatibility sequencing, six PDF hashes, canonical runner qualification and focused owner re-UAT checklist. MP-026 taxation remains closed; Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-21 C1 recovery-clearance update

Owner recovery readiness is established by direct Dashboard inspection, as summarized in the C1 release report: designated operator is the owner; seven completed physical backups, latest 2026-12-20 07:29:15 UTC; Restore to New Project available without subscription upgrade; estimated incremental compute $9.68/month, disk $0; no restore is authorized or tested. The subsequent C1 execution addendum below supersedes the earlier “no isolation or migration” and “release facts still needed” statements.

## 2026-12-21 — C1 controlled release execution (current)

The exact certified source `2c4def5666582f2edd61794f0aa58e9091ddb796` is the authenticated remote `staging` SHA. The sole authorized migration is applied; live inventory is 216 through `20261231100000`, with zero pending/remote-only. Function authorization readback passed and GitHub Verify run `50732629590` passed. Scoped hosted HTML/asset checks confirmed the staging project reference and indexing protection; the source-specific Hostinger dashboard record is not independently accessible and owner confirmation is pending. Data API remains OFF pending owner restoration and independent readback. PevvyStaging disablement remains owner-attested, timestamp unavailable. C1 authenticated UAT remains pending. See the [C1 release report](../Reports/PEVVY_C1_INVOICE_HARDENING_STAGING_RELEASE_REPORT_20261220.md).

## 2026-12-21 — C1 operational restoration update

Owner Hostinger evidence confirms the staging repository/branch and Completed/Current state with prefix `2c4def56`, matching the independently read-back full remote SHA. Owner confirms Data API ON; read-only REST checks confirm the endpoint is reachable and anonymous table access is denied. `app` and `graphql_public` return `PGRST106`. Auth independently shows signup disabled and `external.anonymous_users=false`. Migration inventory remains 216/216, no pending, remote-only or divergent entries. Scoped site/indexing and Storage reads pass. Await the owner’s restoration of only PevvyStaging, then reconcile billing read-only. C1 UAT remains pending and C2 has not started.

## 2026-12-21 — C1 endpoint restoration / billing reconciliation

Owner reports PevvyStaging active at the correct staging URL. Exact endpoint restoration time is unavailable (literal placeholder); endpoint status is not independently readable. Database read-only reconciliation: 9 webhook rows, zero open and failed, max attempts 2; latest is `invoice.paid` / `ignored_unknown_customer`, not tied to the isolation interval. One active test subscription projection has invoice paid and no payment-failure timestamp; latest event/sync remain Dec 20 04:48Z. Historical Stripe 500s and Stripe-to-Pevvy consistency are unresolved. A prior Boolean aggregate false positive is superseded by corrected direct query (zero payment failure markers). No event replay or billing mutation. C1 owner UAT remains pending. C2 integration/certification is next as a separate candidate; no deployment or account-closure activation.

## 2026-12-21 status addendum — C1 / C2

- **C1 invoice authorization hardening:** deployed to staging and operationally restored; authenticated owner UAT remains pending. Do not mark accepted.
- **C2 account-closure environment isolation:** integrated and certified on candidate `00a03c81ac2565f8363d1beee1282e151c090bde`; 304 files / 6,230 tests; 216 migrations, no C2 migration. Not deployed; notice function, closure workflow, schedules and purge remain inactive.
- **Staging billing webhook failures:** high-severity finding remains unresolved and separate from C1/C2 implementation.
- **Marketing and Broker:** remain on hold. Production remains unauthorized.

## 2026-12-21 — C1 owner UAT status

C1 financial owner UAT on `RNT-2026-00043` passed the observed settlement path and read-only backend reconciliation. Formal acceptance remains pending. Track the recorded deposit authorization actor's role as NOT VERIFIED pending resolution of conflicting membership evidence; retain known deposit-security gaps and the PDF binary/rendered-document acceptance gap. Record a moderate replacement-warning mixed-basis presentation defect. No remediation is authorized here. See `PEVVY_C1_OWNER_UAT_AND_BACKEND_VERIFICATION_REPORT_20261221.md`.

## 2026-12-21 C1 and Core Rental UX status

- C1: deployed; demonstrated RNT-2026-00043 financial UAT PASS; formal owner acceptance pending.
- Deposit F1: confirmed direct write integrity defect; proposed separate forward-only fix, not implemented.
- Deposit F3/INS: confirmed active-rental INSERT lifecycle bypass; proposed separate forward-only fix, not implemented.
- Deposit F2: zero deposit on public lead conversion; policy-dependent functional gap, no automatic/mandatory rule approved.
- Invoice replacement warning: confirmed mixed-basis presentation defect; no backend arithmetic defect.
- Optional Products catalogue: responsive three-column/search/filter/expandable detail direction proposed; no product rules change.
- C2: locally integrated/certified only, undeployed and inactive.
- Billing webhook failures: separate high-severity package.
- Marketing/Broker ON HOLD; production unauthorized.

## 2026-12-21 — Wave 1 release hold / Wave 2 local candidate (historical, superseded below)

- **Wave 1:** conditional staging release held before isolation due to a confirmed GUC-spoofable derived amount guard concern. Local correction and native verification are in progress. No migration, remote push or deployment occurred. The original exact candidate is not promoted.
- **Wave 2 Expenses:** separate local candidate `c5b7593e33b3e0a49bee86c38a9d464d63c4e9a2`, focused 19/19, TypeScript/lint/format/whitespace pass; independent review found only presentation changes. Full canonical check is running; visual responsive evidence is outstanding.
- **Billing webhook:** read-only investigation confirms current downloaded handler source matches local hash; source has pre-claim and ledger-persistence exception paths capable of bare 500 responses, but historic event-specific root cause and retry status remain unverified. No replay or fix.
- Production unauthorized; Marketing/Broker on hold; C2 remains certified but undeployed; F2 deposit policy is not implemented.

## 2026-12-21 — Wave 2 Expenses final certification

`codex/wave2-expenses` at `62bfa429c346a92e3ea614e60357a7e7995dabb8`: canonical 304/304 files and 6,238/6,238 tests; inventory guard pass; TypeScript pass; full ESLint 0 errors/17 existing warnings; changed-file formatting and whitespace pass; guarded build 222 files, SHA-256 `533fe5ba2c692903bfe4276a0b09b267084dbeb79255acdc89862bee2d4c9c0c`. Independent review confirms presentation-only changes. Responsive visual verification is outstanding. No staging promotion or owner acceptance.

## 2026-12-21 — Wave 1 GUC bypass and correction status (historical, superseded below)

The original Wave 1 derived guard trusted caller-settable sync GUCs. A disposable full-chain baseline proof shows a service-role direct update can alter amount-paid and customer-obligation credit; authenticated direct table updates are denied by grants (42501). Candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` adds a narrow forward migration with marker+depth enforcement and an exact native regression. Full native PostgreSQL passes 9/9 files, 75/75 tests, and replays all 218 migrations. Full canonical suite for the corrected candidate is running; remote CI absent. Release remains held before isolation; no staging mutation, push or deployment. A fresh authorization is required before any promotion.

## 2026-12-21 — Wave 1 correction final local status

Supersedes the in-progress sentence above: exact corrected candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` passed canonical 304/304 files and 6,237/6,237 tests plus inventory guard. Native PostgreSQL passed 9/9 files and 75/75 tests on a 218-migration replay. TypeScript, focused lint, formatting, whitespace and independent security review passed. No exact-candidate remote CI, fresh release authorization or staging promotion exists. The Wave 1 derived-guard issue is locally corrected; release is held pending those gates.

Wave 2 Expenses at `62bfa429c346a92e3ea614e60357a7e7995dabb8` passed 304/304 files, 6,238/6,238 tests, inventory guard, TypeScript, lint, formatting and guarded build. Candidate remains local, and its ancestry includes the original vulnerable Wave 1 guard, so it requires integration and recertification against the corrected lineage. Expenses visual evidence is outstanding. Synthetic desktop/tablet/mobile evidence exists for Wave 1 Optional Products and rental lifecycle. Billing webhook remains separate, high severity, and not runtime-remediated.

The corrected Wave 1 checkout also passed its guarded staging build: 222 files, SHA-256 `fa6ce65523151944fe4eddcab251acaa280878a3f233ce3207795f7aaab18f16`. Frontend source was unchanged by the database-only correction, so the hash matches the prior candidate artifact. Exact-candidate remote CI and fresh promotion authorization remain absent.

## 2026-12-22 UTC — Wave 1 exact-source remote certification

`476f6e1ab2cd1bfd436d03b000722ce2993398fa` passed exact-SHA GitHub Verify run `50955877998`: 304 files/6,237 tests across 6 shards; native PostgreSQL 9 files/75 tests; static analysis; guarded 222-file staging artifact for `yeklucfthspvejlkffln`, SHA-256 `f07561b532093da07d2804fb7d945031d45dff012ebe34af4ffdfa1b12a9e935`. Published only to `codex/wave1-derived-amount-guard`; no staging promotion. Site check passed for HTTPS/pages/project config; CLI could not verify Edge Function versions. Live migration parity, recovery, writer, scheduler and Hostinger recovery checks remain outstanding.

## 2026-12-21 — Wave 2 commercial decisions approved; implementation authorized

- **W2-D automatic deposits:** policy approved; local implementation/certification in progress; not deployed or accepted.
- **W2-E eligibility/DNR:** policy approved; agency-scoped audited states and role boundaries are binding; local implementation/certification in progress; not deployed or accepted.
- **W2-I phone/identity and W2-P public booking/conversion:** approved; local implementation follows the eligibility foundations; public submission remains a lead; no deployment authorized.
- **W2-G eligibility data governance:** approved; confidential management-scoped reasons, audit and export exclusion are required; agency-closure retention/deletion is deferred.

Use corrected Wave 1 guard lineage or a certified successor; shared rental/checkout/conversion and migration sequencing are lead-owned. No new commercial decision should be requested on the approved scope. Keep staging, production, C2 activation, Marketing and Broker outside this authorization.

### 2026-12-22 — Wave 2 implementation evidence update

- **W2-D:** local candidate `d3c551629d7ca3a23faa95b22dc53c36cf7a2b67`; migration `20270103100000_wave2_deposit_policy.sql`, SHA-256 `F724AD7C80CC92BB4C195B2E8635795E7B2A3CD0BCF98252BBA2283E3EE19C6B`; focused 64/64. Native PostgreSQL/concurrency and guarded build remain outstanding.
- **W2-E/W2-G:** local candidate `9aa99b97c02fa20de6bd7a2d67e2fb1a8114a340`; migration SHA-256 `CD5A6C999169DA3CE5D09E5CF8DDB61228124A18517FF8793E3F7F5AEF077BDB`; focused 32/32; TypeScript and source checks pass; independent review found no material issue in reviewed guards/UI. Closure preflight fails closed because the two new scoped tables are intentionally unclassified pending the deferred retention/deletion policy.
- **W2-I:** implementation active; exact candidate and certification pending. **W2-P:** lead-owned conversion remains unimplemented.
- **Expenses:** separate candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7`; focused 28/28; exact-candidate canonical and final independent review pending. No staging deployment or owner acceptance is claimed for any Wave 2 candidate.

### 2026-12-22 — Expenses final candidate run

`c09b4291a6bced9e205c48e49d4ba7f31a766cb7` has 306/306 test files and 6,247/6,247 tests passing. Inventory guard reports only the expected unintegrated baseline delta (+2 files/+9 tests; baseline unchanged). TypeScript, scoped ESLint, formatting and whitespace pass. Seven responsive and 200%-zoom synthetic screenshot files are retained under `E:\pevvy-wave2-expenses-corrected\e2e-artifacts\expenses-breakdown\`. No guarded artifact or staging deployment is claimed; independent final review is pending.

Independent source review completed for exact Expenses candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7`: no material finding in complete ranked groups, tab semantics or page-filter URLs. Inspected desktop, mobile and 200% populated screenshots reconciled to $2,480. Mixed-currency visuals and the remaining five screenshot states were not independently inspected. No guarded build artifact is certified.

## 2026-12-22 — Wave 2 commercial implementation status

W2-D automatic deposits, W2-E eligibility/DNR, W2-I phone/identity, W2-P public lead conversion and W2-G data governance are policy-approved and integrated locally at `c47e81e4d20e19110690926fe414c5ef25eee398` on `codex/wave2-commercial-integrated`. The candidate descends from corrected Wave 1 `476f6e1ab2cd1bfd436d03b000722ce2993398fa` and contains 228 migrations. See the current Wave 2 commercial implementation report for exact migration inventory and checksums.

**Current state:** implementation integrated; full canonical certification blocked; not staging deployed; not owner accepted. The 309-file/6,277-test run had 31 failures across four closure tests because three eligibility/identity tables remain unclassified under the explicitly deferred agency-closure retention/deletion policy. Existing closure checks fail closed. Native PostgreSQL/concurrency and responsive authenticated browser acceptance are outstanding. Do not add a retention or purge classification without a specific owner decision.

## 2026-12-22 — separate release-candidate verification update

The corrected Wave 1 candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` remains exact-SHA remote-certified by run `50955877998`; it is not promoted to staging. The separate Expenses candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7` has now passed its guarded local staging build: 223 files, artifact content SHA-256 `1521f7450bd6b9422fbce1a789fe3b1a3111335eee7ac1798d6b9d8b8d21a6c5`, manifest SHA-256 `0FE5865FE94F8B81E8DAFE95E7F1F24C460E675244B218406478FD76FC77162E`; no deployment occurred. It retains 306/306 files and 6,247/6,247 test success, with inventory-baseline reconciliation still outstanding and seven synthetic screenshots at `E:\pevvy-wave2-expenses-corrected\e2e-artifacts\expenses-breakdown\`. Separate billing-webhook candidate `e991a52e42087e41b0051731d1da61f8705f0779` remains locally tested but undeployed; historical staging 500 root cause remains unverified.

### 2026-12-22 — Expenses guarded build and responsive evidence completed

Supersedes the prior “guarded build not verified” statement. Separate candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7` built successfully for approved staging project `yeklucfthspvejlkffln`: 223 files, artifact content SHA-256 `1521f7450bd6b9422fbce1a789fe3b1a3111335eee7ac1798d6b9d8b8d21a6c5`, manifest SHA-256 `0FE5865FE94F8B81E8DAFE95E7F1F24C460E675244B218406478FD76FC77162E`. All seven retained populated/single synthetic screenshots across desktop, tablet, mobile and 200% zoom were visually reviewed. Build was local, not deployed. Candidate canonical run had zero test failures (306 files/6,247 tests), but the main inventory-baseline reconciliation remains outstanding. The missing `%VITE_APP_NAME%` substitution and large-chunk build warnings remain documented.

## 2026-12-22 — Wave 2 final integrated candidate status

Supersedes earlier interim candidate details above: Wave 2 commercial packages plus Expenses and E5 are integrated at `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` (`integration/wave2-final-certification`), with 229 migrations. Exact-SHA Verify run `51091730008` is the final candidate certification; final results are in the Wave 2 final integration report. E5 approval supersedes the previous three-table deferred status only; no purge or account closure is authorized. Wave 2 is not deployed or owner accepted.

## 2026-12-22 — final exact-SHA certification result (supersedes pending-run wording)

Exact candidate `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` passed GitHub Verify run `51091730008`: 311/311 canonical files and 6,291/6,291 tests, inventory reconciliation PASS, full 229-migration disposable native PostgreSQL replay PASS, 11/11 native concurrency files and 86/86 tests PASS, static analysis and formatting/whitespace PASS, guarded staging build PASS (226 files; content SHA-256 `efd7eef33cbee2a64ba8304497dafadb477143dcf25feb9943dcad44626f9ea4`). CI manifest identifies project `yeklucfthspvejlkffln`. Wave 2 remains undeployed and owner UAT pending. Authenticated integrated browser verification is NOT VERIFIED because local Docker Desktop is unavailable; the synthetic screenshot set covers Expenses only. The full commercial authenticated UI scenarios remain in the consolidated owner UAT guide for a separately authorized staging release.

### 2026-12-22 — consolidated staging preflight update

- **Wave 1:** `476f6e1ab2cd1bfd436d03b000722ce2993398fa` — exact-SHA CI PASS (`50955877998`, 11/11), remote ancestry verified, live migration ledger 216/216 and zero divergence verified. Pending Wave 1 migrations: `20270101100000_wave1_deposit_integrity.sql` and `20270102100000_wave1_nested_derived_guard.sql`; expected 218. Technically certified; deployment not authorized by this preflight. Current backup/recovery, external/direct writer and scheduler control, Stripe delivery/retry state, Hostinger release controls and fresh owner authorization remain release gates.
- **Wave 2:** `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` — exact-SHA CI PASS (`51091730008`, 11/11), 311 files/6,291 tests, 229-migration replay, native concurrency 11 files/86 tests and guarded build PASS. Not deployed. Its 11 migrations follow Wave 1's two. Old `public-booking` v3 is incompatible with the Wave 2 RPC removal; Wave 2 frontend is incompatible with Wave 1 DB. A public maintenance gate must precede Wave 2 migration; function/frontend verification must precede restoration. Separate Wave 2 release authorization and authenticated owner UAT remain required.
- **Release gate:** stop after Wave 1 deployment/verification/UAT checkpoint. No automatic continuation to Wave 2.
- **Temporary local release-control candidate:** `5bcc100630191ee428cccfd135ba8c630f707bbb`; focused tests 2/2, lint/format/whitespace PASS; local only, not remotely certified or deployed.

### 2026-12-22 — Wave 1 conditional release security hold

The owner-authorized exact Wave 1 release remains **BLOCKED BEFORE ISOLATION**. A current lockfile triage found high-severity client-side route-matching ReDoS in production `react-router@7.18.2`, used by the app’s declarative BrowserRouter/Routes surface. It predates Wave 1. Hostinger’s reported 37 findings lack itemized details; npm audit of the exact candidate lockfile reports 14 total with 1 critical, 2 high and 11 moderate; two package entries remain in the production-only result. No dependency/source change or hosted operation occurred. Pending release migration files remain the exact two Wave 1 files only; live schema remains 216. Refer to the Wave 1 execution report before any future isolation.

### 2026-12-22 — dependency-hardened candidate status

- **Wave 1:** `b111b7b1a5230f7c7219eebb3d966f2d11191858`, exact Verify `51185958106`, 305/6,242 tests, native PostgreSQL 9/75, 218-migration replay and guarded build PASS. Not deployed. Release remains BLOCKED BEFORE ISOLATION; new source-specific authorization and Hostinger/recovery/writer gates remain outstanding.
- **Wave 2:** `b1065fcdd82c9ba0884eb5e725c869e4b19a4b57`, exact Verify `51186159954`, 312/6,296 tests, native PostgreSQL 11/86, 229-migration replay and guarded build PASS. Not deployed; separate explicit release authorization remains required.
- Full and production npm audits: zero findings on both candidates. Authenticated browser acceptance remains NOT VERIFIED. Details and evidence hashes are in the dependency security report.

## 2026-12-22 — Owner deployment and acceptance priority

Clear the [outstanding releases and acceptance queue](../Reports/PEVVY_OUTSTANDING_FEATURE_DEPLOYMENT_AND_ACCEPTANCE_PLAN.md) before new major work. PEVVY Payments research, architecture and implementation are on hold until further authorization. Stripe Connect remains selected. Existing billing integrity remains a separate open incident.

Staging remains C1 at 216 versions. Preserve bounded C1 and demonstrated financial PASS, with broader acceptance pending. Fleet is already in the lineage. Wave 1 b111b7b1a5230f7c7219eebb3d966f2d11191858 is certified and blocked before isolation on Hostinger and operational gates plus fresh exact-source authority. Wave 2 b1065fcdd82c9ba0884eb5e725c869e4b19a4b57 is certified, with local maintenance gate checks passed. It requires Wave 1 acceptance and separate release authority. Neither wave is deployed or accepted. C2 remains certified separately and inactive. No hosted changes authorized.

## 22 December 2026 | Itemized security decision superseding earlier release instructions

**Both waves blocked before isolation.** The [37-row review](../Reports/PEVVY_HOSTINGER_37_FINDINGS_RECONCILIATION_20261222.md) supersedes requests for the itemized list and any inference of security clearance from npm. The owner supplied every item. Both certified locks retain jsdom → undici 7.30.1 with 19 affected rows including eight high. Seventeen rows are fixed and one Go advisory is inapplicable to the npm JavaScript path. The prior release targets remain preserved for evidence. No successor is approved yet.

Request owner approval for the compatible Undici lock correction on separate successors and full recertification before requesting release authority. Confirm Hostinger build and bundled runtime versions, patch status, scan paths and revision. Refresh recovery, external schedules, writer containment and Stripe state during the actual window. No general release clearance, automatic patch or isolation now. Wave 1 acceptance must precede separate Wave 2 authorization. Payments and new product work stay deferred.

## 22 December 2026 | Current successor decision

Supersedes earlier requests for remediation approval and old application release targets. Owner approved the bounded fix and certification only. [Final certification and release packet](../Reports/PEVVY_FINAL_SECURITY_REMEDIATION_AND_RELEASE_READINESS_REPORT_20261222.md) records both published successors. Wave 1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 passed Verify 51225313310. Wave 2 6bc89ad54ee7317aa237e51e628a4142f1f90adb passed Verify 51225313423. No inventory or migration changes. Undici 7.30.4 clears the 19 remaining npm rows. Neither successor is deployed or owner accepted. Wave 1 remains blocked before isolation on provider and operational evidence. Fresh exact-source authorization required. Wave 2 requires Wave 1 acceptance and separate clearance. Payments and new scope remain deferred.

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

Implemented, certified, deployed and operationally restored on staging at 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 (Verify 51225313310, 218/218). Owner confirmed PevvyStaging Active at the approved sandbox destination. No replay. Exact Stripe toggle times and current provider retry queue unavailable. Historical billing failures and the staging-only provider security deferral remain open. No authenticated acceptance inferred. Use the nine-case guide at the top of [the owner checklist](../Reports/PEVVY_WAVE_1_WAVE_2_CONSOLIDATED_OWNER_ACTION_CHECKLIST_20261222.md). Preserve the demonstrated C1 financial PASS. Stop for owner acceptance. Wave 2 and all excluded operations remain unauthorized.
