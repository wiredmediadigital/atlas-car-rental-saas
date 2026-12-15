# Pevvy master autonomous completion — execution state

**This file is the checkpoint.** If a session ends or its context is compacted, read this
first and resume from "Next executable action". Nothing else needs reconstructing.

| | |
|---|---|
| Program | PEVVY — MASTER AUTONOMOUS MULTI-AGENT ROADMAP COMPLETION |
| Authorization | `Roadmap/Prompts/PEVVY_MASTER_AUTONOMOUS_MULTI_AGENT_ROADMAP_COMPLETION.md` |
| | SHA-256 `0717c1fe3f8cc20220e30442df56d4d453e5422b487f00e7954a5dc398000178`, 65,404 bytes |
| Opened | 2026-12-03 |
| Last updated | **2026-12-05**, after the pricing simplification |
| Current phase | **NEW STAGING BASELINE FROZEN at `a20fac3`. Owner retest of Part 1, of the WP7 remediation and of MP-024 outstanding** |
| Read with this | `PEVVY_MASTER_STATE_RECONCILIATION_2026-12-04.md` — where everything actually is, and what was corrected |
| | `PEVVY_MASTER_ROADMAP_COMPLETION_AND_RELEASE_READINESS_REPORT.md` — what WP6–WP10 built and what is still owed |

## Where the code is, right now

| | |
|---|---|
| Integration worktree | `E:\pevvy-master-integration` — **worktree 17** |
| Integration branch | `integration/master-roadmap` |
| **HEAD** | **`a20fac3`** — "one balance, claimed once" |
| `origin/staging` | **`a20fac3`** — fast-forwarded `01ea275..a20fac3`, no force at any point |
| `origin/main` | `31383a97eb8e000f9189913b255af4da22bf3a26` — **untouched**, re-read after the push |
| Hosted migration ledger | **183 / 183**, zero unpaired. The last applied is `20261205120000`, one balance claimed once |
| Deployed frontend | **this build.** Hostinger rebuilt from `origin/staging` at `a20fac3`; the deployed payments chunk is identical to this build once chunk-hash references are normalised, and carries "Counted on another receipt". **A chunk hash is not the check** — Hostinger builds with its own environment values, so every chunk that embeds them, and every chunk importing one, hashes differently while the code is the same. Content is the check |
| Deployed Edge Functions | `public-booking` and `customer-messages`, both 2026-12-04. **`customer-messages` is inert**: no runner secret, so it answers 401 to every caller |
| Working tree | **clean**. 183 migration files, all applied |
| Worktrees | **17, all preserved** |
| Protected primary checkout | `E:\pevvy-car-rental-saas-main` — dirty, **never used for implementation** |

### The baseline this continuation acknowledged, recorded as asked

| Statement | Verified |
|---|---|
| Staging commit `c474f0a` | yes — and since advanced to `f7373ba`, the harness fix |
| Hosted migration ledger 169 / 169 | yes |
| Public booking containment removed after compatibility verification | yes — `20261203100600`, after its own guard re-checked the quote, the conversion and the estimate column |
| Hosted behavioural verification 14 / 14 | yes — inside one transaction ending in ROLLBACK |
| Real PostgreSQL concurrency 23 / 23 in one execution | yes |
| Production `main` unchanged | yes — `31383a9`, untouched |
| Existing business records preserved | yes — 9 rentals, 40 vehicles, 3 customers, 24 payments |
| Live public booking submission unexecuted | yes — **recorded as an outstanding acceptance scenario**, below |

Governance documents live in the primary checkout under `Roadmap/`, which is untracked, so
they never enter the integration branch.

## Baseline, reconciled rather than assumed — 2026-12-03

Every figure the directive stated was checked against the live environment. All matched:
`origin/staging` `d3703169…`, `origin/main` `31383a9…`, staging `yeklucfthspvejlkffln`,
ledger **162** with the last seven versions `20261202100000`…`20261202100600`, 16 worktrees.

Staging holds **40 vehicles and 9 rentals, all still `daily`**, **zero** distance line
items, 3 published vehicles and **zero** probe leftovers — independent confirmation that
WP5A is deployed and has not been exercised by anyone.

## Phase 1 (continuation directive §3)

| # | Requirement | Status |
|---|---|---|
| 1 | Reconciliation permanently in the repository and chain | **done** — was already satisfied at `d370316`; see the correction below |
| 2 | Fail on a file absent, **skipped unexpectedly**, or lost to a worker timeout | **done** |
| 3 | Detect unhandled errors independently of reported passing counts | **done** |
| 4 | Preserve the baseline, accounting explicitly for later changes | **done** — `scripts/test-baseline.json` |
| 5 | Authenticated browser automation with isolated staging QA identities | **part done** — harness built and proven against staging; **no authenticated journey yet** |
| 6 | Execute the 13 WP5A acceptance scenarios and both supplementary checks | not started |
| 7 | Correct defects found by 5–6 | not started |
| 8 | WP5A-DEP-01 — compatible public booking for all five pricing models | not started |
| 9 | Keep the `vehicles_public_booking_daily_only` containment until 8 is verified | **in force** |
| 10 | Resolve or formally qualify every remaining WP5 / WP5A defect | not started |

### Evidence for items 1–4

Full canonical chain on `404e123`, run on a clean tree with no file changed during it:

| Step | Result |
|---|---|
| `format:check` | pass |
| `lint` | **0 errors**, 14 pre-existing `react-refresh` warnings |
| `typecheck` | pass |
| `test` | **221 files, 4,768 tests, all passed** |
| gate | `all 221 test files ran, 4768 tests executed, report consistent, baseline accounted for` |
| `build:staging` | **201 files, SHA-256 `f5e215068c45facac85f564c80d1bcd0f12c5a43fb06a30a39d24bca218bc8c8`** |

That artifact hash is **identical to the deployed WP5A artifact**, which is the evidence
that this phase changed verification and configuration only and nothing that ships.

The gate was also proved end to end, not only in unit tests: `scratchpad/prove-gate.mjs`
ran the real `scripts/check-test-files-ran.mjs` against eight crafted reports. Each of the
seven failure conditions returned exit 1 with the right message; a missing report returned
exit 2.

### A correction to the previous handoff

`Handoff/KNOWN_ISSUES_AND_ACCEPTANCE.md` **N1** says the reconciliation "lives in the
deployment chain script in the session scratchpad, **not in the repository**". **That is
false.** It was committed in `f74d0ff` and present at `d370316`. Trusting the note would
have had this program rebuild something that already existed.

## Defects this program has found

Full entries in `PEVVY_MASTER_DEFECT_REGISTER.md`.

| ID | Severity | What | Status |
|---|---|---|---|
| MP-001 | HIGH | **`npm run verify` did not pass on the commit deployed to staging** — `format` and `format:check` covered different globs | **fixed in `404e123`** |
| MP-002 | LOW | `scripts/**` is outside Prettier entirely | open, deliberately deferred |
| MP-003 | MEDIUM | The worker-starvation cap was never committed; the first fix written for it would have been silently ignored | **fixed in `404e123`** |
| MP-004 | HIGH | `customer_apply_credit` and `rental_move_to_account` take no idempotency key — a retry reports failure for work that succeeded, inviting a double application | **fixed in `20261203100100`** |
| MP-005 | MEDIUM | §23 concurrency certification has no harness that can satisfy it | **resolved** — the harness exists, runs 23 tests, and its readiness race is fixed permanently |
| MP-006 | LOW | `expenses` has no `incident_id`; incident cost is reachable only through maintenance | **fixed in `20261203100900`** |

## BLOCKED — one owner action, and it is no longer about credentials

**MP-007 is RESOLVED.** The owner supplied `SUPABASE_SERVICE_ROLE_KEY`. It was verified as a
staging `service_role` key before use and never printed, the check is now permanent in
`scripts/qa/staging-env.mjs`, and §3's four identities exist exactly as §3 asked: Auth Admin
create-user, confirmed in the same call, no mail, real TOTP enrolled and verified.

**MP-009 is what blocks the rest.** Pevvy keeps an agency read-only until it has a live
subscription, which is correct and was not switched off. Pevvy's own billing function opened
a real Stripe **test-mode** (`cs_test_…`, Sandbox, fourteen-day trial) checkout for the QA
agency — but the page's hCaptcha frame showed an active challenge to the automated browser,
and bot detection is not something to get past. Nothing was submitted; no card was typed.

**One minute of the owner's time clears it:**

| | |
|---|---|
| **1. Complete the test checkout by hand** *(preferred)* | Sign in as the QA Automation owner on staging, pick a plan, pay with Stripe's published test card `4242 4242 4242 4242`. Stripe sandbox, no real money. Gives genuine end-to-end evidence including the webhook |
| **2. Authorize recording the subscription directly** | `app.billing_apply_subscription` with test-mode identifiers — the same function the webhook calls. Fast, but it grants an entitlement only Stripe really grants, so it is a qualified deviation |

The QA owner's sign-in details are in `.qa-identities.local.json` in the integration
worktree (git-ignored). Ask for them rather than looking for them in a report: no credential
is written into any document in this program.

**What is blocked:** the thirteen WP5A acceptance scenarios, team membership for the manager
and staff identities, and every §26 browser gate that writes.

**What is NOT blocked:** WP6 and everything after it — database work, RPCs, migrations and
tests — plus the authenticated read, isolation and authorization verification already done.


## WP6 Rental Invoicing — built

| | |
|---|---|
| Database | invoices and credit notes in one immutable-document table; per-agency row-locked numbering taken at issue, never at draft; settlement derived, never stored. **47 tests** |
| Concurrency | real PostgreSQL. Two sessions issuing at once get different consecutive numbers, the second **observed waiting on `Lock`**, no number handed out twice, and two retries of one issue produce exactly one invoice. **5 tests** |
| Documents | `@react-pdf` rendered in Node into real bytes. **15 tests**, including that a reversal shows as a reversal and a deposit is stated as held rather than counted as paid |
| Interface | panel on the rental's documents tab, agency-level list with search and filters. **9 tests** |

**What it deliberately does not do:** build a second charge ledger. `rental_line_items` and
`payments` stay the authority; the invoice freezes what they said. Amending a rental after
issue leaves the document byte-identical, which a test asserts.

**Not yet done in WP6:** delivery through the communications subsystem (WP10 owns that
channel), and authenticated browser acceptance of the invoicing screens, which waits on
MP-009 like everything else that writes.

## WP7 Payment Reconciliation — database layer built

| | |
|---|---|
| MP-004 | **fixed**: both credit functions take a key and check it before their caps, and the interface mints one per attempt |
| MP-010 | **found and fixed**: a second invoice on one rental re-billed the whole rental. One live invoice per rental now |
| Allocation | records which invoice account money was for, and moves it through `customer_apply_credit` so nothing is counted twice |
| Tests | **33** database, **4** real-PostgreSQL concurrency |

**Not yet built in WP7:** the agency-level payment management screen, search and filtering
over allocations, and accounting-compatible exports.

## What the WP5A remediation settled — 2026-12-03

The owner's reservation failure was reproduced from the source, not inferred from the
screenshot. Four defects came out of it; three are fixed and on staging.

| | | |
|---|---|---|
| MP-011 | the reservation the desk could not save | **fixed, deployed** |
| MP-012 | switching vehicles priced the rental on the previous vehicle's rates | **fixed, deployed** |
| MP-013 | any staff member could book a vehicle at a rate they invented | **fixed, deployed** |
| MP-014 | the deployed frontend shipped a page its database could not answer | **resolved** by applying the five migrations before this push |

**The cause of the first two was one mistake.** Five pricing figures held as five pieces of
state behind two latches that disagreed: changing the chosen vehicle reloaded the pricing
model and the figures belonging to it, and left the previous vehicle's day rate behind. A
starting-charge hire renders no day-rate box, so the stale figure was invisible, and the
contract refuses a starting-charge rental carrying a day rate. Two vehicles on the same model
were indistinguishable to the same latch, so switching between them reloaded nothing at all.

**What was built.** The agreed terms are one value with one lifetime, keyed on which vehicle
they came from. `app.set_rental_pricing_terms` normalises every insert to the shape the model
allows and then requires a manager when the terms are not the vehicle's own. A daily-rate-
plus-distance hire bills its estimate with the contract and settles it against the odometer
at return, with the policy recorded per rental so nothing historical is retro-billed. Creation
is one transaction with an idempotency key, and the hire charge is worked out by the database.

**What the owner's own figures now prove, in tests:** §10's $180, §14's $250.20, all six
distances in §26 and all five payment positions, the three reconciliation outcomes, and all
five models including the boundary at 399, 400 and 401.

## Next executable action — the owner retests Part 1

**New baseline frozen at `a20fac3`, 2026-12-05.** Three rounds of work sit in it. The five-model pricing architecture is withdrawn and its four UAT defects are corrected at the
root (MP-016 to MP-021) — `PEVVY_MASTER_PRICING_SIMPLIFICATION_AND_UAT_REMEDIATION_REPORT.md`.
Then the two defects the owner raised against WP7: the Assign Money refusal (**MP-022**) and
the distance charge that read "300 km at 190 per km" (**MP-023**) — 
`Roadmap/Reports/PEVVY_WP7_PAYMENT_ALLOCATION_UAT_REMEDIATION_REPORT.md`.
Then **MP-024**, which MP-022 caused and the owner found the same day: "Still to assign"
offered the same $84.00 twice after an allocation was reversed —
`Roadmap/Reports/PEVVY_WP7_DUPLICATE_ASSIGNABLE_FUNDS_REMEDIATION_REPORT.md`.

| | |
|---|---|
| Canonical chain | **253 files, 5,337 tests**, gate passed; artifact 207 files, SHA-256 `843dbecf…` |
| Real PostgreSQL concurrency | **23 / 23**, four files, one execution |
| Hosted verification | against the deployed bodies, inside transactions that rolled back: **11 / 11** for pricing, the WP7 checks, and for MP-024 **every** customer and currency on staging — 4 reconciled, 0 mismatched, 0 overstatement |
| Staging ledger | **183 / 183**, zero unpaired |
| Staging data | 40 vehicles, 9 rentals; **zero** on a withdrawn model, **zero** published without a price |

**Both halves are deployed. Four things gate what comes next, and none is code.**

0a. **The owner verifies MP-024**, section 10 of the duplicate assignable funds report.
   "Still to assign" must show TEST JOHN's $84.00 **once**, at 10:43; the 10:49 receipt is
   still on the record under **All**, marked "Counted on another receipt". Repeat the
   allocate-and-reverse cycle: the figure must stay $84.00 however many times it is run.

0b. **The owner retests WP7**, section 12 of the WP7 remediation report. **WP7 payment
   allocation is not owner accepted** and stays pending until a successful allocation *and*
   a reversal have been manually validated; the distance display defect stays pending owner
   verification of the corrected formatting. Mary Jane's $24.00 will still refuse — the
   account genuinely holds nothing — and the dialog now says so instead of blaming the
   form. Test a success with a **test customer**, so the UAT records stay as they are.

1. **The owner runs Part 1 of `PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md`** — rewritten
   2026-12-05 for the simplified architecture, scenarios 1.1 to 1.9. **WP5A is not owner
   accepted** and must not be recorded as such. Reading a deployed chunk back is not a
   person using the product.
2. **RNT-2026-00010 is not on staging.** Staging's rentals are RNT-2026-00001 to
   RNT-2026-00009. Where that draft does exist was not determined, because production was
   not accessed. Do not go looking for it on staging and do not infer it was deleted.

**What must not happen:** production deployment, a live customer-message schedule, a test
message through live SMTP, or any claim that a passing suite, a staging migration or an
HTTP 200 is owner acceptance.

## Superseded — deploy WP6 through WP10 to staging

Everything in items 1 to 3 of the previous list is **done**. Public booking was deployed on
2026-12-04 and verified 14 of 14 against the deployed function bodies; WP7's interface,
WP8, WP9 and WP10 are built and locally verified. See
`PEVVY_MASTER_ROADMAP_COMPLETION_AND_RELEASE_READINESS_REPORT.md`.

**Steps 1 to 4 are done.** Migrations applied in order (ledger **176/176**, zero drift),
`customer-messages` deployed and inert, frontend pushed at `9081e54`, hosted behaviour
verified **36 of 36** and then **5 of 5** for the deposit-release message, all against the
deployed bodies inside transactions that rolled back. Evidence:
`evidence/hosted-wp6-wp10-2026-12-04.txt` and
`evidence/hosted-deposit-message-2026-12-04.txt`.

**The continuation arrived a second time, byte-identical**, and the answer was not to
re-run it. The one thing it exposed was a gap this program had itself written down as
deliberate — `deposit_released` defined with nothing able to queue it — and that is now
closed by `20261203101300`, with a test that enumerates the enum so no kind can be
unreachable again.

**The staging acceptance baseline is frozen** at `a39e69d`, ledger 177/177, after MP-015
was triaged and corrected. See §8b of the completion report for the frozen figures.

What remains is not something this program can do:

1. **Hand the owner `PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md`.** Nothing past WP5 is accepted
   until it has been run, and the automated browser cannot run it (MP-009). This gates
   everything else.
2. **Decide about staging recipient isolation.** Until an allowlist or `CUSTOMER_EMAIL_MODE=live`
   is set, `customer-messages` writes to nobody and no schedule exists. That is the intended
   state, not an oversight.

**Under the freeze**, only a demonstrated defect or an unmet existing requirement justifies
a further implementation change. MP-015 met that bar — the source already asserted the
invariant it did not enforce — and nothing in that round added a feature.

**What must not happen:** production deployment, a live customer-message schedule, or a
test message sent through live SMTP to satisfy a checklist.

## Superseded — Phase 1 item 5 (authenticated), for reference

The harness exists, is committed in `4f621b9` and passes 17 of 17 against the deployed
staging site — but **every one of those checks is unauthenticated**. See
`PEVVY_MASTER_BROWSER_TEST_REPORT.md` for exactly what is and is not established.

What remains, in order. Each step was designed against the real schema this session, so
none of it is speculative:

1. **Create an isolated QA identity.** Insert the auth user directly over the existing
   staging connection using `pgcrypto`, plus the matching `auth.identities` row that GoTrue
   needs for password login. Direct insert rather than `signUp`, so no confirmation mail is
   sent to a non-existent mailbox on a live SMTP configuration. The
   `on_auth_user_created` trigger (`app.handle_new_user`) will create the profile.
   Staging currently holds **3 auth users, all the owner's** — do not disturb them.
2. **Enrol a TOTP factor** through the Supabase auth API as that user, and keep the secret
   in the session scratchpad, **never in the repository**. `scripts/qa/totp.mjs` already
   derives codes and is checked against RFC 6238's published vectors.
3. **Create an isolated QA agency** with `public.create_organization(name, country,
   currency, time_zone, locale)`. It is `security definer`, granted to `authenticated`,
   idempotent per (owner, name) under an advisory lock — so this uses the application's own
   path and needs no database surgery. Configure it to match Tenant A's shape (USD,
   `tax_rate_bps` 2000, km, `America/New_York`) so figures are comparable to the acceptance
   plan. **Do not touch `Pevvy QA Tenant A` or `Tenant B`, or any WP5 acceptance fixture**
   (`RNT-2026-00007`, `-00008`, `-00009` and their vehicles).
   An agency with no billing subscription appears unconstrained on vehicles —
   `app.vehicle_limit_of` returns null when no plan row matches — which Tenant B's 20
   vehicles with no subscription corroborates. Confirm before relying on it.
4. **Sign in through `/sign-in`**, satisfy `/sign-in/verify`, and save the storage state so
   later specs reuse the session instead of re-authenticating.
5. Then the §19 authenticated journeys and the authenticated half of §20 become possible,
   and after them Phase 1 item 6 — the thirteen scenarios in
   `Roadmap/Reports/PEVVY_WP5A_FLEXIBLE_PRICING_ACCEPTANCE_PLAN.md`, whose figures are
   **gross** under USD / VAT 20% / km.

**Automated execution of those scenarios is not owner acceptance** and must never be
recorded as such.

## Known constraints that bind the work ahead

- **A test pins all 83 SECURITY DEFINER functions** (`supabase/tests/analytics-security.test.ts`).
  Every new RPC fails it until that list is updated in the same commit.
- **§23 cannot be satisfied by the current harness** (MP-005). WP6 invoice numbering and
  WP7 allocation both need it, so the local real-PostgreSQL harness comes before their
  concurrency claims.
- **WP8 is largely already built** — `report_fleet_performance` and twelve sibling RPCs
  exist. It is extend-and-reconcile, not greenfield.
- **There is exactly one money table**, `public.payments`. WP7 extends it; it does not add
  a second ledger.
- The staging build reads **only the process environment** — `PEVVY_STAGING_BUILD_INTENT`,
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and no `VITE_SUPABASE_ANON_KEY`.
  A fresh worktree has no `.env`, so `npm run build:staging` fails there until they are
  exported. That is the guard working.

## Standing constraints, every session

- Production (`ysnumxtzcgzyabrghxwq`, `pevvy.io`) is **never** accessed, migrated or deployed to.
- `origin/main` stays at `31383a9`. No force-push. No worktree deleted.
- `npx supabase db push` after a `--dry-run`; never the SQL editor, never MCP `apply_migration`.
- An applied migration is never edited; a correction is a new, later-dated migration.
- No existing business record or owner acceptance fixture is altered or deleted.
- Automated browser validation is **never** described as owner acceptance.
- Secrets are never printed and never placed in a `VITE_` variable.

## Formal status

**Roadmap completion remains 5/11.** WP5A is **simplified, corrected and deployed to the
staging database** with **owner acceptance not begun** — and its requirements for the
five-model architecture are **superseded, not accepted**. WP6–WP10 are not started.

**On browser verification, stated precisely.** WP1–WP5 carry **owner manual authenticated
acceptance** — a person signed in to hosted staging and worked the scenarios; WP3 at 28 of
28 on 2026-11-26, Incident Management at 13/13, Rental Financial Adjustments at scenarios
30–35. What has never been performed is **automated** authenticated browser verification
(`PEVVY_STG15_BROWSER_ACCEPTANCE.md`: "BLOCKED / NOT EXECUTED"). An earlier version of this
checkpoint said no authenticated browser workflow had ever run, by anyone. That was wrong
and understated the project; the two are now kept apart everywhere they appear.

---

## Checkpoint — WP6A, WP7A and MP-025 — 2026-12-05

**Where the work is.** `integration/master-roadmap` at `309c417`, in the worktree
`E:\pevvy-master-integration`. `origin/staging` fast-forwarded `a20fac3..309c417`.
`origin/main` is unchanged. The original upstream still has its push URL disabled.

**What was applied to staging** (`yeklucfthspvejlkffln`, confirmed against
`supabase/.temp/project-ref` before the command, after a clean `--dry-run`):

- `20261205130000_a_void_cannot_undo_an_allocation.sql`
- `20261205140000_one_row_per_document_one_total_per_currency.sql`

No Edge Function changed, so none was deployed.

**What the gate says.** 260 files / 5,453 tests, all passing; `scripts/test-baseline.json`
updated in the same commit from 253 / 5,337 with the reason appended to `_recordedFor`. Lint
0 errors and the 14 warnings that were already there. The staging-guarded build was **not**
run here — this checkout holds no publishable key — and a default-mode `vite build` of the
same source compiled clean instead.

**Typecheck, and a check that could not fail.** The first local typecheck was `tsc -p tsconfig.json`, which printed nothing because the root config is a solution file holding only `references` — it checked no files. The staging build's cold `tsc -b` caught a `TS2322` in `invoice-table.test.tsx` and failed. `309c417` fixes it; `tsc -b --force` now exits 0. Use `npm run typecheck`, never a hand-written `tsc -p`.

**What is newly open.**

- **MP-025** (CRITICAL, pre-existing): guarded, not closed. The guards read totals, not
  provenance. Closing it needs a provenance column on new allocation legs and a decision about
  the legs already written. That decision is the owner's, and nothing should be backfilled
  without it.
- The new view cannot be read back on staging with the only key this checkout holds, because
  `service_role` is not `authenticated`. That boundary was left alone.

**Formal status is unchanged by this package.** Roadmap completion stays where it was. WP6A and
WP7A are **deployed to staging and pending owner acceptance**; so is MP-025. No authenticated
manual verification was performed, and no automated check in this round is a substitute for it.

**The standing rules were kept.** Production (`ysnumxtzcgzyabrghxwq`, `pevvy.io`) was never
accessed. No migration was edited. Nothing went through the SQL editor or MCP
`apply_migration`. No existing business record or acceptance fixture was altered. No secret was
printed and none was placed in a `VITE_` variable.

## 2026-12-06 WP6A / WP7A / MP-025 execution update

The isolated integration checkout implemented the consolidated package. Both
new migrations were applied to staging project `yeklucfthspvejlkffln`; local
automated verification is green. The frontend build is **BLOCKED** until the
approved staging URL and browser publishable key are supplied to the executing
process. Authenticated browser UAT and owner acceptance remain open. Production
was not accessed.

## 2026-12-06 MP-026 execution state

MP-026 implementation is present on `integration/master-roadmap` and its
database migration `20261206100300_mp026_invoice_eligibility.sql` is applied to
staging. The existing one-live-invoice invariant and replacement workflow are
preserved. Duplicate issuance now has an actionable domain error; invoice
ledger states and Credit/Void eligibility are enforced at the RPC boundary and
reflected in the Documents tab.

MP-026 technical closure is **PENDING** for responsive browser certification,
staging deployment/runtime provenance and owner checklist completion.
Post-change evidence includes a canonical 261/261-file, 5,463/5,463-test run
with built-in reconciliation passed, real-PostgreSQL concurrency 23/23 plus
MP-026 3/3, and a guarded 208-file staging artifact. Owner acceptance for
MP-026 is not claimed. The owner-confirmed MP-025/WP6A/WP7A records remain
preserved. Production remains unauthorized and NO-GO.

## 2026-12-06 owner acceptance and WP8 transition

The owner has now completed the core MP-025 staging scenario for TEST MARY,
RNT-2026-00016, USD and recorded **PASS** for the full $200 collection, $50
partial refund, $150 held balance, final $150 refund, $0 held balance, $200
total refunded, Paid authorization records, Refunded in full status, unchanged
$270 outstanding and separation from rental settlement. WP6A and WP7A UI
improvements were also owner-confirmed **PASS** on staging. Owner records were
preserved.

Technical closure is **PASS**: the full regression is 261 files / 5,463 tests,
typecheck and lint are green, the test-run baseline is accounted for, and the
financial write-boundary closure migration applied to staging. WP8 — Financial
Reporting and Vehicle Profitability — is the next active phase. Production
remains unauthorized and NO-GO.

## 2026-12-11 post-MP-026 roadmap reconciliation

The read-only architecture assessment is recorded in
`Roadmap/Reports/PEVVY_INTERNATIONAL_TAX_PRODUCTS_AND_FINANCIAL_ARCHITECTURE_ASSESSMENT.md`.
MP-026 remains **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS** at
accepted staging application SHA `22bffd9f0442e710d432e3f114d71da941415266`.
The accepted authoritative invoice settlement and overpaid replacement
invoice attribution remain preserved.

`MP026-DR-A` through `MP026-DR-D` are deferred or proposed architecture only;
none is implemented or activated. The recommended next directive is
`MP026-DR-B`, while Marketing remains **ON HOLD**, production remains
**UNAUTHORIZED**, and WP8 remains **GATED**.

The current deferred names are `MP026-DR-B` **International Tax Configuration
& Charge Tax Integration**, `MP026-DR-C` **Financial Document Tax Compliance**
and `MP026-DR-D` **Agency Products & Fees Catalogue**. The customer-facing
term is **Optional Products**. The independent cancellation/no-show tax
settings proposal is superseded; all three remain unimplemented and
unauthorized.

## 2026-12-12 MP-026 DR-B3 execution state

The interrupted, owner-authorized DR-B3 execution was recovered without reset or
cleanup. Local source candidate `5ca78d4` is **IMPLEMENTED AND LOCALLY CERTIFIED**.
The candidate adds authoritative multi-tax document facts and immutable snapshots
for rental presentation, invoices, contracts, PDFs, booking conversion and full
credit-note attribution, while preserving invoice-ledger settlement semantics.

Verified local evidence: 266/266 test files and 5,509/5,509 tests PASS; DR-B3
database integration 4/4 PASS; real-PostgreSQL DR-B3 concurrency 2/2 PASS;
TypeScript PASS; ESLint 0 errors/14 warnings; touched-file formatting and
whitespace PASS; guarded local staging artifact verification PASS. Partial
multi-tax credit allocation is deliberately fail-closed pending an approved DR-C
policy.

Coordinated staging release readiness is **BLOCKED / NOT AUTHORIZED** pending
hosted migration, authenticated staging verification, browser/manual acceptance
and owner release authorization. MP-026 remains **CLOSED / OWNER ACCEPTED WITH
DOCUMENTED QUALIFICATIONS**. Marketing remains **ON HOLD**, production remains
**UNAUTHORIZED**, WP8 remains **GATED**, and DR-D remains deferred. No push,
hosted migration, deployment or production action occurred. See the DR-B3 report
at `Roadmap/Reports/PEVVY_MP026_DR_B3_INTERNATIONAL_TAX_DOCUMENT_INTEGRATION_AND_CERTIFICATION_REPORT.md`.

## 2026-12-12 MP-026 DR-B3-R1 review remediation state

Independent review findings were remediated in source commit `34315f1`. The
complete local gate is **PASS for the exercised scope**: 266/266 test files and
5,518/5,518 tests, all files accounted for, DR-B3 integration 12/12, TypeScript
PASS, ESLint PASS, and supported-file formatting/whitespace PASS. Mutation
helpers remain private, tax selection reads are invoker-scoped under tenant RLS,
credit-note source boundaries are enforced, and tax snapshots are removed
declaratively with their rental lines.

Full DR-B3 certification remains **PARTIAL / BLOCKED**. Only 2/10 DR-B3
concurrency families were exercised; browser, raster-PDF, hosted migration,
authenticated staging acceptance and owner release authorization remain open.
Staging is **BLOCKED / NOT AUTHORIZED**. No push, hosted migration, deployment
or production action occurred. The detailed evidence is in the DR-B3 report.


## International taxation clearance — 12 December 2026

**BLOCKED** at local source 2b203f9ea8c5964d8e465fb3138f86a1460952c1. Replacing a previously partially credited invoice exhausted gross value without attributable tax. DR-C owner decision and retest required. The partial multi-tax refusal remains mandatory. Five migrations pending, no promotion or hosted change. See Roadmap/Reports/PEVVY_INTERNATIONAL_TAXATION_FINAL_STAGING_RELEASE_CLEARANCE_REPORT.md.

MP-026 CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS. Marketing ON HOLD. WP8 GATED. DR-D deferred. Production UNAUTHORIZED.

## 2026-12-12 · MP026-DR-C1 credit allocation and replacement

MP-026 remains CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS. DR-B1, DR-B2 and DR-B3 are locally implemented. C1 source `b464391448b91ac77fdb64ee7519801af2627109` supports positive line allocation, successive partial credits and exact residual replacement. Canonical 267 files / 5526 tests and separate PostgreSQL concurrency 6 files / 28 tests passed. Guarded local staging build passed. Six migrations remain pending.

**BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED**. Historical partial credits without original tax attribution still prevent ordinary replacement. Signed and zero-net handling requires owner direction. Final review and authenticated UAT remain release gates. See `Roadmap/Reports/PEVVY_MP026_DR_C1_CREDIT_ALLOCATION_AND_REPLACEMENT_INTEGRITY_REPORT.md`.

DR-C2 financial document compliance deferred. DR-D Products & Fees Catalogue deferred until the taxation release checkpoint. Terminal 2 and Marketing ON HOLD. WP8 GATED. Production UNAUTHORIZED. No push, hosted migration, deployment or staging acceptance. Await separate controlled staging authorization.

## 2026-12-14 — MP-026 International Taxation closure state

Owner accepted targeted manual UAT on deployed staging source `ee6653a8175f295a4c236824215049b04b96eb83`, project `yeklucfthspvejlkffln`. Eight targeted document requirements passed; zero failed or outstanding, and no new defects were reported. Detailed owner-reported amounts and qualifications are in `Roadmap/Reports/PEVVY_MP026_INTERNATIONAL_TAXATION_FINAL_OWNER_UAT_ACCEPTANCE_REPORT.md`.

MP-026 CLOSED. International Taxation COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED. Production NOT AUTHORIZED. Terminal 2 Marketing ON HOLD; WP8 GATED; DR-D Optional Products awaits owner authorization.
