# MP026-DR-D Phase 1 — Implementation and Technical Certification

## 2026-12-18 — R4.3 final certification, and the regression it found

**Current disposition: PEVVY DR-D R4.3 — CONSOLIDATED REMEDIATION IMPLEMENTED; LOCAL CERTIFICATION INCOMPLETE — CANONICAL INVENTORY, REPOSITORY LINT AND GUARDED STAGING BUILD OUTSTANDING.** This supersedes the disposition recorded in the consolidated remediation section below, which reported local certification as complete with two gates outstanding. Completing those gates found a regression inside R4.3; the correction is recorded here and the gates have not all finished. Local certification only. No staging mutation, remote migration, push, deployment or production access. Branch `integration/master-roadmap` in `E:\pevvy-master-integration`. Migration inventory 209 → **210**.

### What certification found

The R4.3 package was reported as implemented and locally certified with two gates outstanding. Completing those gates found a genuine regression inside R4.3, which is recorded here in full rather than quietly repaired.

R4.3 moved optional product commitment from the clock to actual handover. That is right at the near end of a rental's life and is what the owner's policy asked for: while the vehicle is still on the forecourt, every eligible product comes off again. The expression it replaced did that job badly, but it did a second job by accident. `clock_timestamp() >= starts_at` becomes true at the scheduled start and stays true forever, so it also covered every state a rental reaches *after* it has been out. `status = 'active'` is true for exactly one phase and says nothing about a rental that has moved on.

The hole that left was narrow and real. Once a rental was **completed**, neither branch of `app.guard_optional_product_reversal` fired, so full-duration protection and a standard product whose service had long since run could both be taken off by ordinary reversal. Before R4.3 both were refused. Nothing in the canonical suite covered it, and the owner's UAT would not have reached it.

`20261225100000_mp026_dr_d_r4_3_commitment_survives_completion.sql` corrects the reversal guard and the timeline flag the interface reads, and `useRentalCommencement` follows, so the interface cannot offer a removal the database refuses.

### Why the handed-over set is exactly {active, completed}

This is established from the lifecycle functions rather than assumed:

| State | Written by | Handed over? |
|---|---|---|
| `draft`, `reserved` | creation, `rental_confirm` | No — the owner's policy, unchanged by this correction |
| `active` | `rental_check_out` only (`20261118120000:112`) | Yes |
| `completed` | `rental_complete` only, which refuses anything not already `active` | Yes, necessarily |
| `cancelled` | `rental_cancel` only, which refuses anything but a draft or reservation | Never — so a handed-over rental cannot reach the cancelled bypass |

That last row matters: it is what makes the existing cancellation bypass safe. A handed-over rental can never become cancelled, so the bypass cannot be used to launder a post-handover removal. Cancellation settlement semantics are untouched; cancelling a reservation still reverses its optional products as part of settlement, which certification asserts directly.

### Lifecycle verification

Walked on real PostgreSQL, not inspected:

| Case | Expected | Result |
|---|---|---|
| Future Reserved — per rental, per unit, per day, full-duration protection | all removable | removable |
| Historical Reserved — same four bases | all removable | removable |
| Reversal is audited, original stands | one original, one reversal | as expected |
| Active after handover — protection | locked | locked |
| Active after handover — commenced standard | committed | committed |
| Historical active with `picked_up_at` null | locked | locked |
| Returned, completion pending (`active` + `returned_at`) | locked | locked |
| **Completed — protection** | **locked** | **regressed, now locked** |
| **Completed — commenced standard** | **committed** | **regressed, now committed** |
| Cancelled | settlement reverses; no lock | settlement reversed it |
| Authorized correction after handover | permitted | permitted |

Manual insurance charges reach the same reversal guard through the same `lifecycle_class`, so they are covered by the same correction without a separate pathway.

### Customer custody verification

`public.customer_active_rental_returned_at` is `SECURITY DEFINER` with an explicit `search_path = public, app, pg_temp`, revoked from `public` and `anon`, granted to `authenticated`, and enumerated in the reserved-definer inventory. It resolves the organization from the customer and then requires `app.is_org_member` and `app.has_min_role(..., 'staff')`; a foreign customer and a missing one are refused identically, so it discloses nothing by the shape of its refusal.

One point is reported rather than claimed as tested: `public.org_role` is `('owner','admin','manager','staff')`, so `staff` is the lowest role and the staff minimum denies no member of the agency. The real authorization boundary here is membership plus the `authenticated` grant, and that is what the tests assert. There is no lower role to test against.

The ordering sorts a not-yet-returned rental first, so a customer holding two cars — one back, one still out — reads as still renting. The interface agrees: `vehicleStillOut` requires an active rental reference *and* no recorded return, so a customer with no active rental is not mistaken for one whose vehicle is out.

### Certification status — INCOMPLETE

Two gates did not complete, and the package is **not** fully locally certified.

| Gate | Result |
|---|---|
| Baseline verification | PASS — identities, ancestry, clean tree, migration checksum |
| Lifecycle walk, real PostgreSQL | **PASS — 17/17**, on the corrected source |
| Optional products, PGlite | **PASS — 26/26**, and the new case fails without the fix |
| Customer suites, PGlite | PASS — 85/85 |
| Frontend suites (rentals, customers) | PASS — 35 files, 622 tests |
| TypeScript | PASS — exit 0 on the corrected source |
| Changed-file Prettier | PASS |
| Changed-file ESLint | PASS |
| `git diff --check` | PASS |
| Native PostgreSQL concurrency inventory | **PASS 7/7, 52/52 — but on the PRE-FIX source. Invalidated; must be re-run.** |
| **Canonical inventory** | **INCOMPLETE — reaped for low memory at 13 files, 0 failures** |
| **Repository-wide ESLint** | **NOT RE-RUN since the correction** |
| **Guarded staging build** | **NOT RUN** |

### The blocker, exactly

The machine is short of memory, and the cause is outside this workstream.

- Physical: **3.59 GB free of 31.92 GB (11.3%)** after cleanup.
- Commit charge: **49.2 GB of 63.1 GB**.
- `vmmemWSL` alone holds **9.42 GB**, having grown from 3.87 GB during this session.
- Docker Desktop's daemon is wedged: `com.docker.service` is **Stopped** and the CLI does not respond. The hung `docker exec` processes belong to another workstream's live PrintTap VPS deployment (`printtap-rel-host`, `vps-deploy.sh --apply`), which is what the WSL VM is carrying. They were **not** touched: restarting Docker would have destroyed an in-flight deployment that is not ours.

Cleanup performed, limited to this workstream's own disposable resources: two orphaned `vitest` processes left by the stopped and reaped canonical runs were stopped, freeing about 0.7 GB. No unrelated user process was terminated.

Because Docker is unavailable, the native certification used the harness's own sanctioned fallback — `PEVVY_PG_TEST_URL` against a separately initialized throwaway cluster — on **native PostgreSQL 17.12**, the same major version as the pinned `postgres:17` image. `scripts/qa/pg-target.mjs` still refuses anything but a database on this machine. This is not a reduced gate: it replays all 210 migrations and runs genuinely independent sessions, and it is the path the harness documents for exactly this situation. It also removed the `docker exec` process churn that produced the earlier `0xC0000142`, which did not recur.

No test was weakened, skipped or removed, no inventory entry was dropped, and the canonical file count is unchanged.

### Release readiness — delta, still not authorized

The migration-first plan recorded in the consolidated remediation section below still stands. What this correction changes:

**Identities.** Source `fb2f32faeb25c7767d9213ad0716fbd429531634` on `integration/master-roadmap`. Migration inventory **210**. The added migration is `20261225100000_mp026_dr_d_r4_3_commitment_survives_completion.sql`, SHA-256 `f19a4e06db1a309a51e392c73aa150e5b03ef08438354123010eef1d4ef4e6fc`. Deployed staging remains `eb94c5cc11861917b5526a54d65691f967224241`, an ancestor of this source. Promotion inventory is therefore the two R4.3 migrations together, `20261224100000` then `20261225100000`, in that order.

**Ordering.** The two must be applied in filename order and in the same release. `20261225100000` patches the definitions `20261224100000` installs, asserting on their text, and refuses rather than half-applying if it does not find them. Applying the first alone leaves the completed-rental hole open; applying the second alone fails loudly and changes nothing.

**Writer quiescence.** Unchanged in kind and smaller in scope: this migration redefines `app.guard_optional_product_reversal` and `rental_optional_product_timeline` only. `CREATE OR REPLACE FUNCTION` takes a brief exclusive lock on each and in-flight calls finish against the old definition, so the window is sub-second. No table is locked, no row is rewritten.

**Compatibility.** The asymmetry runs the usual way and is why the release is migration-first. A new database with the old bundle is safe: the guard refuses a removal the old interface still offers, so staff see a refusal rather than a wrong outcome. An old database with the new bundle is the unsafe direction — the interface would correctly show a completed rental's products as committed while the database still permitted their removal. Migrations first, then the bundle.

**Data API and Storage.** No schema structure, grant, RLS policy or table changes, so the Data API isolation and Storage barrier procedure is not required, for the same reason recorded below: it exists to close a window this release cannot open.

**Backup and recovery.** Confirm a fresh completed backup before applying, as usual. Forward recovery is by function redefinition: both corrected functions are `CREATE OR REPLACE`, so a corrective migration can restore the prior definition without touching data. No historical charge, tax, payment or ledger row is read or written by either migration, so there is nothing to roll back. Frontend rollback is not database rollback; the old bundle against the new database is the safe direction, so a bundle rollback is available if the interface misbehaves.

**Deployment verification.** After applying, expect migration parity at 210 with zero drift, and confirm the two corrected functions by `pg_get_functiondef`, looking for `status in ('active', 'completed')` in the guard and in the timeline flag. Then promote the bundle and verify the served assets, project reference and noindex headers before restoring normal staging access.

**Owner UAT delta.** The ten-item plan recorded below is unchanged and still deliberately skips what RNT-2026-00038 and RNT-2026-00039 already established. One item is added, and it is the only one this correction requires: on a completed rental, confirm that vehicle protection and a product whose service had begun can no longer be removed by the ordinary action, and that the authorized correction pathway still can. Nothing in the early handover, extension, payment, credit or invoice scenarios is materially affected by this change, so none of them is repeated.

---

## 2026-12-18 — R4.3 consolidated remediation

**Current disposition: PEVVY DR-D R4.3 — CONSOLIDATED REMEDIATION IMPLEMENTED AND LOCALLY CERTIFIED — STAGING PROMOTION AND FINAL OWNER ACCEPTANCE PENDING.** This supersedes the R4.2 reconciliation dispositions below for findings A, B, C, D, E and F. DR-D is **not** closed. No staging mutation, migration application, push, deployment or production access occurred. Production remains unauthorized; Marketing ON HOLD; WP8 GATED; DR-A deferred.

### Baseline

| | |
|---|---|
| Worktree / branch | `E:\pevvy-master-integration`, `integration/master-roadmap`, clean before and after |
| Documentation HEAD at start | `bcdce1b4fc2ccdfccfcb37f05b3d3421e089f144` |
| Deployed staging source | `eb94c5cc11861917b5526a54d65691f967224241`, confirmed an ancestor of HEAD by `git merge-base --is-ancestor` |
| Certified R4.2 application commit | `f90c924a44c9e2a80613dc86d1cd5797494fa3d6`, also an ancestor |
| Migration inventory at start / end | 208 → **209**; new file `20261224100000_mp026_dr_d_r4_3_product_commitment_and_reissue_eligibility.sql` |
| Environment identity | `supabase/.temp/project-ref` and `.env.local` both `yeklucfthspvejlkffln`; no production reference present |

### The commercial policy this implements

The owner's decision, which resolved the one ambiguity the R4.2 reconciliation had flagged: **while a rental has not actually been handed over, every eligible optional product may be added and removed — protection included, on every pricing basis.** A scheduled collection timestamp passing proves nothing, and neither does the prospective service start recorded when a product is sold onto a rental whose scheduled start is already behind us. After actual handover, protection is locked against ordinary addition and removal, a standard product is committed once its own service has begun, eligible prospective standard products may still be added, and the audited billing correction pathway remains available.

Actual handover is `rentals.status = 'active'`. That column and `picked_up_at` are written in the same statement at handover, but historical backfill can leave `picked_up_at` null on genuinely active rentals, so status is the safe test. This is recorded because the choice is load-bearing in six places.

### Finding A — optional product commencement

R4.1 migration `20261221100000` moved the add-side boundary in exactly three functions and left three more behind. The result was the owner's observation: products sold onto a historical Reserved rental were committed the instant they were sold, and protection could never be removed at all before handover.

Corrected, all in one additive migration:

| Surface | Before | After |
|---|---|---|
| `public.rental_add_optional_product` | protection refused when `status = 'active' or (status <> 'reserved' and v_at >= starts_at)` | refused only when `status = 'active'` |
| `app.capture_optional_product_line` — product path | same expression | `status = 'active'` |
| `app.capture_optional_product_line` — **manual insurance path** | same expression, reached through the `else` branch for a manual `insurance` charge | `status = 'active'` |
| `public.rental_optional_product_preview` | same expression | `status = 'active'` |
| `app.guard_optional_product_reversal` — protection | locked when `status = 'active' or clock_timestamp() >= starts_at` | locked when `status = 'active'` |
| `app.guard_optional_product_reversal` — standard | committed when `clock_timestamp() >= service_starts_at`, with no handover term at all | committed when `status = 'active'` **and** `clock_timestamp() >= service_starts_at` |
| `public.rental_optional_product_timeline` | `rental_is_commenced` = `status = 'active' or clock_timestamp() >= starts_at` | `status = 'active'` — the flag now means what its name says |
| `useRentalCommencement` (`RentalDetailPage.tsx`) | `status === 'active' \|\| timeReachedStart` | `status === 'active'` |

The manual insurance path deserves a note: `app.capture_optional_product_line` carries **two** commencement checks, one for catalogue products and one in the `else` branch that handles a hand-entered `insurance` charge. R4.1 patched both without remarking on it, because PostgreSQL's `replace()` is global and both occurrences had become textually identical. The same property lets one targeted replacement correct both here, which is why the manual pathway §2 asks about is covered without a separate edit.

What was deliberately **not** changed: the prospective service start assigned when a product is sold onto a past-scheduled Reserved rental still records the moment of sale. Rewriting it to match an amended rental would fabricate a service fact. Removal is governed by the reversal guard instead, which is where the question belongs. The active-rental backdating refusal, the correction-pathway bypass, the cancelled-rental bypass and the `insurance` products must remain full-duration protection rule are all untouched, and the migration asserts the backdating guard survived rather than trusting that it did.

Frontend eligibility now mirrors the guard exactly through one shared helper, `isOptionalProductCommitted` in `optional-product-period.ts`. Protection needs no client-side time arithmetic at all; a standard product compares its own frozen `service_starts_at`, which the timeline already returned. The server remains the authority and a stale client fails closed against it.

### Finding E — invoice replacement eligibility

`public.rental_invoice_reissue_preview` now calls `app.invoice_credit_plan` — the same authoritative planner the confirmation path reaches through the credit-note trigger — **before** it builds the preview and before it inserts a quote row. The planner performs no writes, verified by inspection of every statement in `app.invoice_credit_plan_before_attribution_gate`.

Consequences, each covered by a regression: an unsupported historical invoice is refused at preview with the planner's own wording, no quote row is persisted, and no credit note, invoice, allocation, payment or ledger row moves. The refusal reads identically to the one the confirmation used to produce, because it is the same refusal arriving earlier.

The confirm-time gate is **unchanged**. This adds a gate; it does not move one. The regression asserts that independently by calling `app.invoice_credit_plan` directly and requiring it to refuse on its own. Actor binding, tenant binding, expiry, fingerprinting and single-use remain exactly as certified — the probe sits before the quote insert and touches none of them. No missing historical tax attribution is reconstructed anywhere.

### Finding D — financial preview labels

`rentals.subtotal_minor` is base hire only; products accumulate into `extras_minor`. The preview exposed that column twice: once correctly as "Base hire before/after", and once as "Subtotal before tax" / "Revised subtotal", which names the complete tax-exclusive subtotal and is therefore short by the price of every product on the contract.

The duplicate pair is replaced with the figure that was actually missing: **all charges before tax**, derived as `total_minor − tax_minor` from the same authoritative quote, for the original and revised positions. That is the server's own identity, not a second pricing engine, and it is the figure that reconciles against an invoice. Base hire keeps its own correctly named rows, so the two concepts are now visibly distinct rather than duplicated. Both accepted pricing paths are preserved and both are covered by regressions in which base hire and the charge total deliberately differ.

### Finding B — returned vehicle presentation

The administrative lifecycle is unchanged: a returned rental stays `active` until it is completed, and no status, automatic completion, settlement requirement, availability rule or reservation conflict policy was touched.

Three surfaces described physical custody from administrative status while the rental detail badge, correct since R4.1-13, said the opposite. All three now read the recorded return: the rental state description via `describeRentalState`, the customer's current activity, and the due-back line. The three operational situations are now distinct — vehicle with customer, vehicle returned with completion pending, and rental completed.

This needed one backend fact. The customer directory view already orders active rentals so that a not-yet-returned one wins, which is what keeps aggregate activity accurate for a customer holding a second vehicle; it simply never reported whether the rental it named had been returned. Rather than rewrite a 114-line shared view used across customer screens — where unrelated columns could silently drift — the smallest correction was a function following the pattern certified for `customer_last_returned_at` in R4.1-14. `public.customer_active_rental_returned_at` reports that one timestamp for the same rental, using the same ordering, behind the same tenant-membership and staff-role checks.

Security implications, stated plainly: it is `SECURITY DEFINER`, so it is enumerated in the reserved-definer allowlist in `supabase/tests/analytics-security.test.ts`, which failed the build until it was recorded there. It checks `app.is_org_member` and `app.has_min_role(..., 'staff')` before returning anything, is revoked from `public` and `anon`, and discloses a single timestamp that any member of staff can already read on the rental itself. It adds no write capability and no new table, column or policy.

### Finding C — financial summary placement

The strip's metric list is conditional, so its length varies from five upward, while placement was pinned to `grid-cols-2 sm:3 lg:4 2xl:5`. Whenever the count left a remainder of one the last metric — always Agency costs — sat alone on its own row. Fixed breakpoints cannot remove that; it is a property of a fixed column count meeting a variable item count. Placement is now `repeat(auto-fit, minmax(9.5rem, 1fr))`, which fills the final row at every width and every count. No figure, conditional metric, label, tabular alignment or component changed, and no new dependency was added.

### Finding F — service period labels

Per-rental and per-unit charges are not priced by duration, so an early handover neither reverses nor re-posts them and their recorded dates remain the original agreed facts. Those dates are unchanged. Only the label stops overclaiming: a per-day row still reads "Agreed service period", while a per-rental or per-unit row reads "Period recorded when selected". Revised per-day periods, reversal history, extension periods and frozen product facts are all preserved, and no product coverage subsystem was introduced.

### Finding G — rental agreement daily rate

Deferred, as directed, and recorded rather than implemented. `contract-document.tsx` builds its pricing disclosure only when `pricingTerms.usage_based` is true, so a flat per-day hire never prints `rental.daily_rate_minor`. The accepted agreement's five-day hire of $625.00 and final total of $1,177.39 are correct. Signature pagination remains accepted **for the tested fixture only**; no universal pagination correctness is claimed.

### Local certification

| Gate | Result |
|---|---|
| Canonical inventory | **276/276 files, 5,671/5,671 tests PASS**, 1,678 s, single worker. Inventory guard: all 276 files ran, report consistent, baseline accounted for |
| Coverage baseline | 5,650 → **5,671** (+21), file count unchanged at 276. No test file added |
| Migration replay | **209 migrations** replayed on fresh in-memory PostgreSQL as part of the canonical run |
| TypeScript | PASS |
| ESLint (repository) | **0 errors / 14 warnings**, all pre-existing and unchanged |
| Changed-file Prettier | PASS |
| `git diff --check` | PASS |
| Native PostgreSQL concurrency | **NOT COMPLETED — re-run required.** See below |
| Guarded staging build | **NOT RUN — pending** |

New regression coverage, 21 cases: 5 charge-panel cases for pre-handover removal on every pricing basis and for a prospective product on a rental already out; 5 disposable-PostgreSQL cases covering add and remove across per-rental, per-unit, per-day and full-duration protection on both historical and future Reserved rentals, post-handover locking through direct database calls, the timeline commitment flag either side of handover, and the correction pathway; 2 HandoverDialog cases separating base hire from all charges before tax on both pricing paths; 4 financial summary placement cases; 3 product timeline label cases; and 2 customer activity cases. The historical replacement refusal cases moved from confirmation to preview rather than being added, in both the PGlite and native PostgreSQL suites.

### Concurrency certification — stopped, and what it found

The native PostgreSQL run executed its full 433 s of tests and was then stopped by the harness because the system was critically low on memory. It is not complete and **must be re-run before this package is certified**. What it produced before stopping is still informative and is recorded rather than discarded:

- **One genuine test failure**, now fixed in `b379970`: `mp026-invoice-lifecycle.concurrency.test.ts` still expected an unsupported historical invoice to produce a confirmable replacement quote and to fail only at confirmation. That is exactly the behaviour Finding E corrects, and the native twin of the DR-B3 case had been missed. It now asserts the preview refusal and that no quote row persists, while keeping its existing independent assertions that `app.invoice_credit_plan` and `rental_credit_note_issue` each refuse on their own.
- **One environment failure, not a defect**: `mp026-optional-products.concurrency.test.ts` could not start its world — `Migration 2 of 209 failed (20260813090100_tenancy.sql): psql exited 3221225794`. That exit code is `0xC0000142`, a Windows process-startup failure. `tenancy.sql` is untouched by this package and replays cleanly in the canonical run, which replays all 209 migrations. This is collateral from the same memory exhaustion and needs a re-run, not a fix.
- Otherwise **49 passed, 2 skipped** across 7 files.

No test was weakened, skipped or removed to accommodate the constraint, no inventory entry was dropped, and no user process was terminated.

### Commit identities

| | |
|---|---|
| Database corrections | `c4fba3b4050a333d6b0cf5c14f1628d6652b53a7` |
| Frontend corrections | `3d924f8e3d25765e9296a66ae9b29cab0de985d3` |
| Concurrency test correction | `b379970` |
| Migration | `20261224100000_mp026_dr_d_r4_3_product_commitment_and_reissue_eligibility.sql` |
| Migration SHA-256 | `0DD0EFC70842AB886BA93948A6182B58890D4435E098780D6187D37FD92B7237` |

### Owner UAT plan — R4.3 only

Deliberately short. RNT-2026-00038 and RNT-2026-00039 stay accepted historical evidence and are not re-run; the full early handover, extension, payment, credit and invoice lifecycle is not repeated. What follows covers the corrected findings, the evidence genuinely outstanding, and the one previously accepted behaviour this package materially touches.

Fixture note: items 1 and 2 need a **confirmed Reserved** rental whose **scheduled collection time has already passed and whose vehicle was never collected**. That is the only configuration in which the old and new rules differ, so a future-dated reservation proves nothing here. Create it by confirming a short reservation and letting its collection time pass, or by adjusting a synthetic fixture's scheduled start.

| # | Scenario | Action | Expected |
|---|---|---|---|
| 1 | **Pre-handover removal, all four bases** (Finding A, and the outstanding removal evidence) | On the historical Reserved rental add Additional Driver (per rental), Child Seat (per unit), GPS (per day) and Vehicle Protection, then remove each one | Every product adds **and removes**. No "committed", "locked" or "after the rental has commenced" message appears while the rental is Reserved. Each removal leaves the original charge on the contract with a matching reversal, and the total returns to where it began |
| 2 | **Commitment still bites after handover** (Finding A, the half that must not regress) | Re-add protection and GPS, hand the vehicle over, then try to remove each | Both refused. Protection reads "cannot be added or removed once the vehicle has been handed over"; GPS reads "committed because its service has begun". A manager's billing correction is still available |
| 3 | **Replacement eligibility arrives early** (Finding E) | On RNT-2026-00017, open the invoice replacement | The historical tax attribution refusal appears **on the preview**, with no financial preview presented and **no enabled Credit and re-issue button**. Confirm no credit note or invoice was created |
| 4 | **Supported replacement still works** (Finding E regression) | Run a replacement on a rental with a supported modern invoice | Preview and replacement behave exactly as accepted in the previous round, including customer credit carry-forward |
| 5 | **Preview names its figures** (Finding D) | Start an early handover on a rental carrying optional products, on both the keep-price and reprice paths | "Base hire before/after" shows the hire only. "All charges before tax, before/after" shows the complete tax-exclusive total and is **larger** than base hire when products are present. No row is labelled "Subtotal before tax" |
| 6 | **Returned, completion pending** (Finding B) | Record a return without completing the rental, then open both the rental and the customer | Rental header still reads "Vehicle returned · rental completion pending" and its description no longer says the vehicle is with the customer. Customer activity reads **Completion pending**, the due-back promise is gone, and the rental is still listed |
| 7 | **A customer with two rentals** (Finding B, aggregate accuracy) | A customer with one vehicle returned-pending and another genuinely out | Customer activity still reads **Renting**, naming the rental that is actually out |
| 8 | **Financial summary layout** (Finding C, and the outstanding R4.1-03 item) | View the financial summary at desktop, tablet and phone widths, and at 200% zoom | Agency costs no longer sits alone on its own row at desktop width. No clipped or ellipsized descriptions; figures stay aligned; every metric still present |
| 9 | **Service period wording** (Finding F) | Inspect the product timeline after an early handover | Per-day rows read "Agreed service period" with revised periods; per-rental and per-unit rows read "Period recorded when selected" with their **original dates unchanged** |
| 10 | **Driver-specific refusal** (still outstanding from R4.2) | Attempt an early handover where the **driver**, not the vehicle, has an overlapping commitment | The refusal names the driver, the conflicting rental, the vehicle and both period bounds, and confirmation stays disabled |

Item 10 is the only genuinely outstanding R4.2 evidence item carried forward. Items 1, 2 and 3 are the new work; 4 through 9 confirm the corrections did not disturb what was already accepted.

### Staging deployment plan — prepared, not authorized

This package changes database functions, so the frontend-only reasoning used for R4.2 does not apply and is not reused.

**Order.** Migration first, then the branch push, because the corrected functions must exist before a bundle that assumes them is served. The only migration is additive and forward-only.

**Writer quiescence.** The migration redefines `rental_add_optional_product`, `app.capture_optional_product_line`, `rental_optional_product_preview`, `app.guard_optional_product_reversal`, `rental_optional_product_timeline` and `rental_invoice_reissue_preview`, and adds `customer_active_rental_returned_at`. `CREATE OR REPLACE FUNCTION` takes a brief exclusive lock on each; in-flight calls finish against the old definition. The realistic window is sub-second, so a quiescence window is a courtesy rather than a correctness requirement. Choose a quiet period, and avoid running it while a member of staff is mid-way through an invoice replacement, since that is the one flow whose preview and confirm could straddle the change. A straddle is safe in the only direction it matters: a quote issued under the old preview still meets the unchanged confirm-side gate.

**Compatibility.** Old bundle against new schema: safe. The old interface reads `rental_is_commenced` as before and will simply be more conservative than necessary — it hides some removals the server would now accept. Nothing it offers will fail. New bundle against old schema: **not** safe, because the frontend would offer removals the old reversal guard still refuses. That asymmetry is why the migration goes first and why the push must not precede it.

**Recovery.** Every corrected function is restorable by re-applying its prior definition from `20261214100000`, `20261221100000` and `20261218100000`; nothing is dropped, no data is rewritten and no column changes, so recovery is a function redefinition rather than a restore. The new `customer_active_rental_returned_at` is additive — leaving it in place is harmless if the frontend is rolled back.

**Verification after deployment.** Fresh authenticated remote SHA; migration parity reporting 209 applied / 0 pending / 0 divergent / 0 remote-only with latest `20261224100000`; anonymous REST still `42501` and `Accept-Profile: app` still `PGRST106`; signups and anonymous sign-in still disabled; `noindex` still served; and the R4.3 strings present in the served bundle. No authenticated preview or confirmation RPC is to be invoked as a probe, because a preview persists a quote row.

**Not authorized by this work:** the branch push, remote migration application, any remote setting change, deployment and production access.

---

## 2026-12-17 — R4.2 owner UAT reconciliation

**Current disposition: PEVVY DR-D R4.2 — OWNER UAT RECONCILIATION COMPLETE — FINAL REMEDIATION SCOPE AND FORMAL ACCEPTANCE PENDING.** This supersedes the R4.2 promotion disposition below in respect of finding status only. DR-D is **not** closed. No application, migration, staging or production change was made in this reconciliation.

### Baseline

| | |
|---|---|
| Local source HEAD | `a5af36f483aa7724b863f05bbf55d2e8fcdadd23`, worktree clean, branch `integration/master-roadmap` |
| Deployed staging SHA | `eb94c5cc11861917b5526a54d65691f967224241` — re-read live with authenticated `git ls-remote`, not a cached tracking reference |
| Certified application commit | `f90c924a44c9e2a80613dc86d1cd5797494fa3d6` |
| Independently verified this session | Both SHAs above, and every code and migration finding in this section, read from source at this HEAD |
| Carried from prior certification, not re-executed | Canonical 276 files / 5,650 tests; concurrency 7/7 files / 52 tests; 208-migration parity; artifact `0ec677c0…` |

### Reconciliation of the seven outstanding observations

Each root cause below was read from source at this HEAD, not inferred from a function name or an aggregate pass count.

#### A. Historical Reserved product commitment — CONFIRMED DEFECT (operational lifecycle) plus linked presentation defect

R4.1 migration `20261221100000` patches exactly three functions: `public.rental_add_optional_product`, `app.capture_optional_product_line` and `public.rental_optional_product_preview`. It moves the add-side boundary so a **Reserved** rental is not treated as commenced merely because its scheduled start has passed, and it starts newly selected service **prospectively** at `now`.

Two surfaces were not patched and still carry the pre-R4.1 expression:

1. **`app.guard_optional_product_reversal()`** — defined in `20261214100000` and, verified across every migration, never redefined since. It locks `full_duration_protection` when `(v_rental.status = 'active' or clock_timestamp() >= v_rental.starts_at)`. On a historical Reserved rental that is true, so protection which R4.1 **deliberately permits staff to add** becomes unremovable the instant it is added — before any handover, while the vehicle is still on the forecourt. This is a real asymmetry against the approved actual-commencement boundary, not a display artifact. It is recoverable rather than a dead end: the authorized manager correction pathway (`public.rental_correct_optional_product_charge`, which sets `app.optional_product_correction`) is explicitly exempted by the same guard.
2. **`public.rental_optional_product_timeline`** — returns `rental_is_commenced` as `(r.status = 'active' or clock_timestamp() >= r.starts_at)`. That drives the "Service committed" and protection "locked" chips at `OptionalProductTimeline.tsx:60-61` and, through `ChargesPanel.tsx:144`, the blocked reasons "Vehicle protection cannot be added or removed after the rental has commenced" and "This product is committed and cannot be removed after service has started." On a Reserved rental both sentences assert a commencement that has not happened.

The three boundaries the directive asks to be distinguished, as the code actually implements them:

| Boundary | Where it lives | Value on a historical Reserved rental |
|---|---|---|
| Scheduled commencement | `rentals.starts_at` | In the past; after R4.1 no longer the operative boundary |
| Actual handover | `status = 'active'` (set at handover) | Not reached; vehicle not handed over |
| Prospective product service commencement | `service_starts_at`, set to `now` by the R4.1 patch | The moment of sale |

Because R4.1 sets `service_starts_at := now`, the **standard**-class rule `clock_timestamp() >= v_fact.service_starts_at` is satisfied within a second of adding the product. For standard products display and enforcement therefore agree, and both commit at the moment of sale rather than at handover. That is the owner's "immediately displayed committed" observation, and it is the designed prospective-start behaviour rather than a divergence. The defect is confined to protection, where add and remove now disagree.

**Classification: confirmed defect** (protection reversal guard), with a linked **presentation defect** (commencement language on a rental that has not commenced). No blanket historical reservation restriction is implied or proposed.

#### B. Returned but awaiting completion — PRESENTATION INCONSISTENCY; lifecycle model correct

The lifecycle is intact: a returned rental stays `active` until administrative completion, which is the approved model. One surface is custody-aware and three are not.

- Custody-aware: `RentalDetailPage.tsx:579-584` renders "Vehicle returned · rental completion pending" from `rental.status === 'active' && rental.returned_at`. This is the R4.1-13 remediation, working.
- Status-keyed only: `lifecycle.ts:42`, `active: 'The vehicle is with the customer.'`; `CustomerActivityPanel.tsx:88-90` "Currently: Renting", sourced from `customer.active_rental_reference`, which `20260825100000_fleet_occupancy_follows_lifecycle.sql:192` computes with `filter (where r.status = 'active')` and no `returned_at` term; and the "due back" line driven by `active_rental_ends_at`.

The contradiction is real and entirely presentational: three strings describe physical custody from an administrative status. No availability, billing or lifecycle rule is wrong. **Classification: presentation improvement.** The fix is to make those three surfaces custody-aware from `returned_at`, exactly as the detail badge already is, and not to add a status.

#### C. Financial summary layout — PRESENTATION; R4.1-03 only partially satisfied

`FinancialOverview.tsx:185-186` uses fixed column counts: `grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5`. The metric list is conditional — `Rental charges`, optional `Customer credits applied` and `Adjusted rental total`, one or three settlement figures, `Outstanding`, optional `Customer credit`, `Deposit still held`, and `Agency costs` — so the rendered count varies from five upward. Whenever `count mod columns == 1`, the last metric orphans on a new row, and `Agency costs` is always rendered last. For a rental with five metrics at the `lg` breakpoint, four columns, that is exactly the screenshot.

R4.1-03 did remediate label wrapping, tabular figures and column balance, and those hold. The orphan is a different failure mode: an artifact of fixed column counts against a variable item count, which no choice of fixed breakpoints removes. **Classification: presentation improvement; R4.1-03 partially satisfied.** The coherent fix is auto-placement, `repeat(auto-fit, minmax(…, 1fr))`, so the final row fills its track. Frontend-only; changes no figure.

#### D. Early handover financial preview labels — CONFIRMED MISLEADING LABEL; values correct

`rentals.subtotal_minor` is **base hire only**. The authoritative recompute at `20261211110000_mp026_dr_b2_charge_tax_integration.sql:337-338,370` sets `subtotal_minor = v_base`, where `v_base` sums only `kind = 'base_rental'`; optional products accumulate into `extras_minor`, and `total_minor = v_base + v_extras - v_discount + v_tax`.

The early-handover quote at `20261223100000…:142` exposes that column as `original_subtotal_minor` and `revised_subtotal_minor`. `HandoverDialog.tsx:509-515` labels the pair "Subtotal before tax" and "Revised subtotal". Both numbers are correct: on RNT-2026-00038 the agreed base hire was indeed $300.00 before and after, which is precisely what keeping the agreed hire price means. But "Subtotal before tax" names the complete tax-exclusive subtotal, which with GPS and protection present is not $300.00. The figures are **not duplicated** — on the reprice path they diverge, as the owner's own $120 and $125 runs on RNT-2026-00039 show.

**Classification: confirmed defect, financial presentation.** Label-only, frontend-only, no calculation change. Small but worth fixing: a staff member reconciling a quote against an invoice reads "Subtotal before tax" as the invoice subtotal.

#### E. Historical invoice replacement preview — CONFIRMED SEQUENCING DEFECT; safeguard intact

`public.rental_invoice_reissue_preview` at `20261218100000…:567-601` validates org membership, manager role and billing-write, confirms an issued invoice exists, **persists a quote row** into `app.rental_invoice_reissue_quotes`, and returns the financial preview. It never calls `app.invoice_credit_plan`, which is where the attribution gate lives — `20261213110000` wrapping the refusal at `20261212150000…:68`. The gate therefore fires only at `rental_invoice_reissue_confirm`.

Consequences: staff are shown a complete replacement preview and an enabled **Credit and re-issue** action that cannot succeed, and a quote row is persisted against an ineligible invoice. The safeguard itself held, exactly as the owner observed, and no incorrect financial outcome is reachable.

This does **not** contradict the R4.1-17 register entry. That entry's "refused in both preview and posting" describes the **Optional Products** path, whose distinct refusal — "This rental has an issued invoice without line-level tax attribution. Optional Products cannot be added until a supported invoice correction is available." — `20261221100000` injects into two functions, at lines 66 and 105, covering add and preview. That claim is accurate. The reissue path was never claimed to be preview-gated, and the owner has found a real gap in it.

**Classification: confirmed defect, safeguard sequencing.** Remediation must *add* an eligibility probe to the preview and **keep** the confirm-side gate unchanged as defence in depth.

#### F. Optional product service periods — INTENTIONALLY PRESERVED FACTS; labelling improvement only

`OptionalProductTimeline.tsx:105-117` labels every non-extension, non-reversed row "Agreed service period" and prints `service_starts_at – service_ends_at` regardless of pricing basis. For per-rental and per-unit products those dates are the original captured facts: the charge is not duration-derived, so an early handover neither reverses nor re-posts it, and the dates correctly record what was agreed and billed. Only per-day products are reversed and re-posted against the revised period.

These are immutable historical facts, correctly preserved, and the instruction not to rewrite them is the right call. The residual issue is that a date range under a heading reading "Optional Product service periods", labelled "Agreed service period", is read as operational coverage, which after an amendment it no longer describes. **Classification: presentation improvement.** Annotate the basis; change no stored date.

#### G. Rental agreement presentation — NON-BLOCKING PRESENTATION IMPROVEMENT

`contract-document.tsx:227-232` builds `pricingDisclosure` only when `pricingTerms.usage_based` is true. For a flat per-day hire the array is empty, so the "How this hire is priced" row — the only place `rental.daily_rate_minor` reaches the document — is never emitted. The agreement therefore prints five days and $625.00 correctly and omits the $125.00 rate.

This predates DR-D and is not an early-handover regression, but a negotiated rate that differs from the catalogue rate makes the omission more consequential than it was. **Classification: presentation improvement, non-blocking.** Signature placement is confirmed for this two-page fixture only; no universal pagination correctness is claimed.

### Evidence limitations, reconciled

| Owner limitation | Reconciled position |
|---|---|
| The latest refusal was a **vehicle** conflict, not driver-specific | Both are mapped and distinct. Vehicle: `errors.ts:820`, "The vehicle is not free for the whole revised period…" — **owner-accepted this round**. Driver: `errors.ts:1109-1133`, `driverCommitmentRefusal()`, producing "…is already driving rental … which overlaps this period" plus the custody variant. The driver-specific **early-handover** refusal has automated coverage (`errors.test.ts`; `supabase/tests/driver-availability.test.ts:189`) but has **not** been owner-observed. Earlier Driver Availability owner acceptance, 9/9, covers booking-time refusals, which is a different surface and is not transferable. **Evidence outstanding.** |
| The future-timestamp screenshot does not establish request suppression or footer state | Both are covered by automated regression rather than by that screenshot. `HandoverDialog.test.tsx:580` asserts the field message, `earlyHandoverPreview` last called with `enabled: false` so no request is issued, `Hand over` disabled, and `mutateAsync` not called. That is engineering evidence; it is **not** owner acceptance, and the owner-visible footer state remains owner-confirmable only. |
| Historical product eligibility success does not establish pre-handover removal eligibility | Correct, and observation A is exactly that gap. Owner evidence covers **adding** products to RNT-2026-00037. **Removal** before handover is governed by the unpatched `app.guard_optional_product_reversal()` and is not demonstrated. Evidence outstanding, and now also a confirmed defect. |

### Consolidated finding register

Separated by concern, as directed.

#### Financial integrity

| ID | Original requirement | Implementation | Local certification | Owner UAT | Remaining discrepancy | Classification |
|---|---|---|---|---|---|---|
| R4.1-01 | Early handover: keep/reprice choice, authoritative preview, quote invalidation, atomic commit | Implemented R4.1 and R4.2 | Native PostgreSQL and component regressions pass | RNT-2026-00038 keep-price $628.73 → $670.73, three to four billable days, base hire held at $300.00; RNT-2026-00039 reprice $120 → $928.08 and $125 → $956.68 with re-acceptance, commit matched the accepted preview | None on the pricing contract | **ACCEPTED** |
| R4.1-04 | Adjusted obligation | Server-side projection | Component coverage passes | Totals reconciled on both fixtures | None | **ACCEPTED** |
| R4.1-05 | Original tax presentation | Explicit labelling; no synthesized net tax | Pass | Original reversals and frozen product pricing preserved | None | **ACCEPTED** |
| R4.1-06 | Account-transfer labels | Provenance-aware labelling | Pass | Reconciled | None | **ACCEPTED** |
| R4.1-07 | Keep-on-account presentation | No workflow change | Pass | Reconciled | None | **ACCEPTED** |
| R4.1-08 | Selected-charge credit interface | Concise labels, full accessible name | Pass | Reconciled | None | **ACCEPTED** |
| R4.1-09 | Concession-preserving replacement | R4 behaviour unchanged | Pass | Previously accepted; correctly not retested | None | **ACCEPTED (carried)** |
| R4.1-10 | Optional Product pricing presentation | Basis-labelled picker and timeline | Pass | Per-rental, per-unit and per-day calculations reconciled | None | **ACCEPTED** |
| **D (new)** | Preview subtotals must name what they contain | `subtotal_minor` is base hire only | Values correct and covered | Both read $300.00 with products present | Label claims the full tax-exclusive subtotal | **CONFIRMED DEFECT** |

#### Operational lifecycle

| ID | Original requirement | Implementation | Local certification | Owner UAT | Remaining discrepancy | Classification |
|---|---|---|---|---|---|---|
| R4.1-02 | Date change and vehicle substitution | Resolved in R2/R4 | `RescheduleDialog` regression passes | Not exercised this round | None known | **ACCEPTED (carried)** |
| R4.1-11 | Committed product restrictions | R4 charge-panel behaviour | Lifecycle tests pass | Restrictions observed active | The boundary itself is the issue | **SUPERSEDED BY A** |
| R4.1-13 | Returned vehicle status | `returned_at`-driven badge | Pass | Badge correct | Three sibling surfaces still status-keyed | **PRESENTATION IMPROVEMENT (B)** |
| R4.1-14 | Customer actual last-returned date | Server RPC over `returned_at` | Database and component pass | Showed December 17, not the scheduled December 23; Idle after completion | None | **ACCEPTED** |
| R4.1-17 | Historical Reserved Optional Products | Migration `20261221100000` | Disposable PostgreSQL and UI tests pass | RNT-2026-00037 accepted configured products | Add path correct; removal path did not move with it | **PARTIALLY ACCEPTED — see A** |
| **A (new)** | Commitment must follow the approved actual-commencement boundary | `guard_optional_product_reversal` and `rental_optional_product_timeline` retain the pre-R4.1 expression | Not covered: no regression asserts pre-handover removal on a Reserved rental | Products showed committed or locked immediately while Reserved | Add-side boundary moved; remove-side and display did not | **CONFIRMED DEFECT** |
| **E (new)** | Replacement eligibility should be established by the authoritative preview | Gate reached only at confirm | Confirm-side refusal covered | RNT-2026-00017 previewed and enabled, then refused | An action is offered that cannot succeed; a quote row is persisted | **CONFIRMED DEFECT — sequencing; safeguard intact** |

#### Document correctness

| ID | Original requirement | Implementation | Local certification | Owner UAT | Remaining discrepancy | Classification |
|---|---|---|---|---|---|---|
| R4.1-15 | Orphan-signature pagination | No redesign; fixtures preserved | Synthetic snapshots only, not raster-inspected | Both signature labels and lines together on page two of the RNT-2026-00039 agreement | Demonstrated for one fixture | **ACCEPTED FOR THIS FIXTURE — no universal claim** |
| **G (new)** | Agreement should disclose the negotiated daily rate | Rate row emitted only for usage-based pricing | Not covered | Five days and $625.00 correct; $125.00 rate absent | Flat per-day hire emits no rate disclosure | **PRESENTATION IMPROVEMENT — non-blocking** |
| — | Fresh database-backed documents | — | Previously synthetic fixtures only | Version 2 agreement reconciled to $1,177.39; INV-00052 issued at $1,040.68 and shown paid; reissue preserved the superseded version | None | **ACCEPTED** |

#### Presentation

| ID | Original requirement | Implementation | Local certification | Owner UAT | Remaining discrepancy | Classification |
|---|---|---|---|---|---|---|
| R4.1-03 | Financial overview presentation | Wrapping, tabular figures, responsive columns | Focused tests pass | Agency costs still orphaned on its own desktop row | Fixed column counts orphan the last metric when `count mod columns == 1` | **PARTIALLY SATISFIED — see C** |
| R4.1-12 | Domain refusals must not be suppressed | R4.2 mapped 24 constraint messages plus the driver refusal | `errors.test.ts`, 60 cases, pass | Vehicle availability refusal showed an actionable explanation and disabled confirmation; future timestamp showed a field-level message | Driver-specific early-handover variant not owner-observed | **PARTIALLY ACCEPTED — evidence outstanding** |
| R4.1-16 | Advisory handover readiness | Roadmap-only | Not applicable | Not applicable | By decision | **DEFERRED** |
| **B (new)** | Custody and administrative completion must not contradict | Three surfaces status-keyed | Not covered | Four simultaneous contradictory statements | — | **PRESENTATION IMPROVEMENT** |
| **F (new)** | Service periods must not misdescribe coverage | Facts correctly preserved | Covered | Original dates retained after amendment | Label reads as operational coverage | **PRESENTATION IMPROVEMENT** |

### Smallest coherent remediation package for formal DR-D closure

Two commits. Nothing else is required for closure; everything else is a deliberate deferral.

**1. One additive migration — lifecycle correctness and safeguard sequencing**

- Align the `app.guard_optional_product_reversal()` protection lock with the approved boundary so a Reserved rental that has not been handed over permits removal (A1). Do **not** relax the `active` case, the standard-class `service_starts_at` rule, or the correction pathway.
- Align `public.rental_optional_product_timeline.rental_is_commenced` with the same boundary so the interface stops asserting commencement on a Reserved rental (A2).
- Add a read-only eligibility probe to `public.rental_invoice_reissue_preview` so attribution is established before the action is offered, returning an ineligible reason rather than raising if that reads better at the desk (E). **Retain** the `app.invoice_credit_plan` gate unchanged as defence in depth.

**2. One frontend-only commit — financial presentation**

- Rename the early-handover preview pair so it names base hire rather than the full subtotal (D). Figures unchanged.

**Deferred, explicitly, as a non-blocking presentation batch:** B, custody copy on three surfaces; C, auto-placement grid; F, service-period annotation; G, agreement rate disclosure. None of these affects a figure, a safeguard or a lifecycle rule.

**Regression coverage the package must add:** pre-handover protection removal on a historical Reserved rental, which is currently unasserted and is the gap that let A through; reissue preview eligibility for an unsupported historical invoice, asserting that no quote row is persisted; and a label assertion on the early-handover subtotal pair.

### Outstanding before formal closure

1. The two commits above, certified and promoted under separate authorization.
2. Owner observation of the **driver-specific** early-handover refusal. The vehicle variant is accepted and is not transferable to it.
3. Owner confirmation of pre-handover product **removal** on a Reserved rental, after A is remediated.
4. R4.1-16 remains deferred by decision.
5. The `storage.objects` policy inventory and the webhook ledger remain un-re-read. They are unchanged by construction, since no file under `supabase/` outside `supabase/tests/` changed in R4.2.

DR-D remains open. Production unauthorized; Marketing ON HOLD; WP8 GATED; DR-A deferred.

---

## 2026-12-17 — R4.2 frontend-only staging promotion

**Current disposition: DR-D R4.2 — FRONTEND-ONLY STAGING PROMOTED AND OPERATIONALLY VERIFIED — TARGETED OWNER UAT PENDING.** This supersedes the R4.2 locally-certified disposition below. DR-D is **not** closed. Production remains unauthorized; Marketing ON HOLD; WP8 GATED; DR-A deferred.

### Release identity

| | |
|---|---|
| Previous staging SHA | `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` (fresh authenticated `git ls-remote`, not a cached reference) |
| New staging SHA | `eb94c5cc11861917b5526a54d65691f967224241` |
| Push | `61258b3..eb94c5c` — non-force fast-forward to `refs/heads/staging` on `wiredmediadigital/atlas-car-rental-saas` |
| Certified application commit | `f90c924a44c9e2a80613dc86d1cd5797494fa3d6` |
| Application tree identity | `git diff f90c924 eb94c5c -- src/ supabase/ public/ index.html vite.config.ts package.json package-lock.json` returns **0 files**. The promoted commit adds only four roadmap documents and `scripts/test-baseline.json`, none of which enters the bundle. |
| Certified local artifact | 216 files, SHA-256 `0ec677c0a7de8863def295bb9f7c44c3367f04e1a2661d3f82990c93205c757e`, re-verified from disk before the push |

### Frontend-only classification, established by diff

Against the deployed baseline: **0** changed files in `supabase/migrations`, `supabase/functions`, `supabase/config.toml`, `.github`, `scripts/build-staging.mjs`, `scripts/staging-build-guard.mjs`, `.env.example`, `package.json`, `package-lock.json`, `vite.config.ts` and `index.html`. Outside `supabase/tests/`, **zero** files under `supabase/` changed at all, which is what makes it impossible for this release to have altered a migration, grant, RLS policy, RPC definition, Storage policy or Edge Function. Only two files enter the bundle: `src/lib/supabase/errors.ts` and `src/features/rentals/components/HandoverDialog.tsx`.

The migration-first Data API isolation and temporary Storage barrier procedure was therefore **not** repeated. Its purpose is to prevent a window in which a new schema meets an old bundle; with no schema change that window cannot exist, and repeating it would have caused a deliberate outage to guard against a hazard this release cannot create. Data API stayed enabled, signups stayed disabled, anonymous sign-in stayed disabled, no Storage barrier was created, no migration was applied, no grant, RLS policy or RPC was changed, no Stripe activity was suspended or replayed, and no Edge Function was touched.

### Fresh preflight

Worktree clean. Fresh authenticated remote staging SHA retrieved by `git ls-remote` and matching the expected deployed source. Candidate confirmed a fast-forward descendant. Complete diff inspected, 20 files. Linked project exclusively `yeklucfthspvejlkffln`, matching `.env.local`. **Fresh live migration parity: 208 applied, 0 pending, 0 divergent, 0 remote-only, latest `20261223100000`** — parsed from `supabase migration list --linked`, not inferred. No competing promotion: `origin/staging` stable across two authenticated reads, the local `staging` branch 0 ahead and 186 behind and an ancestor of the remote, and the Marketing worktree untouched at `7b7527400fa2ffb461432361181062e29aff4544`. Artifact re-verified from disk at 216 files and the recorded SHA-256 with no guard errors.

### Hosted verification

Hostinger builds from the branch rather than serving the uploaded artifact, so **the hosted bundle is a Hostinger rebuild of the same source, not the certified artifact file-for-file. Whole-site byte equivalence is not claimed.** What was established:

| Check | Result |
|---|---|
| Served entry and CSS | `index-CaINhD72.js`, `index-C2-cBl2Q.css` — hashes differ from the local artifact's `index-CS8Y_q1L.js` and `index-WmVr5V8x.css`, consistent with an independent rebuild |
| **Scoped byte match, error mapping** | `assets/errors-DAT7Fx7Z.js` SHA-256 `4c76ef385cfab08e74e9826b62dbab49c4fb3675db990df4b34204578a0f29c7` — **identical** to the certified artifact. This is the chunk carrying the R4.2 error-mapping work. |
| **Scoped byte match, environment** | `assets/env-B5obPimh.js` SHA-256 `65c22cbdafced51e0abbfa96494df0f8ef0ff3ca7572bc0d712d4777a5378b5a` — **identical** to the certified artifact, so the compiled environment configuration is exactly what was certified |
| R4.2 error strings live | `is already driving rental`, `still has rental`, `maintenance booking overlaps`, `accepted schedule and pricing preview` — all present in the served chunk |
| R4.2 handover strings live | `records a vehicle that has already gone out`, `This amendment was refused`, `which cannot be in the future` — all present in served `RentalDetailPage-DNYct5Zi.js`; its hash differs from the local `RentalDetailPage-C1iky4zC.js`, so content is verified by marker rather than by byte |
| Asset availability | entry, CSS, errors chunk and rental-detail chunk all HTTP 200 with correct content types |
| Project reference | staging reference present in the served environment chunk; **zero** occurrences of the production project in the served entry or environment chunk |
| Indexing | `<meta name="robots" content="noindex, nofollow, noarchive">` present on the served HTML |
| Data API | anonymous REST on an approved table returns HTTP 401 and `42501`; `Accept-Profile: app` returns HTTP 406 and `PGRST106`, so the private schema remains unexposed |
| Auth restrictions | `/auth/v1/settings` reports `disable_signup: true` and `external.anonymous_users: false` |
| Storage | bucket listing reachable, HTTP 200; zero buckets disclosed to the unauthenticated role |
| Migration parity after deploy | **unchanged** at 208 / 0 / 0 / 0 |

**The `sb_secret_` string in the served environment chunk is not a leaked key.** It is the source literal of the guard that detects one: `isPrivilegedKey()` at `src/lib/config/env.ts:85` tests `key.startsWith('sb_secret_')` and the application refuses a privileged key in a browser variable. The chunk containing it byte-matches the certified artifact exactly, and the guarded build independently rejects any `VITE_` value containing `sb_secret_`, a `service_role` JWT or a production project reference.

**robots.txt, stated accurately.** The hosted file is `User-agent: Googlebot` then `Disallow: /`, followed by `User-agent: *` then `Allow: /`, and it did **not** change across this deployment, so it is maintained outside the build rather than taken from the artifact, whose own `robots.txt` is `User-agent: *` then `Allow: /`. Crawling is therefore **not** disabled in general — only Googlebot is disallowed. Protection against indexing for every crawler comes from the `noindex, nofollow, noarchive` meta directive, which is present and which the build guard verifies. The 2026-12-17 R4.1 entry below, describing robots as disallowing crawling, is accurate only for Googlebot; it is left as the historical record and corrected here.

### Not re-verified in this release

Hostinger deployment records remain inaccessible; the owner reports the deployment pipeline green. The `storage.objects` RLS policy inventory and the webhook ledger aggregate require a database credential this session does not hold and did not request, so they were **not** re-read. They are unchanged by construction: this release altered no file under `supabase/` outside `supabase/tests/`. No authenticated preview or confirmation RPC was invoked as a deployment probe, because preview persists a quote row. No hosted rental or financial record was created or altered.

## 2026-12-17 — R4.2 consolidated remediation (local)

**Current disposition: DR-D R4.2 — CONSOLIDATED REMEDIATION FULLY LOCALLY CERTIFIED — FRONTEND-ONLY STAGING PROMOTION AUTHORIZATION PENDING — FORMAL OWNER ACCEPTANCE OUTSTANDING.** This supersedes the R4.1 dispositions below only in respect of R4.1-01 and R4.1-12 and the two newly recorded deficiencies. It does not close DR-D, does not supersede the deployed R4.1 staging record, and authorizes nothing. Production remains unauthorized; Marketing ON HOLD; WP8 GATED; DR-A deferred; advisory handover readiness deferred.

### Confirmed root cause of the failed early-handover acceptance

The owner captured the authenticated staging response from `rental_early_handover_preview` (project `yeklucfthspvejlkffln`, HTTP 400, request `01a2865d-b6e8-7da8-97f4-3b97a3400e53`, 2026-12-17 23:36:58 UTC):

```json
{ "code": "23P01", "details": null, "hint": null,
  "message": "Driver availability conflict: NOW TEST is already assigned on rental RNT-2026-00035 from 2026-12-17 14:00 +00:00 to 2026-12-20 14:00 +00:00. Vehicle: DEMO-012 - Honda CR-V. Select another driver or adjust the rental dates." }
```

**This supersedes the earlier inferred SQLSTATE 23514 for this request.** The earlier inference was drawn from the owner's screenshot text, which matched the 23514 fallback sentence exactly; the captured response establishes that at least the recorded attempt failed on 23P01. Both sentences are generic fallbacks, so both observations are consistent with the same presentation defect.

Verification of the conflict, from the repository and the captured response only:

- **Raising function.** `app.validate_rental_driver_commitments(uuid, boolean)` — `supabase/migrations/20261125100000_driver_availability_conflicts.sql:110-116`.
- **Not a physical constraint.** The refusal is an explicit `RAISE EXCEPTION … USING ERRCODE = '23P01'` from a business-rule helper. The only `EXCLUDE USING gist` constraints in the schema are `rentals_no_vehicle_overlap` and `rental_vehicle_assignments_no_overlap`; neither is on `rental_drivers`.
- **Rule.** A driver on `rental_drivers` — the table does not distinguish primary from additional for this check — may not hold two commitments whose periods overlap, where the other rental is `reserved`, or `active` and not yet returned. On checkout the rule additionally refuses a driver still holding a vehicle that has already gone out.
- **Self-exclusion is correct.** The conflict query carries `r2.id <> v_rental.id`. A rental cannot conflict with its own assignment. Now covered by a new regression.
- **Detected during the simulation, not before it.** The amendment is simulated inside the preview's sub-block. The first `UPDATE public.rentals SET starts_at = …` fires `rentals_validate_driver_transition`, which calls the validator with the **revised** period. The sub-block's handler catches only `P0001` and re-raises anything else, so 23P01 propagates to PostgREST — which is exactly what the captured 400 shows.
- **No quote is written.** The `INSERT INTO app.rental_early_handover_quotes` follows the sub-block and is never reached on a refusal. A refused preview leaves no schedule, pricing or quote state. Now covered by a new regression.
- **The refusal is legitimate.** An early handover pulls the rental start back to the present, so the period the driver is checked against runs from now to the agreed return, not the window anybody booked. A commitment that never overlapped the original January schedule overlaps the amended one. The server is right to refuse, and the refusal is preserved unmodified.
- **The target rental identity remains unconfirmed.** It was not inferred from the scheduled collection date or odometer. `RNT-2026-00035` is the *conflicting* rental named by the server, not necessarily the rental being amended.

### Confirmed defect R4.1-12 — domain refusals suppressed in presentation

`src/lib/supabase/errors.ts` contained **no mapping for any DR-D domain refusal**. `toAppError` matches `CONSTRAINT_MESSAGES` on the raw error text and falls through to `SQLSTATE_MESSAGES` when nothing matches. None of the early-handover, quote, extension, invoice-replacement or driver-availability sentences names a constraint or index, so every one of them was replaced by a fallback:

- 23P01 → "This conflicts with an existing record for the same period."
- 23514 → "Some of the values entered are not valid. Check the highlighted fields."

The second is the sentence the owner saw, above a dialog with no field highlighted and nothing wrong with anything typed into it. `HandoverDialog` then appended "Review the handover time and pricing choice, then retry the preview," which was the only guidance offered for a refusal that had nothing to do with either.

**Why certification did not catch it.** `HandoverDialog.test.tsx` mocked the preview hook and set `isError: false` in every case. The refusal path had no coverage at all, in a suite of 5,616 tests. This is recorded below as a confirmed test-coverage gap.

### Confirmed deficiency — future-dated early handover was never refused client-side

`rental_early_handover_preview` refuses `p_handover_at > clock_timestamp()`. Nothing on the client enforced or explained it: `localDateTime` in `src/features/rentals/schemas.ts` validates format only, the `datetime-local` input carried no bound, and the caution alert described the schedule change without stating the rule. A rental due in January is amended in December, so **every** time earlier than the scheduled collection is still in the future. The desk could select one, see the pricing panel, request a preview, and receive a sentence about highlighted fields.

`rental_check_in` and the ordinary `rental_check_out` path have **no** future-time guard, so the new client validation is scoped to the early-handover amendment only. No restriction the server does not already impose was introduced.

### R4.2 corrections

All changes are frontend, test and documentation. **No migration, no backend behavioural change, no relaxation of any availability, pricing, tax, protection, credit, invoice, payment or deposit rule.**

| File | Change |
|---|---|
| `src/lib/supabase/errors.ts` | `driverCommitmentRefusal()` recognises the two driver-availability shapes and rebuilds an actionable sentence from captured groups — driver, rental reference, vehicle, overlapping period — following the existing `fleetLimitRefusal` pattern. The facts are tenant-scoped by the function that raises them, so quoting them widens no boundary; each is length-bounded; no unrecognised database text can reach a screen through this path. Twenty-four `CONSTRAINT_MESSAGES` entries map the remaining DR-D refusals (early handover, quote expiry and fingerprint, extension preview, invoice replacement and correction) with correct permission/validation/conflict kinds and, where they belong on a box, the form field. Unrecognised errors keep the existing safe fallbacks. |
| `src/features/rentals/components/HandoverDialog.tsx` | An early-handover time later than the browser clock (one minute of slack for the input's minute precision and clock skew) is refused on the field, blocks the preview request, and disables confirmation; an interval re-reads the clock so waiting lifts the refusal. A refused preview hides the stale financial panel, withdraws the accepted quote, and disables Hand over; the alert now carries the server's own reason and no longer appends generic retry guidance; the duplicate `role="alert"` wrapper was removed. Field errors clear when the field they belong to is edited, and the dialog resets its amendment state on close. Submitting re-requests the preview and surfaces the refusal instead of a generic sentence. |

### Regression coverage added

| File | Coverage |
|---|---|
| `src/lib/supabase/errors.test.ts` | 21 cases. The verbatim captured 23P01 response: driver, reference, vehicle and both period bounds reach the message; the generic 23P01 and 23514 sentences do not; the conflict is also carried as structured detail. The custody variant. Fact-length bounding. An unrecognised exclusion-constraint violation still falls back safely without leaking the constraint name. Thirteen DR-D refusals mapped to the correct kind and sentence, by actual SQLSTATE and actual server message. Field attribution. An unexpected `XX000` left on the safe generic fallback with no internal text. |
| `src/features/rentals/components/HandoverDialog.test.tsx` | 9 cases. The driver conflict reaching the screen intact. Confirmation disabled and no financial panel shown while refused, with a stale quote still cached. An accepted quote withdrawn when the next preview is refused. A corrected input producing a fresh acceptable preview with the odometer preserved. Agreement issuance passed through. Current time accepted. A future-dated amendment refused on the field with `enabled: false` — the RPC is never requested. Agency-zone conversion (Asia/Tokyo wall time to the correct UTC instant). The refusal lifting as the clock advances past the chosen time. |
| `supabase/tests/driver-availability.test.ts` | 4 cases on a disposable PostgreSQL instance. A rental does not conflict with its own driver when its dates move. The amendment is refused when the revised period double-books the driver. The refused preview leaves status, both timestamps, subtotal, tax, total and billable days untouched and writes no quote row. A driver free for the revised period still gets a quote, with the rental unmutated by the simulation. |

### Consolidated 17-finding register

| Finding | Audit result | Disposition |
|---|---|---|
| R4.1-01 Early handover | Formatted odometer parsing, explicit keep/reprice choice, editable accepted rate, authoritative preview, quote invalidation and atomic confirmation all verified present and correct. The failure was presentation and missing client validation, both corrected here. The refusal itself was legitimate. | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING** |
| R4.1-02 Date change / vehicle substitution | `rental_reprice` has exactly one client call site (`src/features/rentals/api.ts:1477`), invoked explicitly. No automatic repricing on a date change or vehicle substitution; agreement versions remain immutable. | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING** |
| R4.1-03 Financial overview presentation | `FinancialOverview.tsx` uses `break-words` with `tabular-nums` and contains no truncation. No layout defect could be demonstrated without rendering. | **VISUAL ACCEPTANCE PENDING** |
| R4.1-04 Adjusted obligation | Authoritative adjusted obligation is consumed from the server in customer and rental surfaces; no second client balance calculation exists. | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING** |
| R4.1-05 Original tax presentation | Original and revised tax facts are presented separately, with credit-note tax adjustments shown apart and explicitly not netted. | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING** |
| R4.1-06 Customer-account transfer labels | Transaction provenance is classified in `src/features/payments/transaction-type.ts` with its own tests. | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING** |
| R4.1-07 Keep-on-account presentation | Unchanged since R4.1; accounting untouched. | **OWNER UAT PENDING** |
| R4.1-08 Selected-charge credit interface | Unchanged since R4.1. | **OWNER UAT PENDING** |
| R4.1-09 Concession-preserving replacement | Previously owner-accepted (`$642.73` → `$662.73`, `$6.70` due). Not reopened. The new error mappings are presentational and do not touch replacement accounting; covered by the unchanged canonical suite. | **OWNER ACCEPTED** |
| R4.1-10 Optional Product pricing presentation | `describeOptionalProductPricing` drives per-day, per-rental and per-unit presentation in the timeline; the picker labels the basis and configured amount. Fresh database-backed document display remains owner UAT. | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING** |
| R4.1-11 Committed product restrictions | `ChargesPanel.tsx` gates ordinary reversal on `lifecycle_class` and commencement and directs the user to the authorised correction path. The server sentence it mirrors is already mapped in `CONSTRAINT_MESSAGES`. | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING** |
| R4.1-12 Actionable domain errors | **Confirmed implementation defect**, root-caused and corrected above; the whole DR-D refusal surface was unmapped, not only the handover. | **CONFIRMED IMPLEMENTATION DEFECT — CORRECTED — OWNER UAT PENDING** |
| R4.1-13 Returned vehicle status | Rental detail distinguishes physical return from lifecycle completion from settlement. | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING** |
| R4.1-14 Customer actual last-returned date | `public.customer_last_returned_at` (migration `20261222100000`) is tenant- and role-checked and reads actual `returned_at`. | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING** |
| R4.1-15 Orphan-signature PDF | No browser or PDF rasterisation environment was available. The six synthetic artifacts are unchanged and remain supporting fixtures only. Not claimed resolved. | **VISUAL ACCEPTANCE PENDING** |
| R4.1-16 Advisory handover readiness | Not implemented. No new readiness gate introduced. | **DEFERRED BY OWNER POLICY** |
| R4.1-17 Historical Reserved Optional Products | Migration `20261221100000` makes commencement depend on active status; unsupported historical invoice attribution still fails closed. Not weakened. | **IMPLEMENTED AND CERTIFIED — OWNER UAT PENDING** |

Two deficiencies are newly recorded and corrected under R4.2:

| New record | Status |
|---|---|
| Future-dated early handover accepted by the client | **CONFIRMED IMPLEMENTATION DEFECT — CORRECTED** |
| No preview error-state regression coverage | **CONFIRMED TEST COVERAGE GAP — CLOSED** |

### Local certification

The first canonical attempt was interrupted: the development environment stopped it under system memory pressure before it produced a result. That was an environment outcome, not a test failure, and it is superseded by the completed run below.

Certification was re-executed sequentially, one stage at a time, on a machine with 3.7 GB free of 31.9 GB. The repository's own supported `VITEST_MAX_THREADS` override was set to 1 for the canonical run, through the environment only. No configuration file, canonical inventory, test expectation or isolation control was changed to accommodate the constraint, and no unrelated process was terminated.

| Gate | Command | Result |
|---|---|---|
| Canonical regression | `VITEST_MAX_THREADS=1 npm run test` | **276/276 files, 5,650/5,650 tests PASS**, 0 failed, 0 skipped. Duration 1,850 s, single worker. |
| Canonical inventory guard | `node scripts/check-test-files-ran.mjs` | **PASS** — all 276 files ran, report consistent, baseline accounted for. |
| Native PostgreSQL concurrency | `npm run test:concurrency` | **7/7 files, 52/52 tests PASS**, exit 0. Duration 576 s. Isolated disposable `postgres:17` container; Docker was available, so the localhost-native fallback was not needed and no isolation control was relaxed. |
| Migration replay | within the concurrency harness and each PGlite suite | **208 of 208 applied in ascending order**, `20260813090000_foundation.sql` through `20261223100000_mp026_dr_d_r4_1_early_handover_rate_quote.sql`, each in its own transaction through `psql`. Zero new migrations, zero modified historical migrations, zero replay failures. |
| TypeScript | `npm run typecheck` | **PASS** |
| ESLint, repository-wide | `npm run lint` | **PASS — 0 errors, 14 warnings**, identical to the certified baseline. None is in a changed file; all 14 are the pre-existing `react-refresh/only-export-components` and `react-hooks/incompatible-library` warnings. |
| Changed-file formatting | `prettier --check` | **PASS** |
| Git whitespace | `git diff --check` | **PASS** |
| Guarded staging artifact | `node --env-file=.env.local scripts/build-staging.mjs` | **PASS — 216 files, SHA-256 `0ec677c0a7de8863def295bb9f7c44c3367f04e1a2661d3f82990c93205c757e`.** |

**Inventory reconciliation.** `TEST_INCLUDE` is `src/**`, `supabase/tests/**` and `supabase/functions/tests/**` — 157 + 111 + 8 = 276 files, unchanged, because every new test was appended to an existing file. `concurrency/**` is deliberately outside the canonical glob. The 34 new tests are 21 in `src/lib/supabase/errors.test.ts`, 9 in `src/features/rentals/components/HandoverDialog.test.tsx` and 4 in `supabase/tests/driver-availability.test.ts`; all three files are canonical, so all 34 land in the canonical count. 5,616 + 34 = 5,650, which is what the run reported. `scripts/test-baseline.json` was updated from 5,616 to 5,650 with the file count left at 276; the guard refuses unaccounted growth in either direction and now passes.

**Artifact provenance.** The manifest records `buildMode: staging` and `projectRef: yeklucfthspvejlkffln`. The artifact carries `noindex, nofollow, noarchive` on `index.html` and contains zero references to the production project. The build guard independently rejects a production reference, an `sb_secret_` value or a privileged JWT in any `VITE_` variable, and refuses to run without explicit staging intent. The previous certified artifact `b4958eddbfb97575892bf33a848219e76302bce2cc701bbef8042f38247958cf` is superseded for this candidate; the file count is unchanged at 216. No deployment occurred.

**Correction to an earlier record.** The 2026-12-17 R4.1 post-restoration entry below states that "robots disallows crawling". The certified artifact's `robots.txt` is `User-agent: *` / `Allow: /` — by design, because a `Disallow` would stop a crawler reading the `noindex` directive and could leave the URL indexed anyway. Indexing protection comes from the meta directive, which the build guard verifies. The earlier sentence is inaccurate as a description of the artifact; it is left in place as the historical record rather than rewritten, and this is the correct current fact.

**Correction — the quote security controls ARE covered; the R4.2 statement claiming a gap was wrong.** An earlier R4.2 draft recorded actor binding, expiry, single-use consumption, fingerprint rejection and concurrent confirmation as source-verified only. That was an error of search, not of fact: the coverage lives in `concurrency/`, which was not searched. The earlier R4 and R4.1 records were right. Exact references, all executed in this certification's 7/7-file, 52/52-test native PostgreSQL run:

| Control | Test | Assertion |
|---|---|---|
| Quote actor binding | `concurrency/mp026-invoice-lifecycle.concurrency.test.ts:1087` — *binds early-handover quotes to the actor, expiration, and current rental facts on PostgreSQL* | A second authenticated `auth.users` row confirming another actor's quote rejects with `/expired or access denied/i`. |
| Quote expiry | same test | `created_at` forced to `clock_timestamp() - interval '16 minutes'`, then confirmation rejects with `/expired or access denied/i`. |
| Fingerprint rejection, direct early-handover | same test | A charge added after preview makes confirmation reject with `/changed after preview/i`; the rental is then asserted still `reserved`, `starts_at` unchanged and `picked_up_at` null. This is direct early-handover coverage, distinct from the extension quote (`supabase/tests/rental-invoicing.test.ts:763`) and from invoice replacement (`:508`, `:751`). |
| Single-use consumption and concurrent confirmation | `concurrency/mp026-invoice-lifecycle.concurrency.test.ts:1457` — *commits a concurrent early-handover quote once and keeps the schedule atomic* | Two concurrent sessions confirm the same quote under `Promise.allSettled`; exactly one fulfils and exactly one rejects, and the committed rental shows `starts_at` moved to the handover instant, `ends_at` unchanged, `picked_up_at` set and status no longer `reserved`. |
| No quote persisted on a refused rate | `concurrency/mp026-invoice-lifecycle.concurrency.test.ts:953` | Four invalid rate/keep combinations reject, then `quote_count` from `app.rental_early_handover_quotes` is asserted `0` with the rental still `reserved` and `total_minor` `0`. |
| Unquoted direct check-out refused | `concurrency/…:840`, and `supabase/tests/rental-invoicing.test.ts:721` | Direct `rental_check_out` before the scheduled start rejects with `/explicit schedule and pricing amendment/i`; the quoted path then commits schedule and check-out atomically. |

**No material security or financial-atomicity coverage gap exists.** The R4.2 statement to the contrary is superseded.

**The one-minute client tolerance, documented precisely.** The client refuses an early-handover instant later than `now + 60 s`; the server refuses anything later than its own `clock_timestamp()`. The gap is deliberate: the input carries minutes, never seconds, so the current minute is the latest value the desk can express and is itself up to 59 seconds in the past, and browser and database clocks disagree by small amounts. Its exact limitation: an instant inside that window reaches the server and may be refused there. That refusal is now mapped with field `at` to *"This handover cannot be amended. The rental has to still be reserved, and the handover time has to be before the scheduled collection and not in the future."*; it is raised **before** the simulation sub-block and before the quote `INSERT`, so no quote row is persisted; and `previewRefused` keeps confirmation disabled. It fails closed in the other direction too — a browser clock running slow refuses a time the server would accept, which costs a retry and permits nothing. No server validation is bypassed or weakened; the client check is strictly additional. Agency-zone conversion is covered by the Asia/Tokyo regression, minute-precision usability by the current-time regression, and the passage of time by the advancing-clock regression.

### Remaining limitations

- The amended rental's identity is still unconfirmed and was not inferred.
- `origin/staging` was read from the cached remote-tracking reference last fetched 2026-12-13; no authenticated remote command was run, and remote migration parity remains attested from the R4.1 record rather than re-verified.
- No browser was driven and no PDF was rasterised. R4.1-03 and R4.1-15 remain visually unaccepted.
- Local automated certification is not authenticated owner acceptance.
- No staging preview or confirmation RPC was invoked, no staging record was changed, no configuration was altered, nothing was pushed or deployed, and production was not accessed.


## 2026-12-17 — R4.1 final post-restoration verification

**Current disposition: DR-D R4.1 — STAGING DEPLOYED AND OPERATIONALLY VERIFIED — TARGETED OWNER UAT PENDING.** This supersedes the R4.1 local-only / promotion-required disposition below. It does not constitute formal DR-D closure. Production remains unauthorized; Marketing ON HOLD; WP8 GATED; DR-A deferred.

### Release identity and live parity

- Approved staging project: `yeklucfthspvejlkffln`. Certified source `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` is the authenticated `origin/staging` SHA. Documentation was updated separately; the application source and certified build were not changed.
- Live migration inventory: **208 applied**, latest `20261223100000`, **0 pending, 0 divergent, 0 remote-only**. `supabase migration list --linked` reports 208 matching local/remote entries. The three R4.1 migration file checksums still match the certified release inventory: `20261221100000` `3A77B7B19DF2FA87B74CC692BFED755E1C5744D7B40D7883E97CBDDAA650DD11`; `20261222100000` `A2C5999BFBB880132D90854BD20D9A53DB49576B306F4FB265ED9C904E4477BF`; `20261223100000` `788FA361B3D681561A54445991BE8246A6B5B049817F1A3A13C8FC1FF3839115`.
- The owner attests that the latest completed physical backup and separately named staging restoration option remain available. This is an owner recovery attestation, not an independently performed restore test. The accepted recovery limitations remain: PITR disabled, storage objects excluded from database backups, and no production recovery target.

### Post-restoration operational checks

- The owner confirms Data API ON and saved; signup and anonymous sign-in remain OFF. A request to the approved REST table endpoint returned HTTP 401 / `42501` for the anonymous role; this is the expected privilege denial. The former disabled-API `PGRST002` is absent. This establishes API availability and anonymous denial, not authenticated application acceptance.
- The public Auth settings endpoint independently reports `disable_signup=true` and `external.anonymous_users=false`.
- Read-only Storage bucket listing returned HTTP 200. `storage.objects` RLS is enabled; the inventory remains **30 policies**, matching the accepted original count. All three release barriers are absent: `mp026_r4_1_staging_freeze_insert_20261217`, `mp026_r4_1_staging_freeze_update_20261217`, and `mp026_r4_1_staging_freeze_delete_20261217`. No object or bucket was created or changed.
- The read-only webhook ledger aggregate reports 8 rows: 6 `applied`, 2 `ignored_unknown_customer`, 0 unprocessed, 0 failure-marked, and no processing/pending state. Its latest recorded event is December 8, 2026. This does not observe Stripe deliveries that failed before reaching the database. The owner attests test mode had no pending/retrying deliveries and no active payment test; Stripe dashboard delivery queues and Edge Function invocation logs were unavailable.
- The staging site remains reachable: root and `robots.txt` returned HTTP 200; HTML includes `noindex`, `nofollow`, and `noarchive`, and robots disallows crawling. The served entry (`index-CUUB-Tdq.js`) and stylesheet (`index-C2-cBl2Q.css`) returned HTTP 200 with JavaScript/CSS content types. The served entry references `CalendarPage-CUX40Csm.js`, `CustomerDetailPage-BNRporOM.js`, `optional-products-I-j8c8kL.js`, `OptionalProductIcon-CYnpUP-7.js`, and `RentalDetailPage-DaoRryYS.js`; each returned HTTP 200 with a JavaScript content type. The approved R4.1 environment and Optional Products chunk were byte-matched to the certified local artifact in the earlier scoped comparison. Other current feature chunks were availability-checked, not byte-compared. Hostinger deployment records remain inaccessible; whole-site byte equivalence is not claimed.

### Private early-handover quote table security review

The live `app.rental_early_handover_quotes` table has RLS disabled and no RLS policies. This is consistent with the existing private-schema quote-table pattern and is adequately protected by independently verified boundaries: an explicit read-only REST request with `Accept-Profile: app` returned HTTP 406 / `PGRST106` (“Invalid schema: app”), confirming `app` is not exposed by the live Data API; the default-profile relation request returned HTTP 404 / `PGRST205`. The table is owned by `postgres` and its ACL grants table rights only to that owner. Effective SELECT/INSERT/UPDATE/DELETE privileges are false for `anon`, `authenticated`, `service_role`, and `PUBLIC`. No schema-specific default ACL entries exist for `app`, and the migration explicitly revokes direct table rights from those API roles. No direct unauthorized table access path was found; no security migration or release change was made.

Only `public.rental_early_handover_preview` and `public.rental_early_handover_confirm` reference the quote table. Both are `SECURITY DEFINER`, use explicit `search_path=public, app, pg_temp`, are executable by `authenticated` and `service_role` but not `anon`, and check actor identity, active organization membership, staff role, billing permission, and rental/organization binding. Confirmation locks and consumes the quote once, checks expiry and the current financial fingerprint, and then commits from the stored quote. The membership helper also requires the active authenticated organization member and second-factor condition. Tenant and actor boundaries were verified from the deployed definitions and grants; no request or financial mutation was used as a probe.

Account closure does not list this ephemeral quote table explicitly in `app.organization_purge_tables()`. Its organization-scoped rental foreign key uses `ON DELETE CASCADE`, and `rentals` is in the explicit purge list, so quote rows cascade when the rental is purged. A second cascading foreign key removes rows when their actor is deleted from `auth.users`. This protects tenant account closure and user deletion without retaining quote records. No new purge entry was required.

### Remaining owner acceptance

Integrated authenticated owner UAT remains pending, including standalone customer credit settlement and concession-preserving invoice replacement, early-handover keep/reprice paths, extension, historical Reserved-rental Optional Products, locked product feedback, and fresh database-backed invoice/credit-note/agreement PDFs with visual inspection. Authenticated application access was not verified in this post-restoration check. Invocation-log and Hostinger deployment-record limitations remain as described above. No payment/webhook event was generated or replayed, no hosted synthetic financial record was created, and no migration, build or deployment was repeated.

**Documentation-only update:** source remains `61258b3349fbeff4c4f87fcf85f9b7bffe83695e`; the final documentation commit is recorded in Git after this update.

## 2026-12-17 — R4.1 final local implementation and certification

**Current disposition: DR-D R4.1 — LOCAL TECHNICAL CERTIFICATION COMPLETE — CONTROLLED STAGING PROMOTION AUTHORIZATION REQUIRED — TARGETED OWNER UAT PENDING.** This supersedes the interim R4.1 blocked labels below. It does not supersede the deployed R4 staging state or authorize migration application, push, deployment, shared staging mutations, or production access. Marketing remains ON HOLD; WP8 remains GATED; DR-A remains deferred.

### Release identity and implementation

- Worktree `E:\pevvy-master-integration`, branch `integration/master-roadmap`.
- Final local source: `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` (implementation commits `522d843a943147bda02a6d5ebf25afc7dd625831` and `61258b3349fbeff4c4f87fcf85f9b7bffe83695e`). Documentation commit follows this source commit.
- Starting source: `b9b92acbadd035c1622121e39db824d1311cc86b`; starting documentation: `84e28feea2ea274f514179fe5d4466a530defcea`.
- Accepted R4 staging source remains `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`; approved project `yeklucfthspvejlkffln`. Staging was not queried or changed during this local work.

The reproduced R4.1-01 failure had two linked causes: the form did not request a preview for its schema-valid formatted odometer value, and the server preview accepted only a reprice boolean while the existing repricing operation read the vehicle catalogue rate. The form now uses the parsed odometer. The additive migration adds an explicit rate to the existing single-use quote, extracts the existing repricing logic into one private rate-parameterized engine, and keeps the normal public repricing operation delegating with its established catalogue rate. The early-handover commit consumes the rate stored on the accepted quote, not a later catalogue value.

Preview executes the existing amendment and repricing operations inside the rollback-only simulation. It returns original/revised dates and billable duration, base hire, subtotal, recorded tax totals and individual tax components, frozen optional-product facts, standalone credit-note tax facts separately, payment/settlement positions, deposit position, current invoice guidance, and total financial change. Confirmation reuses the actor, expiry, fingerprint, single-use, role/billing, availability and maintenance checks and commits schedule, price, eligible product facts and handover atomically. An issued invoice with unsupported line-level tax attribution blocks an amendment only when the simulated amount changes and a document correction would need that attribution; a schedule-only handover with no financial change is allowed. No historical document or tax facts are reconstructed.

The compact handover dialog offers **Keep the agreed hire price** or **Reprice the base hire**, conditionally shows an editable rate, treats the reference rate as informational, and requires acceptance tied to the current quote and inputs. Changing the rate, handover facts, or agreement choice invalidates acceptance and requests a fresh server quote. Loading, invalid-rate, unavailable-preview and retry states are visible. Formatted odometer input such as `54,375` remains supported.

### R4.1-01 acceptance evidence

- Native PostgreSQL `concurrency/mp026-invoice-lifecycle.concurrency.test.ts`: 25/25 pass. Cases verify keep-price, catalogue-rate entry, a distinct manually entered rate, catalogue edit after preview (accepted rate remains exact), invalid/missing/negative/overflow rates with no quote or rental writes, formatted input at the component boundary, existing standalone credit and payment surplus in the preview, actor and expiry binding, stale rental facts, vehicle conflicts, maintenance, agreement opt-in, direct early-checkout refusal, concurrent confirmation, and atomic handover. The preview and persisted customer obligation/credit remain unchanged for a schedule-only amendment.
- `src/features/rentals/components/HandoverDialog.test.tsx`: 2/2 interaction tests pass for keep and reprice. They verify parsed `54,375`, accepted rate sent to the quote hook, changing `125` to `126` disables confirmation and resets acceptance, and only the refreshed quote can be submitted.
- Existing native/canonical product lifecycle regressions retain accepted/declined protection, frozen daily product facts, per-rental/per-unit duration independence, pre-service repricing followed by extension, and on-time handover compatibility. No protection lifecycle policy changed.
- The new migration's rollback-only preview, commit operation, historical attribution refusal, and transaction behavior were exercised by the final native suite and full migration-chain replay.

### Final local certification

- Canonical suite: **276/276 files, 5,616/5,616 tests PASS**. A parallel run once hit a Vitest worker-start timeout; the complete one-worker rerun passed, including every test file. Inventory guard: **PASS**, all 276 files accounted for.
- Native disposable PostgreSQL concurrency: **7/7 files, 52/52 tests PASS**. The final suite includes the updated early-handover, settlement-preview and rate-bound cases. The migration chain replayed through 208 local migrations.
- TypeScript: **PASS**. ESLint: **0 errors, 14 existing warnings**. Changed-file Prettier: **PASS**. Git whitespace: **PASS**.
- Guarded staging build: **PASS**, 216 files, SHA-256 `b4958eddbfb97575892bf33a848219e76302bce2cc701bbef8042f38247958cf`. Manifest project reference is `yeklucfthspvejlkffln`; staging mode and existing indexing/credential guard passed. Existing `%VITE_APP_NAME%` and large-chunk warnings remain.
- Local migration inventory: **208** SQL files. The deployed R4 staging baseline was previously verified at 205 through `20261220100000`; the three R4.1 files below are local and unapplied. This is not a fresh live staging parity check.

| Pending local migration | SHA-256 |
|---|---|
| `20261221100000_mp026_dr_d_r4_1_reserved_product_eligibility.sql` | `3A77B7B19DF2FA87B74CC692BFED755E1C5744D7B40D7883E97CBDDAA650DD11` |
| `20261222100000_mp026_dr_d_r4_1_customer_actual_returned.sql` | `A2C5999BFBB880132D90854BD20D9A53DB49576B306F4FB265ED9C904E4477BF` |
| `20261223100000_mp026_dr_d_r4_1_early_handover_rate_quote.sql` | `788FA361B3D681561A54445991BE8246A6B5B049817F1A3A13C8FC1FF3839115` |

The six existing adapter-generated PDF snapshots listed in the R4 section remain preserved and unchanged. Authenticated integrated browser acceptance and actual database-backed rendered-PDF visual review remain owner staging UAT items under the previously approved local environment deferral; no visual acceptance is claimed here. The synthetic PDF snapshots are not database-backed document integration evidence.

### Targeted owner UAT and release boundary

1. Repeat the reproduced Honda CR-V early handover with **Keep the agreed hire price**, then with an explicit rate different from the catalogue reference; verify the displayed settlement preview and exact committed rate.
2. Change the rate or handover time after preview; verify the dialog requires a fresh quote and renewed acceptance.
3. Repeat with accepted and declined protection, daily products, per-rental and per-unit products, and configured multi-tax selections; verify the committed frozen facts and no automatic refunds.
4. Verify an early handover following pre-service repricing and a subsequent extension; compare persisted totals with the accepted preview.
5. Verify a schedule-only amendment on a historical invoice with incomplete attribution succeeds only when financial amounts remain unchanged; verify a financial change requiring unsupported attribution is refused without partial mutation.
6. Verify explicit agreement issuance and no-issuance paths, a vehicle/maintenance conflict, and the existing on-time handover path.
7. Visually inspect the authenticated staging dialog and freshly database-generated agreement/invoice/credit PDFs. These remain required before formal DR-D closure.

No staging migration, hosted financial mutation, push, deployment, production access, Marketing change, WP8 activation, or DR-A work occurred. A separate controlled staging promotion authorization is still required.

## R4 controlled staging release execution — 2026-12-17 (post-restoration verified)

**Current release state:** the five authorized migrations are applied, the exact certified source is promoted, current hosted assets expose the R4 workflows, temporary Storage barriers are removed, and the owner-restored Data API has passed read-only availability verification. Staging is operationally reopened for focused authenticated owner UAT. DR-D is not formally closed.

### Owner attestations and technical preflight

The owner attested that the staging Data API was saved OFF; signup and anonymous sign-in restrictions remain OFF; a completed physical backup and separate-project restore option are available; Hostinger is connected to `staging` with automatic deployment and recovery controls; Stripe test mode has no pending/retrying deliveries or active payment test; and no other direct PostgreSQL, staging scheduler, or external service-role Storage writer is active. These are recorded as owner attestations. They are distinct from the following independently observed checks.

The authorized worktree was clean on `integration/master-roadmap`, documentation HEAD `df7d01b50a48d9232690fa24194e59ed28462cde`, with certified source `cc82cd343e76a6a7a290aef0970ceadef85bb5ea` descended from accepted staging source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`. Before promotion, authenticated `ls-remote` matched that staging baseline. The linked project reference was `yeklucfthspvejlkffln`. The latest listed completed physical backup remained `2026-12-16T07:29:22.720Z`; PITR is disabled, Storage objects are excluded, and recovery is limited to a separately named staging project under the accepted synthetic-data-loss policy. No restore was initiated.

The fresh pre-migration history was 200 applied through `20261215100000`, five pending in the certified order, with no remote-only or divergent versions. The live file checksums matched the certified record:

| Migration | SHA-256 |
|---|---|
| `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` | `E8ECBA76C539F1570E0F762C758AB34B40DEFBD2742843CCD57835678E2A28E5` |
| `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql` | `F7FA5E4858660778E87FA9BC666D943BB69D85E6DB63F6375FFABFAF8450ACBE` |
| `20261218100000_mp026_dr_d_r4_invoice_concession_carry.sql` | `7EAB395D377762E33D26B3AC7A2901F061E5CC75FEDCC4B7346363E3BB7400AE` |
| `20261219100000_mp026_dr_d_r4_protection_handover_repricing.sql` | `A19CEF041A6CDCC68CE9299BC45194DE21DACBFD86720BFE5CE6EF9E61C44EAA` |
| `20261220100000_mp026_dr_d_r4_repriced_product_extension.sql` | `BB2EC8DB1E9BCB10BBDF0E8866870DF3EC3EBFCAEA6F9800F83D99D1F3C56D0D` |

### Isolation, migration, and hosted verification

Before migration, the Data API returned HTTP 503 / `PGRST002`; Auth settings showed signup disabled, while the anonymous-sign-in control was confirmed by the owner and was not exposed in the current settings response. Storage RLS was enabled. Exactly three temporary restrictive policies (`mp026_staging_r4_release_freeze_{insert,update,delete}_20261217`) were created for `authenticated`; their exact commands and false predicates were read back. The per-command policy counts increased by one, and unrelated policies were preserved. A drain longer than 400 seconds followed barrier activation; four interval observations showed zero active transactions and zero idle-in-transaction sessions. Supabase function invocation logs were unavailable through the authorized CLI, so this is a bounded drain based on Data API denial, database activity, previously inspected deployed-function dependencies, and owner writer attestations—not independent invocation-log proof.

The five migrations applied in order without error. Live history is **205 applied through `20261220100000`; zero pending, divergent, or remote-only versions**. Read-only checks confirmed the Optional Products and provenance/quote tables, tenant-scoped product RLS, no direct anonymous or authenticated writes to product tables, private quote/provenance table privileges, authenticated-only RPC execution, `SECURITY DEFINER` quote entry points with explicit search paths, the exact whole-line reversal uniqueness constraint, and the R1 protection/product lifecycle guards. The one-live-draft invoice constraint remains present. Migration source review shows the R3 migration recomputes the existing rental balance/payment-status projection and records old ambiguous issued credits as `historical_unknown` with zero obligation reduction; it does not rewrite issued invoice/credit-note snapshots, payments, deposits, or charge lines. No hosted financial transactions were created for verification.

The exact certified source was pushed non-force from `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` to `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`; authenticated `ls-remote` confirms that exact `origin/staging` SHA. The existing Hostinger workflow served updated assets after the initial request still returned the old entry. Current HTML returns HTTP 200 and `noindex, nofollow, noarchive`. It references `/assets/index-CJLM_Gpc.js`; the served `optional-products-DakB2rSd.js` hash exactly matches the certified local artifact (`0DCE76823798CB48B54093057B76539E8C14C135E1DC40F1D5396F4171123DAF`). The served rental detail chunk contains the adjusted-obligation/customer-credit fields and labels. The environment asset includes the approved staging project reference, with no production reference or privileged token in the inspected assets. The Hostinger dashboard deployment record was not directly accessible in this session, and the full hosted bundle is not byte-for-byte identical to the local guarded artifact; these asset checks are scoped evidence, not a whole-site equivalence claim.

After deployment verification, only the three release-specific Storage barriers were dropped. Read-back confirms zero such barriers, Storage RLS still enabled, and original policy counts restored (INSERT 8, UPDATE 6, DELETE 8, SELECT 8). The read-only Storage version endpoint returned HTTP 200; no object was created. The owner subsequently attested that Data API is ON and that new-user signups and anonymous sign-ins remain OFF. A safe anonymous REST request now reaches PostgreSQL and returns HTTP 401 / `42501`; the former disabled-API `PGRST002` response is absent. The Auth settings endpoint independently reports `disable_signup=true`, but does not expose the anonymous-sign-in field; that OFF state remains owner-attested. The webhook ledger read-only aggregate shows 8 rows, 0 unprocessed, 0 failed, 0 pending/failed in the last hour; latest received row is 2026-12-08. This does not establish Stripe-side queue state; the owner attested no pending/retrying deliveries, and no event was generated or replayed.

### Post-restoration release identity and focused owner UAT

Final independent checks confirm `origin/staging` is exactly `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`; migration history remains 205 applied through `20261220100000`, zero pending, zero divergent, and zero remote-only. Temporary policy count is zero; Storage RLS is true; original INSERT/UPDATE/DELETE/SELECT policy counts remain 8/6/8/8. Normal anonymous access to the private product table is denied by the expected privilege boundary. Storage read endpoint remains reachable. No Storage object or financial transaction was created. The owner-confirmed Auth anonymous-sign-in setting is not independently observable from the current Auth settings response. Authenticated application acceptance was not performed by Terminal 1; the actual authenticated browser and database-backed rendered-document checks remain owner UAT requirements.

Run focused UAT in this order:

1. Standalone customer credit on a fully paid rental; verify adjusted obligation and one available customer-credit balance, then exercise refund or keep-on-account once.
2. Replace an invoice carrying that concession; verify the concession remains applied once, no duplicate refund entitlement appears, and payments/deposits remain distinct.
3. Repeat with an added charge and partial payment; verify preview, replacement collectible, due amount, and customer credit.
4. Verify ordinary overpayment/refund and historical ambiguous-credit refusal.
5. Amend a booking and substitute a vehicle; explicitly keep or reprice the negotiated rate, then issue an agreement only after the change commits.
6. Perform an early handover with daily products and accepted/declined protection; confirm availability, duration, frozen tax/price facts, and atomic refusal on conflict.
7. Preview and commit an extension with daily, per-rental and per-unit products; match each incremental amount and tax exactly.
8. Confirm committed-product/protection restrictions, early-return preservation, and actionable domain messages.
9. Generate and visually inspect actual database-backed invoice, credit note, replacement invoice and applicable agreement PDFs, including taxes, registration facts, settlement and original-document references.

**Current disposition: DR-D R4 — STAGING DEPLOYED AND OPERATIONALLY VERIFIED — INTEGRATED OWNER UAT PENDING.** This supersedes the preceding Data API restoration-pending status. Integrated owner UAT and actual database-backed rendered-document acceptance remain required before formal DR-D closure. Marketing remains ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## R4 — Targeted certification clearance — 2026-12-16

**Current disposition: DR-D R4 — LOCAL TECHNICAL CERTIFICATION COMPLETE — CONTROLLED STAGING PROMOTION AUTHORIZATION REQUIRED — INTEGRATED OWNER UAT PENDING.** This supersedes the earlier R4 interim `BLOCKED` label below. The owner approved deferring authenticated integrated browser verification and actual database-backed PDF visual acceptance to separately authorized staging UAT. This is not a local implementation blocker. No staging migration, shared staging financial mutation, push, deployment or production access occurred. All commercial policies remain settled.

### Exact repository and release identity

- Worktree: `E:\\pevvy-master-integration`; branch: `integration/master-roadmap`.
- Final local source candidate: `cc82cd343e76a6a7a290aef0970ceadef85bb5ea` (source commits: `14a7b7dfd9525ff1cb663bdda3a0706dd71d6b55`, `fa2eb830e32fb45702509dc870c8d2d1c06a3288`, then `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`).
- Accepted staging source baseline supplied by the owner: `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`; staging was not contacted or mutated during this local certification.
- Approved staging project: `yeklucfthspvejlkffln`; production remains unauthorized.
- Local migration inventory: 205 SQL migrations. The owner-provided accepted staging history is expected to contain 200 applied versions; live staging was not contacted. Five migrations remain pending for a separately authorized release.

### R4 protection early-handover correction

Real PostgreSQL testing exposed two lifecycle gaps. First, the early-handover repricing path could not perform the exact frozen-line protection reversal required to extend accepted full-duration protection to the amended commencement. Migration `20261219100000_mp026_dr_d_r4_protection_handover_repricing.sql` scopes that internal correction to a verified early-handover quote. Second, after pre-service repricing, later extension followed the reversed original product line and omitted the active replacement line. Migration `20261220100000_mp026_dr_d_r4_repriced_product_extension.sql` updates the existing repricing/extension functions to use current active frozen facts and permits a protection extension snapshot only inside the verified extension quote. The ordinary active-rental protection guard and exact whole-line reversal rules remain in force. Native PostgreSQL tests verify early handover followed by extension, frozen price/tax preservation, per-rental and per-unit stability, and duplicate/concurrent quote behavior.

### Financial scenarios A–S

`PostgreSQL` means the native disposable PostgreSQL 17.12 suite. `PGlite` means the repository's disposable embedded PostgreSQL migration/test database; it executes database contracts but is not evidence of server concurrency. Frontend arithmetic alone is not used as mutation evidence.

| ID | Expected invariant | Evidence and database basis | Result |
|---|---|---|---|
| A | A standalone concession survives a replacement with added charges exactly once; obligation and due reconcile. | `concurrency/mp026-invoice-lifecycle.concurrency.test.ts` — successive replacement/carry case (PostgreSQL); `supabase/tests/rental-invoicing.test.ts` — concession plus added charge (PGlite). | PASS |
| B | Fully paid customer with a standalone concession has only the resulting payment surplus available. | Native settlement matrix plus `rental-invoicing.test.ts` customer-credit preview. | PASS |
| C | Unpaid rental credit reduces obligation but creates no cash refund. | Native settlement matrix at zero payment; `rental-invoicing.test.ts` adjusted-obligation cases. | PASS |
| D | Partial payments below adjusted obligation produce the exact remaining balance. | Native settlement matrix ($5,000 paid against $9,000 adjusted obligation); PGlite adjusted-obligation cases. | PASS |
| E | Fully paid adjusted obligation has zero due; only excess payments are customer credit. | Native matrix at $9,000, $9,500, $10,000 and $12,000 against $9,000 collectible. | PASS |
| F | Successive partial credits preserve exact original-line tax allocation and rounding residuals. | `supabase/tests/mp026-dr-b3-tax-document-integration.test.ts` successive frozen-component credits after rate change; PGlite. | PASS |
| G | Successive invoice replacements carry the concession once, keep one live invoice and do not alter payment/deposit facts. | Native PostgreSQL successive replacement case. | PASS |
| H | Added charges and legitimate charge corrections reconcile without double reducing the obligation. | `rental-invoicing.test.ts` replacement after added charge; B3 tax/document replacement/correction tests (PGlite); native successive added-charge replacements. | PASS |
| I | Replacement with frozen multi-tax components preserves original jurisdictional attribution. | `supabase/tests/mp026-dr-b3-tax-document-integration.test.ts` frozen multi-tax credit/replacement cases; PGlite. | PASS |
| J | Reversed account-payment allocation remains append-only and is not silently reapplied during replacement. | New native PostgreSQL sequence: allocate account payment, reverse allocation, issue standalone credit, add charge, replace; asserts zero net allocation, carried credit once and exact outstanding. | PASS |
| K | A partial refund already paid out is not recreated as a second surplus by replacement. | New native PostgreSQL sequence: full rental payment, standalone credit, $500 refund, added charge and replacement; asserts $9,500 net paid, $1,500 due, one $1,000 carried credit and zero deposit. | PASS |
| L | Historical `historical_unknown` credit does not grant retrospective obligation reduction or refund entitlement. | New native PostgreSQL synthetic historical-unknown classification case; asserts zero obligation reduction. R3 migration backfill also records ambiguous pre-R3 notes with zero reduction. | PASS |
| M | Deposits remain separate from rental payment, obligation reduction and customer refund. | Native successive replacement/deposit-position assertions; `rental-invoicing.test.ts` and `payment-reconciliation.test.ts` deposit-not-settlement cases; PGlite. | PASS |
| N | Duplicate/concurrent credit and replacement requests cannot over-credit or consume a quote twice. | Native competing credit, Void, and replacement-quote concurrency cases. | PASS |
| O | A stale replacement preview is rejected after material payment facts change. | Native stale-preview test; `rental-invoicing.test.ts` equivalent PGlite regression. | PASS |
| P | Cross-tenant, unauthorized, anonymous and billing-restricted mutation is denied. | `supabase/tests/rental-invoicing.test.ts`, `payment-reconciliation.test.ts`, and `analytics-security.test.ts`; PGlite authorization/RLS tests. | PASS |
| Q | Historical invoice and credit-note facts remain immutable; actual rendered historical PDFs remain visually reviewed. | Immutable issued-document and PDF-adapter tests; six synthetic snapshot PDFs inventoried below. Actual database-backed PDF visual review is explicitly deferred to staging UAT by owner approval. | PASS — snapshot contract; visual UAT pending |
| R | Replacement invoice collectible, settled, outstanding and rental obligation agree after carry. | Native settlement/replacement assertions and `rental-invoicing.test.ts` invoice-ledger assertions. | PASS |
| S | Unsupported historical/tax-attribution shapes fail closed without partial writes. | Native aggregate-only historical full-credit/replacement atomic refusal; B3 unsupported historical tax-allocation failure-atomic tests; PGlite. | PASS |

Native PostgreSQL settlement values use a $100 fixture with $10 concession: payment `$0/$50/$90/$95/$100/$120` yields effective invoice collectible `$90`, due `$90/$40/$0/$0/$0/$0`, and available customer credit `$0/$0/$0/$5/$10/$30`. The separate partial-refund/replacement fixture verifies current payment facts are net of the recorded refund. These are scaled disposable fixtures for the owner's $1,184.91 reference scenario, not new tax or pricing policy.

### Early-handover certification

| Requirement | Evidence | Result |
|---|---|---|
| Keep agreed hire and explicitly reprice choices | Native parameterized early-handover test; revised total and rate are checked after commit. | PASS |
| Daily frozen product repricing and accepted/declined protection | Native accepted protection plus per-rental/per-unit case; PGlite frozen per-day product early-handover case; declined protection is asserted in the no-protection quote. | PASS |
| Per-rental and per-unit independence | Native PostgreSQL facts remain once-per-rental and quantity-based through revised duration. | PASS |
| Vehicle reservation and maintenance conflicts | Native PostgreSQL preview rejection; reservation conflict leaves schedule/status unchanged. | PASS |
| Exact 24-hour and DST duration convention | Existing `supabase/tests/optional-products.test.ts` exercises exact 24-hour and DST billing boundaries through the authoritative billable-day function; early-handover cases exercise a 23-hour scheduled period becoming two billable days. | PASS — shared duration contract |
| Stale, expired, wrong-actor, duplicate/replayed quote | Native PostgreSQL actor, expiry, fingerprint, concurrent one-use commit cases. | PASS |
| Direct early checkout cannot bypass amendment | Native PostgreSQL direct check-out refusal with unchanged reservation. | PASS |
| Failed financial/availability/lifecycle change is atomic | Native reservation and maintenance conflict checks plus concurrent confirmation; PGlite early-handover preview rollback/no-premature-mutation checks. | PASS |
| Agreement is issued only on explicit request and after commit | New native PostgreSQL paired case: quote preview creates no contract; false choice leaves no new contract; true choice issues one after confirmation. | PASS |
| Extension following handover and on-time handover compatibility | New native PostgreSQL sequential case: early handover reprices an accepted protection selection, then extension charges its additional billable period using the active frozen line; per-rental and per-unit charges remain unchanged. Existing on-time checkout regressions remain passing. | PASS |

### Quote controls and database lifecycle

The final 205-migration native PostgreSQL replay and quote tests verify actor/tenant binding, bounded 15-minute expiry, single-use consumption, rental/financial fingerprint invalidation, availability revalidation, preview rollback, atomic confirmation and concurrency refusal for replacement, extension and early-handover quotes. Quote tables are private under RLS/restricted grants and are included in the account-closure purge contract. No cleanup scheduler was added; expiry is enforced at confirmation and parent rental/account purge removes associated records. The accepted R4 replacement carry is applied to replacement collectible exactly once, without generating a second rental-level credit or changing the original invoice.

### Final local verification

| Check | Result |
|---|---|
| Canonical suite | PASS — final run on the 205-migration source completed 274/274 files and 5,603/5,603 tests. |
| Inventory guard | PASS — final run reports all 274 canonical files, 5,603 tests, internally consistent results and baseline parity. Two earlier retries had worker-start timeouts; their omitted help-content tests passed separately, and the final complete run supersedes those interim failures. No tests or guard assertions were weakened; the 274 / 5,603 baseline was unchanged. |
| Native PostgreSQL concurrency | PASS — 7 files / 49 tests on PostgreSQL 17.12, including the expanded R4 credit/replacement and early-handover-then-extension cases. |
| Complete migration-chain replay | PASS — 205/205 migrations on disposable PostgreSQL 17.12 through native concurrency setup; no shared staging database was used. |
| TypeScript | PASS (`npm run typecheck`). |
| ESLint | PASS — 0 errors, 14 existing warnings. |
| Changed-file formatting / whitespace | PASS — Prettier and `git diff --check`. |
| Guarded staging artifact | PASS — 216 files; approved project `yeklucfthspvejlkffln`; content SHA-256 `3bd2d83686cf03b636a6f2a06fee2d6e9e57cc0fcb9c2e7f3e7006556c2992c2`. Build used only `VITE_SUPABASE_URL` and the browser publishable key from the existing local config; no privileged credential was passed or printed. Staging noindex protection and artifact provenance passed the build guard. |
| Authenticated integrated browser | Owner-approved deferral — local Docker Auth/API stack unavailable. Required during controlled staging UAT. |
| Rendered PDF visual inspection | Owner-approved deferral — headless Edge PDF rendering is prohibited by system policy and no local rasterizer exists. Existing six PDFs are synthetic snapshots, not database-backed documents. Required during controlled staging UAT. |

Vite emitted the existing missing `%VITE_APP_NAME%` and large-chunk advisory warnings; the guarded build completed successfully. Two earlier canonical retries encountered worker-start timeouts in help-content tests; the tests passed in isolation and the final complete canonical run passed with the inventory guard. Earlier fixture setup attempts exposed invalid/overlapping synthetic date labels; these were corrected. The final native PostgreSQL suite passed 49/49. No runner qualification remains open.

### Six preserved synthetic PDF artifacts

These files were generated by existing document adapters from manually constructed synthetic frozen snapshots and text-checked. They do not establish PostgreSQL-backed integration or rendered visual acceptance.

| File | Bytes | SHA-256 |
|---|---:|---|
| `e2e-artifacts/r4-documents/01-original-invoice.pdf` | 4,115 | `8B8C51EEC427A1BE4397FA63ADE8BAC780CB68D4873FF507C10816BBD68750F0` |
| `e2e-artifacts/r4-documents/02-standalone-credit.pdf` | 3,793 | `695C4EE01F683E7DC61EF3FDBA838BACB87688069DBC382E58B51CB586A0675F` |
| `e2e-artifacts/r4-documents/03-replacement-with-credit.pdf` | 4,243 | `E81EB07EE1C7889141104D4D7D36E77F5EE05491F49F55C8979E58DFC47539D1` |
| `e2e-artifacts/r4-documents/04-replacement-after-added-charge.pdf` | 4,468 | `86A46E50D12A95B818FDEAE8866D142AF7CD8283F9B15A55F12B9510047B05C6` |
| `e2e-artifacts/r4-documents/05-early-handover-agreement.pdf` | 6,204 | `980132B76905A4643324FB1EC3FE8CD56DBEDF7C9D29D35EAEF56DB1D3107ACA` |
| `e2e-artifacts/r4-documents/06-extension-agreement.pdf` | 6,391 | `4B5F3A4BFC404F9557527FAFA7933AD6B83E871B2C7DA100433398CBF7A4703F` |

### Pending migrations and later controlled release prerequisites

| Order | Migration | SHA-256 |
|---:|---|---|
| 1 | `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` | `E8ECBA76C539F1570E0F762C758AB34B40DEFBD2742843CCD57835678E2A28E5` |
| 2 | `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql` | `F7FA5E4858660778E87FA9BC666D943BB69D85E6DB63F6375FFABFAF8450ACBE` |
| 3 | `20261218100000_mp026_dr_d_r4_invoice_concession_carry.sql` | `7EAB395D377762E33D26B3AC7A2901F061E5CC75FEDCC4B7346363E3BB7400AE` |
| 4 | `20261219100000_mp026_dr_d_r4_protection_handover_repricing.sql` | `A19CEF041A6CDCC68CE9299BC45194DE21DACBFD86720BFE5CE6EF9E61C44EAA` |
| 5 | `20261220100000_mp026_dr_d_r4_repriced_product_extension.sql` | `BB2EC8DB1E9BCB10BBDF0E8866870DF3EC3EBFCAEA6F9800F83D99D1F3C56D0D` |

The R1 frontend is not compatible with the R4 database state. A later release must be migration-first and coordinated: authenticate exact remote baseline/project, verify a fresh completed backup and recovery readiness, establish the previously approved Data API/Storage/write isolation, confirm external writers and drain in-flight operations, verify the exact five migration names/checksums, apply and structurally verify all migrations, then promote only a separately authorized compatible source and verify hosted assets/project/noindex before restoring controls. An R1 frontend rollback is not a valid recovery after these migrations. No such release action is authorized here.

### Focused owner staging UAT (pending)

1. Verify a standalone concession on unpaid, partly paid, fully paid and overpaid rentals; verify refund and keep-on-account consume only available surplus.
2. Replace an invoice with a standalone concession and added charge; repeat replacement; verify original documents stay unchanged, concession is carried once, and no refund is duplicated.
3. Inspect the actual generated invoice, credit-note and agreement PDFs for the accepted $1,184.91 scenario and replacement/payment cases; confirm product/tax lines and settlement.
4. Verify early handover with keep/reprice, accepted/declined protection, availability/maintenance conflicts, explicit agreement issuance, and an extension after commencement.
5. Verify extension quote values match committed hire, daily products, tax and revised total; test stale confirmation.
6. In an authenticated browser, review Optional Products, rental creation/detail, credit and replacement dialogues, extension/early-handover preview, lock states, accessible controls and responsive layout.
7. Confirm no new payment, deposit, refund, document or invoice behavior exceeds the stated financial facts; retain screenshots and generated database-backed PDFs as owner acceptance evidence.

No commercial decision remains open. The sequential early-handover-then-extension contract passes locally on native PostgreSQL; repeat it as part of integrated staging UAT together with authenticated browser workflows and actual database-backed rendered PDFs. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## R4 — Earlier interim certification (historical; superseded)

The prior interim label stated that authenticated browser and rendered-PDF visual certification were unavailable and classified R4 as blocked. The owner later explicitly approved deferring those environment-dependent checks to controlled staging UAT; the current disposition is the certification-clearance section above.

## R4 implementation detail (historical evidence)

### Implemented

- **Concession-preserving replacement invoices:** additive invoice snapshot field `customer_credit_applied_minor` carries an already recorded standalone obligation reduction into a replacement invoice's collectible position. Original gross charge, tax, invoice, credit-note, and payment facts remain intact. The invoice ledger, detail/position RPCs, and payment allocation cap consume the carried amount once. Replacement credits retain their R3 `invoice_replacement` or `charge_correction` intent; standalone credit intent remains separately sourced by R3 provenance. Historical `historical_unknown` credits are not reclassified.
- **Authoritative replacement preview/confirmation:** manager-only preview binds current rental charges, invoice/snapshot, credit provenance and allocations, payments, and line/tax facts to an expiring actor-bound quote. Confirmation revalidates the fingerprint, consumes the quote once, and commits the existing replacement operation atomically. The preview reports existing concession, revised collectible, payments, outstanding and surplus. It does not turn a credit document into a refund instruction.
- **Atomic early handover:** preview simulates schedule amendment, existing repricing when explicitly chosen, product repricing through existing frozen facts, and existing check-out in a rollback-only block. The accepted quote is revalidated for current rental facts, vehicle state, availability, maintenance, role, and billing, then schedule, pricing, optional-product facts, and handover commit together. Direct early check-out is refused without the quote. On-time handover remains on the existing path. Agreement issuance occurs only if explicitly requested in the quote.
- **Server-bound extension preview:** preview simulates the existing extension operation and tax triggers, returning additional hire, product lines and pricing bases, incremental tax components, gross increase, revised obligation, and availability. A one-use actor-bound quote is fingerprinted against rental, assignment, line, product, document, payment and allocation facts. Confirmation rechecks availability and fingerprint and posts through the existing extension operation. Per-rental and per-unit lines remain duration-independent; product facts remain frozen.
- **Focused UI:** replacement, early-handover and extension dialogues now show authoritative review values and require explicit confirmation. Existing compact payment, refund, return, agreement, and rental lifecycle workflows were retained. No readiness gate, parallel ledger, pricing engine, tax engine, or new navigation area was added.

The R4 migration adds only the immutable invoice collectible carry field, private quote records, and functions/triggers that bind the existing operations to preview and confirmation. It does not backfill or rewrite historical financial rows. The quoted paths retain tenant membership, manager/staff role boundaries, billing gates, RLS, restricted grants, one-live-invoice behavior, whole-line reversal constraints, tax snapshots, and deposit separation.

### Local verification

| Check | Result |
|---|---|
| Canonical suite | PASS — 274/274 files, 5,603/5,603 tests |
| Test inventory guard | PASS — every canonical file ran; baseline accounts for the 7-test increase |
| Real PostgreSQL concurrency | PASS — full 7-file suite 33/33, plus updated invoice-lifecycle suite 8/8 on PostgreSQL 17.12; 35 distinct tests, independent local sessions |
| Full migration replay | PASS — 203/203 migrations replayed on an isolated local PostgreSQL 17.12 cluster |
| TypeScript | PASS |
| ESLint | PASS — 0 errors, 14 existing warnings |
| Changed-file Prettier | PASS — TypeScript/JavaScript/JSON/Markdown/CSS files; SQL has no configured Prettier parser |
| Git whitespace | PASS — `git diff --check` |
| Guarded staging artifact | PASS — 216 files; project ref `yeklucfthspvejlkffln`; content SHA-256 `3bd2d83686cf03b636a6f2a06fee2d6e9e57cc0fcb9c2e7f3e7006556c2992c2` |

The real PostgreSQL suite initially could not use Docker because Docker Desktop reported “unable to start.” To complete the required database checks, the existing harness gained an opt-in, local-only, passwordless PostgreSQL URL mode. It validates localhost-only targets, creates a unique database per concurrency test process, replays the same chain, and drops only those databases. A separate disposable cluster was stopped and removed after the 203-migration replay and concurrency checks. The full 7-file baseline run passed 33/33; after adding a direct early-check-out refusal/atomicity test and a concurrent early-handover quote test, the updated invoice-lifecycle suite passed 8/8 (35 distinct concurrency assertions across these runs). No hosted database was used.

Focused R4 coverage includes standalone concession plus added-charge replacement (`$1,000 - $100 + $200 = $1,100` collectible; `$600` paid; `$500` outstanding), stale replacement-preview refusal after payment changes, replacement carry appearing once in the invoice ledger, extension quote rollback/commit consistency and concurrent one-use confirmation, early-handover preview/confirmation and schedule/product repricing, direct early-check-out refusal with unchanged reservation state, concurrent early-handover quote consumption, frozen optional-product extension behavior, concurrent product selection, lifecycle restrictions, and tax/document regressions. Canonical `rental-invoicing` passed 62 tests, `invoice-ledger` 15, Optional Products 18, B3 tax/document 19, invoice panel 20, and the existing PDF adapters passed 33 invoice / 10 agreement tests. This is not evidence that every requested A–S financial combination or every early-handover availability/timezone permutation was executed.

### PDF and browser qualifications

Six fresh synthetic PDFs were generated through the existing invoice, credit-note, and agreement document components from synthetic frozen snapshots and text-checked:

- `E:\pevvy-master-integration\e2e-artifacts\r4-documents\01-original-invoice.pdf`
- `E:\pevvy-master-integration\e2e-artifacts\r4-documents\02-standalone-credit.pdf`
- `E:\pevvy-master-integration\e2e-artifacts\r4-documents\03-replacement-with-credit.pdf`
- `E:\pevvy-master-integration\e2e-artifacts\r4-documents\04-replacement-after-added-charge.pdf`
- `E:\pevvy-master-integration\e2e-artifacts\r4-documents\05-early-handover-agreement.pdf`
- `E:\pevvy-master-integration\e2e-artifacts\r4-documents\06-extension-agreement.pdf`

The generation and text assertions passed 1/1. These fixtures were not loaded from the disposable PostgreSQL snapshots, and rendered-page visual inspection is **not certified**. No local PDF rasterizer is installed; Edge headless rendering was attempted and blocked by the system policy (“Headless mode is disallowed by the system admin”). No authenticated browser test or screenshots were produced: Docker Desktop could not start the local Supabase Auth/API stack, and no local authenticated session was available. These checks remain required before final DR-D acceptance; adapter tests and extracted PDF text are not visual acceptance.

### Release package and current restrictions

Source candidate: `99bf2bac34c1e3777f2fdf503a7cf659edef5eeb`, branch `integration/master-roadmap`, based on accepted staging source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`. Implementation commit: `e9e4a3f04627da3912594a094c98162400cdee97`; the candidate adds the final real-PostgreSQL early-handover concurrency checks. The candidate is local only. Documentation is committed separately. The three local-only migrations, in exact order after the accepted R1 staging baseline, are:

| Order | Migration | SHA-256 |
|---:|---|---|
| 1 | `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` | `E8ECBA76C539F1570E0F762C758AB34B40DEFBD2742843CCD57835678E2A28E5` |
| 2 | `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql` | `F7FA5E4858660778E87FA9BC666D943BB69D85E6DB63F6375FFABFAF8450ACBE` |
| 3 | `20261218100000_mp026_dr_d_r4_invoice_concession_carry.sql` | `7EAB395D377762E33D26B3AC7A2901F061E5CC75FEDCC4B7346363E3BB7400AE` |

The chain contains 203 migrations locally; relative to the accepted staging history of 200, the expected promotion inventory is these three migrations only. This run did not query or mutate staging, so live migration parity and remote Git SHA are not newly asserted. Migration-first application creates a short incompatible window for the accepted R1 frontend: its direct extension and invoice-reissue calls do not supply R4 quote identities. Any separately authorized promotion must keep effective write isolation in place, apply and verify exactly these migrations, promote the exact source and confirm served assets before restoring normal staging access. Frontend rollback is not database rollback; recovery must be forward-compatible or restore to a separately named staging project, never by rewriting historical financial rows.

No staging migration, push, deployment, owner UAT, production access, Marketing change, WP8 activation, or DR-A implementation is authorized by R4. Final status remains **DR-D R4 — BLOCKED — EXACT REMAINING TECHNICAL REQUIREMENTS IDENTIFIED**. Remaining requirements are authenticated integrated browser evidence, rendered visual review of the fresh invoice/credit/agreement PDFs (preferably database-backed fixtures), and additional targeted early-handover/financial combinations not covered by the recorded local tests. These are certification gaps, not owner-policy blockers.

### Focused owner UAT after separate staging authorization

1. Verify standalone credit and replacement with existing payments; confirm the adjusted obligation, outstanding and any eligible surplus appear once. Verify that replacement does not create a second refund entitlement and deposits remain separate.
2. Verify manager-only replacement preview and confirmation, meaningful reason, stale-preview refresh, and preservation of the original invoice and credit note.
3. Verify early handover requires schedule/pricing confirmation, preserves negotiated hire when selected, updates eligible daily products/protection with frozen facts, rejects vehicle/maintenance conflicts, and does not create a partial handover on failure.
4. Verify extension preview matches committed hire, eligible daily products, individual taxes, gross increase and revised total; verify per-rental/per-unit independence and frozen tax facts.
5. Inspect actual replacement invoice, credit note and authorized agreement PDFs for immutable history, customer-credit presentation, line/tax reconciliation and settlement; capture desktop/mobile browser screenshots and permission refusals.

R1/R2/R3 evidence below is retained as historical evidence; this R4 section is the current local disposition. No formal DR-D closure is claimed.

## R3 — 2026-12-16 local remediation status

**Current disposition: DR-D R3 — BLOCKED — EXACT TECHNICAL REQUIREMENTS REMAIN.** This section supersedes the R2 blocker classification for current status. R2 local code and its staging baseline remain historical and unchanged. R3 was local-only: no hosted migration, staging data mutation, push, deployment or production access occurred.

**Owner policies resolved:** standalone credits reduce customer obligation; only eligible payment surplus is refundable or retainable; early handover requires an explicit schedule/pricing amendment before handover. Handover/completion readiness remains advisory and deferred.

**R3 implementation completed locally:** added `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql`; added tenant/rental/source-invoice/credit-note scoped private provenance for standalone credits, invoice replacement credits, charge-correction credits, and explicitly ambiguous historical credits. Historical credits are recorded as `historical_unknown` without changing settlement. New standalone credits record gross document credit separately from the amount actually applied to rental obligation; the applied amount is capped at the existing obligation and cannot create a negative obligation or new refund entitlement. Rental balance/payment status, customer financial summary, credit preview and refund eligibility consume the adjusted obligation. Security deposits continue to use `app.rental_deposit_position`. Internal payment-allocation reversals retain their existing return-to-account path; external rental refunds are bounded by available customer credit. Issuing/replacing an invoice while an applied standalone concession exists fails closed because current immutable invoice snapshots cannot safely carry that concession forward.

Focused UI changes show credit-adjusted rental totals, server-provided credit settlement preview facts, accurate per-day/per-rental/per-unit timeline labels, and lifecycle-gated charge reversal controls. Missing/error lifecycle facts fail closed for ordinary reversal. Existing money movement, deposit and lifecycle authorization remain server-side.

**Remaining blockers:**

- **Standalone-credit replacement:** no supported immutable invoice snapshot representation carries an independently granted concession into a replacement invoice. R3 refuses the replacement atomically; a compact authoritative replacement preview and safe replacement flow remain unimplemented. Do not bypass the guard or reissue the original amount.
- **Early handover:** no atomic schedule/availability/pricing/optional-product/handover operation or preview exists. Actual handover remains the existing direct lifecycle operation; the approved revised schedule must be committed before early handover can be offered safely.
- **Extension preview:** no shared server-authoritative quote/commit consistency contract exists for additional hire, product lines, taxes and revised total. The existing UI preview still does not bind that complete projection to the committed extension.
- **Visual acceptance:** no authenticated local browser session or fresh R3-specific invoice, credit-note and agreement PDF visual evidence was available. Existing adapter tests are not visual acceptance.

**Verification evidence:** focused UI suites passed **4 files / 43 tests**; focused settlement/payment/document/lifecycle compatibility suites passed **141/141 tests**; the final R3 rental-invoicing suite passed **57/57**. Final canonical regression passed **274/274 files and 5,596/5,596 tests**; the whole-file inventory guard confirmed every file ran and the updated baseline is accounted for. Disposable real PostgreSQL concurrency passed **7 files / 31 tests**. TypeScript passed; ESLint reported **0 errors / 14 existing warnings**; changed source/test formatting and `git diff --check` passed. The guarded staging build was attempted and correctly stopped before compilation because the process environment lacked the approved staging URL and browser publishable key (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`). No credential was read or exposed. Existing invoice and agreement PDF adapter suites passed (32 and 10 tests); no fresh R3-specific invoice/credit-note/agreement PDFs or authenticated visual evidence were produced. The four large Markdown roadmap records retain their existing non-Prettier formatting convention; their changed lines pass Git whitespace validation.

**Local release inventory:** source candidate `d814d0d3f95ae6c26dd4c8d0f9f139d8b078b8dc` on `integration/master-roadmap`; accepted staging source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` is an ancestor. R2 migration `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` and R3 migration `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql` are both unapplied to staging; no hosted migration was executed. Initial documentation closeout commit: `a338ed6ffb31e354820bed14ebd69890ff6c3187`; final documentation record commit is the follow-up to this commit. Marketing remains ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## R2 — 2026-12-16 historical remediation status (superseded by R3)

**R2 disposition when recorded: BLOCKED, OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED.** The owner policy blockers were subsequently resolved in R3. This dated section is retained as historical evidence; the R3 section above is current. R1 staging deployment and owner observations remain preserved. No staging migration, push, deployment, financial mutation, or production access occurred in R2.

**R2 implementation:** added a local migration, `20261216100000_mp026_dr_d_r2_pricing_sequence.sql`, to preserve negotiated hire pricing on vehicle substitution and require an explicit keep/reprice choice for booking date amendments. Updated date-move and vehicle-substitution dialogues to progressively reveal repricing choices and issue a new agreement only after the selected booking/pricing operations succeed. Added compact explicit credit scope selection (selected lines or entire remaining invoice), clearer customer-credit-only document guidance, locked product lifecycle actions and messages, and timeline labels that distinguish per-day, per-rental and per-unit frozen pricing facts. Manual insurance charges now receive visible staff guidance after commencement. R1 financial posting and lifecycle guards remain authoritative.

**Confirmed findings and disposition:**

- **Credit settlement — BLOCKED / owner policy required.** The invoice ledger’s credit allocations reduce the invoice collectible position, while rental/customer settlement and refunds derive from rental charge/payment balances. Replacement credits are recorded through the replacement operation (`credit_operation='legacy'`) and are not separately tagged as customer-obligation reductions. Applying every invoice credit to rental settlement would risk duplicate refunds, reinstating replacement concessions, double counting charge corrections, and mixing deposit liability. No accounting behavior was changed. Owner must choose a persisted credit intent/provenance model before this financial change can be implemented safely.
- **Booking agreement sequencing — locally corrected, migration pending.** The prior reschedule path could issue a new agreement before a separate manual repricing. R2 coordinates the explicit keep/reprice decision and agreement issuance within the database transaction; vehicle substitution retains agreed pricing unless repricing is explicitly selected. The additive migration has not been applied to staging.
- **Product lifecycle controls — locally corrected.** Ordinary reversal controls are hidden when known to be prohibited; locked/committed states use accessible explanations; manual insurance additions and failed reversals surface domain-specific messages. Server-side lifecycle enforcement was not weakened.
- **Timeline basis — locally corrected presentation.** Timeline text now uses frozen pricing basis and quantity rather than describing all products as daily. Existing net/tax/period facts are retained.
- **Early handover — BLOCKED / owner policy required.** Current active-rental product preview can measure from the actual current time through the scheduled end, yielding 28 periods for a rental scheduled for a later date. The intended relation between early handover, scheduled hire duration, and prospective service periods is not established. No date clamp or new billing rule was introduced.
- **Extension preview — technical remediation outstanding.** Existing UI calculates base-hire preview locally; committed product/tax extensions are posted through server-side extension logic. There is no authoritative quote token/commit contract that guarantees a displayed product/tax preview matches commit under concurrent changes. No client-side tax engine or speculative preview was added.
- **Handover/completion readiness — assessment only.** Existing lifecycle allows handover/completion without invoice, signed agreement, or full payment; vehicle/odometer and deposit-state requirements remain in existing operations. A four-stage advisory readiness indicator is recommended, but new mandatory gates were not authorized or implemented.
- **PDF pagination** remains accepted as-is; no pagination remediation was made.

**Verification:** the canonical suite passed **273/273 files, 5,580/5,580 tests**; test inventory guard passed. Real PostgreSQL concurrency passed **7 files / 31 tests**. Focused Optional Products database tests passed **17/17**; focused R2 runs passed (6 files / 88 tests for pricing/assignment and booking integration; 6 files / 52 UI tests). TypeScript passed. ESLint passed with zero errors and 14 existing warnings. Changed TypeScript formatting, test inventory, and `git diff --check` passed. Guarded staging build passed for project `yeklucfthspvejlkffln`: 216 files, artifact SHA-256 `5db15e37ed93f3eba7b22a3c845e8661c0e5b8fcc6610c3c268d949a3ea56c57`. The build used only the approved staging URL and browser publishable key in its child environment; privileged database credentials were not passed to the build. Existing Vite warnings about missing `%VITE_APP_NAME%` and large chunks remain non-blocking.

Adapter-generated invoice/agreement PDF suites passed in the canonical tests (32 invoice and 10 agreement tests); no PDF templates were changed. Authenticated browser verification and new visual screenshots were unavailable. No staging data or previously issued document was modified. Migration `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` is local only and must be reviewed/replayed against disposable PostgreSQL before any separate staging authorization. R2 has no staging promotion authorization.

**Targeted next owner decisions and re-UAT:** decide whether a standalone credit reduces rental obligation and, if so, approve an explicit persisted credit intent that distinguishes it from replacement credits and charge-ledger corrections; clarify early handover’s effect on agreed duration and optional-product service periods; after a server-authoritative extension preview contract is implemented, verify additional hire/products/taxes/revised total; verify the explicit keep/reprice and agreement sequencing, product lock actions, and timeline pricing labels. Preserve prior accepted R1 scenarios unless a changed path requires focused retest.

**Handover/completion readiness proposal (not implemented):** show a compact four-stage advisory checklist—reservation/preparation, financial/document readiness, handover, return/final settlement—with complete, outstanding, not applicable, and authorized-exception states sourced from existing facts. Do not block handover/completion on payment, invoice, agreement, signature, or deposit without explicit policy approval. If approved later, enforce only specific safety requirements in the existing backend transition operation; keep payment/document status advisory and allow documented commercial exceptions.

Marketing remains ON HOLD; WP8 GATED; DR-A deferred; production unauthorized. R2 local source commit: `bf44cb1bd90be36b1b907575ca0b50d8114bb1e1`.

- Report date: 2026-12-16 (R2 local remediation)
- Worktree: `E:\pevvy-master-integration`
- Branch: `integration/master-roadmap`
- Previous accepted staging application: `ee6653a8175f295a4c236824215049b04b96eb83`
- Current certified staging source (R1): `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`
- Current local R2 source candidate: `bf44cb1bd90be36b1b907575ca0b50d8114bb1e1`
- Staging project: `yeklucfthspvejlkffln`
- Current disposition: **DR-D R2 — BLOCKED, OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED**
- Production: NOT AUTHORIZED

## Current disposition

**DR-D R2 — BLOCKED, OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED.** Local R2 source `bf44cb1bd90be36b1b907575ca0b50d8114bb1e1` is not promoted. The certified R1 application remains on staging at `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`; its 200-migration parity and owner UAT evidence are preserved as the hosted baseline. R2 migration `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` is local and unapplied. No staging mutation, push, deployment, or production access occurred. R2 blockers are the owner-approved financial credit intent, early-handover pricing policy, and a server-authoritative extension quote/commit preview.

The older release and dry-run paragraphs below are retained as historical evidence. The R2 disposition at the start of this report supersedes the R1 readiness label for the current R2 workstream only.

The accepted initial Core Product commit was `885b6241a2d1459db06838a5e1226c56ad19f763`; the accepted staging source is its ancestor. `origin/staging` was read-only verified at `ee6653a8175f295a4c236824215049b04b96eb83`. The linked project is `yeklucfthspvejlkffln`; migration parity was verified through `20261213110000`. Two local migrations are pending, in order: `20261214100000_mp026_dr_d_optional_products.sql`, then `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`. No migration was applied remotely.

## Implementation summary

The Settings → Contract surface now includes an Optional Products catalogue. Agency administrators can create, edit, archive and restore products. Rental creation presents products unselected, shows configured unit price, basis and taxes, and sends selected identities into the existing atomic rental-creation path. Existing-rental selection uses a server-generated preview and the existing explicit add flow. Manual custom charges remain available. Product category icons use the installed Lucide library.

The migration adds tenant-scoped `optional_products`, `optional_product_taxes` and immutable `rental_line_item_optional_products` facts. Products feed ordinary `rental_line_items`; tax identities, versions, rates, components and calculations use the existing tax infrastructure. There is no second ledger, payment flow, invoice model, or tax engine. Account closure purges these tenant rows in dependency order.

Server RPCs cover catalogue create/update/archive/restore/list, atomic rental creation with product selections, existing-rental add, authoritative preview and timeline, and a constrained manager correction path. RLS prevents direct writes; the functions check membership/role and billing gates. Insurance-category products and manual insurance charges are forced into the full-duration protection boundary. Product identity, name, price, basis, currency, quantity, service period, selected tax facts and provenance are frozen against later catalogue changes. The timeline groups facts by selection and consumes persisted server-side amounts and periods.

## Seven owner-approved policies

| Policy                                                                                      | Status      | Evidence and qualification                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Agency currency; no conversion; preserve configured currency                             | **PASS**    | Catalogue RPCs require the agency default at configuration; selection rejects a rental currency mismatch; product facts retain currency. Staging currency-change acceptance was not performed.                                                                                                                                    |
| 2. Configured price and taxes; current versions for new selections; frozen facts thereafter | **PASS**    | Server resolves product/tax data and rejects stale preview price or version IDs. Disposable DB coverage verifies frozen VAT facts survive catalogue price and rate changes on extension.                                                                                                                                          |
| 3. Per-day/per-rental/per-unit pricing and bounded whole quantity                           | **PASS**    | Disposable DB coverage passes the combined `$485.00` net / `$157.73` tax / `$642.73` gross fixture; all three pricing bases; positive whole-quantity bounds; invalid quantities; currency mismatch; stale price/tax version; archive restrictions; and duration stability for per-rental/per-unit products. |
| 4. Full-duration protection, including active lock and frozen extensions                    | **PASS**    | Focused DB coverage verifies unselected/declined states, pre-service reversal, active activation/removal refusal, manual insurance bypass protection, frozen repeated extensions, archived product/tax handling, early-return preservation, cancellation/no-show and fail-closed legacy attribution. |
| 5. Ordinary product prospective selection and committed service                             | **PASS**    | Focused DB coverage verifies prospective selection, exact 24-hour and DST boundaries, repeated extension rounding, pre-service shortening via exact reversal and frozen-fact replacement, post-service removal refusal, early return, cancellation/no-show and per-rental/per-unit duration independence. |
| 6. Existing roles, archive/restore, tenant and billing restrictions                         | **PASS**    | Focused coverage verifies administrator/staff boundaries, cross-tenant and anonymous denial, billing write gate, direct-write denial, correction-code/reason validation, audit identity, exact reversal, duplicate prevention and invoice reissue interaction. Existing purge-list checks pass canonically. |
| 7. Preserve product facts for future reporting without changing WP8                         | **PASS**    | Stable product ID and frozen line facts are stored; no reporting semantics or dashboards changed. WP8 remains GATED.                                                                                                                                                                                                              |

No owner policy is reopened. The R1 rows record completed local verification; staging UAT and acceptance remain separate gates.

## Lifecycle and financial safeguards

Protection is explicit `full_duration_protection`; name matching is not used. Insurance category is a server-side safety boundary. Protection requires per-day pricing and pre-commencement selection. Active rental protection selection is refused, and the exact whole-line reversal guard refuses ordinary removal after commencement. Early return does not trigger a refund. Extensions post incremental lines at the original frozen price/tax. Manual insurance facts that lack supportable frozen tax attribution fail closed on extension.

Standard active-rental per-day selection starts at the database timestamp and uses `rental_billable_days`; it is not backdated. Started standard service is committed and cannot use ordinary reversal. Per-rental and per-unit amounts are not increased by the extension trigger. Existing cancellation/no-show settlement code remains the only exception path. Financial corrections are separately constrained to manager authorization, an enumerated correction code and a reason, then use the existing exact whole-line reversal; they do not permit partial-line reversal.

The migration does not rewrite historical charges, tax snapshots, invoices, credits, payments, deposits or stored PDFs. No financial record was changed during this work.

## Design governance and UX

The authoritative design reference is repository-root [`DESIGN.md`](../../DESIGN.md). It records the existing Depot/Tailwind tokens, Lucide icon library, typography, layout, responsive and accessibility conventions, and financial presentation. Root [`AGENTS.md`](../../AGENTS.md) requires agents to read DESIGN.md, inspect reusable components and verify compliance before changing user-facing features.

DR-D uses a reusable category-to-Lucide mapping, including protection/shield, additional driver/users, child seat/baby, delivery/truck, collection/map-pin, cleaning/sparkles, fee/receipt and package fallback. It adds no icon dependency or catalogue icon field. Catalogue controls reuse existing UI primitives. Duration details are contextual and use server-frozen timeline facts, readable labels and icons; they do not allow mid-rental protection changes or unused-service refunds.

**Browser evidence:** no authenticated local browser session was available. Component tests and the guarded artifact build are not represented as browser acceptance. No screenshots are claimed. The owner must complete the focused staging interface checklist after a separately authorized promotion.

## Certification evidence

| Check                                                      | Result                                                                                                                                                                                                                                           |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Initial canonical run                                      | 270/270 files, 5,552/5,552 tests; inventory guard PASS. This run exposed three guard/fixture failures that were corrected.                                                                                                                       |
| Focused regression after corrections                       | 41/41 across Optional Products, account-closure purge and analytics security; later Optional Products suite 6/6.                                                                                                                                 |
| Final canonical run                                        | **PASS: 270/270 files and 5,564/5,564 tests**; inventory guard PASS. One unconstrained attempt hit a worker startup timeout; the four-worker full rerun passed.                                                                                     |
| Real PostgreSQL concurrency suite                          | **7 files / 31 tests PASS**, including independent-session duplicate product selection and concurrent manager correction.                                                                                                                       |
| Focused Optional Products database suite                    | **17/17 PASS**, including combined multi-tax and lifecycle/security cases.                                                                                                                                                                       |
| TypeScript                                                 | PASS on final source/test state.                                                                                                                                                                                                                   |
| ESLint                                                     | Full repository run: 0 errors, 14 existing warnings.                                                                                                                                                                                             |
| Changed-file Prettier                                      | PASS for changed TypeScript and JSON. SQL migration checked for Git whitespace; no SQL formatter is configured.                                                                                                                                   |
| Git whitespace                                             | PASS.                                                                                                                                                                                                                                             |
| Guarded staging build                                      | PASS for approved project; 216 files; SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`. Existing `%VITE_APP_NAME%` substitution and large-chunk warnings remain.                                                                 |
| Generated PDF adapters                                     | Existing invoice PDF (32 tests) and agreement PDF (10 tests) passed in canonical run. Optional Products uses existing line descriptions. A new representative PDF fixture containing the approved full multi-product example has not been added. |
| Authenticated browser and screenshots                      | Not performed; no local authenticated browser session.                                                                                                                                                                                           |

The isolated final canonical run completed successfully after an earlier parallel run had a Vitest worker startup timeout. The timeout did not reproduce in the final run. Existing repository-wide formatting findings in the legacy roadmap documents were confirmed on their committed versions; unrelated lines were not reformatted.

## Migration and release sequence

1. Review this local report and the final test evidence.
2. Obtain separate staging migration and promotion authorization.
3. Verify fresh staging backup, project identity, expected source baseline, no competing promotion, and the two pending migrations.
4. Apply `20261214100000_mp026_dr_d_optional_products.sql`, then `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`, to staging only under that authorization.
5. Verify schema, RLS, grants, RPC allowlist, purge behavior, lifecycle invariants and zero pending migrations.
6. Promote the exact certified source by non-force fast-forward; let Hostinger auto-deploy.
7. Confirm served commit/project/noindex and fresh assets before owner UAT.
8. Owner UAT: configure one taxed per-day protection product and one no-tax per-unit product; verify unselected defaults and currency; create a synthetic rental; confirm quote/ledger/invoice/agreement reconciliation; test an active ordinary prospective selection and refusal to remove it; verify protection remains locked after commencement and extends at its original price/rate. Do not repeat MP-026 credit/payment/deposit scenarios absent a material regression.

Frontend rollback is not database rollback. If migration, schema, financial invariant, or deployment verification fails, stop with evidence; no hosted rollback is authorized here.

## R0 remaining qualifications (superseded by R1 below)

- Final full-suite result must complete cleanly at the updated inventory baseline.
- Required per-rental/per-unit and combined multi-tax arithmetic fixture coverage is incomplete.
- Protection and standard-product lifecycle matrices listed above are not fully exercised.
- No authenticated browser screenshots or owner UAT for DR-D exist.
- The migration is one entry ahead of the linked staging ledger and has not been applied.
- No hosted migration, staging promotion or deployment is authorized by this report.

## R0 final local run addendum (superseded by R1 below)

The isolated final canonical run passed **270/270 files and 5,553/5,553 tests**. The test-inventory guard passed with the intentionally updated 270-file/5,553-test baseline. A prior run launched concurrently with full lint/typecheck hit one Vitest worker-start timeout; the isolated rerun completed with no failures. Full repository ESLint passed with 0 errors and 14 existing warnings. TypeScript passed. Changed TypeScript/TSX/JSON formatting passed; SQL was checked for Git whitespace because no SQL formatter is configured. `git diff --check` passed.

Real PostgreSQL evidence: the existing suite passed **6 files / 29 tests**; the new independent-session Optional Products duplicate-selection race passed **1/1**, with one and only one ledger charge. Focused disposable PostgreSQL-compatible suites passed 41/41 on account-closure, analytics-security and initial catalogue checks, followed by Optional Products 6/6. These checks do not replace the unrun lifecycle matrix listed above.

The guarded staging artifact for the approved local staging configuration passed: **216 files**, SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`. Existing `%VITE_APP_NAME%` substitution and large-chunk warnings were emitted. The local publishable frontend configuration was verified to target only `yeklucfthspvejlkffln`; no service-role key was used. No authenticated browser session or screenshots were available. Existing invoice (32 tests) and rental agreement (10 tests) PDF adapter suites passed in the canonical run; no product-specific generated PDF fixture was added.

The local application source candidate is `7e6c6b9a9b69a2807711a1a374aa6158a986783c`, descended from accepted baseline `885b6241a2d1459db06838a5e1226c56ad19f763` and accepted taxation source `ee6653a8175f295a4c236824215049b04b96eb83`. Read-only release checks confirmed remote `origin/staging` unchanged at `ee6653a8175f295a4c236824215049b96eb83`, linked staging project `yeklucfthspvejlkffln`, and exactly one local migration pending: `20261214100000_mp026_dr_d_optional_products.sql`. A separate documentation-only commit follows this source commit.

**Readiness remains PARTIAL.** Do not apply the migration, push, deploy, modify staging data, or access production under this local implementation authorization. Complete the remaining price-basis/multi-tax, lifecycle, correction, authorization and product-specific PDF cases, then obtain separate staging authorization and DR-D owner UAT.

## R1 final certification addendum — 2026-12-15

This addendum supersedes the R0 PARTIAL status and outstanding test list above. The R1 correction migration fixes two verified gaps: a null manager correction code could pass SQL three-valued `NOT IN` validation, and pre-commencement rental rescheduling could leave per-day products priced for the old duration. Null/unsupported codes now fail before reversal. Pre-service changes use exact whole-line reversal and a replacement charge based on original frozen unit price and tax snapshots. Active service and previously posted facts remain unchanged.

The final focused database coverage includes the approved combined fixture ($485.00 net; GST $46.80, GST1 $29.93, VAT $81.00; $642.73 gross), all three pricing bases, bounded and invalid quantities, currency mismatch, stale and archived configurations, per-rental/per-unit duration stability, protection lifecycle, ordinary service commitment, repeated extension rounding, actual DST boundaries, pre-service shortening, cancellation/no-show, legacy protection fail-closed handling, correction role/billing/tenant/audit/atomicity and invoice reissue compatibility. All seven owner-approved policies now pass local technical verification.

**Final local evidence:** canonical 270/270 files and 5,564/5,564 tests with inventory guard PASS; real PostgreSQL 7 files/31 tests PASS; focused Optional Products database tests 17/17 PASS; TypeScript PASS; ESLint 0 errors/14 pre-existing warnings; changed source/test formatting and Git whitespace PASS; guarded build PASS (216 files, SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`). Existing invoice and agreement PDF adapter tests passed. Product-specific PDF content was not separately added to those adapter fixtures. Prettier reports six formatting findings across the updated legacy roadmap files; all six were confirmed on the committed baseline, and unrelated formatting was preserved. Authenticated browser validation and screenshots were unavailable and are not claimed.

**Design governance:** root `DESIGN.md` remains authoritative and root `AGENTS.md` requires agents to read it, inspect reusable components and verify compliance. DR-D uses existing UI primitives and Lucide semantic icons without new dependencies or redesign.

**Source:** `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` (local only). Read-only staging baseline remains `ee6653a8175f295a4c236824215049b04b96eb83` on project `yeklucfthspvejlkffln`; no push, hosted migration, deployment or financial mutation occurred. Pending migrations, in order: `20261214100000_mp026_dr_d_optional_products.sql`, `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`.

**Disposition:** locally implemented and technically certified with authenticated browser validation as a qualification. Staging migration/promotion authorization and owner UAT remain outstanding. MP-026 taxation closure is unchanged. Marketing remains ON HOLD; WP8 remains GATED; production remains unauthorized; DR-A and other roadmap packages were not activated.

## 2026-12-15 — Controlled staging promotion preflight

The promotion preflight verified clean `integration/master-roadmap` at documentation commit `b7e099194019343dd8c640e005aa80b4af97f437`, with certified source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` as its parent. The source is descended from the accepted staging baseline. Authenticated `git ls-remote` returned `ee6653a8175f295a4c236824215049b04b96eb83`, matching the authorized baseline. The source commit changes migration and test files only; the R1 delta contains no frontend source changes. The guarded artifact manifest remains 216 files, project `yeklucfthspvejlkffln`, SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`.

The linked project reference is `yeklucfthspvejlkffln`. `supabase db push --linked --dry-run` connected successfully and listed exactly `20261214100000_mp026_dr_d_optional_products.sql` then `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`. A separate migration-list command stalled at “Initialising login role”; no migration was applied and post-migration parity is therefore not claimed. Inspection found additive catalogue/RPC objects and compatibility-preserving trigger extensions; live post-migration verification remains outstanding.

Read-only backup inventory showed physical backup `COMPLETED` at `2026-12-15T07:29:24.300Z`, physical backups enabled and PITR disabled. The available API confirmed backup-list access, but did not establish the designated recovery operator's current permission to restore into a separately named project. Hostinger's current deployment identity, automatic-deployment setting, rollback target and owner control permissions require dashboard confirmation. Public staging returned HTTP 200; served HTML contained `noindex`, `nofollow` and `noarchive`, and `robots.txt` disallowed Googlebot crawling.

**Release disposition: BLOCKED BEFORE HOSTED MUTATION.** No isolation setting was changed, migration applied, frontend pushed, deployment started, or financial record modified. Resume only after the owner confirms the Supabase restore operator/target and Hostinger deployment controls, current revision and rollback target, absence of a competing release, and the approved isolation operator/control for the migration window. The exact owner checklist is in the promotion handoff. Source remains local; production is unauthorized; Marketing remains ON HOLD; WP8 remains GATED.

## 2026-12-15 — Owner blocker clearance and isolation preflight continuation

The owner-confirmed Supabase recovery and Hostinger operational evidence is accepted. Read-only checks reconfirmed clean branch `integration/master-roadmap` at `ba13b868fadfaa6e7795375e7b3c525994b0ad0b`, certified source ancestry, the exact two local migrations and authenticated remote staging baseline `ee6653a8175f295a4c236824215049b04b96eb83`. Live `supabase migration list --linked` now reconciles **198 applied versions**, latest `20261213110000`, with exactly the two authorized local pending versions (`20261214100000`, `20261215100000`), zero remote-only versions and zero divergences. No migration-history repair was performed.

The linked project is `yeklucfthspvejlkffln`. Read-only database inventory observed zero in-flight transactions and active queries, no installed `pg_cron`/`pg_net`, and no `cron.job` catalog. The three previously used temporary Storage freeze policies are absent. The current active Edge Function inventory contains `billing`, `billing-webhook`, `customer-messages`, `pricing`, `public-booking` and `team-invitations`; deployed source was retrieved to a temporary local directory. Static inspection found database-writing and external payment/messaging/invitation paths among active functions. No function, webhook, payment, message or booking endpoint was invoked. Data API/Auth setting state was not readable through available tools; no isolation control has been activated. The owner-confirmed backup point remains `COMPLETED` at `2026-12-15T07:29:24.300Z`, with PITR off; recheck it immediately before any later hosted mutation.

**Current disposition: BLOCKED BEFORE ISOLATION / HOSTED MUTATION.** The owner-dependent recovery, Hostinger and competing-release gates are cleared, and migration-history reconciliation is now PASS. Effective isolation is still unproven: Data API restriction alone is insufficient while Edge Functions and Storage remain active. Await the concise owner control action checklist, including exact original Data API/Auth settings, temporary Storage mutation barrier, and a verifiable way to block or establish harmlessness of the active Edge Function and external webhook/messaging writers while preserving direct migration access. No isolation, migration, push, deployment, or financial mutation occurred. Source remains local; production unauthorized; Marketing ON HOLD; WP8 GATED.

## 2026-12-15 — Owner isolation clearance and controlled staging release execution

This execution supersedes the preceding preflight-only blocked disposition. Owner clearance authorized the exact R1 migration-first release. Certified source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` was promoted non-force from remote baseline `ee6653a8175f295a4c236824215049b04b96eb83`; authenticated `git ls-remote` now returns the certified source.

**Isolation and recovery:** approved project `yeklucfthspvejlkffln`. The owner reported Data API ON→OFF, signups OFF and anonymous sign-ins OFF; a read-only REST request using the staging publishable key returned HTTP 503 `PGRST002`, distinguishing disabled Data API from ordinary key denial. The latest listed completed physical backup is `2026-12-15T07:29:24.300Z`; PITR is off and Storage objects are excluded. No restore was performed. Owner confirmed Stripe test mode, no pending/retrying deliveries or payment activity, and no staging external schedule or service-role Storage writer. Previously inspected deployed Edge Functions use the Data API for database work and have no direct PostgreSQL or Storage mutation path; relevant external effects follow database reads/claims. The GitHub account-closure workflow targets a non-staging environment; staging has no `pg_cron`, `pg_net` or `cron.job`.

**Bounded drain:** database activity was observed from `2026-12-16 01:52:59 UTC` through `02:01:59 UTC`, exceeding the conservative 400-second Edge Function maximum. Seven interval observations plus the final observation showed zero in-flight transactions and zero active queries; six other client sessions were idle in the first snapshots. The Supabase CLI did not expose invocation logs, so this is a bounded drain based on Data API denial, database activity, deployed-source ordering and owner confirmations, not a claim that invocation logs were independently inspected. No function, payment, message, invitation, booking or webhook operation was invoked.

**Temporary Storage barrier:** after confirming the three names were absent, the approved restrictive authenticated INSERT/UPDATE/DELETE policies were created and verified. After database and hosted asset checks, only those three policies were dropped. Read-only verification found zero remaining temporary policies, RLS still enabled and unrelated policy counts unchanged at DELETE 8 / INSERT 8 / SELECT 8 / UPDATE 6. No buckets or objects were modified.

**Database release:** the final dry-run listed only `20261214100000_mp026_dr_d_optional_products.sql` and `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`; both applied in order. Live migration state is 200 applied through `20261215100000`, zero pending and no divergence. Structural verification confirms the three Optional Products tables with RLS, authenticated read-only table grants, no anonymous table access, tenant-scoped foreign keys, account-purge inclusion, authenticated-only RPC grants, and enabled snapshot, reversal guard, extension and pre-commencement repricing triggers. The correction RPC retains manager and billing checks, enumerated codes, required reason, audit provenance and exact whole-line reversal. Migration contents do not update historical rental, invoice, credit, payment or deposit rows. No financial records or synthetic transactions were changed during promotion verification. These are structural checks; hosted financial lifecycle scenarios remain owner UAT.

**Hosted verification:** after automatic deployment propagation, cache-busted HTML returned HTTP 200 and referenced JavaScript/CSS served with correct content types. The active entry and Optional Products, Settings, rental creation/detail, invoice and agreement chunks were retrieved; DR-D product/lifecycle markers are present. The hosted environment asset contains the approved staging reference, not the known production reference; no secret-key pattern was found. Optional Products and invoice/agreement adapter chunks match corresponding local files byte-for-byte. Other route chunks and the entry differ from local artifact hashes, so whole-artifact equivalence is not claimed. An initial post-push response briefly referenced unavailable old chunks; a bounded recheck after deployment propagation returned the fresh entry and valid assets. HTML contains `noindex, nofollow, noarchive`; `robots.txt` blocks Googlebot. Hostinger dashboard source SHA was not independently available to this runner; remote Git identity and served feature assets were verified separately.

**Current state:** migrations and certified frontend are deployed; temporary Storage policies are removed; Data API remains OFF by owner setting. Signup and anonymous sign-in remain OFF. The single remaining owner operation is to restore **Enable Data API = ON** for `yeklucfthspvejlkffln`; after confirmation, normal staging API access and unexpected webhook retry state must be checked. No production access occurred. Product-specific authenticated browser and generated invoice/agreement PDF acceptance remain pending.

**Disposition: MP026-DR-D PHASE 1 R1 — STAGING DEPLOYED — DATA API RESTORATION PENDING.** Formal DR-D closure awaits restored API verification and five-group owner UAT, including the approved $485.00 subtotal / $642.73 gross fixture and actual product-specific invoice and rental agreement PDFs. Marketing remains ON HOLD; WP8 remains GATED; production remains unauthorized.

## 2026-12-15 — Final post-restoration operational verification

The owner confirmed Enable Data API ON for staging. Using the approved staging publishable key, a read-only request to `GET /rest/v1/optional_products?select=id&limit=1` reached PostgreSQL and returned HTTP 401 / `42501` because the anonymous role intentionally has no table privilege. The former disabled-Data-API `PGRST002` response is gone. This verifies API availability and anonymous denial; it is not authenticated application verification. The Auth settings endpoint reports `disable_signup=true`; the anonymous-sign-in flag is not exposed in that response, and the owner-confirmed setting remains OFF.

Authenticated application access was not verified: the browser session inventory is empty, and the available local Supabase values are only the public URL/publishable key, with no authorized user session credential. No login was attempted and no credentials were searched or exposed.

Storage checks: `/storage/v1/version` and read-only `/storage/v1/bucket` requests both returned HTTP 200. The three temporary freeze policies remain absent; `storage.objects` RLS remains enabled and policy counts remain DELETE 8 / INSERT 8 / SELECT 8 / UPDATE 6. No object or bucket was created or modified. Object-level authenticated access was not tested without an authorized user session.

Webhook evidence: a privacy-safe read-only aggregate of `public.billing_webhook_events` found 8 ledger rows, 0 unprocessed, 0 failed, and 0 failed/unprocessed in the last hour; latest recorded event is 2026-12-08. This staging ledger does not show Stripe deliveries that failed before reaching the database. Stripe dashboard delivery queues and Supabase function invocation logs are not available in this session; the owner previously confirmed no pending/retrying deliveries before restoration. No event was sent or replayed.

Live `supabase migration list --linked` reconciles 200 local/remote versions, 200 applied, zero pending and zero divergent; latest is `20261215100000`. Authenticated `git ls-remote` confirms `origin/staging` remains exactly `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`. Linked project reference remains `yeklucfthspvejlkffln`. No migration, build, deployment or financial mutation was repeated.

**Final disposition: MP026-DR-D PHASE 1 R1 — DEPLOYED TO STAGING — OWNER UAT PENDING.** The previous “Data API restoration pending” status is superseded. Formal DR-D closure still requires authenticated owner UAT and product-specific generated invoice/agreement PDF acceptance. Production remains unauthorized; Marketing ON HOLD; WP8 GATED; DR-A deferred.

### Owner UAT handoff

1. **Catalogue/design:** verify empty state; create/edit/archive/restore; product category icons; taxes and pricing basis; responsive and keyboard-accessible controls.
2. **Rental pricing:** verify unselected defaults, per-day/per-rental/per-unit pricing, valid positive whole quantities, tax selection and custom-charge fallback. Combined fixture: base `$300.00` (GST/GST1/VAT); Vehicle Protection `$75.00` (VAT); Additional Driver `$30.00` (GST/VAT); Child Seat `$30.00` (GST); Airport service `$50.00` (untaxed). Expected subtotal `$485.00`; GST `$46.80`; GST1 `$29.93`; VAT `$81.00`; total tax `$157.73`; gross `$642.73`.
3. **Lifecycle:** verify protection accept/decline and active lock; eligible pre-service removal/repricing; prospective standard selection; frozen-price extensions; committed-charge and early-return rules; cancellation/no-show settlement; contextual timelines.
4. **Documents:** generate actual rental agreement and invoice PDFs for the fixture; verify product descriptions/quantities, tax rows, subtotal/total and frozen tax facts. Verify supported original-line credit and replacement behavior in disposable or newly authorized synthetic cases.
5. **Safeguards:** verify catalogue administrator/staff boundaries, manager correction restrictions, archived product/tax handling, accessible locked states and final owner visual acceptance.

Do not repeat previously accepted MP-026 scenarios unless DR-D exposes a regression. Do not formally close DR-D until owner UAT is recorded.

## 2026-12-17 — R4.1 consolidated owner UAT remediation

**Historical interim disposition (superseded 2026-12-17): DR-D R4.1 was BLOCKED pending the early-handover pricing contract.** The blocker is resolved in the final local candidate documented at the beginning of this report. The prior deployed R4 staging source remains `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`; the R4.1 source has not been promoted. No staging or production mutation occurred.

### Consolidated owner UAT remediation register

| ID | Finding / disposition | Root cause, change and evidence |
|---|---|---|
| R4.1-01 | **REMEDIATED AND LOCALLY CERTIFIED** | See the final R4.1 certification section at the beginning of this report. The quote binds explicit keep/reprice choice and accepted rate, returns the authoritative settlement comparison and commits the accepted rate exactly. Native PostgreSQL and component interaction regressions pass. |
| R4.1-02 | **ALREADY RESOLVED in R2/R4** | The existing move/reprice flow preserves negotiated pricing unless staff explicitly select repricing and issues the agreement after the successful operation. `RescheduleDialog` sequencing regression passed in the canonical suite. No new change. |
| R4.1-03 | **REMEDIATED** | `FinancialOverview` now wraps labels and descriptions, uses tabular amounts and balanced responsive columns; original tax is explicitly labelled. Focused financial overview tests pass. |
| R4.1-04 | **REMEDIATED** | Customer Contracts rows now read the server-side `customer_rental_obligation` projection and label original charges separately when they differ. Rental summary retains original charges, credits and adjusted obligation. Component coverage passes. |
| R4.1-05 | **SAFE PRESENTATION; NET TAX NOT INFERRED** | Original charge tax remains explicitly labelled. Credit-note tax adjustments are disclosed through documents; no consolidated net tax is synthesized without a safe authoritative contract. This is intentional protection against unsupported attribution/double counting. |
| R4.1-06 | **REMEDIATED** | Customer Money recognizes the existing account-transfer provenance and labels internal credit applied/transferred separately from external payment/refund methods. No accounting entries changed; component tests pass. Historical rows without reliable provenance remain unchanged. |
| R4.1-07 | **ALREADY RESOLVED** | Keep-on-account uses the existing primary confirmation style; no workflow change. Existing validation/authorization tests remain in the canonical suite. |
| R4.1-08 | **REMEDIATED** | Selected-charge credit amount labels are concise while their accessible name retains the product context. Scope, original-line/tax allocation and authoritative preview are unchanged; credit-dialog tests pass. |
| R4.1-09 | **ALREADY RESOLVED / OWNER UAT PASSED** | The R4 replacement preview preserves standalone concession exactly once and distinguishes replacement closure credit from a customer concession. The owner’s `$642.73` → `$662.73` replacement case and `$6.70` due amount remain accepted evidence; no replacement accounting was changed here. |
| R4.1-10 | **PARTLY VERIFIED** | Product picker now labels `Per day`, `Per rental` and `Per unit` with the configured amount. Existing contextual timeline already uses `describeOptionalProductPricing` for each basis; its regression tests pass. Fresh database-backed document display remains owner UAT. |
| R4.1-11 | **ALREADY RESOLVED in R4** | Existing charge panel hides ordinary reversal for committed products/protection and retains the distinct authorized correction pathway. Canonical lifecycle tests pass; no relaxation. |
| R4.1-12 | **PARTLY RESOLVED** | Historical invoice attribution now fails during preview with a domain-specific explanation rather than allowing a disabled generic action. Existing R4 protection/committed-product server refusals remain. Full authenticated error presentation remains staging UAT. |
| R4.1-13 | **REMEDIATED** | Rental detail now states “Vehicle returned · rental completion pending” from `returned_at`; no new status or availability rule. |
| R4.1-14 | **REMEDIATED** | Customer activity now calls a tenant/role-checked server RPC using actual `rentals.returned_at`; it no longer substitutes scheduled end dates and reports “Not recorded” when no actual return exists. Database and component cases pass. |
| R4.1-15 | **NOT VISUALLY VERIFIED** | The six previously generated synthetic snapshot PDFs are preserved and hashed below. They are not fresh database-backed output and were not raster-inspected. Actual staging PDF review remains owner UAT; no pagination redesign was made. |
| R4.1-16 | **DEFERRED** | Advisory handover readiness indicator remains roadmap-only. No new payment, invoice, agreement, signature or deposit gate was introduced. |
| R4.1-17 | **REMEDIATED LOCALLY** | The shared preview/add RPCs and immutable-fact trigger incorrectly treated a past scheduled `starts_at` as commencement for every non-active rental. A Reserved historical rental therefore failed every product preview. Migration `20261221100000` makes lifecycle commencement depend on active status, allows Reserved selection, and starts newly selected service prospectively when scheduled start is already past. Issued invoices without line-level tax attribution are refused in both preview and posting with one actionable reason; supported issued invoices remain eligible. The picker consolidates the rental-wide refusal into one warning and disables product actions. Disposable PostgreSQL tests cover no invoice, supported issued invoice, unsupported legacy invoice, per-day/per-rental/per-unit and protection; UI tests exercise enabled and blocked product-selection interactions. No historical facts are rewritten. |

### Final local verification

- Canonical regression: **276/276 files, 5,616/5,616 tests PASS**; inventory guard PASS. The final run completed after updating the guard baseline for two new test files and the accounted test additions. An earlier run had one expected stale security-function allowlist failure; the allowlist now records the tenant/staff-checked `customer_last_returned_at` RPC, and the final complete run passed.
- Native PostgreSQL concurrency: **7/7 files, 49/49 tests PASS**, including Optional Products (2 tests) and invoice lifecycle (22 tests).
- Focused UI suites: **5 files / 48 tests PASS**; focused database suites: **3 files / 100 tests PASS** before the final canonical rerun. Final canonical run includes the current targeted changes.
- TypeScript PASS. ESLint **0 errors / 14 existing warnings**. Changed-file Prettier PASS. Repository-wide `format:check` still reports five unrelated pre-existing files (`InvoiceCardList.tsx`, `OutstandingTab.tsx`, `allocation-void-guard.test.ts`, `financing.test.ts`, `mp025-customer-deposit-reporting.test.ts`); none was modified. `git diff --check` PASS.
- Guarded staging build PASS using the existing `.env.local` procedure with Node `--env-file`; approved project only, no privileged credential. **216 files**, artifact SHA-256 `48842e0fe8f3b4dff2ead8d5028b31b4601ba1b40da34b7cbc3831b82459cf85`. Existing `VITE_APP_NAME` and large-chunk warnings remain. No deployment occurred.
- Historical interim inventory (superseded): 207 SQL files and two R4.1 migrations. Final local inventory is 208 SQL files with three R4.1 migrations pending relative to the previously verified R4 staging baseline of 205 through `20261220100000`; no fresh live staging parity check was authorized, and none was applied to staging.
- Local authenticated integrated browser acceptance and fresh database-backed PDF rendering were not performed. Prior owner-approved environment deferral remains applicable; actual authenticated visual and PDF acceptance is still required in controlled staging UAT before closure.

Pending migration checksums (SHA-256):

| Migration | SHA-256 |
|---|---|
| `20261221100000_mp026_dr_d_r4_1_reserved_product_eligibility.sql` | `3A77B7B19DF2FA87B74CC692BFED755E1C5744D7B40D7883E97CBDDAA650DD11` |
| `20261222100000_mp026_dr_d_r4_1_customer_actual_returned.sql` | `A2C5999BFBB880132D90854BD20D9A53DB49576B306F4FB265ED9C904E4477BF` |

The six existing synthetic snapshot PDFs in `e2e-artifacts/r4-documents/` remain supporting adapter fixtures only: (1) `01-original-invoice.pdf`, 4,115 bytes, SHA-256 `8B8C51EEC427A1BE4397FA63ADE8BAC780CB68D4873FF507C10816BBD68750F0`; (2) `02-standalone-credit.pdf`, 3,793 bytes, `695C4EE01F683E7DC61EF3FDBA838BACB87688069DBC382E58B51CB586A0675F`; (3) `03-replacement-with-credit.pdf`, 4,243 bytes, `E81EB07EE1C7889141104D4D7D36E77F5EE05491F49F55C8979E58DFC47539D1`; (4) `04-replacement-after-added-charge.pdf`, 4,468 bytes, `86A46E50D12A95B818FDEAE8866D142AF7CD8283F9B15A55F12B9510047B05C6`; (5) `05-early-handover-agreement.pdf`, 6,204 bytes, `980132B76905A4643324FB1EC3FE8CD56DBEDF7C9D29D35EAEF56DB1D3107ACA`; (6) `06-extension-agreement.pdf`, 6,391 bytes, `4B5F3A4BFC404F9557527FAFA7933AD6B83E871B2C7DA100433398CBF7A4703F`. These were not regenerated or visually accepted in this continuation.

### Remaining owner UAT

The R4.1-01 implementation gate is closed locally. Before formal DR-D closure, separately authorized controlled staging promotion and targeted owner UAT remain required. Owner UAT should verify the historical Reserved-rental Optional Products cases (no invoice, supported invoice, and unsupported tax attribution), both early-handover pricing choices and preview/commit reconciliation, subsequent extension, standalone credit/replacement, actual database-backed rendered documents and responsive workflows. No staging migration, financial mutation, push, deployment or production access is authorized by this local work.
