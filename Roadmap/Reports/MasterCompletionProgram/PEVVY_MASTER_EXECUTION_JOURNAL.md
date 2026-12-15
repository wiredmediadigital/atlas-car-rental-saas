# Pevvy master completion — execution journal

Append-only. Each entry records what was done, what it showed, and what was decided.
Failed attempts stay in (directive §24: *"Do not conceal failed attempts"*).

---

## 2026-12-03 — program opened

**Archived** the authorization at both paths the directive names
(`PEVVY_MASTER_AUTONOMOUS_MULTI_AGENT_ROADMAP_COMPLETION.md` §30 and
`PEVVY_MASTER_AUTONOMOUS_ROADMAP_EXECUTION.md` continuation §7). Both are byte-identical to
the source: SHA-256 `0717c1fe3f8cc20220e30442df56d4d453e5422b487f00e7954a5dc398000178`.

**Reconciled the baseline** rather than assuming it. Every figure the directive stated was
checked against the live environment and all matched: `origin/staging` `d3703169…`,
`origin/main` `31383a9…` untouched, staging `yeklucfthspvejlkffln`, hosted ledger **162**
with the last seven versions `20261202100000`…`20261202100600`, 16 worktrees. Staging holds
40 vehicles and 9 rentals, **all still `daily`**, **zero** distance line items and **zero**
probe leftovers — WP5A is deployed and has not been exercised by anyone.

**Created worktree 17**, `E:\pevvy-master-integration` on `integration/master-roadmap` from
`d370316`. The protected primary checkout stays dirty and untouched, per directive §3.

---

## 2026-12-03 — a wrong note in the previous handoff, corrected

`Handoff/KNOWN_ISSUES_AND_ACCEPTANCE.md` **N1** says the test-file execution reconciliation
"lives in the deployment chain script in the session scratchpad, **not in the repository**"
and that a future cycle must re-establish it.

**That is false.** The gate was committed in `f74d0ff` and is present at `d370316`:
`scripts/run-tests.mjs`, `scripts/check-test-files-ran.mjs`, `scripts/test-files-ran-lib.mjs`,
`scripts/test-include.mjs`, with tests in `supabase/tests/test-files-ran.test.ts`, and
`package.json` wires `npm run test` to it. The scratchpad copy was a duplicate.

Had this note been trusted, the program would have begun by rebuilding something that
already existed. It is corrected in place rather than deleted, and the genuine remaining
gaps are recorded below.

---

## 2026-12-03 — what the committed gate did not yet catch

Directive §3 asks for four things from the verification chain. Reading the committed code
rather than assuming:

| §3 | Asked for | Found |
|---|---|---|
| 1 | reconciliation permanently in the repository and chain | **already there** |
| 2 | fail on a file absent, **skipped unexpectedly**, or lost to a worker timeout | absent: yes. **skipped: no** |
| 3 | detect unhandled errors independently of passing counts | **no** — the gate never looked at the report beyond the file list |
| 4 | preserve the 217 / 4,682 baseline with later changes accounted for | **no** — nothing recorded the expected size |

The committed gate's own comment is explicit that it passes a skipped file: *"a file that
ran and failed, has no tests, or is entirely skipped still appears in the reporter's
results"*. For an absent file that reasoning is right; for a wholly skipped one it means a
test file can be switched off and the suite still goes green.

**Implemented** on `integration/master-roadmap`, tests written before the code:

- `summarizeRun`, `findSilentTestFiles`, `findRunProblems`, `findBaselineDrift` and three
  message builders in `scripts/test-files-ran-lib.mjs`, with types in the `.d.mts`.
- `scripts/check-test-files-ran.mjs` rewritten to run all four checks and report **every**
  failure rather than stopping at the first.
- `scripts/test-baseline.json` — the recorded size, plus an explicit
  `filesAllowedToSkipEveryTest` allowance, currently empty.
- `supabase/tests/test-run-integrity.test.ts` — 31 tests. All pass.

One test failed on first run and the **test** was wrong, not the code: it asserted that a
file with a failing assertion and a failed file status yields more than two problems. The
"failed as a whole" check deliberately stays quiet when an assertion did fail, because
vitest already reports that. The test was rewritten to prove the collect-them-all behaviour
with a fixture that genuinely produces three distinct problems.

**Baseline policy chosen:** fail on any difference in either direction, naming the file to
update. Growth is not a failure; unaccounted growth is. This is what §3.4's "accounting
explicitly" is taken to mean, and it costs one JSON edit in the commit that changes the suite.

---

## 2026-12-03 — proving the gate, and what the proof exposed

A unit test proves a function; it does not prove the wiring. A harness
(`scratchpad/prove-gate.mjs`) ran the **real** `scripts/check-test-files-ran.mjs` against
eight crafted reports.

Seven passed first time: no report → 2; a missing file, a wholly skipped file, a file that
failed as a whole with every assertion passing, a run not marked successful, counts that do
not add up, and unaccounted growth → all 1, each with the right message.

The eighth — "a clean run passes" — failed, and the failure was worth having. The harness
had borrowed a passing report from `E:\pevvy-wp5a-flexible-pricing`, whose paths are rooted
in that worktree, and the gate reported **all 218 files as not run**. That is the gate
behaving correctly: a report from somewhere else cannot vouch for this tree. The harness was
corrected to take a real report from this worktree.

It also surfaced the second thing: this worktree now holds **218** test files, because the
program just added one. The recorded baseline of 217 is already owed an update — which is
the accounting the baseline exists to force, working on its first day.

---

## 2026-12-03 — the worker-starvation fix was never committed

`vite.config.ts` at `d370316` sets `environment`, `globals`, `setupFiles`, `include`,
`exclude`, `testTimeout` and `hookTimeout`, and **no pool configuration at all**.

The WP5A cycle diagnosed whole test files vanishing from green runs to vitest's hardcoded
60-second worker start timeout, and fixed it by passing `--maxWorkers=1` on the command
line. That flag lived in a scratchpad shell script. Nothing about it reached the repository,
so `npm run test` and `npm run verify` still run at full default parallelism.

Directive §6 asks that worker starvation not be caused, and §3.2 that a file lost to a
worker timeout fail the run. The second is now handled — the gate catches it. The first is
not. Running the suite as committed to establish whether starvation reproduces here before
changing the configuration, rather than guessing at a cap.

---

## 2026-12-03 — WP6 and WP7/WP8 surface inventories commissioned

Two read-only assessment agents were run in parallel against the integration worktree. The
WP6 inventory is recorded in `PEVVY_MASTER_DEPENDENCY_GRAPH.md`. Its material findings:

- **No rental invoicing exists in any form.** Every `invoice` match in the repository is
  Stripe subscription billing — the agency paying Pevvy — which must not be conflated with
  invoicing an agency's own customer.
- The immutable-document precedent already exists as `public.rental_contracts`
  (`snapshot jsonb`, `version`, `pdf_sha256`, database-enforced immutability).
- Per-tenant numbering in this codebase is a **row-locked counter column** on
  `organization_settings`, not a sequence; the only two real sequences are global and are
  the exception, not the model.
- `app.recalculate_rental_totals` is the sole authority for rental money, and direct client
  writes to the money columns are silently reverted by a guard trigger.

---

## 2026-12-03 — `npm run verify` did not pass on the released commit

Running the chain properly, with `format:check` rather than the `format` write script the
WP5A cycle used, failed immediately — and one of the two offending files was not mine.

Checked against a pristine tree to be sure: in `E:\pevvy-wp5a-flexible-pricing`, a clean
checkout of `d370316` with `git status --porcelain` empty, `npm run format:check` fails on
`supabase/tests/flexible-rental-pricing.test.ts`. `npm run verify` begins with
`format:check`. **So the canonical gate named in `CLAUDE.md` does not pass on the commit
that was deployed to staging.**

Root cause is a glob mismatch nobody had reason to notice:

| script | covers |
|---|---|
| `format` (write) | `src/**/*.{ts,tsx,css}`, `*.{ts,js,json,md}` |
| `format:check` | `src/**/*.{ts,tsx,css}`, `supabase/**/*.ts` |

Nothing under `supabase/**` could be fixed by the fixer; nothing at the root was ever
checked. The WP5A chain ran the fixer, which reported success without touching the file,
and the checker never ran.

Both scripts now take the same list, and the file is formatted. Registered as **MP-001**.
`scripts/**` remains outside Prettier entirely — true, wider, and deliberately deferred as
**MP-002** rather than ridden along inside this change.

---

## 2026-12-03 — the worker cap I first wrote would have done nothing

The fix for the uncommitted worker-starvation guard was written as
`poolOptions: { threads: { maxThreads: n } }`.

vitest's default pool is **forks**, not threads. That setting would have been accepted and
ignored — no warning, no error, no effect — while reading in the config, and in any report
quoting it, as solved. Replaced with the pool-agnostic top-level `test.maxWorkers`, which is
what the `--maxWorkers` flag maps to and what vitest 4 declares as
`maxWorkers?: number | string`.

Recorded as an architecture decision, because the general form is worth keeping: a control
that silently does nothing is worse than an absent one. An absent control is visible.

Registered as **MP-003**, with the correction noted inside it rather than quietly fixed.

---

## 2026-12-03 — evidence for the cap, and against guessing at it

Before changing the configuration, the suite was run exactly as committed. It passed
cleanly: **218 files, 4,713 tests, zero failures, no worker starvation**, 411 seconds.

So the failure did not reproduce on this machine on this run. It still happened in two of
four WP5A runs. An intermittent silent-coverage-loss in a financial application's
verification chain is not acceptable at any frequency, so the cap stays — but it is now
justified by a measured cause rather than by a reproduction.

The measured cause: 12 cores, 34 GB, **84 of the 219 test files** boot a PostgreSQL (WASM)
instance and replay all 162 migrations. The six slowest take 33–38 seconds each. vitest's
default would run eleven of those at once. The cap is half the cores, floor two.

That same run was also the gate's first real test, and the only thing it failed on was the
baseline check catching the test file this program had just added. It worked on the
condition it was built for, on the day it was built.

---

## 2026-12-03 — Phase 1 items 1–4, closed

| §3 | Requirement | Outcome |
|---|---|---|
| 1 | reconciliation permanently in the repository and chain | already satisfied at `d370316`; the previous handoff's claim to the contrary was wrong and is corrected |
| 2 | fail on absent, **skipped**, or worker-timeout-lost files | **done** — absent was already caught; silent files now are too |
| 3 | detect unhandled errors independently of passing counts | **done** — `findRunProblems` checks the run's own report: success flag, failed count, files that failed as a whole with every assertion passing, and totals that do not add up |
| 4 | preserve the baseline with later changes accounted for | **done** — `scripts/test-baseline.json`, failing in either direction |

Proved end to end as well as in unit tests. `scratchpad/prove-gate.mjs` ran the real check
script against eight crafted reports; each of the seven failure conditions produced exit 1
with the right message, and a missing report produced exit 2.

Two things in this program's own work had to be corrected along the way, and both are
recorded rather than smoothed over: a test whose expectation was wrong about when the
"failed as a whole" check should fire, and the ineffective pool setting above.

---

## 2026-12-03 — Phase 1 items 1–4 committed and integrated

Committed as **`404e123`** on `integration/master-roadmap` and fast-forwarded to
`origin/staging` (`d370316..404e123`, no force). `origin/main` untouched at `31383a9`.

The staging artifact built from it is **201 files, SHA-256
`f5e215068c45facac85f564c80d1bcd0f12c5a43fb06a30a39d24bca218bc8c8` — identical to the
deployed WP5A artifact**, which is the evidence that this phase changed verification and
configuration only and nothing that ships.

A fresh worktree cannot run `npm run build:staging` without `PEVVY_STAGING_BUILD_INTENT`,
`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` exported, because the guard reads
the process environment and never a `.env` file. That is the guard working, not a defect,
and it is now recorded in the checkpoint so the next session does not mistake it for one.

---

## 2026-12-03 — the browser harness, and two assumptions it corrected

Nothing browser-related existed: no Playwright, no e2e directory, no `.spec.` file anywhere
at `d370316`. Installed `@playwright/test` with Chromium and added `playwright.config.ts`,
an `e2e/` directory with its own `tsconfig.e2e.json` so lint and typecheck cover it, and
`npm run e2e`.

**The target is a check, not a convention.** `scripts/qa/e2e-target.mjs` refuses any origin
that is not the approved staging frontend or a local dev server, and refuses production by
name — the apex, any subdomain, plain http, and anything carrying the production project
ref. It runs at config load, so a misdirected run fails before a browser opens rather than
part-way through writing records.

It lives in `scripts/qa/` rather than `e2e/` on purpose: **a guard against touching
production that is only exercised when somebody runs the browser suite is not much of a
guard.** From there the canonical chain covers it — 18 tests in
`supabase/tests/qa-e2e-target.test.ts`, including a look-alike host
(`…hostingersite.com.evil.test`) and a near-miss domain (`notpevvy.io`) that must be refused
as unapproved rather than mistaken for production.

### `/` is the marketing page, not sign-in

The first run asserted a password field on `/`. Four tests failed. `/` is the public
marketing landing page — "Run your entire rental business from one place", a pricing table,
and links reading "Sign in" and "Start your agency". The application's sign-in form is at
`/sign-in`, with the second factor at `/sign-in/verify`. The specs now go there, and the
viewport sweep covers both surfaces.

Two of the four tests **passed on the first run** and are worth stating: the deployment
boots into `#root` rather than returning a fallback, every served script and stylesheet is
the real asset rather than `index.html` handed back with a 200, and nothing on either page
requests production.

### A "leaked secret" that was not one

The first run also failed a check asserting that no served script contains `service_role`
or `sb_secret_`. Two bundles do contain them.

Neither is a leak, and the difference matters enough to have checked rather than reported:

- `env-*.js` is **Pevvy's own environment validator**. It holds both literals in order to
  *detect and refuse* a secret key, along with the warning it would show: "This is a secret
  (service_role or sb_secret_) key. It bypasses Row Level Security and must never be
  exposed to a browser."
- `client-*.js` is the Supabase JS client recognising key prefixes.

A direct scan for a usable credential — `sb_secret_` followed by key material, and any JWT
whose payload claims `role: service_role` — found **none**.

So the assertion was wrong, not the build: matching the literal would fail on the very code
that prevents the leak. It now looks for a usable credential and mirrors `privilegedJwt`
from `scripts/staging-build-guard.mjs`, so the build refuses to produce such a bundle and
the browser test refuses to accept one that was served anyway.

---

## 2026-12-03 — governance corrections, and one claim of mine that was wrong

The resume directive named three discrepancies. All three were real.

**WP3 Maintenance Management is accepted, and this program had it recorded as not.**
`PEVVY_MAINTENANCE_MANAGEMENT_FINAL_ACCEPTANCE.md`: **FUNCTIONALLY ACCEPTED — CLOSED**,
**28 of 28** scenarios, zero failures, zero owner observations, at staging commit
`131ac9a0`, dated 2026-11-26 and *"Recorded by: the owner, on hosted staging, signed in."*
The validation matrix had it as defects-unresolved, no reviewer approval, not owner
accepted — carried over from `CLAUDE.md`'s handoff note of **2026-11-25**, which predates
the acceptance by a day.

Corrected, with the distinction the directive asks for kept intact: **owner acceptance is
not production readiness.** WP3 sits in Production Release 1 and still needs that release's
package, gates and a separate authorization.

**"No authenticated browser workflow has ever been run against Pevvy, by anyone" was
wrong.** It conflated two different things and understated the project:

- *Owner manual authenticated acceptance* has happened, for WP1–WP5. A person signed in to
  hosted staging and worked the scenarios — WP3 at 28/28, Incident Management at 13/13,
  Rental Financial Adjustments at scenarios 30–35.
- *Automated* authenticated verification has never happened.
  `PEVVY_STG15_BROWSER_ACCEPTANCE.md` records it as **"BLOCKED / NOT EXECUTED"**.

The validation matrix now carries these as two separate rows, because they carry different
weight. A human who worked 28 scenarios and signed them off is real evidence; it is not
reproducible, does not re-run on every change, and does not survive a regression. That is
what the automated row is for, and it is still empty.

**MP-001 and MP-003 are now recorded as FIXED AND INTEGRATED** in `404e123`, each with the
verification that supports it rather than a bare status change.

---

## 2026-12-03 — MP-005 resolved: a real PostgreSQL concurrency harness

§23 wants "real PostgreSQL with independent sessions" and refuses PGlite, mocks and source
inspection. PGlite is single-connection, so the existing lock tests can only assert that a
`select … for update` **appears in a function body** — they cannot tell a lock that works
from one that is merely written down. The codebase's own alternative,
`scripts/live-smoke-test.mjs`, is forbidden by `CLAUDE.md`.

`scripts/qa/pg-harness.mjs` is the third option: a disposable PostgreSQL 17 in Docker, the
whole migration chain replayed into it, and as many independent sessions as a test wants.

**The target is a check.** `scripts/qa/pg-target.mjs` refuses the production project,
hosted staging by name, any `.supabase.co` host, and anything that is not loopback. The
harness is destructive by design, so this is not a convention. 13 tests cover it in the
canonical chain, including that it does not echo a password back inside an error message.

**The two harnesses must not drift.** A test asserts the Docker harness and the PGlite
suite list the **same migration chain in the same order**. Without that, a concurrency
result could be about a different schema from the one every other test checks, which is
worse than no result at all.

**The first replay failed, usefully.** Migration 1 of 162 died with `schema "extensions"
does not exist`: a bare `postgres:17` has none of what Supabase provides — no `extensions`
schema, no anon/authenticated/service_role, no `auth` or `storage`. The repository already
had the answer in `supabase/tests/support/supabase-doubles.sql`, which the PGlite suite
applies. Reused rather than reinvented, so both replay onto the same foundation.

**Nothing sleeps.** `waitUntilBlocked` polls `pg_stat_activity` until a backend is
genuinely waiting on a lock. A sleep long enough to be reliable is slow; a short one passes
for the wrong reason on a fast machine.

### Proven before being relied on, as §4 requires

`npm run test:concurrency` — **8 tests, 71s**, real PostgreSQL 17.12, container removed,
zero leftovers:

| | |
|---|---|
| Two simultaneous `rental_record_payment` calls carrying one idempotency key | **exactly one payment row**, and both callers were told the same payment id |
| The money | counted once — `amount_paid_minor` 2500, not 5000 |
| A second session paying the same rental | **observed waiting on `Lock`** in `pg_stat_activity`, then proceeded; total 3900 |
| A payment rolled back | rental total restored, **no orphan payment row** |
| `anon` attempting a payment | refused |

The first of those is the race the `on conflict … do nothing` plus re-read path in
`20261115100900_a_payment_is_recorded_once.sql` was written for, and it had never been
executed — PGlite cannot issue two statements at once.

**The suite is deliberately outside `npm run test`.** It needs Docker and spends ninety
seconds before its first assertion, and a canonical chain that fails on a machine without
Docker is not reporting a test failure. `scripts/check-test-files-ran.mjs` globs only
`src`, `supabase/tests` and `supabase/functions/tests`, so `concurrency/` disturbs neither
the every-file-ran gate nor the recorded baseline.

---

## 2026-12-03 — blocked on one credential, and not working around it

Directive §3 says to prefer the **Supabase Auth Admin create-user** operation over direct
insertion into the authentication tables. That needs a `service_role` key.

`.env.staging.local` holds the project ref, the database password, the database URL and the
**publishable** key — no service key — and the Supabase CLI has no access token, so the
Management API cannot mint one either. Two attempts to look more widely were refused by
this environment's own guard as credential-hunting, which was the right call; I stopped
rather than route around it.

This is one of the §7 conditions for interrupting: an unavailable essential credential. Per
the same section, all independent authorized work continued — the governance corrections
above and the whole of MP-005 — and the ask is consolidated rather than raised on its own.

Two ways forward, both the owner's call:

1. Add `SUPABASE_SERVICE_ROLE_KEY` to `.env.staging.local`, and §3 proceeds exactly as
   written.
2. Fall back to Pevvy's own `/sign-up` flow with the publishable key, confirming the user
   over the existing database connection afterwards. That stays inside "existing
   application workflows", which §3 also permits, but it sends a confirmation message to a
   non-routable test address on a live SMTP configuration.

Direct insertion into `auth.users` remains possible and is what the PGlite suite does, but
§3 explicitly deprecates it for staging, so it is not being used without a decision.

---

## 2026-12-03 — MP-007 resolved, and the first authenticated verification this project has run

The owner supplied `SUPABASE_SERVICE_ROLE_KEY`. Everything §3 asked for in the way it asked
for it is now in place, except one step that bot detection stopped.

**The credential was checked before it was used.** Legacy JWT, `ref` claim
`yeklucfthspvejlkffln`, `role` claim `service_role`, admin probe `200`. No call was made to
production. The check is permanent rather than a one-off: `scripts/qa/staging-env.mjs`
refuses a production ref, a production database URL, a key minted for production, a key that
is not privileged, and any project but staging — and twenty tests pin it, including that no
refusal puts the credential into its own error message.

**Four identities, created the preferred way.** Owner, manager, staff and a cross-tenant
outsider, each through the Auth Admin create-user operation with the address confirmed in the
same call, so nothing was ever queued to a non-routable address. Each enrolled a real TOTP
factor and answered a real challenge. Thirteen tests assert this against an injected
transport rather than against a live run, because three of the properties that matter are
invisible in a successful run: that no message-sending endpoint is touched, that no user
session is ever opened with the privileged key, and that no error carries the key.

QA Tenant A, QA Tenant B and the owner's own three identities were not touched.

### The clock, which is now MP-008

The first enrolment was refused: `Invalid TOTP code entered`. The generator was not at fault
— it passes the RFC 6238 vectors. **This machine was eighteen seconds ahead of Supabase**,
and a TOTP window is thirty, so most codes landed in the wrong one. Intermittently. Reported
as an invalid code rather than as a clock problem.

That is the kind of defect that costs a day, because every part of it points somewhere else.
The fix is to stop trusting the local clock: the offset is measured against the server's own
`Date` header, every code is computed at server time, and a window with under five seconds
left is waited out rather than gambled on.

### A provisioner that loses four identities is not a provisioner

The first run created four users and two agencies, then failed at the membership step and
wrote no manifest — so four passwords and four TOTP secrets existed only in the dead
process's memory. The identities were real, enrolled, and unreachable.

Two changes. The manifest is now written **before** the step that failed, and provisioning
**adopts** what a previous run left behind: the password is reset through the Admin API and
a factor whose secret is no longer held is removed and enrolled again, rather than a second
set of users and a second pair of agencies being created alongside the first. The adoption
lookup is filtered to this program's reserved email domain and its own metadata marker, so
it cannot reach any other account.

### Where it stops: MP-009

Pevvy keeps an agency's records read-only until it has a live subscription. That is correct,
and switching it off for testing was never on the table. So the QA agency has to subscribe
the way a real one does.

Staging has Stripe configured in **test** mode with real test prices, and this exact path
already worked for QA Tenant A on 2026-11-24. Pevvy's own billing function opened a genuine
`cs_test_…` session for the QA agency, and the page rendered as a Stripe **Sandbox** offering
a fourteen-day trial.

Then the hCaptcha frame on that page showed **"Please try again ⚠️ Verify"** at the automated
browser. Getting past bot detection is prohibited, so the attempt was abandoned. Nothing was
submitted and no card number was typed. It needs a minute of the owner's time, or a decision
— both are in the defect register.

The guard was committed anyway: `scripts/qa/checkout-target.mjs` refuses anything that is not
Stripe's own hosted checkout and refuses a `cs_live_` session outright, before a browser
opens, because by then a card is one click away.

### Eleven checks that had never been run

`scripts/qa/verify-authenticated-access.mjs`, against hosted staging, as real signed-in
users — no service key, no impersonation, no claim set by hand. **11 of 11.**

| What it proves | |
|---|---|
| Two identities reach **aal2** by answering a TOTP challenge | the level is read out of the issued token, not assumed |
| A correct password alone is issued at **aal1** | a password is not enough |
| An aal1 session reads **no agency data** | `app.has_second_factor()` is what stops a stolen password |
| An anonymous caller is refused (`401`) | `anon` is granted nothing |
| The owner reads **exactly one** agency | RLS scopes reads to membership |
| A member of another agency **cannot see this one** | tenant isolation between two real users — PGlite cannot show this, it has one connection and one claim set |
| Naming another agency's id directly returns **nothing** | isolation is enforced by policy, not by the client not asking |
| A stranger **cannot insert** into this agency | the write side of isolation, exercised rather than read off the policy source |
| An unsubscribed agency is refused a table write | refused by the **RLS policy**, which folds billing state into its condition |
| …and refused an RPC write | refused by **`app.require_write`**, which names the subscription |

The second-to-last of those first came back as a failure, and the failure was mine: the check
asserted the *wording* of the refusal. The write had been correctly refused with `403`, by the
policy rather than by `require_write`. The check now asserts the refusal and records which
layer answered, because two layers guard this and which one speaks depends on how the write
arrives.

This is the row the validation matrix has been carrying as empty since the program began.
It is no longer empty — though it covers authentication, isolation and the billing control,
not yet the thirteen WP5A scenarios, which need an agency that can write.

---

## 2026-12-03 — WP6 Rental Invoicing, the database layer

The brief says *"implement the complete rental invoicing subsystem using existing financial
records"* and, immediately after, *"do not create a duplicate rental charge ledger."* Those
two sentences decide the whole design.

**An invoice is a document, not a view, and not a second set of books.** `rental_line_items`
is already the charge ledger, `payments` is already the only money table, and
`app.recalculate_rental_totals` is already the only thing that may set a rental's totals.
The invoice adds none of that. It freezes what those records said on the day it was issued
into a jsonb snapshot — the pattern `rental_contracts` established — and renders from that
alone.

That is what makes *"do not silently rewrite issued invoices when a rental is amended"* true
by construction rather than by discipline. A test adds a charge and renames the customer
after issue, and asserts the document is byte-identical.

**One table for invoices and credit notes.** A credit note is the same document with the
opposite sign and its own number series. Two tables would duplicate the snapshot, the
immutability guard, the numbering, the policies and the search, and the copies would drift.

**The number is taken at issue, never at draft.** A number burned on a discarded draft
leaves a hole in a sequence many jurisdictions require to be unbroken. Drafts are free and
unnumbered. Credit notes draw from a second counter for the same reason: crediting must not
put a gap in the invoice series.

**A deposit is money held, not money earned.** `payments.purpose` already separates
`deposit` from `rental_charge`, and the invoice counts only the latter towards settlement
while still stating the deposit on the document. A test pays a 20,000 deposit against a
15,000 invoice and requires the invoice to still read **outstanding, 15,000**. Counting it
would tell an agency a customer was paid up while the agency still owed the money back.

**Settlement is derived, never stored.** Payments move after a document is issued, so a
stored status would be wrong in the window between the payment and whatever was meant to
refresh it.

### Two findings, one of them real

The first run was 34 of 47. Twelve failures were mine — PGlite returns `bigint` as a number
and the expectations said string.

The thirteenth was a defect: **`permission denied for function assign_invoice_number`**. The
public RPCs are SECURITY INVOKER, so they run as the caller, and the caller needs execute on
the SECURITY DEFINER helper that consumes the counter. `app.assign_rental_reference` never
needed that grant because a trigger runs as the table owner — a function called from an
invoker RPC does not. Caught by the one test that issued an invoice **as a real staff
member** rather than as the ambient superuser, which is the argument for having that test at
all.

`supabase/tests/analytics-security.test.ts` still passes unchanged, which confirms the shape
was right: public RPCs invoker, the privileged helper in `app`, so the pinned list of
SECURITY DEFINER functions in `public` does not move.

### Numbering concurrency, certified for real

The brief asks for numbering that does not collide across concurrent sessions and for
duplicate issuance to be impossible under retry. **PGlite cannot show either** — one
connection, so the most it can prove is that the counter is written under an
`update … returning`: that the lock is written down, not that it works.

`concurrency/invoice-numbering.concurrency.test.ts`, on the MP-005 harness, real PostgreSQL
17, **5 tests**:

| | |
|---|---|
| Two sessions issuing at the same instant | **different, consecutive numbers, no gap** |
| The second session | **observed waiting on `Lock`**, not racing past a stale counter |
| Across the whole agency | **no number handed out twice** |
| Two sessions retrying one issue with one key | **exactly one invoice**, both told about the same one |
| The counter | ran ahead of the documents at most, never behind |

That last one is stated as an inequality on purpose. A rolled-back transaction consumes a
number without producing a document, so the counter may legitimately run ahead. What it must
never do is run behind, because that is the state in which two documents could share a
number.

`npm run test:concurrency` — **13 of 13**, including the payments races from earlier today.

---

## 2026-12-03 — WP6, the rest of it, and what the existing suite caught

The database layer passed its own 47 tests and then failed **31 tests it had nothing to do
with**. Every one of them was right to fail, and none of them were about invoicing.

**A new tenant table is a promise to four other parts of the system.**

| What failed | What it was telling me |
|---|---|
| `account-closure-purge`, 14 tests | `app.organization_purge_tables()` is an explicit list, and its own comment says to add new tenant tables in the change that creates them. A table missing from it is a table the purge **silently leaves behind** — here, a closed agency's invoices, carrying its customers' names and addresses, outliving the agency that was deleted |
| `account-closure-runner`, 12 tests | the same, through the scheduled run |
| `permission-matrix`, 2 tests | Supabase's default privileges grant **anon** on every new table in `public`. A table that says nothing about anon ships readable by the browser key and is saved only by its policies. `revoke all on table … from anon` is the fix, and three `app` functions needed the same |
| `billing-restricted-access`, 1 test | the gate's census is a counter that must be **deliberately** raised. 56 → 59, with a note saying which policies and why |
| `booking-leads`, 2 tests | the purge lists again, from the other side |

Two further things fell out of fixing them, and both are the kind that would have shipped
quietly:

- **My delete guard would have blocked account closure outright.** It refuses to delete any
  non-draft document, which is right for a person and wrong for the purge. It now stands
  down for `app.account_purge` — a transaction-local setting only
  `app.organization_purge_data` sets, for an agency it has already claimed, which no client
  can manufacture. That is the pattern five existing delete guards already use.
- **`on delete restrict` on the self-reference would have failed the purge.** RESTRICT is
  checked the instant a referenced row goes, so emptying the table in one statement would
  have hit the credit note's reference to its invoice. `no action` is checked at the end of
  the statement, by which time both are gone. For every other delete the two are identical.

### The document

`@react-pdf/renderer`, rendered in Node by the test suite into real bytes — the discipline
the contract PDF already keeps, so "the invoice works" is checkable rather than something
seen once on a screen. **15 tests**, and the two worth having are the ones that look fine on
screen and are wrong where it counts: that a reversal appears **as a reversal** rather than
as a bare negative number, and that a refundable deposit is stated as held rather than
folded into "paid".

Writing it turned up a duplicate: the contract test carried seventy lines of PDF text
extraction — inflate the streams, decode the hex strings, reassemble the kerned runs. Rather
than copy it, it moved to `src/test/pdf-text.node.ts` and both tests import it. Two copies
of a PDF parser is two things to get subtly different. That needed one small extension to
the tsconfig convention: `.node.test.ts` already meant "checked by the Node program", and
now `.node.ts` does too.

### The interface

The panel sits beside the contract on the rental's documents tab, because both are documents
the agency issues and freezes and somebody asking "what did we send them" looks in one
place. An agency-level list covers search and filtering.

Nine component tests, and the two that matter are about what is **not** offered: the
correction controls do not appear for a role that cannot use them — the database refuses
correctly, but a button whose only purpose is to produce an error is worse than no button —
and a credit note offers no correction of its own, being already one.

One UI defect of my own, caught by its test: a draft rendered the word "Draft" twice, once
as its name and once as its badge. It now says **"Not yet numbered"**, which is both
unambiguous and the actual fact.

The idempotency key is minted in the panel, once per attempt, and reused by every retry the
mutation makes. A key minted inside the request would make each attempt a new invoice —
which is precisely the failure it exists to prevent.

---

## 2026-12-03 — WP7 Payment Reconciliation, and the WP6 hole it found

### The defect first, because it is the important part

WP7 needed two invoices to test allocating between them. It made them on one rental, and the
arithmetic came out wrong: a rental charged 8,000 was carrying two live invoices for 12,000.

`rental_invoice_issue` freezes the rental's **whole position** every time, so a second
invoice restated the first rather than adding to it — and nothing superseded the first. Each
document was correct about the rental. It was only correct once.

Nobody would have spotted it from the invoices. Every WP6 test issued once per rental, which
is what happens in practice, so the second issue was never exercised. **The test that found
it was not looking for it.**

The fix makes the accounting answer the only one available: a rental has at most one live
invoice, and re-invoicing requires the previous to be voided or credited in full. The check
sits after the idempotency key, because a retry must not be refused by the invoice its own
first attempt created — which is its own test.

### MP-004, closed

`customer_apply_credit` and `rental_move_to_account` now take a key and check it **before**
their balance caps, for the reason `rental_record_payment` already states: a retry must not
be refused by a ceiling its own first attempt lowered. The key is required by the interface
and minted at the call site, because a key minted inside a mutation is new on every attempt,
which is the same as having none.

### Allocation, and what it is actually for

The first design had allocation splitting a rental's payment between that rental's invoices.
MP-010 removed that case from existence, which was the right outcome: it was never a real
case, only an artefact of the bug.

What remains is the real one — a customer paying **one sum against several rentals**. Money
lands on their account belonging to no booking, and somebody has to say which invoice it was
for.

**Allocating moves the money through `customer_apply_credit`**, off the account and onto the
invoice's rental, by the one function that already knows what a booking may take. The
allocation row records which invoice it was meant for. Nothing is counted twice, because the
invoice's paid figure still comes from its rental exactly as it did in WP6 — which is also
why `rental_invoice_detail` needed no change at all.

Reversal writes the inverse move out in full rather than calling `rental_move_to_account`,
and the difference matters: that function moves only what a booking holds **over** what it
charges, which is right for somebody sweeping a surplus and wrong for an agency undoing a
transfer it made itself. The first attempt was refused for exactly that reason.

### Three refusals that were the product being right

| What failed | What it meant |
|---|---|
| `permission denied for function billing_require_write` | It is granted to `service_role` only. These RPCs are SECURITY INVOKER, so they ask `app.billing_may_write` instead and raise the same message. Widening the grant to save three lines would have been changing a security boundary as a side effect |
| `select … for update` found no allocation | The table has no UPDATE policy, because an allocation is immutable, and under RLS `for update` only sees rows an UPDATE policy admits. Adding one so a lock could be taken would mean granting a write path purely to forbid it in a trigger. The partial unique index on `reverses_allocation_id` is the guarantee, and a lock would only restate it |
| A cross-tenant payment came back as "not found" | Stronger than the cross-agency check that would have caught it: RLS does not show the member another agency's payment at all. The check stays for a caller not behind RLS |

### Certified against real PostgreSQL

`npm run test:concurrency` — **17 of 17**, three suites:

- Two operators allocating the last of a customer's account money to different invoices:
  **exactly one succeeds**. Both would otherwise have read "4,000 unallocated", both passed
  the cap, and the agency would have spent 8,000 it never received.
- The second session **observed waiting on `Lock`**, then committing; the two allocations add
  up rather than one overwriting the other.
- Two sessions issuing an invoice for one rental at the same instant: **one invoice exists
  afterwards**, so MP-010's fix holds under contention and not merely in sequence.
- Plus an invariant stated directly over everything the file did: no payment is allocated
  beyond what was received.

---

## 2026-12-03 — WP5A consolidated remediation

**The owner's reservation failure was reproduced, not inferred.** The error message named
pricing figures that do not go together; the figure at fault was one nobody had typed. The
booking wizard held five pricing figures behind two latches that disagreed, so changing the
chosen vehicle reloaded the model and left the previous vehicle's day rate behind — invisible,
because a starting-charge hire renders no day-rate box.

The same latch, keyed on the model rather than on the vehicle, also priced a booking at the
previous vehicle's rates whenever the two shared a model. That one saved without an error.

A test written to check the payload found a third: nothing governed the rates a rental was
born with, so any staff member could book a $75-a-day vehicle at one cent a day.

**What the forensics cost, and what it bought.** Four hypotheses were tested and discarded
before the latch was found — the constraint, the deployed bundle's age, the vehicle's own
configuration, and the confirm path. The deployed bundle was read off the live site and the
vehicle row off the staging database rather than assumed. Two vehicles share the plate
DEMO-009 across QA Tenant A and B, on different pricing models; guessing which the owner used
would have sent this in the wrong direction.

**Delivered:** the pricing contract stated once and enforced at insert, with a manager rule;
Model C billing its estimate up front and settling it at return under a per-rental policy
column; atomic creation with an idempotency key; a server-side reconciliation preview; and the
public booking page extended to all five models with its containment lifted.

**Verified:** 232 files / 5051 tests with the reconciliation gate, 23 of 23 concurrency tests
against real PostgreSQL, build 204 files SHA-256 `4b1b0ae9…`, five migrations applied to
staging (ledger 167/167) **before** the dependent frontend was pushed, and the deployed site
confirmed to carry the fix.

**Not claimed:** no browser acceptance, automated or manual. MP-009 still blocks it.

---

## 2026-12-04 — WP6 through WP10

**Directive:** `Roadmap/Prompts/PEVVY_MASTER_CONTINUATION_AFTER_WP5A_DEPLOYMENT.md`,
3,011 bytes, SHA-256 `ee44bb95d5ca664e391ee0ebb78064461a169045a8eb98b13943a5b05405c289`.

**Six migrations**, `20261203100700` through `20261203101200`. Three were dictated by
PostgreSQL rather than by design: two files exist only to add enum values, because a new
value cannot be used in the transaction that added it, and one view had to be rebuilt in
full to append two columns.

**What each work package turned out to need, as opposed to what it looked like it needed.**

*WP7* looked like a screen over a finished database layer. It was, but the interesting
constraint was the directive's own: the ledgers must not become competing financial
records. That rules out the obvious implementation — a maintained table — and makes the
whole feature three `security_invoker` views that store nothing. The allocation figures
reuse `app.payment_allocated_minor`, the function the write path uses, rather than
re-summing the table; a second definition of "allocated" would have followed the first
until a reversal rule changed.

*WP6* looked complete and was not. An issued invoice is frozen and a rental is not, and
nothing in the product put the two figures beside each other. The gap was invisible
precisely because both halves were correct.

*WP8* closed MP-006 with the column rather than the caveat, and the first signature written
for `incident_cost` was wrong: it returned one `bigint` and would have added euros to
dollars. One row per currency is the only answer that does not need an exchange rate the
product does not have.

*WP9* produced the day's most instructive failure. The first `rental_record_no_show` posted
a `no_show_fee` line and then cancelled the booking — and `app.settle_cancelled_rental`
zeroes every other line on a cancelled booking, so the fee was reversed inside the same
transaction that charged it. The test asserting the total caught it. The fee now goes
through `rental_cancel`, the certified path, and the fact that distinguishes a no-show is a
column no client can write.

*WP10* is a durable queue rather than eleven inline sends, for three reasons that bite in
order: a send inside the invoicing transaction makes the mail provider a condition of
invoicing; a send after it leaves no record when the process dies; and a retry needs a row
to retry from.

**Two defects found in this session's own work, both by tests rather than by reading.**

`app.recalculate_rental_totals` was rebuilt from its live definition and the rebuild
dropped two `set_config('app.rental_totals_sync', …)` calls. Every total in the product
silently stopped updating. Found by a test expecting 20,850 and getting nought, then
confirmed by diffing the rebuild against the deployed body — which is how the rebuild
should have been checked in the first place, and now is.

`customer_messages` carried composite foreign keys with `on delete set null`, which nulls
*every* referencing column; `organization_id` is `not null`, so deleting a customer would
have failed with a constraint violation from a table nobody was looking at. Fixed with the
column-list form and covered by a test that deletes a customer.

**Not claimed:** no browser acceptance, automated or manual. The six migrations are not
applied to staging at the time of writing; `customer-messages` is not deployed anywhere.

### Deployed, the same evening

Five commits on `integration/master-roadmap`, fast-forwarded `f7373ba..a11a4c4` to
`origin/staging` with no force at any point. `origin/main` re-read afterwards and still
`31383a97eb8e000f9189913b255af4da22bf3a26`.

The order was the one `PEVVY_PRODUCTION_RELEASE_PACKAGES.md` prescribes for RP-4, and it
was followed because it is the order that works rather than the order that happened:
migrations → Edge Function → frontend → verification.

| Step | Result |
|---|---|
| Dry run | named exactly the six expected files, nothing else |
| `db push` | all six applied, each self-check passing. Ledger **175 / 175, zero drift** |
| `functions deploy customer-messages` | deployed. A POST with no bearer answers **401**; with a wrong bearer, **401**. No runner secret is set, so nobody can drive it |
| Frontend | pushed at `a11a4c4` |
| Hosted behaviour | **36 of 36** against the deployed bodies |

**The hosted check wrote nothing.** Every writing step ran inside one transaction ending in
ROLLBACK, in a `finally` so it happened on any path. Afterwards: 0 queued messages, 0
fixtures, the agency's original 9 rentals.

**Two bugs surfaced during it, both in the verification script and neither in the
product.** It inserted a rental already in the `reserved` state, so the lifecycle trigger
did not fire — and the trigger is right: a row that arrives reserved was not confirmed by
anybody, and a message saying "your booking is confirmed" would be the product inventing
an event. It also set a rental active without a pick-up time, which the status machine
refused. Both were fixed in the script. Neither schema was touched to make a check pass.

**What the hosted run proved that the suite could not**, because the bodies are the
deployed ones rather than a replay: assigning money changed no total (11,200 → 11,200)
while the booking's paid figure rose; a reversal left both decisions on the record and
netted to nought; a corrected reading posted −3,900 beside an original 13,650 that was
left standing and **left the discount figure at nought**; and the distance charge was
reported once, 9,750.

### The continuation arrived a second time, byte-identical

The WP5A-DEP-01 continuation was received again, unchanged — 3,011 bytes, SHA-256
`ee44bb95d5ca664e391ee0ebb78064461a169045a8eb98b13943a5b05405c289`, the same file already
archived under `Roadmap/Prompts/`. The state was re-read rather than recalled: HEAD and
`origin/staging` both `a11a4c4`, `origin/main` still `31383a9`, clean tree, 175 migrations.

**Re-running the work would have been wrong, and so would reporting completion with a hole
in it.** `PEVVY_MASTER_ROADMAP_COMPLETION_AND_RELEASE_READINESS_REPORT.md` §8 listed
`deposit_released` as deliberately unfinished: a
message kind defined, worded, rendered and tested, with nothing able to queue it. The
reason given — that the deposit release path belongs to WP4 and should not be modified as
a side effect — was half right. The conclusion was not. WP10's capabilities name
"deposit-related communications where appropriate", and `rental_deposit_releases.settled_at`
is already the moment the money goes back, so an AFTER trigger reads the row and modifies
no deposit function, constraint or policy at all.

`20261203101300` adds that trigger and nothing else. The release and not the deduction,
because a deduction already reaches the customer through the charge, the invoice and the
receipt; at settlement and not at authorization, because an authorization can be cancelled
and a message about one would be telling the customer about an intention.

**And a guard so it cannot happen again**: a test enumerates `customer_message_kind` and
fails on any value no `app` function mentions. It would have caught the original gap.

`20261203101300` applied the same evening. Ledger **176 / 176, zero drift**; pushed
`a11a4c4..9081e54`, `origin/main` re-read and still `31383a9`. Hosted verification **5 of
5** against the deployed trigger, inside a transaction that rolled back — an authorization
alone queues nothing, settling queues the message, and no payment receipt appears beside
it. Evidence: `evidence/hosted-deposit-message-2026-12-04.txt`.

**The build artifact hashed identically to the previous one** (206 files, SHA-256
`13763b0a…`), which is the evidence that this change ships nothing to the browser.

**And the gate caught me.** The baseline was recorded as 5,215 when five new tests make it
5,214 — I counted my own additions wrong. The run reported the discrepancy and refused;
the baseline was corrected and the gate re-run against the completed report. That is
precisely the failure it exists to catch, and it caught it before the commit landed.

### MP-015 triaged properly, and it was worse than recorded

The directive asked for investigation before the freeze, and the investigation changed the
answer twice.

**The entry named the wrong function.** `public.maintenance_actual_cost`, not
`maintenance_actual_cost_minor`. A defect entry that names a function that does not exist
is one nobody can act on.

**The severity was wrong, and wrong in a specific way**: LOW was recorded on the
assumption that mixed currencies were a case most agencies would never hit — an assumption
nobody checked. Checking it took three reads. `expenses.currency` is `not null` with no
tie to the agency or vehicle; the expense form renders it as free text validated only as
three letters; and neither `maintenance_link_expense` nor
`app.guard_maintenance_expense_link` mentioned currency. **Reachable from the product's
own screens.**

**And the product had already written the requirement down.**
`src/features/maintenance/api.ts` asserted *"a record's costs are in the record's currency
in every case this product can produce"* while nothing enforced it. That settles the
classification the directive cares about: an unmet existing requirement, not a new
feature.

**The fix is smaller than the one this register proposed.** The original proposal was a
new `maintenance_cost(uuid)` returning one row per currency — the `incident_cost` shape.
Correct, and the larger change. `maintenance_records.currency` already exists and is
`not null`, so holding the costs to it makes the existing `bigint` correct by
construction: no signature, no caller, no screen, nothing converted.

**Both functions were rebuilt from their live definitions and diffed** before being
written into the migration. The diff showed exactly one added block in each. Five of the
fourteen new tests assert the invariants `20261128130000` added, because a rebuild that
gains a currency check and loses a vehicle check would pass every test about currency and
silently undo a previous remediation.

**The consumer audit found one more affected reader and six safe ones.**
`fetchMaintenanceCostsByRecord` shares the defect's assumption and is fixed by the same
change. `fetchMaintenanceSpend`, `report_fleet_performance`, `report_expense_breakdown`,
`incident_cost` and the CSV exports all group by currency already — several of them saying
why in their own comments.

### And the rebuild dropped a line that exists in no file

The MP-015 migration's first attempt rebuilt `public.maintenance_link_expense` from
`20261125110000`, the migration that creates it. **That is not its deployed definition.**
`20261128110000` patches the function at runtime with a `regexp_replace` over
`pg_get_functiondef()`, inserting `perform app.billing_require_write(v_m.organization_id);`
after its first role check. No migration file contains that line.

The rebuild therefore removed the subscription gate, and it would have stayed removed:
that migration skips any function already mentioning `billing_require_write`, so rerunning
it would not restore the line. A billing-restricted agency could have gone on attaching
costs to maintenance records.

`billing-restricted-access.test.ts` caught it — the structural case that enumerates every
definer write path which neither calls the gate nor appears in the exemption list. It
expected `[]` and got `['maintenance_link_expense']`.

The function was then re-read from `pg_get_functiondef()` **against deployed staging**,
which is the only source holding the patched body, and the rebuild diffed against that:
one added block, gate intact. The trigger was checked the same way and its deployed body
is byte-identical to its migration, so only the one function was affected.

**This changes the house rule.** "Rebuild from the live definition" has meant "find the
migration that last wrote it". That is wrong wherever a later migration *patches* a
function instead of replacing it, because then no file holds the live body. The only
reliable source is `pg_get_functiondef()` on a database with the whole history applied.
The migration's self-check now asserts the gate is present, so the next attempt fails at
deploy time rather than at review time.

### Staging acceptance baseline frozen

`20261203101400` applied; ledger **177 / 177, zero drift**, and the migration raised **no
anomaly warning** — staging holds no wrong-currency link. Pushed `9081e54..a39e69d`;
`origin/main` re-read and still `31383a9`.

Hosted verification **8 of 8** against the deployed bodies, inside a transaction that
rolled back: the trigger and the function both check currency, the four earlier invariants
survive, a wrong-currency link is refused naming both currencies, and the figure is 25,000
rather than 1,024,999. The deployed function was then re-read and carries **both** the
billing gate and the currency check.

Canonical chain **244 files, 5,228 tests**, gate passed; build 206 files, SHA-256
`801d67ac`. The artifact hash changed from the previous build, which is right — the
picker's currency filter is frontend code.

**Baseline frozen at `a39e69d`.** Customer communication delivery remains disabled, with
no runner secret and no allowlist; production deployment remains prohibited.

---

## 2026-12-05 — one way to price a car, and the view that was lying about it

The owner reported four defects and, separately, decided the five-model pricing
architecture should go. The directive was explicit that simplification must not be assumed
to fix the defects, so the causes were found first.

### Three of the four were one defect

`public.vehicle_fleet` — the view every screen reads a vehicle through — never selected
`pricing_model`, `base_charge_minor`, `distance_rate_minor` or `included_distance`. A
second view, `vehicle_fleet_pricing`, did. `src/types/database.ts` declared all four as
**non-optional** on `VehicleFleetRow`, so TypeScript was certain of four fields the
database never sent, and `undefined` travelled everywhere a number was expected.

`pricingModelUses(undefined).dailyRate` is false, so `normalisePricingTerms` cleared the
day rate it had just been handed. A $30 vehicle quoted at nothing (UAT-003, UAT-004), the
edit form reopened blank and saved the blanks back (UAT-001), and the fleet list looked
fine because it reads a different query. One cause, three symptoms, MP-016.

**Why 5,228 tests passed over it.** Every fixture built the fleet row as an object literal
with the fields filled in, because the type said they were there. Nothing asked the
database what the view returns. `supabase/tests/view-contract.test.ts` now does, against a
replayed schema.

### The withdrawal, and two defects it created before it landed

`20261205100100` refuses `base_distance` and `base_included` for anything **new**, on
vehicles and on rentals, and leaves every existing record alone. Its first draft refused
converting a booking lead on a vehicle that still carried those terms — a withdrawal
turning into a breakage, caught by `public-booking-request.test.ts`. The branch that
permits a *hire* of a vehicle whose own terms already say that was added, with the test
that `new.vehicle_id` cannot be written literally in a function serving two tables: plpgsql
resolves a record's fields when it compiles the branch, so it is read through `to_jsonb`.

`20261205100200`'s first draft required `daily_rate_minor > 0` of every published vehicle,
which would have silently un-published every historical starting-charge vehicle — a
capability `20261203100600` had granted two days earlier. It now asks for a price in
whichever field that vehicle's own arrangement quotes from. Both were caught by the suite,
neither left the tree, and both are written down (§7, §8 of the report).

### UAT-002, and the switch nobody could click

`AppError` now carries a field; `toFieldError` reads it; the form puts a refusal from the
server on the box that caused it and focuses it. Writing the test for that found MP-021:
`Switch` did not consume `FieldContext`, so a switch inside a `Field` rendered a label
pointing at nothing. `getByLabelText` could not reach the control for the same reason a
screen reader could not.

### Nothing restored, nothing rewritten

Whether earlier pricing configurations were silently overwritten is **not determinable** —
there is no vehicle change-event table. The destructive read-back is proven (MP-018) and
the damage is not. No record was restored or rewritten, and the published-price constraint
is `not valid` so existing rows are counted and reported rather than changed.

### The chain, the deployment, and what the deployment found

Canonical chain **249 files, 5,280 tests**, gate passed; artifact 206 files, SHA-256
`94769b04e02e052d5cf067e648e2e6e0b7329f65ce16d7d42818815f64db47f1`. Real PostgreSQL
concurrency **23 / 23** — run because the withdrawal guard adds a trigger to `rentals`,
which is the table `rental-creation.concurrency.test.ts` races against. Its first attempt
failed with no Docker daemon; that is an environment failure and is recorded as one.

Ledger **180 / 180**, zero drift, no anomaly warning. Hosted verification **11 of 11**
against the deployed bodies inside a transaction that rolled back. Pushed
`a39e69d..9b6d71e`; `origin/main` re-read and still `31383a9`.

**Two things the deployment established that nobody had checked.**

**RNT-2026-00010 is not on staging.** Staging's rentals are RNT-2026-00001 to
RNT-2026-00009, read in full. The earlier census that counted three zero-total rentals in
"the QA tenants" counted it on the strength of the owner's report; the register and the
report are corrected. It was not modified and could not have been, and where it does exist
was not determined, because production was not accessed.

**A chunk hash is not a deployment check, and I treated it as one.** The staging site
serves entry chunk `index-CFs-b1Fd.js` where this machine's build produced
`index-CdC7irhL.js`, and I wrote that up as a deploy that had not landed — in the report,
the matrix, the checkpoint and the acceptance plan. It had landed. Hostinger builds from
source with **its own** environment values, so the two chunks that embed them hash
differently; everything else is the same build.

What settles it is content. The deployed `VehicleForm-DgWJyPtU.js` is the same length as
this build's `VehicleForm-Cp6WKJuJ.js` with **15 differing characters**, all inside
imported chunk names, and it carries *Distance is unlimited*, *Included each day* and
*Charge for each additional*. `RentalNewPage` likewise, 53 characters, same story.
`errors-DeBflMGM.js`, `vehicle-pricing-C45i7RyE.js` and `distance-pricing-CGtUsBJN.js` have
**identical filenames** to the local build, and the errors chunk carries the withdrawal
message with `dailyRate` and `excessRate` — UAT-002's field mapping, deployed.

The caution was not misplaced: the previous checkpoint recorded a frontend pushed at
`9081e54` while the site served `c474f0a`, so the halves really do come apart. The error
was reaching for the cheap signal instead of the one that answers the question.

**New baseline frozen at `9b6d71e`.** Customer communication delivery remains disabled;
production deployment remains prohibited and did not occur. **WP5A is not owner accepted**,
and its five-model requirements are **superseded, not passed**.

---

## 2026-12-05 — WP7 payment allocation and distance charge display

**Two defects from the owner's authenticated manual staging acceptance.** The $24.00
"Assign Money" failure (**MP-022**) and a distance charge reading *"300 km at 190 per km"*
(**MP-023**). Both registered, root-caused, corrected, tested, deployed to staging and
verified there. New baseline **`01ea275`**, `origin/staging` fast-forwarded
`9b6d71e..01ea275`.

**MP-022 was not the invoices, and the $24.00 was genuinely not available.** The directive
said the $252.00 outstanding was correct and asked that the availability of the payment be
verified rather than assumed. It is correct, and the payment was not available. Two figures
were answering "how much of this payment is available": `unallocated_minor`, which is a
property of the payment and was right, and what `payment_allocate` actually spends, which is
the **customer's account**. Money leaves that account by three paths that write no
allocation row — applied to a booking, paid back out, moved between bookings — and after any
of them a payment still reads fully unassigned while the account holds nothing. Mary Jane's
three $24.00 rows net to nought in USD. `app.payment_is_allocatable` mirrored four of
`payment_allocate`'s five refusals, and its own comment claimed it mirrored them all.

`payment_allocate` was **not** changed. It was right; it was never being asked the same
question the screen was asking. The screen now asks it, via `app.customer_account_minor` and
a new `payment_ledger.allocatable_minor`, with a fifth status `spent_elsewhere`.

**The second half of MP-022 is the one worth remembering.** Every refusal along that path is
raised with errcode `23514` and every one is already a sentence written for the desk —
several carrying the figure that matters. None was in `CONSTRAINT_MESSAGES`, so all of them
arrived as *"Some of the values entered are not valid. Check the highlighted fields."* The
database had been explaining itself correctly the whole time, into a layer that threw the
explanation away. Seventeen sentences are now mapped, each with the field it belongs to.

**MP-023 is a layering mistake, not an arithmetic one.** Two SQL functions concatenated
`distance_rate_minor` into the line's description, and that column holds minor units. The
fix is not to format money in SQL: `public.currency_code` is an open ISO 4217 domain, so the
database cannot know a currency's exponent without a hand-maintained table of every currency
on earth, and `src/lib/money/money.ts` derives it from `Intl` for exactly that reason. So the
database stopped putting money into prose and the presentation layer composes the sentence.

That choice is also what let the owner's existing record be repaired **without touching it**.
The stored description on RNT-2026-00011 still reads `300 km at 190 per km`; the screen,
the contract and the invoice read `300 km at $1.90 per km`, composed from `quantity`,
`unit_amount_minor` and the currency. No reversal, no recreation, no rewritten snapshot, no
reissued contract — which is what the directive required.

**A test that went green for the wrong reason.** The first draft of
`payment-allocation-availability.test.ts` shared one customer across its cases. Account
balance accumulated as earlier tests threw before their outbound leg, and two refusals
stopped refusing. Each test now takes a fresh customer. Recorded because a suite that passes
for the wrong reason is more dangerous than one that fails.

**The dialog tests reject a PostgREST-shaped object**, not a hand-built `AppError`. An
`AppError` constructed in the test would skip `toAppError` and `CONSTRAINT_MESSAGES` — the
very mapping under test — and would have passed before the fix.

**Owner UAT records, proved preserved.** RNT-2026-00008, RNT-2026-00011, RNT-2026-00012,
INV-00003, INV-00004 and the $24.00 payment were read before any change and again after
deployment. The two readings are identical, `updated_at` included, and
`payment_allocations` holds **zero rows** both times — which also answers the requirement
that failed attempts write no partial records, for the owner's own attempts as well as
future ones. Every write performed during this work ran on fixtures or inside a transaction
ending in `ROLLBACK`.

**The frontend check was done by content from the start**, applying what 2026-12-04 taught:
`PaymentsPage` is deployed under a different hash and is identical once chunk-hash
references are normalised, the only raw differences being two import filenames.
`errors-Si5wXzct.js` and `charge-description-X1ngNbpl.js` are byte-for-byte identical.

**Found and deliberately not fixed:** four Edge Functions are not deployed to staging
(`account-closure`, `account-closure-notice`, `gps-provider`, `mfa-reset`). Pre-existing,
unrelated to this package, and out of its scope — but a real gap, raised for scheduling.

**Not claimed.** No production change; production deployment is not authorized and did not
occur. Nothing here is authenticated manual acceptance. **WP7 payment allocation remains
pending owner acceptance until a successful allocation *and* a reversal have been manually
validated, and the distance charge display defect remains pending owner verification of the
corrected currency formatting.**

---

## 2026-12-05 (later) — MP-024, and a defect this programme shipped

**The owner found it hours after the MP-022/023 deployment.** After allocating $84.00 and
reversing it, "Still to assign" listed the $84.00 twice — $168.00 of apparent assignable
funds against an account holding $84.00. New baseline **`a20fac3`**, `origin/staging`
fast-forwarded `01ea275..a20fac3`, staging ledger **183 / 183**.

**This one is ours, and the record says so.** MP-022 gave `payment_ledger` an
`allocatable_minor` computed per row as the lower of that row's unallocated amount and the
customer's account balance. Each row is asked "how much could you spend" in isolation and
each truthfully answers "all of it". For one receipt that is right; for N receipts on one
pool it reports the pool N times.

**The MP-022 report contained a paragraph describing exactly this**, under "A note on the
shared pool", arguing it was "the honest answer for a pool" and that dividing the pool
"would be inventing an allocation nobody made". A test asserted it. The migration's comments
defended it. It was wrong on both counts: the screen is a *list*, and a list whose rows each
name the whole balance reads as a list of separate monies; and dividing the pool is not
inventing an allocation, it is deciding which row *displays* the claim — which the list was
already doing, by giving the claim to every row at once.

That paragraph has been **corrected in place** in the MP-022 report and in the defect
register, with the original text quoted so the correction is legible rather than silent. The
test that asserted it is rewritten to record what the premise cost. **A described defect is
an open defect**, and MP-022 should not have been marked resolved while it stood.

**It also grew with use.** A reversal is recorded as a compensating pair of payment legs
rather than by deleting the original — deliberately, because that is what keeps the receipt,
the allocation and the reversal reason on the record. So every allocate-and-reverse cycle
added one more receipt claiming the whole balance. One cycle showed the pool twice; three
would have shown it four times. A regression test now runs three cycles and holds the figure
at $84.00.

**The correction is an invariant, not a patch.** Receipts draw on the balance oldest first by
`paid_at`, so the sum of `allocatable_minor` over a customer and currency *equals* that
customer's account balance. That property is what the screen needed all along and what these
migrations had never stated. It is asserted by the migration's self-check, by every
regression test after every movement of money, and on staging across **every** customer and
currency — 4 reconciled, 0 mismatched, worst overstatement 0.

**`is_allocatable` is now a reading of `allocatable_minor`**, not a second expression
answering the same question. Two expressions answering one question is how MP-022 happened;
the same mistake is not left in place twice.

**The migration's self-check earned its keep.** The first draft ordered receipts by
`created_at, id`. The two legs of a reversal are written in one transaction and share a
`created_at` to the microsecond, so the order fell through to a random uuid and the list
could reshuffle between two readings of unchanged data. The self-check failed on it before
anything was pushed. Ordering by `paid_at` first — the date the desk sees — fixed it.

**Nothing was deleted to make the figures agree.** Every receipt keeps its row, its amount,
its `unallocated_minor` and its history, and still appears in the payment list — now with a
sixth status, `counted_elsewhere`, and a dialog that says the balance is offered on an
earlier receipt rather than that it has gone. `payment_allocate` and the credit functions are
untouched: the database's refusals were correct throughout and it would never have spent
$168.00.

**Observed and not fixed:** `customer_account_minor` nets every off-booking payment while
`payment_is_allocatable` excludes deposits, so an off-booking non-`rental_charge` payment
would sit in the balance unclaimable. Pre-existing, unreachable through the application
(`customer_record_credit` writes `rental_charge` only), and zero such rows on staging —
checked. Recorded rather than fixed, under the instruction not to widen scope.

**Not claimed.** No production change; production deployment is not authorized and did not
occur. Nothing here is authenticated manual acceptance. **MP-024 is pending owner
verification, and WP7 payment allocation remains pending owner acceptance.**

---

## 2026-12-05 — WP6A and WP7A, and the defect the audit turned up on the way

The owner's consolidated directive asked for the Invoices and Money screens to be rebuilt as
structured financial tables, explicitly *"a targeted UI/UX enhancement package, not a
financial architecture redesign"*. One line of §5 asked for something else: *"Investigate
the previously observed Void actions on allocation-related payment entries. Confirm that
these cannot bypass controlled allocation reversal or corrupt financial balances."*

**They could.** That audit is MP-025, and it was done first, before any screen was touched,
because it was the only item in the package that could take money off the books. A probe on
a fresh database voided the booking leg of a live allocation and watched $84.00 leave the
customer's account, leave the booking, and remain recorded as allocated against both the
source receipt and the invoice — no reversal row, no reason, no compensating legs. The
register carries the evidence and the fix. It is pre-existing: neither MP-022 nor MP-024 put
it there.

**The fix is an invariant, not a flag, and that was forced rather than chosen.** An
allocation's payment legs carry no link back to the allocation, because
`customer_apply_credit` writes them before `payment_allocate` has a row to point at. A
provenance column added today would be null on every record already written, the owner's
acceptance records included. Four invariants over what is already recorded guard every row
of every age; the limit — they read totals, not provenance — is written down in the
migration, in the register and in the report rather than left to be discovered.

**What the screens needed that did not exist.** `rental_invoice_detail` already works out
where one document stands; a list of twenty-five needs the same answer twenty-five times,
and twenty-five round trips give twenty-five answers read at twenty-five instants.
`public.invoice_ledger` is that function's own arithmetic lifted to a set, and the
migration's self-check holds the two to each other on fixtures rather than trusting that it
was copied correctly.

**The difficulty was attribution, which the directive named.** *"Do not attribute
rental-level outstanding balances to individual invoices where the financial records do not
support that attribution."* An allocation names an invoice; a payment names a booking. A
booking with one issued invoice leaves no ambiguity and reads exactly as it always has. A
booking with two does, so only allocations count there, and the view says which rule it used
in `settlement_basis` so the screen can say so too. That can read as unpaid where money has
in fact been received — the honest answer rather than a confident wrong one.

**Agency totals come from the database, never from the page.** `invoice_summary` and
`money_summary` group by currency and read the whole view. Both directives forbid adding two
currencies together and forbid totalling the visible page; a function that reads the view is
the only way to satisfy both at once.

**Transaction type is classified only as far as the records support it.** WP7A asks to
distinguish cash from internal movements including allocations and reversals. The records
carry no provenance for an allocation's legs, and matching on the `notes` text would be
inference dressed as fact. What is structurally knowable is labelled; what is not is said
plainly in the report.

### 2026-12-05, later — the staging build failed, and why that was useful

The first push of WP6A/WP7A (`f22edbf`) was refused by the Hostinger build:

```
src/features/invoices/components/invoice-table.test.tsx(108,3): error TS2322:
  Type 'HTMLElement | undefined' is not assignable to type 'HTMLElement'.
```

The local typecheck that preceded the push was `tsc --noEmit -p tsconfig.json`. It printed
nothing, and nothing is what it checked: the root `tsconfig.json` is a solution file holding
only `references`, so that invocation compiles no files. `npm run typecheck` is `tsc -b`, and
the deploy runs it cold from a fresh clone, which is why the deploy found what the local run
could not.

Fixed in `309c417`: the helper reads the ninth cell through a guard that reports how many cells
the row actually had. `tsc -b --force` then exits 0, lint stays at 0 errors, formatting is
clean, and the invoices suite passes 4 files / 57 tests.

**Recorded as a process finding, not just a typo.** A verification step that cannot fail is
worse than none, because it gets written down as evidence. The report, the validation matrix
and the execution state have all been corrected rather than quietly adjusted, and the rule is
to run `npm run typecheck` rather than a hand-written `tsc -p`.

## 2026-12-06 — consolidated WP6A / WP7A / MP-025 execution

Implemented in `E:\pevvy-master-integration` on `integration/master-roadmap`.
The customer financial summary now reads the WP5 rental deposit position;
invoice and Money surfaces expose the requested settled/outstanding/payment
context and currency filtering; and direct authenticated UPDATE access to the
payment tables is removed in favor of guarded controlled RPCs. The linked
staging migrations applied successfully. Local suites, typecheck and lint
passed. The staging frontend build was stopped by its required-environment
guard, so browser UAT and owner acceptance remain pending. Production was not
accessed.

## 2026-12-06 — owner acceptance closure and WP8 handoff

The owner confirmed MP-025 PASS on staging for TEST MARY / RNT-2026-00016 / USD:
$200 collected, $50 refunded to $150 held, then $150 refunded to $0 held, $200
total refunded, both authorized refund records Paid, Refunded in full status,
unchanged $270 outstanding and no deposit-to-settlement contamination. WP6A and
WP7A UI improvements were also confirmed PASS. Owner records were preserved and
the accepted deposit remediation/interface design was not repeated or redesigned.

Technical closure completed with 261 test files / 5,463 passing tests, current
test baseline, typecheck, lint, 8/8 dedicated MP-025 tests, authenticated
financial-table write rejection and controlled-RPC verification. Migration
`20261206100200_financial_write_boundary_closure.sql` applied to staging. The
Master Roadmap now proceeds to WP8 — Financial Reporting and Vehicle
Profitability. Production remains unauthorized.

## 2026-12-06 — MP-026 invoice lifecycle remediation

Investigation confirmed that duplicate issuance was the expected one-live-
invoice protection with an unhelpful generic 23514 presentation. The invoice
ledger already provided the authoritative document, credit and settlement
projections. The MP-026 migration retained those rules and strengthened the
existing RPCs: manager-only credit/Void authorization, paid/allocation/credit
guards, bounded credit amounts, idempotent credit retries and rental locking
for Void settlement checks. The Documents tab now consumes the ledger to hide
duplicate issuance and ineligible actions and to display settlement state.

Focused evidence: rental invoicing 47/47, invoice panel 15/15, TypeScript PASS.
Migration parity was checked against staging and only
`20261206100300_mp026_invoice_eligibility.sql` was applied. Post-change
regression evidence is a canonical 261/261-file, 5,463/5,463-test run whose
built-in reconciliation reported every file ran, the report was consistent and
the baseline was accounted for. Real PostgreSQL concurrency passed 23/23 for
the existing suite and 3/3 for MP-026. A guarded
staging build produced 208 files with SHA-256
`cf90be8bfc47c5ba9fd9926ce6a42b61b95a945780e854125bcb83b440ab4bf89`.
Responsive browser certification, staging deployment/runtime provenance and
owner acceptance remain open. The authorized staging ref was pushed at
`080db67`; the staging URL returned HTTP 200 but still served the prior
`index-B1PhpCUR.js`, so exact source-to-deployed provenance is not established.
No owner record was changed; MP-025, WP6A and
WP7A acceptance records remain preserved. Production was not accessed.

## 2026-12-14 — MP-026 final international taxation owner acceptance

Owner-reported manual staging UAT passed all eight targeted taxation document requirements for deployed source `ee6653a8175f295a4c236824215049b04b96eb83`. RNT-2026-00027 charge/reversal, selective taxation and extension; INV-00041 and INV-00042; and fresh RNT-2026-00028 / INV-00043 invoice, agreement and CRN-00028 checks are consolidated in `Roadmap/Reports/PEVVY_MP026_INTERNATIONAL_TAXATION_FINAL_OWNER_UAT_ACCEPTANCE_REPORT.md`. INV-00042 registration behavior is recorded as observation consistent with frozen snapshots, not as database-verified. No new defects; 8/8 acceptance items pass. MP-026 CLOSED; International Taxation COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED. Production NOT AUTHORIZED; Terminal 2 Marketing ON HOLD; WP8 GATED; DR-D awaits authorization.
