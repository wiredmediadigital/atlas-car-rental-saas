# Pevvy master completion — defect register

Defects found by this program. Earlier registers stay authoritative for their own work
packages; this one does not restate them. See `Roadmap/Reports/PEVVY_STG15_DEFECT_REGISTER.md`
for WP1–WP5A.

Each entry carries what directive §24 requires: identifier, severity, affected package,
reproduction, root cause, correction, regression test, evidence, deployment and closure.

---

## MP-001 — `npm run verify` does not pass on the commit deployed to staging

| | |
|---|---|
| Severity | **HIGH** (process integrity — the canonical gate does not hold) |
| Affects | all work packages; the verification chain itself |
| Found | 2026-12-03, Phase 1 |
| Status | **FIXED AND INTEGRATED** in `404e123`, on `origin/staging` |

**Reproduction.** In `E:\pevvy-wp5a-flexible-pricing`, a clean checkout of `d370316` with
`git status --porcelain` empty, run `npm run format:check`. It fails:

```
[warn] supabase/tests/flexible-rental-pricing.test.ts
[warn] Code style issues found in the above file.
```

`npm run verify` begins with `format:check`, so **verify fails on the released commit**.

**Root cause.** The two scripts cover different file sets:

| script | glob |
|---|---|
| `format` (write) | `src/**/*.{ts,tsx,css}` and `*.{ts,js,json,md}` |
| `format:check` | `src/**/*.{ts,tsx,css}` and `supabase/**/*.ts` |

Nothing under `supabase/**` can be fixed by `npm run format`, yet all of it is checked by
`format:check`. Root-level files are the mirror image: formatted, never checked.

The WP5A deployment chain ran `npm run format` — the **write** script — reported success,
and never ran `format:check`. The unformatted file went to staging. Had the chain used
`npm run verify` as written in `CLAUDE.md`, it would have failed.

**Correction.** Give both scripts the same union of globs, then format the one offending
file. Not widened to `scripts/**` in this change: that is a separate, larger diff and
`scripts/**` has never been formatted. Recorded as MP-002 instead.

**Verified.** `npm run format:check` passes on the integration worktree, and the full
chain — format, lint, typecheck, 220 files / 4,755 tests with the gate, guarded build —
is green at `4f621b9`. The build artifact is 201 files at
`f5e215068c45facac85f564c80d1bcd0f12c5a43fb06a30a39d24bca218bc8c8`, identical to the
deployed WP5A artifact, confirming the fix changed nothing that ships.

**Regression test.** The chain itself: `format:check` now runs in every verification and
`CLAUDE.md` already names `npm run verify` as the gate. No separate test is warranted for a
script-glob mismatch that the gate now catches on its own.

---

## MP-002 — `scripts/**` is outside Prettier entirely

| | |
|---|---|
| Severity | **LOW** |
| Affects | repository hygiene |
| Found | 2026-12-03, while fixing MP-001 |
| Status | **open — deliberately deferred** |

Neither `format` nor `format:check` covers `scripts/`, which holds the verification gate,
the staging build guard and the setup checks. Bringing it in is correct but produces a wide
diff across files this program is not otherwise touching. Deferred to a dedicated change so
it does not ride along inside a financial work package.

---

## MP-003 — the worker-starvation fix was never committed

| | |
|---|---|
| Severity | **MEDIUM** |
| Affects | the verification chain |
| Found | 2026-12-03, Phase 1 |
| Status | **FIXED AND INTEGRATED** in `404e123`, on `origin/staging` |

**Reproduction.** `vite.config.ts` at `d370316` sets no pool or worker configuration. The
suite therefore runs at vitest's default of one worker per core bar one — eleven on this
machine — while **84 of the 219 test files** boot a PostgreSQL (WASM) instance and replay
all 162 migrations, each taking around thirty seconds.

**Root cause.** The WP5A cycle diagnosed test files vanishing from green runs to vitest's
hardcoded sixty-second worker start timeout and fixed it with `--maxWorkers=1` **on the
command line, in a scratchpad shell script**. Nothing reached the repository.

It happened in two of four runs, taking different files each time, with every reported test
passing. The current session's run at default parallelism did **not** reproduce it — which
is the point: it is intermittent, and an intermittent silent-coverage-loss in a financial
application's verification chain is not acceptable at any frequency.

**Correction.** Two independent things, because one is not enough:

1. `scripts/check-test-files-ran.mjs` already fails when a file is missing, so the failure
   is loud rather than silent. That is in place.
2. A worker cap in `vite.config.ts` so it is also rare: half the cores, floor two,
   overridable with `VITEST_MAX_THREADS`.

**Verified, then corrected on evidence.** The cap first ran at half the cores: 220 files /
4,755 tests green in 405s against 411s uncapped, so it cost about six seconds. It then
**failed on its third outing**, losing **25 files** with every test that ran still passing
— `[vitest-pool]: Failed to start forks worker ... Timeout waiting for worker to respond`.

That run is the most useful evidence this program has produced about MP-003:

- It **reproduced the original failure live**, rather than relying on the WP5A account.
- The message names the **forks** pool, confirming empirically that the first attempted fix
  (`poolOptions.threads`) would indeed have done nothing.
- It identified the binding constraint as **memory at worker start, not CPU**. The failing
  run had a Docker daemon holding memory from the concurrency harness; the two passing runs
  did not. A CPU-shaped cap on a memory-shaped constraint is marginal by construction.
- **The gate did its job.** Without it this was a green "4,570 passed".

Cap lowered to a quarter of the cores. It remains a mitigation; the gate is the guarantee.

**Note on the correction.** The first attempt set `poolOptions.threads.maxThreads`, which
vitest would have **silently ignored** — its default pool is forks, not threads. Corrected
to the pool-agnostic top-level `test.maxWorkers`, which is what the `--maxWorkers` CLI flag
maps to. A cap that does nothing is worse than no cap, because it reads as solved.

---

## MP-004 — a retried credit application reports an error for work that succeeded

| | |
|---|---|
| Severity | **HIGH** (financial — invites a double action by a confused operator) |
| Affects | WP7 Payment Reconciliation |
| Found | 2026-12-03, WP7 surface inventory |
| Status | **RESOLVED 2026-12-03 — `20261203100100_payment_reconciliation.sql`** |

Both functions were dropped and recreated with an idempotency key, checked **before** the
balance caps — for the reason `rental_record_payment` already gives in its own migration: a
retry must not be refused by a ceiling its own first attempt lowered. Dropped and recreated
rather than overloaded, because a defaulted fourth argument beside the three-argument
original is ambiguous to PostgREST, and an ambiguous money function is worse than a renamed
one. Covered by `supabase/tests/payment-reconciliation.test.ts`.

The original finding follows.

`public.customer_apply_credit` and `public.rental_move_to_account` accept no idempotency
key, by the admission of their own migration
(`20261115100900_a_payment_is_recorded_once.sql`). They "fail closed" on their balance caps
instead: a retry of a request that in fact succeeded hits the cap and raises an error.

An operator who retries after a timeout is shown a failure for work that completed. The
obvious next action — try again, or apply it manually — risks applying the credit twice.

Every neighbouring function (`rental_record_payment`, `customer_record_credit`,
`rental_apply_deposit`) already carries a key. These two are the exception, and WP7 is the
right place to close the gap because it owns allocation.

---

## MP-005 — §23 concurrency certification has no harness that can satisfy it

| | |
|---|---|
| Severity | **MEDIUM** (blocks a required certification, not a shipped behaviour) |
| Affects | directive §23; WP6, WP7 |
| Found | 2026-12-03, WP7 surface inventory |
| Status | **RESOLVED** 2026-12-03 — harness built, proven, and in the repository |

§23 requires *"real PostgreSQL with independent sessions"* and explicitly forbids relying on
PGlite or mocked concurrency.

- PGlite is single-connection. The existing lock tests can only assert that `select … for
  update` **appears in the function body** — they cannot observe contention.
- The codebase's own answer, `scripts/live-smoke-test.mjs`, is forbidden by `CLAUDE.md`
  ("a developer tool for disposable projects only").

Neither path satisfies §23, so a third must be built: a local real PostgreSQL with the
migration chain replayed and two or more independent connections. The capability already
exists in one-off form — the WP5A recovery exercise restored dumps into a fresh PostgreSQL
17 — and needs to become a repository harness.

**Resolved.** `scripts/qa/pg-harness.mjs` starts a disposable PostgreSQL 17 in Docker,
replays the whole chain into it, and hands out independent sessions.
`scripts/qa/pg-target.mjs` keeps it on this machine — it refuses the production project,
hosted staging by name, any `.supabase.co` host, and any host that is not loopback. Both
are tested in the canonical chain (`supabase/tests/qa-pg-target.test.ts`, 13 tests),
including that the Docker harness and the PGlite suite list **the same migration chain in
the same order**, so a concurrency result can never be about a different schema from the
one every other test checks.

It applies `supabase/tests/support/supabase-doubles.sql` — the repository's existing
stand-in for the parts Supabase owns — rather than inventing a second bootstrap. The first
replay attempt failed on migration 1 of 162 (`schema "extensions" does not exist`), which
is how that requirement was found.

Coordination is deterministic: `waitUntilBlocked` watches `pg_stat_activity` until a
backend is genuinely waiting on a lock. **Nothing sleeps.** A sleep long enough to be
reliable is slow, and a short one passes for the wrong reason on a fast machine.

**Proven, not asserted.** `npm run test:concurrency` — 8 tests, 71s, against real
PostgreSQL 17.12:

| | |
|---|---|
| Two simultaneous `rental_record_payment` calls with one idempotency key | **one payment row**, both callers returned the same id |
| The money | counted once |
| A second session on the same rental | **observed waiting on `Lock`** in `pg_stat_activity`, then proceeded; total correct |
| A rolled-back payment | rental total restored, no orphan row |
| `anon` | refused |

The suite is deliberately **outside** `npm run test`: it needs Docker and spends ninety
seconds before its first assertion, and a chain that fails on a machine without Docker is
not reporting a test failure. It runs as `npm run test:concurrency`, and
`scripts/check-test-files-ran.mjs` globs only `src`, `supabase/tests` and
`supabase/functions/tests`, so it does not disturb the every-file-ran gate or the baseline.

WP6 invoice numbering and WP7 allocation can now be certified against real contention.

---

## MP-006 — incident cost is unreachable without going through maintenance

| | |
|---|---|
| Severity | **LOW** (a reporting limitation, not a defect in shipped behaviour) |
| Affects | WP8 Fleet Profitability and Reporting |
| Found | 2026-12-03, WP8 surface inventory |
| Status | **RESOLVED 2026-12-04 — `20261203100900_fleet_profitability.sql`** |

`public.expenses` has `vehicle_id`, `rental_id` and `maintenance_id` but **no
`incident_id`**, and there is no incident-cost table. The only path from an incident to
money is `maintenance_records.incident_id` → `expenses.maintenance_id`, so an incident cost
not raised through a maintenance record cannot be attributed at all.

Directive §12 asks for "incident-related expenses where linked". WP8 must either state
plainly that the link is the maintenance path only, or add `expenses.incident_id`
deliberately in its own migration. It must not quietly report incomplete figures as complete.

### How it was resolved

The column was added, not the caveat. An agency that cannot see what an incident cost it
cannot decide whether its excess is set correctly, and a report that silently omits an
insurance excess, a fine or a third party settled with directly reads as though those
costs do not exist.

`expenses.incident_id` is tenant-scoped the same way `maintenance_id` is — the foreign key
is on the pair `(incident_id, organization_id)`, so cross-tenant association is impossible
rather than merely refused somewhere. A trigger mirroring
`app.guard_maintenance_expense_link` requires the cost to land on the incident's own
vehicle and refuses an overhead allocation outright: an incident happened to a vehicle.

**The risk the fix creates, and what answers it.** A cost can now reach one incident by two
routes at once — linked directly, and raised as maintenance work from the same incident.
`public.incident_cost` therefore counts EXPENSES, not paths: an `or` over the same row
gives one row where a union of two queries would give two. A test links a cost both ways
and asserts the figure is 25,000 and not 50,000.

**And one thing the register did not ask for.** `incident_cost` returns **one row per
currency**. The obvious signature — `incident_cost_minor(uuid) returns bigint` — was
written first and is wrong: an excess paid abroad in euros and a third party settled at
home in dollars are both costs of the same accident, and their sum is not a number
anybody can use. Adding them would need a rate, on a date, from a source this product does
not have. The existing `maintenance_actual_cost_minor` does sum across currencies; that is
a separate defect this program has not opened, because changing a certified figure is not
a side effect WP8 gets to have.

---

## Correction to an earlier record, not a new defect

`Handoff/KNOWN_ISSUES_AND_ACCEPTANCE.md` **N1** states the test-file execution
reconciliation lives only in a session scratchpad and must be re-established. **It does
not.** The gate was committed in `f74d0ff` and is present at `d370316`. Trusting N1 would
have led this program to rebuild something that already existed. Corrected in
`PEVVY_MASTER_EXECUTION_STATE.md` and in the journal.

---

## MP-007 — the Auth Admin API was unreachable, so §3's QA identities could not be created the preferred way

| | |
|---|---|
| Severity | **BLOCKER** for directive §3 |
| Affects | authenticated browser automation; WP5A acceptance scenarios; every §26 browser gate |
| Found | 2026-12-03 |
| Status | **RESOLVED 2026-12-03 — the owner supplied the key; §3 proceeded as written** |

The resume directive asks for the **Supabase Auth Admin create-user** operation, with email
confirmation enabled and no invitation email, in preference to inserting rows into the
Supabase-managed authentication tables. That operation authenticates with a `service_role`
key.

**What is available.** `.env.staging.local` carries `SUPABASE_PROJECT_REF`,
`SUPABASE_DB_PASSWORD`, `SUPABASE_STAGING_DB_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. The
publishable key is a browser key by design and cannot reach the Admin API. The Supabase CLI
has no stored access token, so `supabase projects api-keys` cannot mint one either.

**What was not done.** Two broader searches for a key were refused by this environment's own
guard as credential-hunting. That was the right refusal and it was not worked around.

**Options, for the owner.**

| | What it means |
|---|---|
| **1. Supply `SUPABASE_SERVICE_ROLE_KEY`** in `.env.staging.local` | §3 proceeds exactly as written. Preferred |
| **2. Authorize the `/sign-up` fallback** | Uses Pevvy's own workflow with the publishable key, then confirms the user over the existing database connection. Stays inside "existing application workflows", which §3 permits, but sends a confirmation message to a non-routable test address on a live SMTP configuration |
| 3. Authorize direct `auth.users` insertion | Works, and is what the PGlite suite does — but §3 explicitly deprecates it for staging, so it is not being used without a decision |

**Blast radius.** This blocks the owner, manager, staff and cross-tenant QA identities, and
therefore the thirteen WP5A acceptance scenarios, the authenticated half of §20, and every
§26 work-package browser gate.

**Not blocked by it:** WP6 and everything after. Database work, RPCs, migrations and tests
are all reachable, and `supabase db push` authenticates with the database password.


### MP-007 resolution, 2026-12-03

The owner placed `SUPABASE_SERVICE_ROLE_KEY` in
`E:/pevvy-master-integration/.env.staging.local`, which `.gitignore` already covers at
`.env.*`.

**The credential was checked before it was used, and never printed.** It is a legacy-format
JWT whose `ref` claim is `yeklucfthspvejlkffln` and whose `role` claim is `service_role`; an
admin probe against the staging project answered `200`. No call was made to production, and
nothing in this program prints a key, a password, a TOTP secret or a token.

That check is now permanent rather than a one-off: `scripts/qa/staging-env.mjs` refuses a key
minted for production, a key that is not privileged, a database URL that names production,
and any project ref but staging — and `supabase/tests/qa-staging-env.test.ts` pins all of it,
including that no refusal ever puts the credential into its own error message.

**What followed.** Four identities — owner, manager, staff and a cross-tenant outsider — were
created with the supported Auth Admin create-user operation, confirmed in the same call so no
message was ever queued, and each enrolled and verified a real TOTP factor. Two new agencies
were created through `public.create_organization`. QA Tenant A, QA Tenant B and the owner's
own three identities were not touched.

---

## MP-008 — this host's clock ran 18 seconds ahead, and silently broke every TOTP code

| | |
|---|---|
| Severity | HIGH (would have been diagnosed as a broken second factor) |
| Affects | all authenticated QA automation |
| Found | 2026-12-03 |
| Status | **FIXED AND INTEGRATED** |

The first enrolment answered its challenge and was refused with
`mfa_verification_failed: Invalid TOTP code entered`. The generator was not at fault: it
passes the RFC 6238 Appendix B vectors in `supabase/tests/qa-totp.test.ts`.

The machine was **18 seconds ahead of Supabase**. A TOTP window is thirty seconds, so
somewhere over half of all generated codes landed in the wrong one — intermittently, and
reported as an invalid code rather than as a clock problem. Left alone this would have read
as a flaky or broken second factor and sent somebody looking in the wrong place.

**The fix is to stop trusting the local clock.** `createStagingAuth` now measures the offset
against the server's own `Date` header and computes every code at server time, and it waits
out a window with less than five seconds left rather than sending a code that expires in
transit. Four tests in `supabase/tests/qa-auth-admin.test.ts` pin the measurement, the
computation at server time, the deferral, and that an explicitly supplied instant still wins.

---

## MP-009 — Stripe hosted checkout blocks the automated browser, so a QA agency cannot subscribe itself

| | |
|---|---|
| Severity | **BLOCKER** for authenticated write scenarios |
| Affects | WP5A acceptance scenarios; team membership; every scenario that writes |
| Found | 2026-12-03 |
| Status | **open — owner action or decision required** |

Pevvy keeps an agency's records read-only until it has a live subscription
(`app.require_write` → `app.may_write` → `app.billing_access_state_of`). That is correct
behaviour and is **not** something to switch off for testing. A newly created QA agency is
therefore read-only, which blocks even `create_team_invitation`, so the manager and staff
identities cannot be placed into the agency.

**The honest path was attempted and it works up to the last step.** Staging has Stripe
configured in **test** mode with real test price identifiers, and the same path already
succeeded for QA Tenant A on 2026-11-24. Pevvy's own billing function opened a genuine
`cs_test_…` Checkout session for the QA agency; the page renders as a Stripe **Sandbox** with
a fourteen-day trial.

**Where it stops.** The checkout page loads an hCaptcha frame, and against the automated
browser it displayed an active challenge — *"Please try again ⚠️ Verify"*. Completing or
bypassing bot detection is prohibited, so the attempt was abandoned rather than worked
around. Nothing was submitted and no card number was typed.

**Options, for the owner.**

| | What it means |
|---|---|
| **1. Complete the test checkout by hand** | Sign in as the QA owner on staging, choose a plan, pay with Stripe's published test card `4242 4242 4242 4242`. Roughly a minute, in a Stripe sandbox, no real money. Gives genuine end-to-end evidence including the webhook. Preferred |
| **2. Authorize recording the subscription directly** | Call `app.billing_apply_subscription` — the same function Pevvy's Stripe webhook calls — with test-mode identifiers. Fast and repeatable, but it grants an entitlement that in reality only Stripe grants, so it is a qualified deviation rather than the real path |

**What is NOT affected.** The billing control itself is still being tested for real: the
cross-tenant outsider agency stays unsubscribed on purpose, and
`scripts/qa/verify-authenticated-access.mjs` proves both halves of the refusal against a
genuinely authenticated owner. WP6 and everything after it is database work and is not
blocked.

**Guard shipped regardless.** `scripts/qa/checkout-target.mjs` refuses any URL that is not
Stripe's own hosted checkout, and refuses a `cs_live_` session outright — before a browser is
opened, because by then a card is one click away. Ten tests pin it.

---

### MP-004 resolution, 2026-12-03

**FIXED AND INTEGRATED.** `public.customer_apply_credit` and
`public.rental_move_to_account` now take `p_idempotency_key`, and both check it **before**
their balance caps — the reason `rental_record_payment` already gives in its own comment: a
retry must not be refused by a ceiling its own first attempt lowered.

The key is required by the interface rather than optional, and it is minted at the call site
rather than inside the mutation. A key generated inside would be new on every attempt, which
is the same as having none; react-query retries with the variables it was given, so a key in
the variables survives exactly as long as it should.

Five tests, and they are about the retry rather than the happy path: the same payment comes
back, the credit is applied once however many times it is sent, and a genuinely new request
that exceeds the balance is still refused — the key must not have turned the cap off for
everybody else.

---

## MP-010 — a second invoice on one rental re-billed the whole rental

| | |
|---|---|
| Severity | **HIGH** (financial — a customer could be billed twice for one hire) |
| Affects | WP6 Rental Invoicing |
| Found | 2026-12-03, by WP7's own test |
| Status | **FIXED AND INTEGRATED** in `20261203100100` |

`rental_invoice_issue` freezes the rental's **whole position** each time it is called. A
second invoice therefore RESTATED the first rather than supplementing it, and nothing
superseded the first. A rental charged 8,000 could carry two live, perfectly valid invoices
totalling 12,000.

Nobody would have noticed from the invoices themselves: each one is correct about the rental.
It is only correct **once**.

**The fix is the accounting answer, made the only one available.** A rental has at most one
live invoice. Re-invoicing requires the previous document to be voided or credited in full,
and correcting one is a credit note — which is what it should have been from the start.

The check sits **after** the idempotency key, deliberately: a retry must not be refused by
the invoice its own first attempt created. Five tests cover the rule and one more covers that
ordering, and `concurrency/payment-allocation.concurrency.test.ts` proves it holds when two
sessions issue for the same rental at the same instant — only one invoice exists afterwards.

**Why it was not caught in WP6.** Every WP6 test issued once per rental, which is what
happens in practice, so the second issue was never exercised. WP7 needed two invoices to
test allocation across them, tried to make them on one rental, and the arithmetic came out
wrong. The test that found it was not looking for it.

---

## MP-011 — a reservation the desk could not save, and no field on screen to correct

| | |
|---|---|
| Severity | **CRITICAL** (the booking wizard could not complete a reservation) |
| Affects | WP5A flexible pricing — rental creation |
| Reported | 2026-12-03, by the owner, during manual staging acceptance |
| Found | 2026-12-03, reproduced from the source and against a replayed schema |
| Status | **FIXED** in `20261203100200` and `src/features/rentals/vehicle-pricing.ts` |

**What the owner saw.** "Could not book this. The agreed pricing on this contract does not add
up. Each pricing model uses only its own fields — a daily rate or a starting charge, not
both." With it: a blank pricing description, a distance rate offered for typing although the
vehicle already carried one, and a quote that did not state the whole initial obligation.

**Reproduction.** Choose a vehicle hired by the day. Go to Pricing. Go back, choose a vehicle
hired on a starting charge. Confirm. Refused by `rentals_pricing_model_shape`.

**Root cause.** The wizard held the five pricing figures as five pieces of state behind two
different latches, and the latches disagreed:

```
if (vehicle && !hasTouchedRate && dailyRate === '')          -> the day rate
if (vehicle && !hasTouchedPricing && vehicle.pricing_model !== pricingModel)  -> the rest
```

Changing the vehicle reloaded the model and the figures belonging to it, and left the
previous vehicle's day rate in state. A starting-charge hire does not render a day-rate box,
so the stale figure was invisible — and the shape constraint requires a starting-charge
rental to carry a day rate of zero. The constraint was right. The payload was wrong, and the
desk had no way to see it, let alone clear it.

The payload compounded it: `dailyRateMinor` was the one pricing figure submitted ungated,
while `baseChargeMinor`, `distanceRateMinor` and `includedDistance` were each zeroed when the
model did not use them.

**Remediation.** The agreed terms are one value with one lifetime, seeded from the vehicle
and keyed on **which vehicle they came from** rather than on whether somebody has typed.
`normalisePricingTerms()` states the database's shape contract once, and the payload goes
through it. `app.set_rental_pricing_terms()` applies the same normalisation to every insert,
whatever the client sends, because the rental is written straight to the table by the browser
and the next client will not have read this one's code.

**Regression coverage.** `supabase/tests/upfront-distance-billing.test.ts` — the insert the
wizard builds, made as a real member of the agency through row level security, for all five
models. Isolated arithmetic tests passed throughout: the fault was never in the arithmetic.

---

## MP-012 — switching vehicles priced the rental on the previous vehicle's rates

| | |
|---|---|
| Severity | **CRITICAL** (financial — silently wrong price, no error anywhere) |
| Affects | WP5A flexible pricing — rental creation |
| Found | 2026-12-03, while reproducing MP-011 |
| Status | **FIXED** in `src/features/rentals/vehicle-pricing.ts` and the wizard |

The same latch, the other way round. The pricing reload fired only when the chosen vehicle's
**model** differed from the one on screen. Two vehicles on the same model were therefore
indistinguishable to it: choosing the second kept the first's day rate, starting charge,
distance rate and allowance, and the booking was priced on a vehicle it was not for.

MP-011 at least refused the booking. This one saved it.

**Remediation.** The reload is keyed on the vehicle's id, so every change of vehicle reloads
the whole price list and nothing survives it. Negotiated terms are discarded by that reload,
so the desk is asked first rather than told afterwards.

---

## MP-013 — any staff member could book a vehicle at a rate they invented

| | |
|---|---|
| Severity | **HIGH** (authorization — revenue, through PostgREST, in one request) |
| Affects | WP5A flexible pricing — rental creation |
| Found | 2026-12-03, by a test written to check MP-011's payload |
| Status | **FIXED** in `20261203100200` |

`app.guard_rental_pricing_inputs` has always governed changes to a **committed** rental's
pricing. Nothing governed the rates a rental was **born** with. A staff member could create a
rental for a $75-a-day vehicle at one cent a day, in a single request, and the disabled
controls in the interface were the only thing standing in the way — which is to say nothing
at all.

**Remediation.** `app.set_rental_pricing_terms()` compares the agreed terms against the
vehicle's current price list, after normalisation so that a stale figure nobody meant to send
is not read as a negotiation, and requires `manager` when they differ. Booking at the
vehicle's own rates — the desk's ordinary work — is untouched and still staff work. The
mirrored permission is `rentals.negotiate_pricing`, so the desk is told before it acts.

---

## MP-014 — the deployed staging frontend ships a page its database cannot answer

| | |
|---|---|
| Severity | **HIGH** (a deployed screen that fails at runtime) |
| Affects | WP6 Rental Invoicing — staging deployment |
| Found | 2026-12-03, by reading the deployed asset graph |
| Status | **RESOLVED**, 2026-12-03 — the five pending migrations were applied before the next frontend push |

`origin/staging` was pushed with the WP6 and WP7 frontends and their migrations were
deliberately held back, which left the deployed bundle carrying `InvoicesPage` while the
staging database has neither `rental_invoices` nor `payment_allocations`. The staging ledger
stands at 162 against 164 local migration files.

This was mine, from the previous session: holding the migrations was right, pushing the
frontend that depends on them in the same breath was not.

**Remediation.** `20261203100000`…`20261203100400` were applied to `yeklucfthspvejlkffln`
after a dry run that listed exactly those five and nothing else. The ledger reads **167 of
167**, both tables exist with `anon` granted nothing on either, all nine existing rentals
read `distance_billing = 'on_return'`, and the business records are unchanged: 9 rentals, 40
vehicles, 3 customers, 24 payments, 19 line items. The frontend was pushed afterwards, in
that order, which is the rule this defect broke.

---

## MP-015 — `maintenance_actual_cost` adds two currencies together

| | |
|---|---|
| Severity | **MEDIUM**, raised from LOW on investigation — see below |
| Affects | Maintenance Management: the record's cost display and the records list |
| Found | 2026-12-04, while building WP8's `incident_cost` |
| Status | **RESOLVED 2026-12-04 — `20261203101400_maintenance_cost_one_currency.sql`** |

> **Two corrections to this entry as first written.** The function is
> `public.maintenance_actual_cost` — there is no `_minor` suffix; the original entry named
> it wrongly. And the severity was understated: it was recorded as LOW on the assumption
> that mixed currencies were a case most agencies would never hit, without establishing
> whether the product permits it. It does, from its own screens, with no warning. Full
> triage in `PEVVY_MP015_CROSS_CURRENCY_TRIAGE_REPORT.md`.

```sql
-- 20261125110000_maintenance_management.sql:254
select coalesce(sum(e.amount_minor), 0)::bigint
  from public.expenses e
  join public.maintenance_records m on ...
 where e.maintenance_id = p_maintenance_id and e.status <> 'voided' ...
```

It sums `amount_minor` across every linked cost **without grouping by currency**. A repair
where the parts were bought abroad in euros and the labour paid at home in dollars reports
one number that is neither, and that nobody can use: adding them needs a rate, on a date,
from a source this product does not have.

### How it was found

By writing the same bug and catching it. WP8's first `incident_cost` was
`incident_cost_minor(uuid) returns bigint` — the obvious signature, and the same mistake.
It became `public.incident_cost(uuid)` returning **one row per currency**, which is the
house rule everywhere else (`customer_account_balance`, `report_business_summary`,
`ExpenseSummaryRow`: *"One row per currency: this product never adds two together."*).

### Why WP8 did not fix it, and why that was right

Changing a certified financial figure is not a side effect a reporting work package gets
to have. WP8 recorded it and left it, which was the correct call for WP8.

### How it was actually fixed

**Not** the way this entry first proposed. The proposal was a new
`public.maintenance_cost(uuid)` returning `(currency, amount_minor)` — the `incident_cost`
shape — with the detail page changed to read it. That would have been correct and it is
the larger change: a new signature, a changed screen, a changed contract and accepted
workflows to re-verify.

Investigation found a smaller correction that uses the existing currency architecture.
`maintenance_records.currency` already exists, is `not null`, and defaults to the
vehicle's. **Holding every linked cost to the record's currency makes the existing
`bigint` correct by construction** — no caller changes, no screen changes, nothing
converts.

It also turned out to be an **unmet existing requirement** rather than a missing feature:
`src/features/maintenance/api.ts` already asserted *"a record's costs are in the record's
currency in every case this product can produce"*, which was false. The migration makes
that sentence true.

**Reachability, established rather than assumed.** `expenses.currency` is `not null` with
no tie to the agency or vehicle; the expense form takes a free-text three-letter code; and
neither `maintenance_link_expense` nor `app.guard_maintenance_expense_link` checked it.

**Existing rows are reported, never rewritten.** `app.maintenance_expense_anomalies` gains
a `wrong currency` case and the migration raises a warning, following `20261128130000`.

Covered by `supabase/tests/maintenance-cost-currency.test.ts` (14 tests), five of which
exist only to prove the rebuild did not drop the invariants that migration added.

### A defect found inside the fix, before it shipped

The first attempt rebuilt `maintenance_link_expense` from `20261125110000` — the migration
that creates it, and **not** its deployed definition. `20261128110000` patches the function
at runtime, inserting `perform app.billing_require_write(v_m.organization_id);` after its
first role check; that line exists in no migration file.

The rebuild dropped the subscription gate and it would have stayed dropped, because that
migration skips any function already mentioning `billing_require_write`. A
billing-restricted agency could have gone on attaching costs to maintenance records.

`billing-restricted-access.test.ts` caught it. The function was re-read from
`pg_get_functiondef()` on deployed staging — the only source holding the patched body —
and the migration's self-check now asserts the gate is present, so a future rebuild that
drops it fails at deploy time.

**Not raised as a separate defect**, because it never left this working tree. Recorded
here because the lesson is general: "rebuild from the live definition" cannot mean "find
the migration that last wrote it" wherever a later migration patches rather than replaces.

---

## MP-016 — `vehicle_fleet` omits the pricing columns, while the type says it returns them

| | |
|---|---|
| Severity | **CRITICAL** (financial — a priced vehicle produced a rental costing nothing) |
| Affects | WP5A pricing; every vehicle screen; the booking wizard; vehicle editing |
| Found | 2026-12-04, investigating the owner's UAT-001, UAT-003 and UAT-004 |
| Status | **RESOLVED 2026-12-05 — `20261205100000_one_vehicle_pricing_contract.sql`** |

This is the single root cause of three of the four reported defects.

`public.vehicle_fleet` is the read model every vehicle screen, the rental wizard's picker
and the calendar read. It carried `daily_rate_minor` and **not** `pricing_model`,
`base_charge_minor`, `distance_rate_minor` or `included_distance`.

`20261202100100` added those four columns to `public.vehicles` and exposed them through a
**second** view, `public.vehicle_fleet_pricing`, which **nothing has ever read** — not a
migration, not an Edge Function, not a screen. The application went on reading
`vehicle_fleet`, which did not have them.

### What it produced, precisely

`inheritedPricingTerms()` reads `vehicle.pricing_model`, which arrived `undefined`.
`pricingModelUses(undefined).dailyRate` is **false**, so `normalisePricingTerms` cleared
the day rate it had just been handed. A vehicle at $30 a day produced a rental at nought,
with no hire line at all. That is UAT-003 and UAT-004, and the owner's draft
RNT-2026-00010: `daily_rate_minor = 0`, `billable_days = 3`, `total_minor = 0`, no line
items, against a vehicle whose `daily_rate_minor` is 3000.

The same gap made editing a vehicle destructive — UAT-001, and MP-018 below.

### Why 5,228 tests passed over it

`src/types/database.ts` declared all four columns **non-optional** on `VehicleFleetRow`.
The compiler was therefore told they were present and could not object, and every fixture
in the suite built a fleet row as an object literal with the fields filled in, because the
type demanded them. What nobody tested was **the view actually returning them**, which is
the only thing that was wrong.

### Correction

The four columns are appended to the view the application reads, and
`vehicle_fleet_pricing` is **dropped**. Two projections of one table with different
pricing fields is the defect, not the cure: whichever a caller picked, it could be the one
without the figures.

The view body is `pg_get_viewdef()` of the deployed view with four lines added and nothing
else changed, diffed against it rather than retyped — the rule this programme adopted
after three rebuilds silently dropped behaviour (MP-015). `security_invoker` is restated
rather than assumed.

**Nothing is backfilled.** Vehicles whose configuration was overwritten before this fix
keep what they now hold; see MP-018.

### Regression test

`supabase/tests/view-contract.test.ts` (4 tests) asserts the view's real column set
against the list the application is written against, that only one `vehicle_fleet*`
projection exists, that it is still `security_invoker` and unreadable by `anon`, and that
a real vehicle's configuration survives the journey. The column list is **a literal, not
derived from the type**: a check generated from the same declaration that was wrong would
have agreed with it.

Proven to catch the defect by reverting the view and watching it fail with the four
missing names, then restoring.

---

## MP-017 — a three-day reservation persisted as a rental costing nothing

| | |
|---|---|
| Severity | **HIGH** (financial integrity — a contract was stored with no money in it) |
| Affects | WP5A pricing; the booking wizard |
| Found | 2026-12-04, from the owner's UAT report |
| Status | **RESOLVED 2026-12-05** — cause by MP-016, refusal by the wizard guard below |

Registered separately from MP-016 at the owner's instruction, because the *persistence* is
a finding in its own right: whatever was wrong upstream, a booking that priced at nothing
was accepted, saved and given a reference.

**Census, 2026-12-04, corrected 2026-12-05.** Two rentals on staging total nought, and
both are **cancelled** bookings carrying real rates and two line items each — correct
behaviour, not defects. RNT-2026-00010 was counted as a third. **It is not on staging**:
the rentals there are RNT-2026-00001 to RNT-2026-00009, read in full on 2026-12-05 after
the deployment (`evidence/hosted-pricing-2026-12-05.txt`). Its figures in this entry come
from the owner's report, not from a record anybody opened, and where it does exist was not
determined — production was not accessed.

**Correction.** `incompletePricingSource()` now refuses to quote a vehicle whose pricing
could not be read or is incomplete, and says which. The wizard renders that refusal on the
pricing step where the vehicle was chosen, and **disables both Save as draft and Confirm**
— so the state that produced this rental can no longer be saved at all, not merely warned
about.

**RNT-2026-00010 is untouched**, per the directive — and on staging there was nothing to
touch. What should happen to it is the owner's decision.

**Regression test.** `src/pages/rentals/RentalNewPage.test.tsx` drives the wizard with a
fleet row shaped exactly as the broken view returned one, and asserts the refusal, the
absence of a quote, and both buttons disabled.

---

## MP-018 — reopening a vehicle read its pricing as blank, and saving wrote the blanks back

| | |
|---|---|
| Severity | **HIGH** (data integrity — a destructive write with no record of what it destroyed) |
| Affects | WP5A pricing; vehicle editing; CSV import |
| Found | 2026-12-04, investigating UAT-001 |
| Status | **RESOLVED 2026-12-05** — path closed by MP-016; damage **not determinable** |

`fetchVehicle` reads `vehicle_fleet`. With the four columns absent, the edit form reopened
a configured vehicle with its model defaulted to `daily` — `vehicle.pricing_model ?? 'daily'`
— and its distance fields blank. The form submits the whole row, so **saving then wrote
those blanks over a real configuration**. A configuration that cannot be read back looks
exactly like one that did not save, which is what the owner reported.

### Whether anything was actually destroyed: not determinable

Stated plainly because the directive asked for evidence rather than restoration:

* No vehicle in either QA tenant currently holds a non-daily configuration.
* Zero vehicles and zero rentals have ever used starting-charge pricing.
* Only DEMO-009 was edited after the WP5A deployment — at 02:51, eleven minutes before
  the 03:02 draft.
* **There is no vehicle change-event table.** `vehicles` carries `updated_at` and nothing
  else historical.

So the destructive path is proven in code and reproduced in tests; **whether it destroyed
anything is not in the data**, and this register does not assert that it did. Nothing has
been restored or rewritten.

### Correction

Upstream, by MP-016. The `?? 'daily'` is gone: the distance policy is read from
`distance_rate_minor`, which the view now returns.

**Regression test.** `src/features/vehicles/pricing-round-trip.test.ts` (5 tests) asserts
that each configuration survives `vehicleToFormInput`, including a JPY case that would
reveal a rounding loss, plus one case that records why the loss was invisible.

---

## MP-019 — a refused save named no field (UAT-002)

| | |
|---|---|
| Severity | **MEDIUM** (usability of a financial form; a person could not act on the refusal) |
| Affects | vehicle creation and editing |
| Found | 2026-12-04, reproduced from the owner's UAT-002 |
| Status | **RESOLVED 2026-12-05** |

**Reproduced**, as the directive required before closing it. A `vehicles_pricing_model_shape`
violation reached `setError(toErrorMessage(cause))` on `VehicleNewPage` and
`VehicleDetailPage` and rendered as a page-level banner reading *"Those pricing figures do
not go together. Each pricing model uses only its own fields — a daily rate or a starting
charge, not both."* — above a form of thirty boxes, none of them marked, in the vocabulary
of an architecture the owner has since withdrawn.

**Correction.** `AppError` gains a `field`, carried from the constraint table and from the
plate-collision case. `toFieldError()` splits a refusal into the box and the sentence. The
vehicle form is handed the refusal itself rather than a message and calls `setError` with
`shouldFocus`, putting the cursor in the box the database was talking about. A refusal the
server could not attribute to a field — a lapsed subscription, a permission — keeps the
banner, because marking an arbitrary box would be a confident lie about where to look.

The pricing sentence was also rewritten into the simplified vocabulary.

**Regression test.** `src/features/vehicles/components/vehicle-pricing-form.test.tsx`
asserts a pricing refusal lands on the distance rate, a duplicate plate on the plate, and
an unattributable refusal at the top of the page.

---

## MP-020 — the form refused to publish a distance-priced vehicle for days after the database stopped

| | |
|---|---|
| Severity | **MEDIUM** (an agency could not use a capability that had already shipped) |
| Affects | public booking; vehicle editing |
| Found | 2026-12-05, auditing every consumer of the vehicle pricing contract |
| Status | **RESOLVED 2026-12-05** |

`20261203100500` taught the public booking page every pricing arrangement and
`20261203100600` dropped `vehicles_public_booking_daily_only`. The vehicle form's
`canPublish = pricingModel === 'daily'` and the matching schema rule stayed. An agency
hiring its vans by distance could not put them on a page that had been able to quote them
for two days, and the hint on the switch told them a reason that was no longer true.

**Correction.** Both removed. What replaces them is the rule that a **published vehicle
needs a price** — `vehicles_published_needs_a_price`
(`20261205100200_published_vehicle_needs_a_price.sql`), mirrored on the daily-rate field.
Added `not valid`, so existing rows are counted and reported rather than rewritten, and a
deployment cannot fail because of data somebody entered months ago.

**Regression tests.** `vehicle-pricing-form.test.tsx` ("lets a vehicle hired by distance
onto the booking page") and `supabase/tests/pricing-withdrawal.test.ts` (3 tests on the
publishing rule).

---

## MP-021 — a switch inside a field had no label

| | |
|---|---|
| Severity | **MEDIUM** (accessibility; also made the control unreachable by its label) |
| Affects | every `Switch` inside a `Field` — public booking, and the new distance control |
| Found | 2026-12-05, writing the vehicle pricing form tests |
| Status | **RESOLVED 2026-12-05** |

`Field` generates the control id and hands it to the control through `FieldContext`, which
is what makes `htmlFor`, `aria-describedby` and `aria-invalid` line up. `Input` and
`Select` consume it. **`Switch` did not.** So a switch inside a field rendered a `<label
for="…-control">` pointing at nothing: the text was on screen, clicking it did nothing,
and a screen reader announced an unnamed checkbox.

Found because `getByLabelText('Distance is unlimited')` reported *"no form control was
found associated to that label"* — the test could not reach the control for the same
reason a person using a screen reader could not.

**Correction.** `Switch` consumes `useFieldControlProps` like every other control, and
forwards a ref.

**Regression test.** Implicitly but strictly: the pricing form tests drive the switch
**by its label**, so losing the association fails them.

---

## MP-022 — the Assign Money screen offered $24.00 the account did not hold

| | |
|---|---|
| Severity | **HIGH** (a money workflow that could not complete, with no usable reason given) |
| Affects | WP7 payment allocation; the payments list; the Assign Money dialog |
| Reported | 2026-12-05, by the owner, during authenticated manual staging acceptance |
| Found | 2026-12-05, traced from the screen to the database |
| Status | **RESOLVED 2026-12-05** |

**What the owner did.** Assigned Mary Jane's unassigned $24.00 against INV-00003
(RNT-2026-00008, $252.00 outstanding after a two-day extension) and then against INV-00004
(RNT-2026-00012, $264.00 outstanding). Both refused with *"Could not allocate that payment.
Some of the values entered are not valid. Check the highlighted fields."* Nothing was
highlighted.

### The root cause: two questions, one phrase

Two different figures were both answering "how much of this payment is available".

* `payment_ledger.unallocated_minor` is `amount_minor` minus what `payment_allocations`
  records **against this payment**. A property of the payment, and a true one.
* `public.payment_allocate` spends the **customer's account**. It moves the money through
  `public.customer_apply_credit`, which reads `public.customer_account_balance` — the net of
  every off-booking payment in that currency — and refuses to spend more than is there.

Money leaves that account by paths that write **no allocation row at all**: applying the
credit to a booking (`customer_apply_credit` posts its own outbound leg),
paying it back out (`customer_record_credit` with direction `outbound`), moving it between
bookings. After any of those, the payment still reads *fully unassigned* while the account
holds nothing.

`app.payment_is_allocatable` mirrored four of `payment_allocate`'s refusals — voided,
outbound, already on a booking, a deposit — and its own comment said so in those words. It
did not mirror the fifth, because the fifth is not a property of a payment. **That is the
defect: a list built from a per-payment predicate, offering money held in a per-customer
pool.**

### The evidence, read from staging

Mary Jane's payments carry three $24.00 rows:

| Row | Direction | On a booking | Notes |
|---|---|---|---|
| `cff978f7` | outbound | no | — (paid back out of the account) |
| `a6e97ed9` | outbound | yes | "Moved to the customer's account" |
| `03af7116` | inbound | no | "Moved from RNT-2026-00004" |

Net account balance in USD: **nothing**. `customer_account_balance` reports *no row at all*
for a currency that nets to nothing, so `customer_apply_credit` read null, coalesced to
nought, and raised *"Nothing is held on this customer's account in USD."* with errcode
`23514`.

**So the $24.00 was genuinely not available**, and both scenarios failed for that reason
alone. Neither invoice was at fault, and the $252.00 and $264.00 outstanding figures the
owner reported are both correct.

### The second half: why nobody could tell

Every refusal in `payment_allocate`, `customer_apply_credit` and `customer_record_credit` is
raised with errcode `23514` and is already a sentence written for the desk — several of them
carrying the figure that matters. **None of them was in `CONSTRAINT_MESSAGES`**, so all of
them fell through to the generic check-violation fallback: *"Some of the values entered are
not valid. Check the highlighted fields."* It named no field, because in most of these cases
no field is at fault, and it sent an operator to correct a form that was already correct.

### Correction

`20261205110000_one_answer_about_available_money.sql`:

* `app.customer_account_minor(customer, currency)` — the balance as a scalar that is always
  a number, rather than the no-row-means-nothing shape a statement wants.
* `app.payment_is_allocatable` additionally requires the account to hold something in that
  payment's currency, restoring the agreement its own comment claims.
* `public.payment_ledger` gains **`allocatable_minor`** — the lower of what is unallocated
  and what the account still holds — and a fifth `allocation_status`, **`spent_elsewhere`**:
  nothing allocated, and nothing left to allocate.

`unallocated_minor` is deliberately **unchanged**. Exports, the payment history and the five
WP7 checks that have already passed read it; redefining a column under them would be a
second defect dressed as a fix.

Seventeen sentences were added to `CONSTRAINT_MESSAGES`, each carrying the field it belongs
to, and `AllocatePaymentDialog` now caps the amount at `allocatable_minor`, says outright
when a payment's money has gone elsewhere, and puts a refusal from the database on the box it
is about — amount on amount, booking on booking, and above the form when it belongs to
neither.

**`payment_allocate` itself is untouched.** It was right. It was simply never being asked the
same question the screen was asking.

**A note on the shared pool — SUPERSEDED THE SAME DAY BY [[MP-024]].** This entry originally
read: *"Two unassigned payments of $30 against an account holding $20 both report
`allocatable_minor` of 20. That is the honest answer for a pool."* It was wrong, and it was
the next defect: a list whose rows each name the whole balance reads as a list of separate
monies, and the owner was shown $168.00 against an account holding $84.00. The balance is now
distributed oldest receipt first, so the sum over a customer and currency equals the balance.
Being able to describe a shortcoming is not the same as having resolved it.

**Owner records preserved.** Nothing was assigned, reversed, settled or altered.
RNT-2026-00008, RNT-2026-00012, INV-00003, INV-00004 and the $24.00 payment are exactly as
the owner left them.

**Regression tests.** `supabase/tests/payment-allocation-availability.test.ts` (15, against a
replayed schema) and `src/features/payments/components/allocate-payment-dialog.test.tsx` (8,
driving the real dialog).

---

## MP-023 — a distance charge read "300 km at 190 per km"

| | |
|---|---|
| Severity | **MEDIUM** (display only; the money was right) |
| Affects | the Financials tab, the rental contract PDF, the invoice PDF |
| Reported | 2026-12-05, by the owner, on RNT-2026-00011 |
| Found | 2026-12-05 |
| Status | **RESOLVED 2026-12-05** |

The agreed rate is **$1.90/km**. `app.post_rental_distance_charge` and
`app.post_rental_estimated_distance_charge` build the line's description in SQL by
concatenating `distance_rate_minor` into a sentence, and that column holds **minor units**.
So the agency was shown the storage representation of a rate where the rate belonged.

Everything else about the charge was right, and the owner's own figures confirm it: 1,200 km
driven, 900 included, 300 billable, $570.00, VAT $159.00, total $954.00, outstanding $0.00.
The secondary line the screen draws from `quantity` and `unit_amount_minor` — *Distance · 300
× $1.90* — was right too. **Only the sentence was wrong.**

### Why it is not fixed in the database

Formatting a monetary amount needs the currency's exponent: 190 is $1.90, and also ¥190, and
also 0.190 dinars. `public.currency_code` is an **open ISO 4217 domain** — any three letters
an agency enters are valid — so the database cannot know the exponent without a
hand-maintained table of every currency on earth. `src/lib/money/money.ts` deliberately
derives it from `Intl` for exactly that reason, and its own comment says so. A table in SQL
would be a second place for that knowledge to be wrong, and the first time the two disagreed
the figure on a contract would be the one that was wrong.

### Correction

* `20261205110100_distance_charges_stop_writing_money_into_prose.sql` — both posting
  functions, rebuilt from the definitions read back off deployed staging, with **three string
  expressions changed and nothing else**. The description now carries the distance and not
  the rate: `Distance: 300 km`, `Estimated distance: 900 km (reconciled at return)`. Its
  self-check posts a real return and asserts both that the rate is gone from the sentence and
  that `unit_amount_minor` still carries it — a "fix" that dropped the rate from both would
  read correctly and say nothing.
* `src/features/rentals/charge-description.ts` — composes the sentence from the line's own
  columns, with the rate written as money in the agency's currency and its own distance unit.
  Used by the Financials tab, the booking quote, the contract PDF and the invoice PDF.

**No figure changed.** Not `quantity`, not `unit_amount_minor`, not `amount_minor`, not the
tax, not the totals, not a payment.

**The owner's existing record is covered without being touched.** The rewriting reads the
line's structured columns, so a charge posted before the migration — RNT-2026-00011's among
them — displays correctly with no reversal, no recreation and no edit. No invoice snapshot
was rewritten and no contract reissued.

**Checked and clear:** no CSV export carries a charge description, so there was nothing to
correct there.

**Regression tests.** `src/features/rentals/charge-description.test.ts` (20): every rate the
owner listed ($0.35, $0.75, $1.09, $1.90, $1.95, $10.00), miles as well as kilometres, a
currency with no minor unit (JPY), one with three decimals (KWD), euros, both the legacy and
the current stored wordings, and the refusals — a number that is not this line's rate is left
alone rather than quietly rewritten into a different claim about money.

---

## MP-024 — the same $84.00 was offered twice

| | |
|---|---|
| Severity | **HIGH** (an operational figure overstating available money) |
| Affects | Money → Payments → Still to assign; the Assign Money dialog |
| Reported | 2026-12-05, by the owner, during authenticated manual staging acceptance |
| Found | 2026-12-05 |
| Status | **RESOLVED 2026-12-05** |
| Introduced by | **MP-022**, in this programme, nine hours earlier |

**What the owner did.** Shortened RNT-2026-00013 from three days to two, leaving $84.00
credit; moved it to TEST JOHN's account; allocated it to RNT-2026-00014 against INV-00005;
then reversed the allocation. Everything behaved. Afterwards **Still to assign** listed the
$84.00 **twice** — once at 10:43, once at 10:49 — both marked *To assign*, for an apparent
$168.00 against an account holding $84.00.

### The root cause: a per-row answer to a per-customer question

MP-022 gave `payment_ledger` an `allocatable_minor` computed **per row** as the lower of
that row's unallocated amount and the customer's account balance. For one unassigned
receipt that is right. For two receipts drawing on **one pool** it reports the pool twice,
because each row is asked "how much could you spend" in isolation and each one truthfully
answers "all of it".

This was written down when MP-022 shipped, in that report and in the migration, as "the
honest answer for a pool". **It was not.** A list of rows that each name the whole balance
reads as a list of separate monies, and the screen is a list. Being able to describe a
shortcoming is not the same as having resolved it.

### Why it grows with use

A reversal is recorded as a compensating **pair** of payment legs — outbound off the
account, inbound back onto it — rather than by deleting the original. That is deliberate
and stays: it is what keeps the original receipt, the allocation and the reversal reason on
the record. But it means every allocate-and-reverse cycle adds one more off-booking inbound
row, and under the old expression one more full claim on the same balance. One cycle showed
the pool twice; three cycles showed it four times.

### The evidence, read from staging before the fix

```
ledger|15:43:25|inbound |amount=8400|unalloc=8400|allocatable=8400|unallocated|Moved from RNT-2026-00013
ledger|15:47:20|outbound|amount=8400|unalloc=8400|allocatable=0   |not_allocatable|Applied to RNT-2026-00014
ledger|15:49:58|inbound |amount=8400|unalloc=8400|allocatable=8400|unallocated|Returned from RNT-2026-00014
account_balance_usd|8400
```

Two rows at `allocatable=8400` against a balance of `8400`. The allocation and its reversal
are both on the record, the reversal carrying "Applied to wrong booking".

### Correction

`20261205120000_one_balance_claimed_once.sql`. **One balance, claimed once.** The receipts
that can draw on an account are ordered **oldest first by `paid_at`** and take from the
balance in turn: the first takes what it can, the next takes what is left, a receipt with
nothing left to take reports nought.

The invariant this establishes, and which the migration's self-check and the regression
suite both assert:

> the sum of `allocatable_minor` over a customer and currency
> equals that customer's account balance in that currency.

`is_allocatable` is now a **reading of** `allocatable_minor` rather than a second
expression answering the same question — which is precisely how MP-022 happened, and the
mistake is not repeated.

A sixth status, **`counted_elsewhere`**: received, still held, and nothing left to claim
because an earlier receipt carries the balance. Not `unallocated`, which would put it back
in the working list behind a dead button; not `spent_elsewhere`, which says the money went
out another way and would be a lie here; not `not_allocatable`, which is also said of a
deposit and explains nothing. The dialog says so in those words, because telling an
operator their money has "been applied, paid back out or moved" when it is sitting on the
account under another receipt sends them looking for a problem that does not exist.

**Nothing was deleted, voided, hidden or altered.** Every receipt keeps its row, its
`amount_minor`, its `unallocated_minor` and its history, and still appears in the payment
list. `unallocated_minor` is unchanged — it remains a property of the payment.
`payment_allocate`, `customer_apply_credit` and `customer_record_credit` are untouched: the
database's refusals were correct before this migration and are correct after it. No
allocation was fabricated to make the figures agree; the claim is computed, not recorded.

**A deterministic order was needed, and the self-check caught that it was missing.** The
first draft ordered by `created_at, id`. The compensating legs of a reversal are written in
one transaction and share a `created_at` to the microsecond, so the order fell through to a
random uuid and the list could reshuffle between two readings of unchanged data. Ordering
by `paid_at` first — the date the desk sees — fixed it.

**Owner records preserved.** RNT-2026-00013, RNT-2026-00014, INV-00005, the payments, the
allocation and the reversal are exactly as the owner left them. See
[[PEVVY_WP7_DUPLICATE_ASSIGNABLE_FUNDS_REMEDIATION_REPORT]].

**Regression tests.** `supabase/tests/assignable-funds-reconciliation.test.ts` (13),
covering the owner's sequence, repeated cycles, single and multiple receipts, full and
partial allocation, refunds, a nil balance, separate currencies and customers, what is left
on the quiet row, and the database still refusing to spend the balance twice; plus one more
in `allocate-payment-dialog.test.tsx`.

---

## MP-025 — Void took money out of an allocation and left the allocation standing

| | |
|---|---|
| Severity | **CRITICAL** (money leaves the books with no record that it moved) |
| Affects | a booking's Financials tab → Void; `public.rental_void_payment` |
| Reported | not reported by the owner — found on 2026-12-05 while auditing the Void action, which WP6A/WP7A §5 required: *"Investigate the previously observed Void actions on allocation-related payment entries. Confirm that these cannot bypass controlled allocation reversal or corrupt financial balances."* |
| Found | 2026-12-05 |
| Status | **RESOLVED 2026-12-05** |
| Introduced by | **pre-existing**. Not MP-022 and not MP-024: `rental_void_payment` has guarded only its two rollups since `20261115101200`, and the allocation path has written unlinked legs since `20261203100100`. |

**What it is.** Allocating money from a customer's account to an invoice writes a **pair** of
payment legs and one allocation row:

```
customer_apply_credit   outbound, rental_id null   "Applied to RNT-…"
                        inbound,  on the booking   "Applied from the customer's account"
payment_allocate        one payment_allocations row, +amount
```

Reversing writes the mirror pair and a second allocation row of `-amount`, which is what
keeps the receipt, the allocation and the reason on the record. `rental_void_payment`
refused only what would make a rollup go negative. The inbound leg of a live allocation
makes nothing negative, so it voided cleanly.

**The evidence.** A probe on a fresh database, driving the real `payment_allocate` path:

```
before   rental amount_paid 8400   balance_due  9000
void     refused: null
after    rental amount_paid    0   balance_due 17400
         source payment still allocated 8400
         customer account still holding       0
         invoice still allocated             8400
```

$84.00 came off the customer's account, is no longer credited to the booking, and is still
recorded as allocated against both the source receipt and the invoice. No reversal row, no
reason, no compensating legs. The money is gone from the books and the audit trail says it
was never moved.

### Why the fix is an invariant and not a flag

The legs carry **no foreign key back to the allocation**, and they cannot as the functions
stand: `customer_apply_credit` writes both legs *before* `payment_allocate` has a row to
point at. A provenance column added now would be null on every record already written,
including the owner's acceptance records, which this programme is not to touch. A guard that
only protects rows created after today protects nothing that is presently at risk.

### Correction

`20261205130000_a_void_cannot_undo_an_allocation.sql`. Four invariants over what is already
recorded, each true of any database that has only ever used the controlled path, each false
the moment one half of a pair is voided on its own:

1. a booking's net rental-charge receipts must cover the allocations standing against its invoices;
2. a booking's rental-charge refunds must cover the reversals;
3. a customer's off-booking payouts must cover the allocations in that currency;
4. a customer's off-booking receipts must cover the reversals.

A genuine payment is never refused by any of the four: the row being voided is counted on
the side that must stay large enough, and the rows that put the figure there are still
standing. Two read-only helpers, `app.rental_allocation_totals` and
`app.customer_allocation_totals`, read `payment_allocations` — the same ledger
`app.payment_allocated_minor` and `app.invoice_allocated_minor` already read. No balance is
recomputed, no row is written, and `payment_allocate`, `payment_allocation_reverse`,
`customer_apply_credit` and the rollup trigger are untouched.

### The action was also misleading, and that is corrected too

`public.rental_allocation_position(rental_id)` tells the booking screen what the allocation
ledger holds against it. `voidBlockedReason` in `src/features/rentals/ledger.ts` asks the
same four questions the database asks, and `PaymentsPanel` withholds the Void control where
the answer is no and prints the reason in its place — *"This is money allocated from the
customer's account. Reverse the allocation on the Money page, so it goes back to the account
with a reason."* This is the treatment the deposit transfer pair already had, for the same
reason its own comment gives: *"An action that can only ever fail is not an action."*

### The limit, stated rather than hidden

The four guards read totals, not provenance, so a real payment of the same size standing
beside an internal leg can cover for it. A booking holding a cash payment as large as its
allocation still satisfies (1); an account still holding the receipt the money first arrived
on still satisfies (4) — the regression test for (4) has to void that receipt before the
guard has anything to say. The reachable surface is narrower than the gap: the only Void
control in the product is on a booking's own payments, where (1) applies. The complete fix
is provenance on new rows, which belongs with a decision about the records already written.

### Regression tests

`supabase/tests/allocation-void-guard.test.ts` (11), driving the real `payment_allocate` and
`payment_allocation_reverse` path: both legs of a live allocation refused and the booking
left exactly as it was; the invoice and source receipt still agreeing with the booking; the
reversal's refund leg refused; the controlled reversal still running and returning the money
once, with the MP-024 invariant still holding; a desk payment, an unallocated account
receipt and an account payout all still voidable; and the position function reading the
ledger rather than the payment rows. Plus 9 in `src/features/rentals/ledger.test.ts` for
`voidBlockedReason` and 3 in `payments-panel.test.tsx` for the control's visibility.

**Owner records preserved.** Nothing was read from or written to any owner acceptance
record. Every fixture is created and rolled back inside the migration's own subtransaction —
necessary rather than tidy, because `payment_allocations` refuses deletion outright: *"An
allocation is reversed, never deleted."*

## 2026-12-06 package closure evidence

MP-025's customer-summary defect is remediated by consuming the authoritative
WP5 rental deposit position. The direct payment-table UPDATE bypass is closed for
authenticated callers while controlled void and allocation paths remain tested.
Automated evidence passed: MP-025 5/5, allocation/void 12/12, invoice/Money
45/45, Payments page 30/30 and financing 93/93. Manual staging acceptance and
frontend staging publication remain open because the staging build guard lacks
the approved URL and browser publishable key.

## 2026-12-06 owner acceptance closure

MP-025 is **PASS / closed for the accepted core scenario**. The owner verified
both original failure conditions corrected on TEST MARY / RNT-2026-00016:
customer and rental Deposits Held reconciled through partial and final refunds,
total refunds were correct, both authorized refunds were Paid, the status was
Refunded in full, rental outstanding stayed $270.00, and the deposit stayed
separate from settlement. WP6A and WP7A UI improvements were also owner-
confirmed PASS. The financial write-boundary defect is technically closed with
full regression evidence and the staging closure migration. No owner test
record was modified.

## 2026-12-06 — MP-026 registered

**MP-026 — Invoice Lifecycle Presentation, Credit and Void Eligibility, and
Error Handling** is registered for staging. Root cause was split: the existing
single-live-invoice backend rule correctly rejected duplicate issuance, but the
client exposed the action and mapped the conflict to generic validation; Void
and Credit RPCs also needed explicit settlement, allocation, lifecycle and
manager checks. The remediation is implemented in
`20261206100300_mp026_invoice_eligibility.sql` and the invoice Documents UI.

Status: **IMPLEMENTED / TECHNICAL CLOSURE PENDING**. Focused invoice and UI
tests pass; staging migration application passed. Post-change regression has no
assertion failures, with three worker-start errors leaving built-in file
reconciliation open; the omitted files passed independently at 38/38. Real
PostgreSQL evidence passed 23/23 plus MP-026 3/3, and the guarded frontend
artifact passed provenance checks. Responsive browser certification, staging
runtime provenance and owner acceptance remain open. Production remains
unauthorized.
