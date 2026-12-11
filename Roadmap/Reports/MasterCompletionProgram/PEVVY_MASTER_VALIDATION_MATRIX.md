# Pevvy master completion — validation matrix

One row per work package, one column per gate condition in directive §26. A cell is only
ever filled from evidence that exists; `—` means not applicable, blank means not yet done.

Directive §29 forbids collapsing these into one ambiguous status, so they stay separate:
**implemented** · **locally verified** · **hosted verified** · **staging deployed** ·
**browser verified** · **technically accepted** · **owner accepted** · **production ready**
· **production deployed**.

## Legend

| | |
|---|---|
| **yes** | done, with evidence recorded and linked |
| **no** | genuinely not done |
| **blocked** | cannot be done; the blocker is named |
| **part** | partly, and the remainder is named below |
| *(blank)* | not reached yet |

## The matrix

| Gate (§26) | WP1 | WP2 | WP3 | WP4 | WP5 | WP5A | WP6 | WP7 | WP8 | WP9 | WP10 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Requirements implemented | yes | yes | yes | yes | yes | yes | yes | **yes** | **yes** | **part** | **part** |
| User-facing workflows accessible | yes | yes | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** | **yes** |
| Database changes verified | yes | yes | yes | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** |
| Security controls verified | yes | yes | yes | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** |
| Financial integrity verified | — | — | — | yes | yes | yes | yes | yes | **yes** | **yes** | — |
| Automated tests passed | yes | yes | yes | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** |
| Every expected test file executed | yes | yes | yes | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** |
| Hosted migrations applied | yes | yes | yes | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** |
| Hosted structural verification | yes | yes | yes | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** |
| Hosted behavioural verification | yes | yes | yes | yes | yes | **part** | **yes** | **yes** | **yes** | **yes** | **part** |
| Staging deployment verified | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** | **yes** | **yes** | **yes** |
| Authenticated browser workflows — **owner, manual** | yes | yes | yes | yes | yes | **no** | **no** | **no** | **no** | **no** | **no** |
| Authenticated browser workflows — **automated** | **no** | **no** | **no** | **no** | **no** | blocked | blocked | blocked | blocked | blocked | blocked |
| Responsive behaviour verified — **automated** | **no** | **no** | **no** | **no** | **no** | **no** | **no** | **no** | **no** | **no** | **no** |
| Regression coverage passed | yes | yes | yes | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** |
| Material defects resolved | yes | yes | **yes** | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** |
| Documentation updated | yes | yes | yes | yes | yes | yes | yes | **yes** | **yes** | **yes** | **yes** |
| Independent reviewer approval | yes | yes | **yes** | yes | yes | **no** | **no** | **no** | **no** | **no** | **no** |
| **Owner accepted** | yes | yes | **yes** | yes | yes | **no** | **no** | **no** | **no** | **no** | **no** |

## MP-015 and the acceptance freeze — 2026-12-04

**The "Material defects resolved" row stays YES**, and it was re-examined rather than
assumed. MP-015 was open against WP8 when that row was last set; it is now resolved
(`20261203101400`) and the investigation behind it is in
`PEVVY_MP015_CROSS_CURRENCY_TRIAGE_REPORT.md`.

Two things about that entry were wrong as first written and are corrected: the function is
`public.maintenance_actual_cost`, not `..._minor`, and the severity was **LOW on an
assumption that was never checked** — that mixed currencies were a case most agencies
would never hit. The product permits them from its own screens, so it is MEDIUM.

**No gate cell moved as a result.** The correction changes no signature, no caller and no
screen; it constrains an input so an existing figure is correct by construction. Accepted
maintenance workflows are preserved, which is what the directive required, and five of the
fourteen new tests exist only to prove the rebuild did not drop the invariants
`20261128130000` added.

## WP8, WP9 and WP10 — what "part" means, exactly

Added **2026-12-04**, after the work.

**WP9 "Requirements implemented" is PART.** The work package lists thirteen exception
areas. Nine were already shipped and are reused rather than rebuilt: exceptional
cancellation (`rental_cancel` with a kept fee), early and late return (`rental_check_in`,
`rental_complete`), overdue rentals (`rental_is_overdue` and the board), breakdown and
theft (Incident Management), recall (Maintenance Management), and exceptional completion.
Four were missing and are built here: no-show handling, tolls, traffic violations and
administrative charges as charges in their own right, and the manager-authorized
correction of a finalised return reading. **What is not built:** nothing in the list.
The row is `part` because "reused" is a claim about nine existing features that this
program verified by reading, not by re-testing each one end to end.

**WP10 "Requirements implemented" is PART**, and the one remaining piece is deliberate.
Every message, the queue, the duplicate suppression, the retry and the delivery history
exist and are tested. The sender exists, is tested and is deployed. **It sends nothing**,
because the work package forbids enabling a live customer notification schedule without
proving staging recipient isolation first, and that has not been proved. That is the whole
of what `part` means here.

**The `deposit_released` gap is closed** (`20261203101300`). It was listed as deliberately
unfinished and should not have been: a message kind that nothing can queue is a gap, not a
deferral. A test now enumerates the enum and fails on any kind no function produces.

**WP8 "User-facing workflows accessible" is YES**, and it was nearly no. The distance
revenue function was written, tested and had no screen — a database function nobody can
see is not a completed work package, whatever the suite says about it. The reports page
carries it now, as its own card rather than a column on the fleet table: fleet revenue is
measured from payments and distance revenue from the charge ledger, and putting two
different kinds of figure in one table invites somebody to subtract them.

**The hosted rows went to YES on 2026-12-04**, with the ledger count beside them as this
file promised: `20261203100700` through `20261203101300` are applied, the ledger reads
**176 / 176 with zero drift**, and hosted behaviour was verified **36 of 36**, plus **5 of
5** for the deposit-release message, against the deployed function bodies — every writing step inside a transaction that ended in ROLLBACK.
Output: `evidence/hosted-wp6-wp10-2026-12-04.txt`.

**WP10's behavioural row is PART, not yes.** Everything the database does was verified:
the events queue a message, duplicates are impossible, an invoice cannot be silenced. What
was NOT verified is the sender actually sending, because it is deliberately inert — no
`CUSTOMER_MESSAGE_RUNNER_SECRET` is set, so the live function answers 401 to a POST with
no bearer and to one with a wrong bearer, both confirmed. A message has never left the
building, and that is the intended state until staging recipient isolation is proved.

## WP5A, WP6 and WP7 — what the cells above are saying

Last corrected **2026-12-04**, against the live environment rather than against the previous
version of this file.

**"Material defects resolved" is yes for WP5A** because MP-011, MP-012 and MP-013 are fixed,
proven and on staging, and MP-014 is closed. The row is about defects, not about acceptance;
the acceptance rows below it are still **no**, and that is the honest answer.

**"Requirements implemented" is NO for WP7**, corrected 2026-12-04. It briefly read yes, which
was wrong: WP7's requirements include an agency-level payment view, allocation search and
filtering, and an accounting-compatible export, and none of those exist. A certified database
layer is not the work package.

**"Independent reviewer approval" is NO for WP5A, WP6 and WP7**, corrected 2026-12-04. It read
yes for all three, and there is no evidence for any of them: no independent reviewer has
examined this work. WP1–WP5 carry recorded reviews; these do not, and a row that says
otherwise is the kind of claim this matrix exists to prevent.

**"Hosted behavioural verification" is no for WP6 and WP7.** Their migrations are applied and
structurally verified, but nothing has exercised invoicing or allocation against the hosted
database as a real user. Calling that yes on the strength of a passing local suite is exactly
what §29 forbids.

**"Staging deployment verified" is PART for WP5A.** The pricing and distance-billing half is
applied (ledger 167) and the deployed bundle was read back off the live site. The public
booking half is not: `20261203100500` and `20261203100600` are unapplied, the updated
public-booking Edge Function is undeployed, and the containment that keeps usage-priced
vehicles off the page is deliberately still in force.

**"Authenticated browser workflows — automated" is blocked, not no,** for WP5A onward: the
harness exists and MP-009 is what stops it. Per the continuation directive, MP-009 is a
limitation of the isolated automation environment and is **not** a blocker to owner manual
acceptance or to completing the implementation program.

## What the browser rows mean — a correction

An earlier version of this matrix said *"no authenticated browser workflow has ever been
run against Pevvy, by anyone, for any work package."* **That was wrong**, and it understated
the project. It conflated two different things.

**Owner manual authenticated acceptance has happened.** WP1–WP5 were accepted by the owner
working in a real browser, signed in, on hosted staging. `PEVVY_MAINTENANCE_MANAGEMENT_FINAL_ACCEPTANCE.md`
records it in terms: *"Recorded by: the owner, on hosted staging, signed in"* — 28 of 28
scenarios, zero failures, zero observations, at staging commit `131ac9a0`. Incident
Management closed the same way at 13/13, and Rental Financial Adjustments at scenarios
30–35.

**Automated authenticated browser verification has never happened.** That is the gap, and
it is the one §19 exists to close. `PEVVY_STG15_BROWSER_ACCEPTANCE.md` records it plainly:
*"BLOCKED / NOT EXECUTED — no authenticated browser automation session or staging test
credentials were supplied."* At `d370316` there was no Playwright installation, no e2e
directory and no `.spec.` file anywhere — verified, not assumed.

The two rows are therefore kept apart, because they carry different weight. A human who
worked through 28 scenarios and signed them off is real evidence. It is not reproducible,
does not re-run on every change, and does not survive a regression — which is what the
automated row is for.

This is directive §19's reason for existing, and it is Phase 1 item 5.

**Partially addressed on 2026-12-03, for the public surfaces only.** A Playwright harness
now runs against the approved staging deployment: 17 of 17 passed, covering that the app
boots rather than serving a fallback, that no asset is an SPA fallback, that nothing
requests production, that no usable privileged credential reaches the browser, and that
the **marketing page and the sign-in form** do not scroll horizontally at any of the 13
viewports §20 names. 26 screenshots are kept in
`evidence/2026-12-03-public-shell/`. See `PEVVY_MASTER_BROWSER_TEST_REPORT.md`.

The rows above stay **no** regardless, and deliberately. None of that is authenticated, and
§20 says in terms that sign-in screenshots are not evidence about authenticated pages.

## Per-package notes

**WP3 Maintenance Management** — **FUNCTIONALLY ACCEPTED — CLOSED, 28/28, frozen**, owner
recorded 2026-11-26 at staging commit `131ac9a0`
(`PEVVY_MAINTENANCE_MANAGEMENT_FINAL_ACCEPTANCE.md`). An earlier version of this matrix
marked its defects, reviewer approval and owner acceptance as "no", carried over from
`CLAUDE.md`'s 2026-11-25 handoff note. That note **predates the acceptance by a day** and
is stale.

**Owner acceptance is not production readiness**, and this correction does not grant it.
WP3 sits in Production Release 1 and still needs that release's own package, gates and a
separate owner authorization. Two worktrees hold its lineage
(`E:\pevvy-maintenance-20261125`, `E:\pevvy-maintenance-acceptance-20261125`).

**WP5 Security Deposits** — owner-accepted. Qualifications Q1–Q5 and Q7 stand. Q6 says
neither WP5 pre-apply capture was restore-tested; that remains true of the two WP5 captures.

**WP5A Simplified Daily Rental Pricing and Distance Billing** — renamed 2026-12-05 by
owner decision. It was *Flexible Rental Pricing*, and the five-model architecture that name
described has been **withdrawn**.

> **The five-model requirements are SUPERSEDED, not accepted.** They were implemented,
> applied and deployed, and they worked at the database throughout; the owner withdrew the
> architecture as a product decision after using it. A superseded requirement is not a
> passed one and this matrix does not record it as either. The arithmetic, the enum, the
> columns and the tests all remain, because contracts signed on those terms must still be
> serviceable — that is historical compatibility, not continued support.
>
> **WP5A is NOT owner accepted**, per the directive, and cannot become so until the owner
> retests. Four defects they reported (UAT-001 through UAT-004) are corrected and three of
> them had one root cause, MP-016.

Implemented and deployed to staging. **Acceptance has not begun**: the scenarios are
prepared and none has been run under the simplified architecture. `WP5A-DEP-01` (public
booking) is closed; the containment was lifted by `20261203100600`.

**WP6–WP10** — not started. Surface inventories for WP6, WP7 and WP8 are complete and
recorded in `PEVVY_MASTER_DEPENDENCY_GRAPH.md`.

## Cross-cutting certifications (§21–§23)

| Certification | Status |
|---|---|
| Financial end-to-end (§21) | not started. WP5A's five pricing models were verified at the database in a rolled-back transaction; that is not the §21 dataset |
| Security (§22) | partial. WP5A's authorization boundaries were tested under real authenticated roles. The full permission matrix across WP6–WP10 is not started |
| Concurrency and atomicity (§23) | **unblocked 2026-12-03.** A disposable real PostgreSQL 17 harness with independent sessions is in the repository and proven: `npm run test:concurrency`, 8 tests, including a same-key double submission that produces one payment row and a second session observed waiting on `Lock`. Payments are certified; **invoice numbering (WP6) and allocation (WP7) are not yet, because they do not exist yet** |
| Backup and recovery (§18) | partial. The WP5A dump capture was restore-tested into a fresh PostgreSQL 17 with zero errors and byte-identical digests. `WP5-VER-003` stays **open**: Supabase's managed backups have never been restore-tested, and a verified dump is not that |
| Responsive and accessibility (§20) | not started |


---

## Automated authenticated verification — 2026-12-03

The row this matrix carried as empty since the program began is now partly filled. It is
recorded in three parts, because they are not the same evidence and must not be conflated.

| Kind | State | What backs it |
|---|---|---|
| **Owner manual authenticated acceptance** | present, for WP1–WP5 | A person signed in to hosted staging and worked the scenarios: WP3 at 28/28, Incident Management at 13/13, Rental Financial Adjustments scenarios 30–35. Real evidence; not reproducible, and it does not re-run on a change |
| **Automated authenticated verification (API)** | **11 of 11, 2026-12-03** | `scripts/qa/verify-authenticated-access.mjs` against hosted staging as real aal2 users with no service key. Covers authentication, assurance level, tenant isolation both ways, and the restricted-agency control on both the table and the RPC path. Evidence: `evidence/authenticated-access.json` |
| **Automated authenticated BROWSER acceptance** | **still empty** | Blocked by MP-009. The thirteen WP5A scenarios write, and the QA agency is read-only until it has a subscription |

The public, unauthenticated shell remains separately covered at 17 of 17
(`e2e/deployment-shell.spec.ts`) across the thirteen named viewports.

---

## WP6 Rental Invoicing — 2026-12-03

| Gate | State | Evidence |
|---|---|---|
| Implementation | **complete** for database, documents and interface | migration `20261203100000_rental_invoicing.sql`; `src/features/invoices/`; `src/pages/invoices/InvoicesPage.tsx` |
| Automated tests | **76** | 47 database, 15 PDF, 9 panel, 5 real-PostgreSQL concurrency |
| Numbering concurrency | **certified against real PostgreSQL** | `concurrency/invoice-numbering.concurrency.test.ts` — consecutive numbers, `Lock` observed, no collision, one invoice per key |
| Duplicate issuance | **prevented at an index, not by a prior read** | partial unique index on `(organization_id, issue_idempotency_key)` |
| Canonical chain | **green**, every file reconciled | 227 files / 4886 tests |
| Reviewer approval | not yet sought | — |
| Owner acceptance | **not sought, and not claimable** | the scenarios write, and the QA agency is read-only until MP-009 clears |
| Production readiness | **no** | Production Release 2, with WP7, and that package has its own gates |

**Delivery through the communications subsystem is deliberately out of scope here.** WP6 lists
it, WP10 owns the channel, and building a second mail path to satisfy a checklist is how two
of them end up disagreeing about what was sent.

---

## WP7 Payment Reconciliation — 2026-12-03

| Gate | State | Evidence |
|---|---|---|
| Implementation | **complete** for the database layer and the MP-004 interface fix | migration `20261203100100_payment_reconciliation.sql` |
| Automated tests | **37** | 33 database, 4 real-PostgreSQL concurrency |
| MP-004 | **fixed** | five tests about the retry rather than the happy path |
| MP-010 (found here, a WP6 defect) | **fixed** | one live invoice per rental; proven under contention |
| Double allocation | **impossible, demonstrated** | two sessions racing for the last of an account balance — exactly one succeeds |
| Deterministic locking | **payment, then invoice**, everywhere | second session observed waiting on `Lock` |
| Immutable financial history | **enforced** | no update path, no delete path; reversal is a negative row |
| Canonical chain | see the commit | 228 files / 4922 tests |
| Reviewer approval | not yet sought | — |
| Owner acceptance | **not sought, and not claimable** | the scenarios write, and the QA agency is read-only until MP-009 clears |
| Production readiness | **no** | Production Release 2, with WP6, and that package has its own gates |

**Not yet built:** the agency-level payment management screen, search and filtering over
allocations, and accounting-compatible exports. The brief lists them under WP7 and they are
interface work on top of a database layer that is now certified; they are not claimed as
done.

---

## WP5A after the pricing simplification — 2026-12-05

The owner withdrew the five-model architecture and reported four defects against it. This
section records what that changed in the cells above, and what it did not.

| Gate | State | Evidence |
|---|---|---|
| Requirements implemented | **yes**, for the simplified architecture | one daily rate, three distance configurations, derived rather than chosen |
| Five-model requirements | **superseded** — see above | withdrawn by owner decision, not failed |
| User-facing workflows accessible | **yes** | the vehicle form, the booking wizard and the public booking page all read one pricing contract |
| Database changes verified | **yes** | three migrations, each with a self-check that runs on every replay |
| Security controls verified | **yes** | `vehicle_fleet` restated `security_invoker`, `anon` unchanged at nothing; the permission matrix is green |
| Financial integrity verified | **yes**, locally | the owner's Examples A, B and C computed through the shared functions; a $30 vehicle can no longer produce a rental at nought |
| Automated tests passed | **yes** | canonical chain 249 files / 5,280 tests, gate passed; artifact 206 files, SHA-256 `94769b04…` |
| Real PostgreSQL concurrency | **yes** | **23 / 23**, four files, one execution — run because the withdrawal guard adds a trigger to `rentals` |
| Hosted migrations applied | **yes** | ledger **180 / 180**, zero drift, head `20261205100200`, no anomaly warning |
| Hosted structural verification | **yes** | the contract, the guard on both tables and the constraint, read from the deployed catalogue |
| Hosted behavioural verification | **11 / 11** | against the deployed bodies, inside a transaction that rolled back — `evidence/hosted-pricing-2026-12-05.txt` |
| Frontend deployed to the staging site | **yes** | `origin/staging` at `9b6d71e`, Hostinger rebuilt; the deployed `VehicleForm` and `RentalNewPage` chunks match this build byte for byte apart from imported chunk names, and `errors-DeBflMGM.js` is the same file |
| **Authenticated browser workflows — automated** | **blocked** | MP-009, unchanged |
| **Authenticated browser workflows — owner, manual** | **no** | and this is the gate that matters now |
| Material defects resolved | **yes** | MP-016 through MP-021 |
| Owner accepted | **NO, and not claimable** | the owner must retest; nothing in this session is acceptance |

### Three kinds of verification, kept apart

The directive asked that these be distinguished, and they are different evidence:

| | What it proves | What it does not |
|---|---|---|
| **Component-level** | that the real `VehicleForm` and the real booking wizard, driven by typing and clicking, produce the figures and refusals claimed | that the deployed site behaves this way, or that a signed-in person can reach these screens |
| **Hosted database** | that the deployed bodies — not a local replay — hold the contract, the guards and the constraints | anything about the browser, the bundle, or what a person sees |
| **Browser** | what a person actually experiences, signed in | — and this is **absent**: MP-009 still blocks automated authenticated browser work, and no manual pass has been run |

Component-level verification is **not** browser acceptance and is not recorded as such
anywhere in this program.

---

## WP7 after the payment allocation and distance display remediation — 2026-12-05

The owner found two defects in authenticated manual staging acceptance: the Assign Money
screen refused every allocation of a $24.00 unassigned payment with a message naming no
field (**MP-022**), and a distance charge displayed its rate in minor units — *"300 km at
190 per km"* where $1.90/km was agreed (**MP-023**). Both are now root-caused, corrected and
deployed to staging. Full account:
`Roadmap/Reports/PEVVY_WP7_PAYMENT_ALLOCATION_UAT_REMEDIATION_REPORT.md`.

| Gate | State | Evidence |
|---|---|---|
| Root cause established before remediation | **yes** | the account, not the payment, is what `payment_allocate` spends; `payment_is_allocatable` mirrored four of five refusals. Read from staging: three $24.00 rows netting to nought |
| Invoice balances implicated | **no — and confirmed so** | $252.00 and $264.00 are correct. `evidence/wp7-owner-records-before-2026-12-05.txt` |
| Database changes verified | **yes** | two migrations, each with a self-check that runs on every replay and ran on staging |
| Security controls verified | **yes** | `payment_ledger` rebuilt with `security_invoker = true` and its original grants; `anon` still granted nothing; `app.assert_views_are_security_invoker()` called |
| Financial integrity verified | **yes** | `payment_allocate` untouched; no figure in a charge changed; `alloc_count` is 0 on staging before and after |
| Targeted regression | **43 / 43** | 15 database, 8 dialog, 20 formatting |
| Surrounding regression | **630 / 630** | 34 files across payments, rentals, invoices and five database suites |
| Automated tests passed | **yes** | canonical chain **252 files / 5,323 tests**, gate passed; artifact 207 files, SHA-256 `388f981e…` |
| Real PostgreSQL concurrency | **23 / 23** | run because `payment_ledger` and the allocation path changed — `evidence/concurrency-wp7-2026-12-05.txt` |
| Hosted migrations applied | **yes** | ledger **182 / 182**, every entry paired `local == remote`, head `20261205110100` |
| Hosted structural verification | **yes** | the new column, the predicate, both posting functions and the grants, read from the deployed catalogue |
| Hosted behavioural verification | **yes** | on isolated fixtures inside a transaction that rolled back — `evidence/hosted-wp7-2026-12-05.txt` |
| Frontend deployed to the staging site | **yes** | `origin/staging` fast-forwarded `9b6d71e..01ea275`; `errors-Si5wXzct.js` and `charge-description-X1ngNbpl.js` byte-identical, `PaymentsPage` identical once chunk-hash references are normalised — `evidence/hosted-wp7-frontend-2026-12-05.txt` |
| Owner UAT records preserved | **yes, proved** | before and after readings identical, `updated_at` included; `alloc_count` 0 both times |
| Five passed WP7 payment-history checks | **preserved** | `unallocated_minor` deliberately unchanged |
| Six passed vehicle availability and pricing retention checks | **preserved** | no pricing or totals function touched |
| **Authenticated browser workflows — automated** | **blocked** | MP-009, unchanged |
| **Authenticated browser workflows — owner, manual** | **no** | the gate that matters |
| Material defects resolved | **yes** | MP-022, MP-023 |
| Owner accepted | **NO, and not claimable** | **WP7 payment allocation stays pending owner acceptance until a successful allocation *and* a reversal have been manually validated. The distance display defect stays pending owner verification of the corrected formatting.** |

### One gap found and deliberately left

`npm run setup:site` reports four Edge Functions not deployed to staging:
`account-closure`, `account-closure-notice`, `gps-provider`, `mfa-reset`. Pre-existing and
unrelated — nothing in this work package touches `supabase/functions/` — so it was not
fixed here, under the directive's instruction not to widen scope. It is a real gap: an
undeployed function fails at runtime as "could not reach the server". Raised for the
master program to schedule.

---

## WP7 after the duplicate assignable funds remediation — 2026-12-05

**MP-024**, found by the owner hours after the MP-022/023 deployment, and **caused by
MP-022**. "Still to assign" offered the same $84.00 twice after an allocation was reversed —
$168.00 against an account holding $84.00. Full account:
`Roadmap/Reports/PEVVY_WP7_DUPLICATE_ASSIGNABLE_FUNDS_REMEDIATION_REPORT.md`.

| Gate | State | Evidence |
|---|---|---|
| Root cause established before remediation | **yes** | `allocatable_minor` was computed per row as `least(row, pool)`, so N receipts on one pool reported the pool N times. Read from staging before the fix: two rows at `allocatable=8400` against `balance=8400` |
| Defect attributable to this programme | **yes, and recorded as such** | MP-022 shipped it, named it in its own report as "the honest answer for a pool", and a test asserted it. That paragraph is corrected in place; the test is rewritten |
| Underlying ledger redesigned | **no** | `payment_allocate`, `customer_apply_credit` and `customer_record_credit` untouched; the database never would have spent $168.00 |
| Historical records deleted or altered | **no** | nothing deleted, voided, hidden or altered; `unallocated_minor` unchanged; no allocation fabricated |
| Invariant established | **yes** | sum of `allocatable_minor` over a customer and currency **equals** the account balance — asserted by the migration self-check, by every regression test after every change of money, and across every account on staging |
| Targeted regression | **13 / 13** | all twelve directive items plus the quiet row and the double-spend refusal |
| Surrounding regression | **99 / 99** | payments feature and pages, `payment-ledger-views`, `payment-reconciliation`, `payment-idempotency`, `analytics-security` |
| Automated tests passed | **yes** | canonical chain **253 files / 5,337 tests**, gate passed; artifact 207 files, SHA-256 `843dbecf…` |
| Real PostgreSQL concurrency | **23 / 23** | run because `payment_ledger` was rebuilt — `evidence/concurrency-mp024-2026-12-05.txt` |
| Hosted migrations applied | **yes** | ledger **183 / 183**, zero unpaired, head `20261205120000` |
| Hosted structural verification | **yes** | `security_invoker`, grants, five columns, the distributed claim and the business-date order, read from the deployed view |
| Hosted behavioural verification | **yes** | **every** customer and currency on staging: 4 reconciled, 0 mismatched, worst overstatement 0 — `evidence/hosted-mp024-2026-12-05.txt` |
| Frontend deployed to the staging site | **yes** | `origin/staging` fast-forwarded `01ea275..a20fac3`; the deployed payments chunk is identical to this build once chunk-hash references are normalised — `evidence/hosted-mp024-frontend-2026-12-05.txt` |
| Owner UAT records preserved | **yes, proved** | RNT-2026-00013, RNT-2026-00014, INV-00005, six payment legs, the allocation and the reversal identical before and after, `updated_at` included |
| Previously passed allocation and reversal acceptance | **preserved** | untouched by this change; only which row displays the claim changed |
| Five passed WP7 payment-history checks | **preserved** | `unallocated_minor` unchanged, and the CSV export reads it |
| Owner accepted | **NO, and not claimable** | **MP-024 is pending owner verification. WP7 payment allocation remains pending owner acceptance.** |

### What this entry is also recording

MP-022 was marked RESOLVED this morning with a known shortcoming described in its own
report and defended in its own migration comments. The owner found that shortcoming the same
day. **A described defect is an open defect.** The matrix should not have carried MP-022 as
resolved while that paragraph stood, and the lesson is recorded here rather than left to the
next reader to infer.

## WP6A and WP7A — the financial UI package, and MP-025 — 2026-12-05

Directive: `Roadmap/Prompts/PEVVY_WP6A_WP7A_FINANCIAL_UI_IMPROVEMENTS_PROMPT.md`.
Report: `Roadmap/Reports/PEVVY_WP6A_WP7A_FINANCIAL_UI_IMPROVEMENTS_REPORT.md`.
Commits `f22edbf` and `309c417` on `integration/master-roadmap`, deployed to `origin/staging`.

| What was checked | Result | Evidence |
|---|---|---|
| §5's Void investigation | **defect found: MP-025** | voiding the booking leg of a live allocation was accepted; $84.00 left the account and the booking while the receipt and the invoice still read as allocated |
| MP-025 fixed in the database | **yes** | four invariants over records already written, no new column, no backfill — `20261205130000_a_void_cannot_undo_an_allocation.sql` |
| MP-025 fixed on screen | **yes** | `voidBlockedReason` withholds the control and prints the reason; `rental_allocation_position` reads the allocation ledger |
| MP-025 fully closed | **no — stated** | the guards read totals, not provenance; the limit is written in the migration, the defect register and §2 of the report |
| New read model justified | **yes** | `invoice_ledger` is `rental_invoice_detail`'s arithmetic lifted to a set, reconciled against it document by document by the migration self-check and by `supabase/tests/invoice-ledger.test.ts` |
| Competing balance calculation introduced | **no** | every figure comes from an existing view, RPC or `app.*` function; the new objects project, they do not compute a second ledger |
| Attribution rule | **evidence-led** | allocations name an invoice and are used when they exist; a booking's payments are used only where one collectible invoice exists; `settlement_basis` records which, and a reissue's credited predecessor is not a rival |
| Rule checked against the owner's data **before** deployment | **yes** | temp view in a read-only staging session — `evidence/wp6a-invoice-ledger-preview-2026-12-05.txt`; the naive rule would have reported fully paid RNT-2026-00011 as owing $954.00 |
| Currencies aggregated into one figure | **never** | `invoice_summary` and `money_summary` group by currency; a test asserts the summed-across-currencies figure never appears |
| Agency totals from the current page | **no** | both summaries read the whole view; each tab's footer labels its own figure as this page's |
| MP-024 invariant preserved | **yes** | `allocatable_minor` is the only available figure in table, compact list and CSV; `unallocated_minor` is in no display path; Assign gated on it |
| Fully credited invoice still accessible, not collectible | **yes** | INV-00001 keeps its row, number and PDF, reads `Fully credited — not collectible`, contributes nothing to what is owed |
| Payment due dates invented | **no** | the column reads `Not recorded`; age comes from the existing `days_outstanding` |
| Transaction type inferred from free text | **no** | classified from `deposit_transfer_id`, `rental_id` and `direction` only; matching on `notes` was considered and refused |
| Security boundaries changed | **no** | no RLS policy, authorization function or grant altered; `service_role` is still refused the view's computed columns and that refusal was left in place |
| Automated tests passed | **yes** | canonical chain **260 files / 5,453 tests**, lint 0 errors / 14 warnings (baseline); baseline updated in the same commit from 253 / 5,337 |
| Typecheck | **clean, after a correction** | the first local check was `tsc -p tsconfig.json`, and the root config is a solution file holding only `references`, so it checked nothing; the staging build's cold `tsc -b` caught `TS2322` in `invoice-table.test.tsx` and failed. Fixed in `309c417`; `tsc -b --force` now exits 0 |
| Staging-guarded build run locally | **no — stated** | no publishable key in this checkout; a default-mode `vite build` compiled clean and `tsc -b` was run cold. The guarded build on Hostinger is what failed first and what passes now |
| Hosted migrations applied | **yes** | both applied to `yeklucfthspvejlkffln` after a clean dry-run; the self-checks ran on the deployed database and raised nothing |
| Hosted structural verification | **yes** | view and three RPCs exposed — `evidence/wp6a-wp7a-staging-after-deploy-2026-12-05.txt` |
| Hosted behavioural verification of the new view | **not performed — stated** | `service_role` cannot evaluate its computed columns; the figures were read before deployment, and the migration self-check re-verified the arithmetic during the push |
| Owner UAT records preserved | **yes, read back** | eight numbered documents unchanged and none voided; 48 payments, 4 voided; TEST JOHN's allocation, reversal with reason, and the allocation that stands, all intact |
| Before-and-after screenshots | **yes** | 12 before, 15 after, at 1440 / 834 / 390 — `evidence/wp6a-wp7a-screens-2026-12-05/` |
| Screenshots are authenticated sessions | **no** | static renders of the real components with the real stylesheet; the report says so in three places |
| Role permissions and tenant isolation | **verified where enforced** | a second organization sees no rows and an empty summary (`supabase/tests/invoice-ledger.test.ts`); **not** verified by signing in as each role |
| Previously accepted work reopened | **no** | MP-022 and MP-024 protections carried forward; the one changed artifact is the payments CSV, recorded in §10 of the report |
| Owner accepted | **NO, and not claimable** | **no authenticated manual verification was performed. WP6A and WP7A are pending owner acceptance, and so is MP-025.** |

### The one thing this entry wants read twice

MP-025 is a **pre-existing CRITICAL defect that neither MP-022 nor MP-024 introduced**, found
only because the directive asked a question about an action's visibility. It is guarded, not
closed: the guards hold on any database that has only used the controlled path, and a real
payment of the same size can still cover for an internal leg. The complete fix is provenance on
new rows and a decision about the rows already written, and that decision is the owner's.

### 2026-12-06 consolidated package update

| Gate | Status | Evidence |
|---|---|---|
| MP-025 authoritative deposit summary | **PASS** | `mp025-customer-deposit-reporting.test.ts`, 5/5 |
| Allocation/void integrity and direct UPDATE boundary | **PASS** | `allocation-void-guard.test.ts`, 12/12 |
| Invoice/Money automated UI and data suites | **PASS** | targeted suites, 45/45; Payments page 30/30 |
| Financing regression | **PASS** | 93/93 |
| Staging migrations | **PASS** | linked staging ref `yeklucfthspvejlkffln` |
| Frontend staging artifact and authenticated browser UAT | **BLOCKED / OPEN** | approved staging URL and browser publishable key absent |
| Owner acceptance / production approval | **NO-GO** | not performed or granted |

### 2026-12-06 acceptance update

| Gate | Status | Evidence |
|---|---|---|
| MP-025 core manual functional acceptance | **PASS** | Owner-confirmed TEST MARY / RNT-2026-00016 staging lifecycle |
| WP6A and WP7A UI acceptance | **PASS** | Owner-confirmed staging Invoice and Money improvements |
| Full regression certification | **PASS** | 261 files, 5,463 tests; all passed |
| Financial write-boundary verification | **PASS** | authenticated table-write rejection, controlled RPC coverage, closure migration applied |
| Broader MP-025 automated coverage | **PASS** | 8/8 dedicated tests plus existing security-deposit suite |
| WP8 transition | **NEXT / ACTIVE** | Financial Reporting and Vehicle Profitability |
| Production deployment | **NO-GO / UNAUTHORIZED** | explicit user boundary |

### 2026-12-06 MP-026 update

| Gate | Status | Evidence |
|---|---|---|
| MP-026 duplicate issuance error | **PASS** | domain-specific RPC error and client mapping |
| MP-026 invoice action eligibility | **PASS (focused)** | authoritative invoice ledger UI plus RPC guards |
| MP-026 invoice regression | **PASS (focused)** | rental invoicing 47/47; invoice panel 15/15 |
| MP-026 staging migration | **PASS** | only `20261206100300_mp026_invoice_eligibility.sql` pending then applied |
| MP-026 full regression | **PASS** | canonical single-thread worker-safe run: 261/261 files and 5,463/5,463 tests; built-in reconciliation passed and baseline was accounted for |
| MP-026 real PostgreSQL concurrency | **PASS** | existing invoice/payment concurrency 23/23 plus MP-026 lifecycle suite 3/3 against disposable real PostgreSQL |
| MP-026 responsive/browser/artifact provenance | **ARTIFACT PASS; BROWSER/DEPLOYMENT OPEN** | guarded staging build: 208 files, SHA-256 `cf90be8bfc47c5ba9fd9926ce6a42b61b95a945780e854125bcb83b440ab4bf89`; responsive browser and deployed-runtime provenance remain open |
| MP-026 owner acceptance | **OPEN** | checklist not yet performed by owner |

### 2026-12-11 post-MP-026 reconciliation

| Gate | Status | Evidence |
|---|---|---|
| MP-026 final owner closure | **CLOSED / QUALIFIED** | owner acceptance recorded; 263 files / 5,493 tests, targeted 72/72, authenticated harness 11/11, real PostgreSQL concurrency 3/3, independent overpaid attribution 1/1 |
| Authoritative settlement attribution | **PASS** | `public.invoice_ledger.settled_minor` and invoice PDF adapter use document-level settlement; rental-level receipts remain separate |
| Post-MP-026 deferred register | **RECORDED / NOT IMPLEMENTED** | `MP026-DR-A` through `MP026-DR-D` in the architecture assessment |
| Marketing staging promotion | **ON HOLD** | no Marketing worktree or branch changes authorized |
| WP8 | **GATED** | depends on separately authorized deferred financial/reporting decisions |
| Production deployment | **NO-GO / UNAUTHORIZED** | explicit boundary preserved |

### 2026-12-11 international tax and products direction

| Gate | Status | Evidence |
|---|---|---|
| `MP026-DR-B` | **DEFERRED / NOT IMPLEMENTED** | International Tax Configuration & Charge Tax Integration; shared tax contract for ordinary, cancellation and no-show charges |
| `MP026-DR-C` | **DEFERRED / NOT IMPLEMENTED** | Financial Document Tax Compliance; explicit product/tax snapshot and credit allocation work remains future scope |
| `MP026-DR-D` | **DEFERRED / NOT IMPLEMENTED** | Agency Products & Fees Catalogue; customer-facing terminology is Optional Products |
| Independent cancellation/no-show tax settings | **SUPERSEDED** | replaced by shared charge-level tax integration |
| WP8 | **GATED** | reporting certification waits for stable tax/product/document contracts |

