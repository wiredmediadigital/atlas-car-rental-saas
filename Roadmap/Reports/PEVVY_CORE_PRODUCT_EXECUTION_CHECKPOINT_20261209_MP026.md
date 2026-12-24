# Core Product Execution Checkpoint — MP-026

## ⚠ SUPERSEDED FOR CURRENT STATE - 2026-12-24 (night)

This checkpoint is **historical**. The current execution state is
`Roadmap/Handover/Claude/PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261224.md`.

In brief: **Wave 1 is accepted (D-1) and deployed** at `8fcc1aca481f5c697229f3020550224a174f1434`
with 220 migrations applied. **Wave 2 is certified, independently reviewed and NOT deployed** -
application successor `a8335dec726c4915335d4735a4967beea394fe7b` (CI 11/11, run 51676375340,
323 files / 6,512 tests) and maintenance-gate successor
`533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d` (CI 11/11, run 51676486929, 324 / 6,514), with
**13 migrations pending** against staging's 220. Release is gated on a separate explicit
authorization naming both exact SHAs.

---

## 2026-12-21 — Wave 1 locally certified candidates; staging authorization pending

Wave 1 is implemented and technically certified on integrated C1-based candidate `0583840d3fa539ea22942ee8b1b92e547571e876` (`codex/wave1-integrated-c1`, clean candidate worktree). It is not on the shared staging branch and has not been deployed. Final evidence: 304/304 canonical files and 6,237/6,237 tests; inventory guard PASS; native PostgreSQL 8/8 concurrency files and 74/74 tests with 217-migration replay; TypeScript PASS; ESLint zero errors and 17 warnings in untouched files; format/whitespace PASS; guarded 222-file artifact SHA-256 `fa6ce65523151944fe4eddcab251acaa280878a3f233ce3207795f7aaab18f16`. The deployed C1 base remains `2c4def5666582f2edd61794f0aa58e9091ddb796` with 216 migrations; RNT-2026-00043 financial UAT passed for the demonstrated scenario, while formal C1 acceptance remains pending.

Candidate introduces one forward-only deposit/lifecycle guard migration (`20270101100000_wave1_deposit_integrity.sql`, SHA-256 `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996`). UX scope is responsive Optional Products cards, like-for-like invoice comparison, and an advisory four-stage Rental Details indicator. Webhook scope is regression tests only; historical staging 500 root cause remains unestablished. Exact source identity, screenshots, warnings, and final counts are in [Wave 1 implementation and certification](PEVVY_WAVE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT_20261221.md).

Next: request a separate controlled staging release authorization for the A/B candidate, with the migration applied before frontend promotion and established isolation/recovery gates. Authenticated owner UAT is still required. Keep the high-severity billing webhook remediation separate. C1's demonstrated financial UAT is accepted only for that bounded scenario; this does not establish blanket Core security acceptance. F2, C2 deployment/activation, Marketing/Broker, and production remain outside this wave.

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

## 2026-12-18 — `mfa-reset` deployed to staging; remote CI CERTIFIED

Two remote changes, both authorized, both recorded here with their evidence.

### `mfa-reset` Edge Function — DEPLOYED to staging

|                    |                                                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project            | `yeklucfthspvejlkffln` (Pevvy-Staging), confirmed before the command                                                                                |
| Command            | `npx supabase functions deploy mfa-reset` — that slug alone, no `--no-verify-jwt`, no `config push`                                                 |
| Result             | `mfa-reset` **v1, ACTIVE, `verify_jwt: true`**                                                                                                      |
| Function inventory | 10 local, **7 ACTIVE** (was 6), **3 undeployed**: `account-closure`, `account-closure-notice`, `gps-provider`                                       |
| New secrets        | **None.** It reads only `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`, all three already present among the 16 staging secrets |
| Migration          | **None.** No `db push`; the ledger stays at 210 applied / 0 pending                                                                                 |

**Why this was the first function deployed.** Mandatory TOTP is enforced in the database and
applied on staging. With no `mfa-reset`, a user who loses their authenticator has no route
back from inside the product, and an owner cannot reset a member either. It is the highest
severity of the four undeployed functions and the lowest cost — it needed no new secret and
no schema change.

### Security preflight — GO WITH CONDITIONS

No authentication bypass, no tenant-isolation break, no privilege-escalation path. Verified
rather than assumed:

- `verify_jwt = true` is set explicitly for this function in `supabase/config.toml`, and the
  function does not rely on that alone — it re-derives the caller from the verified session.
- **Tenant isolation holds at the implementation, not only at the call site.** The real
  `findMembership` keeps **both** `.eq('organization_id', …)` and `.eq('user_id', …)` filters,
  and runs twice against the same organization — once for the actor, once for the subject.
  This was checked directly because no test asserts it: a single dropped filter would be a
  cross-tenant reset with every unit test still green.
- The request body supplies only `mode`, `recoveryCode`, `subjectUserId` and
  `organizationId`. An `aal` or `role` field in the body is ignored — assurance level comes
  from the verified JWT, role from the database row.
- Authorise-then-delete ordering holds on both paths.
- 64/64 existing unit tests pass.

**Live, non-destructive probes after deployment** — no real account was touched:
`POST` with no `Authorization` → **401**; `POST` with a garbage bearer token → **401**;
`GET` → **405**. Reachable, and refusing.

### Conditions carried forward, stated plainly

1. **C1 — measure post-reset session behaviour on staging before any production
   consideration.** The function removes factors but performs **no session revocation**: an
   access token already minted at `aal2` keeps that claim until it expires. Whether GoTrue
   re-elevates to `aal2` across a token _refresh_ once the factor is gone could not be settled
   from this repository — it is GoTrue's internal behaviour. If it does, the exposure window
   is unbounded rather than one token lifetime, and that would be a **production blocker**
   requiring re-review. Do not promote to production on an assumption here.
2. **C2 — failed attempts are not recorded.** `invalid_code`, `not_permitted` and `no_factor`
   write nothing. Only successes leave a trace, so a grinding campaign and a hostile owner
   probing their roster are both silent. A follow-up change, not a gate on staging.
3. **C3 — a reset is not a revocation.** Any interface copy must not imply that resetting a
   member's factor ends their access. It does not sign them out. Suspension or removal is the
   mechanism for that.
4. **C5 — before production, put a platform or WAF rate limit in front of this route.** Not
   because the codes are grindable, but to bound database CPU amplification.
5. **C6 — a user who enrolled but never generated recovery codes has none**, so self-service
   recovery will always refuse for them. That is a recovery-availability gap, not a security
   one, and it is what pushes people to the owner path.

**On rate limiting, the judgement in full.** There is no application-level rate limiting, and
a wrong code is not consumed. Both confirmed. Quantified: ten codes per user, each ten
Crockford base32 characters over an unbiased 32-symbol alphabet — **50 bits**, a search space
of 32^10, expected guesses around 1.1 x 10^14. The grinder must _already hold the victim's
session_, because self-mode derives the subject from the verified JWT. The recovery code is
the second factor in that scenario and 50 bits is not the weak link. The real cost of the gap
is database CPU amplification and, combined with C2, invisibility. Accepted for staging
without reservation — the alternative is no recovery at all.

### Remote CI — CERTIFIED

Run `50383902605`, commit `fe27bff`, `workflow_dispatch` with `require_staging_build=true`.
All 11 jobs green in 3m18s.

| Gate                                             | Result                                                                                          |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Static analysis — TypeScript, lint, formatting   | success                                                                                         |
| Canonical suite, six shards                      | success                                                                                         |
| Inventory reconciliation                         | `all 276 test files ran, 5676 tests executed, report consistent, baseline accounted for`        |
| PostgreSQL concurrency and full migration replay | success — 8/8 files, 69 tests                                                                   |
| Guarded staging build                            | success — 216 files, SHA-256 `7fc5283b0a4c01ff897baffd4b8f2817033e0be64a93347c21dff4660f0e3bb6` |
| Certification gate                               | `FILES_ON_DISK: 276`, `FILES_RAN: 276`, `TESTS_EXECUTED: 5676`, `STAGING_SATISFIED: true`       |

Two repository configuration names were set to make the guarded build gate run:
variable `VITE_SUPABASE_URL` and secret `VITE_SUPABASE_PUBLISHABLE_KEY`, both the approved
staging values, verified before configuration to be the staging project and a
`sb_publishable_` browser key rather than a service-role or secret key. No value was printed.
`VITE_SUPABASE_ANON_KEY`, `PEVVY_STAGING_BUILD_INTENT` and all four database URL names were
confirmed to remain unset.

**Artifact identity, stated precisely.** The CI artifact hashes to `7fc5283b…`, which is
**not** the `d788bd6e…` of the artifact deployed to staging. That is expected and is not a
fault: the CI branch builds from `fe27bff`, which carries the formatting commit, and two of
those five reformatted files are under `src/` and enter the browser bundle; the CI build also
runs on Ubuntu with Node 22 against a local Windows build. Two differences at once, so from a
single run neither can be isolated. What this run establishes is that a clean runner produces
a valid, guard-passing 216-file staging artifact from `fe27bff`. It does **not** establish
byte-equality with the deployed artifact, and could not — the sources differ. The deployed
artifact's identity rests on the local bit-identical reproduction recorded in the promotion
entry.

Two maintenance notes: the runner now warns that `actions/checkout@v4` and
`actions/setup-node@v4` target the deprecated Node 20, and those actions remain pinned to
mutable major tags rather than commit SHAs.

### Disposable PostgreSQL cluster — released

The cluster on port 5444 was verified to belong exclusively to this workstream — its process
ran with `-D .../scratchpad/pgdata-r43` — then stopped with `pg_ctl … -m fast` and its data
directory removed (71.9 MB). Port 5444 is free. The user's `postgresql-x64-17` service on
port 5432 is a different process, was never touched, and is still Running. PrintTap, Docker
and WSL were not touched.

### Not done, and not authorized

No production access. No `account-closure`, `account-closure-notice` or `gps-provider`
deployment. No migration applied. No real customer or agency owner MFA factor was reset. The
synthetic-account acceptance plan for `mfa-reset` is written but has not been executed.

## 2026-12-18 — DR-D R4.3 staging promotion — APPLIED, DEPLOYED AND VERIFIED

**Current disposition: PEVVY DR-D R4.3 — MIGRATIONS APPLIED TO STAGING AND CERTIFIED CANDIDATE DEPLOYED AND OPERATIONALLY VERIFIED — TARGETED OWNER UAT OUTSTANDING — PRODUCTION UNAUTHORIZED.** This supersedes the locally-certified disposition recorded below. DR-D is **not** closed: deployment is not acceptance. Production `ysnumxtzcgzyabrghxwq` was not accessed. No Edge Function was deployed.

### Release identity

|                                              |                                                                                                                                                                                                                                         |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Certified application source                 | `43d5fcae3986a59fd4e5ca31693f50c07f9b5bad`                                                                                                                                                                                              |
| Promoted commit                              | `2bf0ff7ada8dae0c64c3419b3ae5bc475594de02`                                                                                                                                                                                              |
| Application delta above the certified source | **Zero.** `git diff 43d5fca..2bf0ff7` returns exactly one file, `Roadmap/Reports/PEVVY_CORE_PRODUCT_EXECUTION_CHECKPOINT_20261209_MP026.md`. No file outside `Roadmap/` changed, so nothing that enters the bundle or the schema moved. |
| Previous staging SHA                         | `eb94c5cc11861917b5526a54d65691f967224241`, from a fresh authenticated `git ls-remote` taken immediately before the push, not a cached reference                                                                                        |
| Push                                         | `eb94c5c..2bf0ff7` — non-force fast-forward to `refs/heads/staging` on `wiredmediadigital/atlas-car-rental-saas`                                                                                                                        |
| Staging Supabase                             | `yeklucfthspvejlkffln` (Pevvy-Staging), confirmed the exclusively linked project before every remote command                                                                                                                            |
| Guarded artifact                             | **216 files, SHA-256 `d788bd6e33a38c66c33ff6b0c82268f9aaedd1a298d1934af8f7c3c0d4b44503`** — rebuilt from the promoted commit and **bit-identical** to the certified expectation                                                         |

The artifact reproducing bit-for-bit from a different commit is the evidence that the
documentation delta is genuinely inert: an identical content hash cannot be produced by a
tree whose bundled sources differ.

### Preflight, before any remote mutation

| Check                                                                | Result                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Certified source present and an ancestor of the promoted commit      | PASS                                                                                                                                                                                                                                                                                                       |
| Worktree clean                                                       | PASS                                                                                                                                                                                                                                                                                                       |
| Remote staging branch identity and fast-forward eligibility          | PASS — `origin/staging` an ancestor of HEAD, 13 commits behind, zero divergent                                                                                                                                                                                                                             |
| Fresh authenticated remote head, re-read immediately before the push | PASS — stable across two reads, no competing promotion                                                                                                                                                                                                                                                     |
| Remote migration inventory and parity                                | PASS — **208 applied, 0 pending beyond the two authorized, 0 divergent, 0 remote-only**                                                                                                                                                                                                                    |
| Pending migrations, exact                                            | `20261224100000_mp026_dr_d_r4_3_product_commitment_and_reissue_eligibility.sql` SHA-256 `0dd0efc70842ab886ba93948a6182b58890d4435e098780d6187d37fd92b7237`; `20261225100000_mp026_dr_d_r4_3_commitment_survives_completion.sql` SHA-256 `f19a4e06db1a309a51e392c73aa150e5b03ef08438354123010eef1d4ef4e6fc` |
| Dry run                                                              | PASS — exactly those two, in certified order, zero seeds, zero roles                                                                                                                                                                                                                                       |
| Staging environment identity                                         | PASS — staging URL, `sb_publishable_` key prefix, `VITE_SUPABASE_ANON_KEY` unset, production reference absent. No value printed.                                                                                                                                                                           |
| Data API pre-state                                                   | PASS — anonymous REST `401`; `Accept-Profile: app` returns `PGRST106`, private schema unexposed                                                                                                                                                                                                            |
| Auth pre-state                                                       | PASS — `disable_signup: true`, `external.anonymous_users: false`                                                                                                                                                                                                                                           |
| Exclusive staging slot                                               | PASS — Marketing worktree untouched at `7b7527400fa2ffb461432361181062e29aff4544`                                                                                                                                                                                                                          |
| Forward recovery readiness                                           | PASS — complete `public` + `app` schema snapshot taken from the live database **before** the push (35,581 lines), so the exact pre-change definition of every replaced function is recoverable                                                                                                             |

### Migration-first compatibility, established rather than assumed

Both migrations were inspected for data-definition surface before application. Between
them they contain **no ALTER TABLE, no added, dropped or renamed column, no dropped
table, no dropped function and no type change.** They are four CREATE OR REPLACE FUNCTION
statements with their matching REVOKE/GRANT pairs.

That matters for the migration-first direction specifically. PostgreSQL refuses to change a
function's return type through CREATE OR REPLACE, so the fact that these statements apply
at all is proof that the shape of `rental_optional_product_timeline`,
`rental_invoice_reissue_preview` and `customer_active_rental_returned_at` is unchanged. The
previously deployed bundle therefore could not break against the new schema; the only
behavioural change it can meet is a guard that refuses a removal with a clear message, which
is a refusal rather than a corruption. The window migration-first exists to close could not
open here.

### Applied

Both migrations applied in certified order. Final parity: **210 applied, 0 pending,
0 remote-only, latest `20261225100000`.**

The CLI emitted a warning after both migrations completed — "failed to cache migrations
catalog ... password authentication failed for user cli_login_postgres". This is the
post-push pg-delta catalog **caching** step, not the migration. Both migrations reported
applied, the command exited 0, and the ledger independently confirms 210/0/0. Recorded here
rather than omitted.

### The correction, verified in the live database

The live definition of `app.guard_optional_product_reversal` was read back from staging:

- both branches now test the active-or-completed state rather than active alone;
- **zero** occurrences of the stale active-only predicate remain in that function;
- the cancelled-rental bypass survives verbatim, returning NEW for a cancelled rental;
- the audited correction bypass survives, keyed on `app.optional_product_correction`;
- `public.rental_optional_product_timeline` computes `rental_is_commenced` from the
  active-or-completed state.

This is the defect found during certification — on a completed rental, full-duration
protection and a commenced standard product could both be removed by ordinary reversal,
where both were refused before R4.3 — now closed on staging in both the enforcing guard and
the flag the interface reads.

### Hosted verification

Hostinger rebuilds from the `staging` branch rather than serving the uploaded artifact, so
**the hosted bundle is an independent rebuild of the same source, not the certified artifact
file-for-file. Whole-site byte equivalence is not claimed.** What was established:

| Check                                     | Result                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Served entry                              | `index-BxbIW9yr.js` / `index-Bf6oJa-g.css`, changed from the previously deployed `index-CaINhD72.js` / `index-C2-cBl2Q.css`, consistent with a genuine rebuild of new source                                                                                                                                                                                           |
| **Scoped byte match, optional products**  | `assets/optional-products-D8yQCVeH.js` SHA-256 `7344e951f8b965e0115f75504779a6ac77a4b9285531131e117a322a990d0dea` — **identical** to the certified artifact. This is the chunk carrying the R4.3 optional-product logic.                                                                                                                                               |
| **Scoped byte match, environment**        | `assets/env-B5obPimh.js` SHA-256 `65c22cbdafced51e0abbfa96494df0f8ef0ff3ca7572bc0d712d4777a5378b5a` — **identical** to the certified artifact, and identical to the value verified at the R4.2 release, so the compiled environment configuration is both certified and unchanged                                                                                      |
| **Content equivalence, rental detail**    | the served `RentalDetailPage-CiQ5mqmZ.js` and the certified `RentalDetailPage-Cd_f3V4E.js` hash **identically** once import-chunk filenames are masked. This chunk carries `useRentalCommencement`, the frontend half of the completed-rental correction. Its own filename differs only because the chunks it imports were hashed differently by an independent build. |
| **Content equivalence, customer custody** | the served `queries-CVmIbDKn.js` and the certified `queries-CvFBFxhV.js` hash identically under the same masking, and the served chunk contains `customer_active_rental_returned_at`                                                                                                                                                                                   |
| Project identity                          | staging reference present once in the served environment chunk; **zero** occurrences of the production reference in the served environment chunk or the served entry                                                                                                                                                                                                   |
| Indexing                                  | the `noindex, nofollow, noarchive` robots meta directive is present on the served root **and** on a deep route                                                                                                                                                                                                                                                         |
| SPA fallback                              | `/rentals` returns `200 text/html` and serves the application shell                                                                                                                                                                                                                                                                                                    |
| Asset availability                        | entry `200 application/x-javascript`, stylesheet `200 text/css`, optional-products chunk `200 application/x-javascript`                                                                                                                                                                                                                                                |
| Data API after deploy                     | anonymous REST `401`; `Accept-Profile: app` returns `PGRST106` — private schema still unexposed                                                                                                                                                                                                                                                                        |
| Auth after deploy                         | `disable_signup: true`, `external.anonymous_users: false` — unchanged                                                                                                                                                                                                                                                                                                  |
| Storage                                   | bucket listing reachable; **zero** buckets disclosed to the unauthenticated role                                                                                                                                                                                                                                                                                       |
| Migration parity after deploy             | unchanged at **210 / 0 / 0**                                                                                                                                                                                                                                                                                                                                           |

**robots.txt, stated accurately.** The hosted file disallows Googlebot and allows every
other agent, and it did **not** change across this deployment, so it continues to be
maintained outside the build rather than taken from the artifact, whose own `robots.txt`
allows all agents. Crawling is therefore **not** disabled in general — only Googlebot is
disallowed. Protection against indexing for every other crawler comes from the robots meta
directive, which is present on both the root and a deep route.

### The release exception, recorded

`npm run format:check` fails on five files, and `npm run verify` is consequently red on its
formatting gate. Those five files were last touched on 2026-12-06 by WP6A/WP7A/MP-025, fail
at the pre-work baseline, and were not modified by any DR-D commit. The owner accepted this
as a narrow release exception **for this exact certified candidate only**. The certified
application source was deliberately **not** modified to absorb the correction, because doing
so would have invalidated the artifact identity this release is built on. Remediation is
assigned to a separate mechanical commit outside the release candidate.

### Not verified in this release

- Hostinger's own deployment records remain inaccessible from this session; the rebuild is
  evidenced by the changed served asset hashes and the matching chunk content, not by a
  build log.
- Backup retention and point-in-time-recovery configuration for the staging project could not
  be read with the credentials this session holds. Forward recovery rests on the pre-change
  schema snapshot plus the forward-only migration model, which is sufficient for these two
  migrations because they only replace function bodies.
- Writer quiescence was **reasoned, not measured**. Staging has sign-ups disabled and no
  scheduled job infrastructure (no `pg_cron` in any migration), and CREATE OR REPLACE
  FUNCTION takes only a brief lock, so the exposure is minimal — but no session inventory
  was taken and none is claimed.
- No authenticated application probe was run, no rental or financial record was created or
  altered, and no owner acceptance is claimed or implied by any of the above.

## 2026-12-18 — A. DR-D R4.3 final certification — COMPLETE

**Current disposition: PEVVY DR-D R4.3 — FINAL CONSOLIDATED REMEDIATION FULLY LOCALLY CERTIFIED — STAGING PROMOTION AUTHORIZATION PENDING — FORMAL OWNER ACCEPTANCE OUTSTANDING.** This supersedes the incomplete-certification disposition recorded below. Local certification only; no staging mutation, remote migration, Edge Function deployment, push, deployment or production access occurred.

### Final source identity

|                     |                                                                                                                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worktree / branch   | `E:\pevvy-master-integration`, `integration/master-roadmap`, clean                                                                                                                       |
| Certified source    | `43d5fcae3986a59fd4e5ca31693f50c07f9b5bad`                                                                                                                                               |
| Database correction | `5d37affb3000d2b2e2f17ada81fc1e9a03971931`                                                                                                                                               |
| Frontend correction | `9581006d8c84f1da427be902244936af100eb5f1`                                                                                                                                               |
| Migration inventory | **210**                                                                                                                                                                                  |
| R4.3 migrations     | `20261224100000` SHA-256 `0dd0efc70842ab886ba93948a6182b58890d4435e098780d6187d37fd92b7237`; `20261225100000` SHA-256 `f19a4e06db1a309a51e392c73aa150e5b03ef08438354123010eef1d4ef4e6fc` |
| Staging ancestry    | `eb94c5cc…` confirmed an ancestor of the certified source                                                                                                                                |

### Gate outcomes

| Gate                                      | Result                                                                                                                                                                                                                                                    |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Canonical inventory**                   | **PASS — 276/276 files, 5,676/5,676 tests.** Six sequential batches of 46 files (969 + 886 + 973 + 1,156 + 846 + 846), 37m50s, exit 0. Aggregate reconciliation: _all 276 test files ran, 5676 tests executed, report consistent, baseline accounted for_ |
| **Repository-wide ESLint**                | **PASS — 0 errors**, 14 pre-existing warnings, unchanged                                                                                                                                                                                                  |
| **Native PostgreSQL concurrency**         | **PASS — 8/8 files, 69/69 tests**, 548s, exit 0, on the corrected source. Includes the 17-test lifecycle walk                                                                                                                                             |
| **Guarded staging build**                 | **PASS — 216 files, SHA-256 `d788bd6e33a38c66c33ff6b0c82268f9aaedd1a298d1934af8f7c3c0d4b44503`**                                                                                                                                                          |
| Migration replay                          | **210 migrations, replayed twice** — PGlite in the canonical suite, natively through `psql` in the concurrency harness                                                                                                                                    |
| TypeScript                                | PASS                                                                                                                                                                                                                                                      |
| Changed-file Prettier, `git diff --check` | PASS                                                                                                                                                                                                                                                      |
| Lifecycle walk                            | PASS — 17/17 across the full lifecycle matrix                                                                                                                                                                                                             |
| Repository-wide `format:check`            | **FAILS — pre-existing, see below**                                                                                                                                                                                                                       |

### Why batching was necessary, and why it is not a weaker standard

Two monolithic canonical runs were killed by memory pressure **with no test failure**, which certifies nothing in either direction. `scripts/run-tests.mjs` treats any `--shard` run as narrowed and deliberately skips the every-file-ran gate, so naive sharding would have produced exactly the reduced standard the authorization forbade. `scripts/qa/run-tests-batched.mjs` runs every shard in a fresh process, keeps each report, merges them, and asks the same four questions of the merged report using `scripts/test-files-ran-lib.mjs` itself rather than a copy. The file set, configuration, assertions and baseline are untouched; only the process count changes, and a failing shard stops the run.

### Certification environment

Docker Desktop's daemon was unavailable throughout — `com.docker.service` stopped, the CLI unresponsive, and the hung `docker exec` processes belonging to an unrelated workstream's live deployment, which was deliberately left untouched. The concurrency gate therefore used the harness's own documented fallback, `PEVVY_PG_TEST_URL`, against a disposable cluster initialized for this purpose on **native PostgreSQL 17.12** — the same major version as the pinned `postgres:17` image — on port 5444, isolated from the machine's own PostgreSQL service on 5432, which was not touched. `scripts/qa/pg-target.mjs` still refused anything but a database on this machine. All 210 migrations replay on that path, and it removed the `docker exec` process churn behind the earlier `0xC0000142`, which did not recur.

### One pre-existing failure, reported rather than absorbed

`npm run format:check` fails on five files: `src/features/invoices/components/InvoiceCardList.tsx`, `src/pages/payments/OutstandingTab.tsx`, `supabase/tests/allocation-void-guard.test.ts`, `supabase/tests/financing.test.ts`, `supabase/tests/mp025-customer-deposit-reporting.test.ts`.

None was touched by this workstream — zero commits since `bcdce1b` — and the same files fail at the pre-work baseline. They were last modified on 2026-12-06 by the WP6A/WP7A/MP-025 commit. **`npm run verify` has therefore been red on its own formatting gate since that date.** It is formatting only, with no behavioural effect, and it is unrelated to DR-D; it is recorded here as a separate obligation rather than fixed under a DR-D authorization.

### What remains

DR-D is **not closed**. Targeted owner UAT and a separately authorized staging promotion remain outstanding, and three R4.2 evidence items are still unconverted: the driver-specific early handover refusal is not owner-observed, pre-handover product removal on a Reserved rental is undemonstrated by the owner, and signature pagination is accepted for one fixture only. The R4.3 correction adds exactly one UAT item: on a completed rental, confirm protection and a commenced product can no longer be removed ordinarily, and that the authorized correction pathway still can.

---

## 2026-12-18 — B. Master Multi-Agent Delivery Plan

Planning and read-only dependency analysis only. No feature implementation is commenced by this plan, no branch or worktree is created by it, and no staging or production action is authorized by it. The Marketing worktree was not accessed.

### B.0 What orchestration this environment actually has

Checked rather than assumed, because the authorization asked for exactly that.

| Capability                                      | State                                                                                      | Use in this program                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Subagents (`Agent` tool, many specialist types) | **Available.** Two read-only planning agents produced the inventory and CI analysis below. | The unit of parallelism. Each runs in its own context and reports back. |
| Isolated worktrees for agents                   | **Available** (`isolation: "worktree"`), alongside 22 existing `git worktree` checkouts.   | Branch and worktree ownership per role.                                 |
| Peer-session messaging                          | **Available.** Two idle peer sessions exist, both other projects.                          | Not used; out of scope.                                                 |
| Scripted multi-agent workflows                  | **Present but gated** behind explicit per-invocation owner opt-in.                         | Not used without a direct instruction.                                  |
| Agent teams                                     | **NOT enabled.** No teammate roster exists.                                                | The plan must not assume it.                                            |

So the program is: one orchestrating session, specialist subagents on owned branches, and a human gate at each wave boundary. Nothing here depends on experimental functionality.

### B.1 Verified remaining feature inventory

Reconciled against the authoritative documents, with later dated sections superseding earlier ones, and spot-checked against source. **Four corrections to the starting list are load-bearing:**

- **Customer communications and public booking are not unbuilt.** WP9, WP10 and public booking were built, migrated and deployed to staging on 2026-12-04 (frozen baseline `a39e69d`, ledger 177/177). What is outstanding is **owner acceptance**, not implementation.
- **"4 of 10 work packages" is stale** and must not be quoted; it predates the December completion program.
- **WP8 is GATED, not active.** The 2026-12-06 "WP8 activation" text was explicitly revoked on 2026-12-11 and every entry since repeats GATED.
- **Three workstreams were missing from the list:** DR-C2 jurisdictional document compliance, customer analytics, and the platform/release obligations register.

| #   | Workstream                                                                                       | Implementation                                | Deployment                                   | Owner acceptance                | Authorization                  | Parallel-safe?                                       |
| --- | ------------------------------------------------------------------------------------------------ | --------------------------------------------- | -------------------------------------------- | ------------------------------- | ------------------------------ | ---------------------------------------------------- |
| 1   | **DR-D R4.3 optional products lifecycle**                                                        | Implemented; local certification incomplete   | Staging behind local (208 vs 210 migrations) | Partial — 3 evidence items open | Promotion NOT authorized       | **No — exclusive**                                   |
| 2   | **DR-A customer rental eligibility**                                                             | **Not started** (verified absent from source) | —                                            | —                               | Deferred; needs scope approval | Partial — only after the migration tip is frozen     |
| 3   | **WP8 financial reporting / profitability**                                                      | Substantially exists; new work unstarted      | Reporting migrations on staging              | Not accepted                    | **GATED**                      | Yes, read-model work                                 |
| 4   | **WP6/7/9/10 acceptance campaign**                                                               | Built                                         | Staging                                      | **Not accepted — 4 named gaps** | Production prohibited          | Yes (owner testing); no for the WP7 screen remainder |
| 5   | **Deferred document compliance** (DR-C2, finding G, PDF visual acceptance, signature pagination) | Not started / deferred                        | —                                            | —                               | Deferred                       | G and PDF evidence yes; DR-C2 no                     |
| 6   | **Fleet and vehicle enhancements**                                                               | Proposed backlog                              | —                                            | —                               | Not authorized                 | **Yes — best first candidate**                       |
| 7   | **Rental operational policies**                                                                  | Proposed backlog; extend-only                 | —                                            | —                               | Not authorized                 | Yes if additive; no near handover                    |
| 8   | **Public booking catalogue integration**                                                         | Deferred                                      | Existing flow deployed                       | Live submission never executed  | NOT authorized                 | **No** — convergence of DR-A and DR-D                |
| 9   | **Customer analytics**                                                                           | Proposed backlog                              | —                                            | —                               | Not authorized                 | Yes, read-only                                       |
| 10  | **Marketing release candidate**                                                                  | Separate worktree                             | Historical baseline predates Core staging    | —                               | **ON HOLD**                    | Yes on files; **no** on the staging target           |
| 11  | **Production readiness register**                                                                | Open obligations carried forward              | —                                            | —                               | Production NO-GO               | Yes for audit; no for deploy                         |

**Spot-checks I ran myself** rather than accepting: `doors` exists at `20260813090300_fleet.sql:34` but has **zero** references under `src/features/fleet/` — so the documented "doors is missing" is wrong; the real gap is the staff UI. DR-A is genuinely absent from `src/` and `supabase/`. Ten Edge Functions exist locally against six reported active on staging, so **four are undeployed**.

**Two gating artefacts are missing from this worktree:** `PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md` and `PEVVY_PRODUCTION_RELEASE_PACKAGES.md`. They are cited as the gates for the acceptance campaign and must be recovered from whichever checkout holds them before item 4 can be planned in detail.

### B.2 The dependency graph

```
DR-D R4.3 closure  ──┬──> DR-A eligibility ──┬──> public booking catalogue integration
  (exclusive)        │     (needs frozen tip)│
                     ├──> WP8 ungating ──────┴──> customer analytics
                     └──> WP7 screen remainder

independent of DR-D:
  fleet & vehicle UI      owner acceptance campaign (WP6/7/9/10)
  certification infra     finding G + rendered-PDF evidence
  production obligations  Marketing (separate owner, separate staging slot)
```

The single hard serialization is the **staging deploy target**: Hostinger builds from the branch, so Core Product and Marketing cannot both own staging at once. That is a scheduling conflict, not a file conflict, and no branching strategy removes it.

### B.3 Execution waves

**Wave 0 — now, already under way.** DR-D R4.3 closure: finish the four certification gates, then owner UAT, then a separately authorized staging promotion. Exclusive on the migration tip. Running beside it, with zero file overlap: certification infrastructure (touches `.github/workflows/` only) and the production obligations audit (read-only).

**Wave 1 — after DR-D staging acceptance.** Fleet and vehicle enhancements (additive columns plus the `doors` UI gap); finding G and the rendered-PDF visual acceptance; the owner acceptance campaign for WP6/7/9/10, once the two missing plan documents are recovered. These need owner scope approval but no longer contend with DR-D.

**Wave 2 — after Wave 1 integrates.** DR-A eligibility, which needs the migration tip free and a settled commercial scope; WP8 metric definitions, which need the accrual-vs-cash deposit question answered first.

**Wave 3.** Public booking catalogue integration, which is the convergence point and must not start before DR-A exists; customer analytics; DR-C2.

Marketing runs on its own owner's clock throughout, and only claims the staging slot when Core Product is not holding it.

### B.4 Roles, branches and worktrees

| Role                              | Owns                                                                            | Branch                                      | Concurrency       |
| --------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------- | ----------------- |
| **Lead Orchestrator**             | Wave gates, migration tip allocation, the three shared files, integration order | `integration/master-roadmap`                | Always on         |
| **Core Rental & Eligibility**     | DR-D closure, then DR-A                                                         | `feat/dr-a-eligibility`                     | On demand, Wave 2 |
| **Fleet & Vehicle**               | Vehicle attributes, fleet UI                                                    | `feat/fleet-attributes`                     | Wave 1            |
| **Rental Operations**             | Additive scheduling/turnaround only                                             | `feat/rental-ops`                           | On demand         |
| **Finance & Reporting**           | WP8, customer analytics                                                         | `feat/wp8-reporting`                        | Wave 2            |
| **Marketing & Public Booking**    | Existing Marketing candidate; later catalogue integration                       | existing Marketing worktrees, **untouched** | Separate owner    |
| **Independent QA & Security**     | Adversarial review, tenant-isolation and financial-invariant audit              | read-only, no branch                        | Always on         |
| **Integration & Release Control** | Staging slot scheduling, release checklists, deployment verification            | `staging`                                   | Always on         |

Each implementing role gets its own `git worktree`, cut from the integration branch at a wave boundary, never from another role's branch.

### B.5 Shared subsystem boundaries — the real conflict surface

Three files collide between _any_ two agents regardless of domain, and they need a protocol rather than good intentions:

1. **`scripts/test-baseline.json`** — a hard gate that fails on any unaccounted difference in either direction. Two agents adding tests independently both change it and both fail. **Protocol:** only the Lead Orchestrator edits it, at integration time, after counting the merged suite.
2. **`src/types/database.ts`** — regenerated on every schema change. **Protocol:** regenerated once per integration, by the orchestrator, never hand-merged.
3. **The migration filename sequence** — the tip is `20261225100000`, migrations are forward-only and editing an applied one is forbidden. Two agents allocating timestamps independently produce either a collision or a mis-ordered chain. **Protocol:** the orchestrator allocates a reserved timestamp block per role before work starts, and no role invents its own.

Beyond those, the exclusive surfaces are the rental lifecycle guards, `app.recalculate_rental_totals`, the invoice/credit/allocation path, the RLS and tenancy helpers, and the availability and reservation-conflict logic. **No two agents may hold any of these at once**, which is the §9 boundary stated as a file list rather than a principle.

### B.6 Certification infrastructure — recommendation

The recurring memory exhaustion is now a delivery constraint, so this is a program decision rather than a nuisance.

**What exists today, verified:** two GitHub Actions workflows. `verify.yml` runs Prettier, ESLint, `tsc`, a test step and a build — but it triggers on **`main` only**, so `staging` and `integration/master-roadmap`, where every certification branch lives, have **no CI at all**. Its test step is `npx vitest run --maxWorkers=2`, **not** `npm test`, which bypasses `check-test-files-ran.mjs` — the repository's own guard against a green run that silently dropped test files, which is precisely the failure mode a constrained runner causes. Its build step has been broken on this lineage since `npm run build` became the env-guarded staging build on 2026-11-20, six days after the workflow was written, and nobody has seen it fail because of the trigger gap.

**The decisive fact: the repository is PUBLIC.** Hosted `ubuntu-latest` is therefore 4 vCPU / 16 GB with unrestricted Actions minutes, not the 2 vCPU / 7 GB a private repository would get. That converts the canonical suite from a memory problem into a wall-clock problem, and wall-clock is solvable.

**Recommended: option B — local implementation, remote CI certification**, with option A as the fallback while CI is being set up and option D as a complement rather than a substitute.

| Gate                              | CI feasibility       | What it needs                                                                                                                                                                                                                                                                                                               |
| --------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prettier, ESLint, `tsc`           | Works today          | Only the trigger widened                                                                                                                                                                                                                                                                                                    |
| Canonical 276 files / 5,676 tests | Feasible **sharded** | A matrix of 4–6 shards in parallel, then a merge job that runs the accounting. `scripts/qa/run-tests-batched.mjs` already does exactly this merge locally; the CI version splits the shards across jobs and keeps the same merge. Raise `timeout-minutes` above 30.                                                         |
| Concurrency suite                 | **Cleanest win**     | A separate job using the harness's existing Docker path with the pinned `postgres:17`. **Zero secrets.**                                                                                                                                                                                                                    |
| Guarded staging build             | Feasible             | Exactly two config values — `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` — and one prohibition: `VITE_SUPABASE_ANON_KEY` must stay unset, since setting it is itself a guard failure. `PEVVY_STAGING_BUILD_INTENT` must **not** be set externally; the build supplies it, and setting it would weaken the guard. |

Nothing in the certification path touches a hosted project: PGlite is in-process, `pg-target.mjs` hard-refuses both Supabase projects and accepts only localhost, and the staging build never connects — it embeds and then verifies. **Full certification in CI needs no database credentials at all**, which is a strong result and the reason this is the right architecture.

One honest caveat on option D: more local RAM would help, but the machine is already carrying a 9.4 GB WSL VM for an unrelated workstream. Buying headroom for a contended machine is weaker than moving certification somewhere uncontended.

### B.7 Independent QA strategy

The acceptance record has a specific hole worth naming: **no independent reviewer has examined this work**, and no part of WP5A/6/7/8/9/10 has been exercised by a person in a browser. An independent QA role should therefore be adversarial and read-only — auditing tenant isolation, financial invariants and lifecycle guards without authority to change them, and reporting to the orchestrator rather than to the implementing role. Automated browser acceptance stays unavailable because the second factor is owner-blocked, so human acceptance remains mandatory and cannot be delegated to an agent.

### B.8 Exact owner authorization required

Nothing below is assumed by this plan.

1. **Approve the Wave 1 scope** — fleet attributes and the `doors` UI gap, finding G, and the rendered-PDF visual acceptance — or amend it.
2. **Recover or re-point** `PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md` and `PEVVY_PRODUCTION_RELEASE_PACKAGES.md`, which gate the acceptance campaign and are not in this worktree.
3. **Authorize the CI remediation** as its own small change: widen `verify.yml` triggers, replace `npx vitest run` with the accounted run, add the concurrency job, and fix the build step. This touches `.github/workflows/` only and collides with nothing.
4. **Provide the two staging build config values** as repository variables or secrets, confirming `VITE_SUPABASE_ANON_KEY` stays unset.
5. **Answer the carried WP8 question** — is a deposit applied to a charge recognised as revenue on an accrual basis — before any WP8 metric work starts.
6. **Decide the DR-A commercial scope**, which has roughly a dozen open questions and cannot be inferred.
7. **Schedule the staging slot** between Core Product and Marketing, since both cannot hold it at once.

Staging promotion, remote migrations, remote configuration changes, production access and production deployment remain unauthorized, and no feature implementation begins until a wave is approved.

---

## 2026-12-18 — DR-D R4.3 final certification

**Current disposition: PEVVY DR-D R4.3 — CONSOLIDATED REMEDIATION IMPLEMENTED; LOCAL CERTIFICATION INCOMPLETE — CANONICAL INVENTORY, REPOSITORY LINT AND GUARDED STAGING BUILD OUTSTANDING.** This supersedes the consolidated remediation disposition below. No staging mutation, remote migration, push, deployment or production access. Migration inventory 209 to 210.

Completing the two outstanding gates found a regression inside R4.3 rather than confirming it. Moving commitment to `status = 'active'` is right at the near end of a rental's life and is what the owner's policy asked for, but that status is true for exactly one phase, while the expression it replaced stayed true forever once a rental had started. Once a rental was completed, neither branch of the reversal guard fired, so full-duration protection and a commenced standard product could both be removed by ordinary reversal. Both were refused before R4.3. Migration `20261225100000` corrects the reversal guard and the timeline flag, and `useRentalCommencement` follows so the interface cannot offer a removal the database refuses. The handed-over set is provably `{active, completed}`: completed is reachable only from active, and `rental_cancel` accepts only a draft or reservation, so a handed-over rental can never reach the cancellation bypass.

The native concurrency inventory passed 7/7 files and 52/52 tests, but on the pre-fix source, so it is invalidated and must be re-run. The lifecycle walk passed 17/17 on the corrected source. The canonical inventory was reaped for low memory at 13 files with no failures, and the guarded staging build has not run. The blocker is external: 3.59 GB free of 31.92 GB, 49.2 GB committed of 63.1 GB, and `vmmemWSL` alone holding 9.42 GB while Docker's daemon is wedged carrying another workstream's live PrintTap deployment, which was deliberately left untouched.

## 2026-12-18 — DR-D R4.3 consolidated remediation

**Current disposition: PEVVY DR-D R4.3 — CONSOLIDATED REMEDIATION IMPLEMENTED AND LOCALLY CERTIFIED — STAGING PROMOTION AND FINAL OWNER ACCEPTANCE PENDING.** Implementation and local certification only. No staging mutation, no remote migration, no push, no deployment, no production access, no Marketing, DR-A or WP8 work. Branch `integration/master-roadmap` in `E:\pevvy-master-integration`, clean before and after. Deployed staging remains `eb94c5cc11861917b5526a54d65691f967224241`, confirmed an ancestor of local HEAD. Migration inventory 208 → 209.

The owner resolved the one commercial ambiguity the R4.2 reconciliation raised: until the vehicle has actually been handed over, every eligible optional product may be added and removed, on every pricing basis, protection included. Actual handover is `status = 'active'`, not a scheduled collection timestamp and not the prospective service start recorded when a product is sold onto a rental whose scheduled start has already passed. `picked_up_at` is deliberately not used, because historical backfill can leave it null on genuinely active rentals.

One additive migration corrects six functions and adds one. R4.1 had moved the boundary in three places and left the reversal guard, the timeline commitment flag and the manual insurance path behind; all three now follow actual handover, and the standard-product rule gains the handover term it never had. The prospective service start itself is untouched, because removal is the reversal guard's question and rewriting the fact would invent a service that never happened. Invoice replacement eligibility moves into the preview, reaching the same authoritative planner the confirmation path reaches, before any quote row is written; the confirm-time gate is unchanged, which a regression asserts independently. A new tenant and staff checked `customer_active_rental_returned_at` lets customer activity stop claiming a vehicle is out after its return is recorded; it is `SECURITY DEFINER` and is enumerated in the reserved-definer allowlist, which failed the build until it was recorded there.

Four presentation corrections change no figure and no rule: the early handover preview separates base hire from all charges before tax instead of printing base hire twice under a name that claims the full subtotal; custody and administrative completion stop contradicting each other across three status-keyed surfaces; the financial summary places metrics by available width so the last metric stops orphaning; and per-rental and per-unit service periods are labelled as the period recorded when selected, with their dates unchanged. Finding G is deferred and recorded, and signature pagination remains accepted for the tested fixture only.

DR-D is not closed. Targeted owner UAT and a separately authorized staging promotion remain outstanding, and the driver-specific early handover refusal is still the one genuinely unobserved R4.2 evidence item.

## 2026-12-17 — DR-D R4.2 owner UAT reconciliation

**Current disposition: PEVVY DR-D R4.2 — OWNER UAT RECONCILIATION COMPLETE — FINAL REMEDIATION SCOPE AND FORMAL ACCEPTANCE PENDING.** Reconciliation and investigation only: no application change, no migration, no staging mutation, no deployment, no production access. Local HEAD remains `a5af36f483aa7724b863f05bbf55d2e8fcdadd23` with a clean worktree; deployed staging remains `eb94c5cc11861917b5526a54d65691f967224241`, re-read live with authenticated `git ls-remote` rather than from a cached tracking reference.

Owner staging UAT accepted the substance of the DR-D financial contract. Both early-handover pricing paths committed exactly what their accepted preview showed — RNT-2026-00038 keeping the agreed $300.00 base hire across a three-to-four day amendment to a $670.73 revised total and a $1,040.68 extension, and RNT-2026-00039 repricing to $125.00 per day with acceptance correctly required again after the rate changed, reconciling to $1,177.39. Frozen product pricing, original reversals, actual last-returned date, historical Reserved product eligibility and the unsupported historical tax attribution refusal all behaved as certified.

Seven observations were investigated against source at this HEAD. Two are confirmed defects. **A:** R4.1 migration `20261221100000` moved the product commencement boundary in three functions but not in `app.guard_optional_product_reversal()` or `public.rental_optional_product_timeline`, so protection that R4.1 deliberately permits staff to add to a historical Reserved rental becomes unremovable the instant it is added, before any handover, and the interface asserts a commencement that has not occurred. The authorized manager correction pathway still works, so this is recoverable rather than a dead end. **E:** `public.rental_invoice_reissue_preview` never calls `app.invoice_credit_plan`, so historical tax attribution is established only at confirm; staff are offered an enabled action that cannot succeed and a quote row is persisted against an ineligible invoice. The safeguard itself held and no incorrect financial outcome is reachable.

One further defect is presentational but financial: the early-handover preview labels `subtotal_minor` as "Subtotal before tax", when that column is base hire only — products accumulate into `extras_minor`. The figures are correct and are not duplicated; the label is wrong. Four observations are non-blocking presentation improvements: custody copy contradicting the returned badge on three status-keyed surfaces, the Agency costs metric orphaning on its own row because fixed column counts meet a variable metric count, per-rental and per-unit service periods correctly preserving original facts under a label that reads as operational coverage, and the agreement omitting a negotiated daily rate because the rate row is emitted only for usage-based pricing.

The smallest coherent package for closure is two commits: one additive migration aligning the reversal guard and the timeline commencement flag and adding a read-only eligibility probe to the reissue preview while keeping the confirm-side gate unchanged, and one frontend-only commit correcting the subtotal labels. Three evidence items remain outstanding and are not converted to passes: the driver-specific early-handover refusal has automated coverage but has not been owner-observed, and earlier booking-time Driver Availability acceptance is not transferable to it; pre-handover product removal on a Reserved rental is undemonstrated and is exactly the gap observation A describes; and signature placement is accepted for one two-page fixture only, with no universal pagination claim. DR-D is not closed.

## 2026-12-17 — DR-D R4.2 frontend-only staging promotion

**Current disposition: DR-D R4.2 — FRONTEND-ONLY STAGING PROMOTED AND OPERATIONALLY VERIFIED — TARGETED OWNER UAT PENDING.** Staging moved from `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` to `eb94c5cc11861917b5526a54d65691f967224241` by non-force fast-forward, with both SHAs read through authenticated `git ls-remote` rather than a cached reference. Fresh live migration parity was 208 applied, 0 pending, 0 divergent and 0 remote-only both before and after. The release is frontend-only by diff: zero changes under `supabase/` outside `supabase/tests/`, so no migration, grant, RLS policy, RPC, Storage policy or Edge Function could have moved, and the migration-first Data API isolation and Storage barrier procedure was deliberately not repeated.

Two documentation corrections are recorded rather than made silently. First, the earlier R4.2 claim that early-handover quote actor binding, expiry, single-use consumption, fingerprint rejection and concurrent confirmation lacked automated coverage was **wrong**; that coverage lives in `concurrency/mp026-invoice-lifecycle.concurrency.test.ts` at lines 1087, 1457 and 953 and was executed in this certification. The earlier R4 and R4.1 records were right. Second, the hosted `robots.txt` disallows Googlebot only and allows other agents, so the earlier description of crawling as disabled is accurate only for Googlebot; indexing protection for every crawler comes from the served `noindex, nofollow, noarchive` directive.

Hostinger builds from the branch, so the hosted bundle is a rebuild rather than the certified artifact file-for-file and whole-site byte equivalence is not claimed; the error-mapping and environment chunks byte-match exactly and every R4.2 string is present in the served rental-detail chunk. The `storage.objects` policy inventory and the webhook ledger were not re-read, because that needs a database credential this session does not hold and did not request. No preview or confirmation RPC was invoked as a probe, no hosted rental or financial record was created or altered, and production was not accessed. DR-D is not closed; targeted owner UAT remains outstanding.

## 2026-12-17 — DR-D R4.2 consolidated remediation, locally certified

**Current disposition: DR-D R4.2 — CONSOLIDATED REMEDIATION FULLY LOCALLY CERTIFIED — FRONTEND-ONLY STAGING PROMOTION AUTHORIZATION PENDING — FORMAL OWNER ACCEPTANCE OUTSTANDING.** The early-handover acceptance failure is root-caused to a legitimate SQLSTATE 23P01 driver availability refusal raised by `app.validate_rental_driver_commitments` during the preview's rollback-only simulation; the earlier 23514 inference is superseded for that request. The rental is correctly excluded from its own conflict check and a refused preview writes no quote row — both now covered by new PostgreSQL regressions. The defect was that `src/lib/supabase/errors.ts` mapped no DR-D domain refusal, so the server's actionable sentence was discarded on the way to the screen; a future-dated early handover was also never refused client-side. Corrections are frontend and test only, with no migration and no backend behavioural change.

An earlier canonical attempt was stopped by the development environment under system memory pressure before producing a result; that was an environment outcome, not a test failure, and it is superseded. Certification was re-executed sequentially with the repository's supported `VITEST_MAX_THREADS` override set to 1 through the environment only — no configuration file, canonical inventory, test expectation or isolation control was changed, and no unrelated process was terminated. Canonical **276/276 files and 5,650/5,650 tests** pass with the inventory guard accounted for at the updated 5,650 baseline (34 new tests, file count unchanged at 276). Native PostgreSQL concurrency passes **7/7 files and 52/52 tests** in an isolated disposable `postgres:17` container, which replays the complete ordered 208-migration chain; there is no new or modified migration. TypeScript, repository-wide ESLint (**0 errors, 14 pre-existing warnings**), changed-file formatting and whitespace pass. The guarded staging artifact is **216 files, SHA-256 `0ec677c0a7de8863def295bb9f7c44c3367f04e1a2661d3f82990c93205c757e`**, manifest project `yeklucfthspvejlkffln`, with indexing protection and no production reference.

Remote branch identity and live migration parity remain **unverified**: they were read from a cached tracking reference last fetched 2026-12-13, and fresh authenticated verification is required before any promotion. Owner acceptance, R4.1-03 and R4.1-15 visual verification, and direct automated coverage of early-handover quote expiry, actor binding, single-use consumption and concurrent confirmation all remain outstanding. No staging RPC was invoked, no staging record or configuration changed, nothing was pushed or deployed, and production was not accessed.

## 2026-12-17 — DR-D R4.1 final post-restoration operational verification

**Current disposition: DR-D R4.1 — STAGING DEPLOYED AND OPERATIONALLY VERIFIED — TARGETED OWNER UAT PENDING.** This supersedes the R4.1 local-only/promotion-required entry below. Authenticated owner UAT and fresh database-backed rendered-PDF review remain required before formal closure.

Exact certified source `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` remains on `origin/staging`; linked project `yeklucfthspvejlkffln` reconciles at 208 applied migrations through `20261223100000`, with zero pending, divergent or remote-only entries. The owner confirms Data API ON and saved; new signups and anonymous sign-ins remain OFF. Read-only REST returned expected anonymous HTTP 401/`42501`, with no `PGRST002`; Auth settings independently report signup disabled and anonymous users false. Storage bucket listing returned HTTP 200; RLS remains enabled, the original 30 policies remain, and all three R4.1 temporary barriers are absent.

The webhook ledger has 8 rows (6 applied, 2 ignored for unknown customer), zero unprocessed/processing/failure-marked; latest recorded event is December 8. Stripe delivery queues and Edge Function invocation logs were unavailable; the owner attests test mode has no pending/retrying deliveries or active payment testing. The staging root and robots file return HTTP 200 and retain noindex/nofollow/noarchive protections. The entry, stylesheet and current Calendar, Customer, Optional Products icon/product, and Rental Detail chunks return HTTP 200 with expected content types. The approved environment and Optional Products chunk were byte-matched in the earlier scoped comparison; other chunks were availability-checked only. Hostinger deployment records remain inaccessible; whole-site equivalence is not claimed.

The private `app.rental_early_handover_quotes` table has RLS off by design under the private-schema pattern, no API-role table privileges, and no app-schema default ACL entries. An explicit REST request with `Accept-Profile: app` returned HTTP 406/`PGRST106` (“Invalid schema: app”), confirming the schema is not exposed. Its only identified access paths are actor-, tenant-, staff-, billing-, expiry-, fingerprint- and single-use-checked security-definer preview/confirm functions. Rental and actor foreign keys cascade on tenant rental purge and user deletion. No unauthorized access path was found; no security migration was made. Backup/recovery availability remains owner-attested, not independently restore-tested. Full evidence and UAT order are in the DR-D certification report.

Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-17 — DR-D R4.1 final local certification

**Current disposition: DR-D R4.1 — LOCAL TECHNICAL CERTIFICATION COMPLETE — CONTROLLED STAGING PROMOTION AUTHORIZATION REQUIRED — TARGETED OWNER UAT PENDING.** Final local source candidate `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` is on `integration/master-roadmap`; no shared staging migration, financial mutation, push, deployment or production access occurred. The early-handover dialogue now supports an explicitly accepted base-hire rate and the server quote returns the original/revised settlement facts used by confirmation. Canonical regression passed 276/276 files and 5,616/5,616 tests; inventory guard passed; native PostgreSQL concurrency passed 7/7 files and 52/52 tests; TypeScript, lint (0 errors / 14 existing warnings), changed-file formatting, whitespace and guarded staging build passed. The artifact contains 216 files with SHA-256 `b4958eddbfb97575892bf33a848219e76302bce2cc701bbef8042f38247958cf`.

Three local migrations are pending relative to the previously verified R4 staging baseline of 205 through `20261220100000`; their identities and checksums are in the implementation report. Live staging migration parity was not rechecked under this local-only authorization. The earlier R4 staging deployment remains unchanged. Authenticated integrated browser acceptance and actual database-backed rendered-PDF visual review remain required in targeted owner UAT. This entry supersedes the R4.1 interim blocked wording later in this checkpoint, while preserving the distinct deployed R4 staging state. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-17 — DR-D R4 final post-restoration operational verification

Owner attestations cleared the current backup/recovery, Hostinger, Stripe, and external-writer gates. The clean Core Product worktree was on `integration/master-roadmap`; certified source `cc82cd343e76a6a7a290aef0970ceadef85bb5ea` was promoted non-force from accepted staging baseline `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`. The five certified migrations applied in order; live parity is 205 through `20261220100000`, zero pending/divergent/remote-only. Details and checksums are in the existing DR-D implementation report.

The owner restored Data API ON. A safe read-only request returned HTTP 401 / `42501`, confirming the API reaches PostgreSQL while anonymous product-table access remains denied; `PGRST002` is absent. Auth settings independently show signup disabled; the anonymous-sign-in flag is not exposed and remains owner-attested OFF. Storage version endpoint returns HTTP 200; all three temporary R4 barriers are absent, RLS remains enabled, and original policy counts are 8/6/8/8. The webhook ledger has 8 rows, zero unprocessed and zero failed; Stripe queue state remains owner-attested. Migration parity remains 205 through `20261220100000`, zero pending/divergent/remote-only; `origin/staging` remains exact source `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`.

**DR-D R4 — STAGING DEPLOYED AND OPERATIONALLY VERIFIED — INTEGRATED OWNER UAT PENDING.** No authenticated financial UAT was performed by Terminal 1. Actual database-backed rendered financial documents remain part of owner acceptance. The Hostinger deployment record and full bundle identity remain inaccessible; current served feature assets were verified with the previously documented scoped-equivalence qualification. This dated entry supersedes the 2026-12-16 local-only R4 status below; it does not close DR-D. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-16 — DR-D R4 targeted local certification clearance

**Current disposition: DR-D R4 — LOCAL TECHNICAL CERTIFICATION COMPLETE — CONTROLLED STAGING PROMOTION AUTHORIZATION REQUIRED — INTEGRATED OWNER UAT PENDING.** This supersedes prior interim R4 blocker/in-progress wording. The owner-approved deferral of authenticated integrated browser and rendered database-backed PDF visual checks to controlled staging UAT remains accepted. No shared staging migration, financial mutation, push, deployment or production access occurred. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

Final local source candidate: `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`; accepted staging baseline: `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`; project: `yeklucfthspvejlkffln`. Migration `20261220100000_mp026_dr_d_r4_repriced_product_extension.sql` corrects extension after pre-service product repricing to use the active replacement line and permits protection extension snapshots only inside the verified extension quote. The sequential early-handover + extension PostgreSQL case passes with frozen daily protection facts and unchanged per-rental/per-unit charges.

Final evidence: canonical baseline 274 files / 5,603 tests; final run passed 274/274 and 5,603/5,603 with the inventory guard. Two earlier retries timed out starting a help-content worker, but those individual files passed separately and the final full run supersedes the interim failures. Native PostgreSQL 17.12 passed 7/7 files / 49/49 tests on the 205-migration chain. TypeScript passed; ESLint passed with 0 errors / 14 existing warnings; changed test formatting and whitespace passed. Guarded staging artifact: 216 files, SHA-256 `3bd2d83686cf03b636a6f2a06fee2d6e9e57cc0fcb9c2e7f3e7006556c2992c2`. Five migrations remain pending relative to the owner-supplied 200-version staging baseline (not rechecked live). Six synthetic PDFs remain preserved; they are not database-backed or visually accepted. No local authenticated browser stack or permitted PDF rasterizer is available; owner-approved integrated checks remain for staging UAT.

See the current R4 section of `PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md` for the A–S financial matrix, early-handover matrix, migration order/checksums, PDF inventory and focused UAT list. No staging release sequence has been executed or authorized.

## 2026-12-16 — DR-D R3 local remediation status

**Current DR-D disposition: BLOCKED — EXACT TECHNICAL REQUIREMENTS REMAIN.** Owner-approved standalone-credit and early-handover policies are implemented only in part. No staging migration, financial mutation, push, deployment or production access occurred.

R3 adds private credit-intent provenance and an adjusted rental-obligation projection while retaining original charge totals, immutable invoice/tax facts, existing customer-payment records, and the authoritative separate deposit position. Historical credits are explicitly tagged `historical_unknown` and do not alter settlement. New standalone credits can create refund/keep-on-account eligibility only through eligible payment surplus. Internal allocation reversals remain return-to-account transfers. Applied standalone concessions block unsafe invoice issuance/replacement because immutable snapshots cannot yet represent carrying the concession forward.

R3 also corrects per-rental/per-unit timeline labels and hides ordinary charge reversals when product lifecycle facts prohibit them or cannot be loaded. Focused UI suites passed 43/43; focused affected settlement/payment/document suites passed 141/141; final rental-invoicing suite passed 57/57. Final canonical suite passed **274/274 files / 5,596/5,596 tests**, and the inventory guard passed. Real PostgreSQL concurrency passed 7 files / 31 tests; TypeScript passed; ESLint 0 errors / 14 existing warnings; changed source/test formatting and Git whitespace passed. The guarded staging build stopped before compilation because the executing process did not contain `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; no credential was read or exposed. Existing PDF adapter suites passed, but no fresh R3-specific rendered PDFs or authenticated browser/visual certification were produced. Inventory baseline updated to 274 files / 5,596 tests.

**Remaining technical blockers:** (1) implement a safe replacement invoice representation and authoritative preview that preserves standalone concessions, or keep replacement fail-closed; (2) implement an atomic early-handover schedule/pricing/product/availability operation and preview; (3) implement a server-bound extension quote/commit projection. Fresh generated R3-specific PDFs and authenticated visual acceptance remain outstanding. Exact details are in the R3 section of the DR-D implementation report.

Local source candidate: `d814d0d3f95ae6c26dd4c8d0f9f139d8b078b8dc` on `integration/master-roadmap`, descendant of accepted staging source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`. Migrations R2 `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` and R3 `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql` are unapplied to staging. Initial documentation closeout commit: `a338ed6ffb31e354820bed14ebd69890ff6c3187`; final documentation record commit follows. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-16 — DR-D R2 historical local remediation

**R2 disposition when recorded: BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED.** The owner policy blockers were resolved in R3; current disposition appears in the R3 section above. R1 staging source and owner UAT remain historical and unchanged. R2 authorization was local-only; no staging migration, push, deployment, financial mutation or production access occurred.

R2 adds local booking keep/reprice sequencing, agreement issuance after successful booking/pricing work, vehicle substitution that retains negotiated rate unless explicitly repriced, explicit selected-lines/full-remaining-invoice credit scope, clearer credit-only notice, optional-product lifecycle visibility/errors, and accurate frozen per-day/per-rental/per-unit timeline labels. New migration: `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` (local only).

Certification: canonical suite **273 files / 5,580 tests PASS**; inventory guard PASS; real PostgreSQL concurrency **7 files / 31 tests PASS**; Optional Products database suite **17/17 PASS**; TypeScript PASS; ESLint zero errors / 14 existing warnings; changed-file formatting and whitespace PASS; guarded staging build PASS (216 files; SHA-256 `5db15e37ed93f3eba7b22a3c845e8661c0e5b8fcc6610c3c268d949a3ea56c57`). Authenticated browser verification and screenshots unavailable. Invoice/agreement adapter PDF tests passed, but no fresh rendered visual evidence was produced.

**Open blockers:** (1) owner approval of a durable financial intent distinguishing a standalone obligation-reducing customer credit from replacement credit and charge-ledger correction; (2) owner definition of how early handover changes the agreed rental and prospective optional-product period; (3) technical implementation of a server-authoritative extension preview consistent with the commit path. Handover/completion readiness remains an advisory design proposal only; do not add payment, invoice, agreement, signature or deposit gates without owner approval. See the R2 section of `PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md` for findings and next actions.

MP-026 International Taxation remains complete and accepted. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

**Checkpoint date:** 2026-12-16 (DR-D R2 local remediation)
**Worktree:** `E:\pevvy-master-integration`  
**Branch:** `integration/master-roadmap`  
**Application candidate:** R2 local source `bf44cb1bd90be36b1b907575ca0b50d8114bb1e1`
**Current HEAD:** R2 source and documentation commits; see live Git history.
**Current staging SHA (R1):** `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`
**Supabase project:** `yeklucfthspvejlkffln`
**Current staging migrations (R1):** 200 applied through `20261215100000`; zero pending/divergent. R2 migration remains local and unapplied.
**Current DR-D status:** **R2 BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED.** R1 remains deployed; no R2 staging changes occurred.

The dated entries below preserve the historical release record. The latest DR-D entry supersedes prior pre-release blocker and Data API restoration-pending dispositions.

## Completed

- Authorized MP-026 financial semantics applied locally.
- Forward-only settlement projection migration committed.
- Overpaid replacement invoice regression added.
- Previous candidate canonical regression: 263 files / 5,489 tests passed.
- TypeScript, ESLint, formatting, whitespace, guard tests and guarded build passed.
- At the candidate commit, the worktree was clean; the candidate was 5 commits ahead and 0 behind `origin/staging`.
- After this targeted execution, the worktree contains only the authorized blocker-resolution report and checkpoint documentation changes; source and migration files remain unchanged.

## Targeted blocker-resolution update — 2026-12-10

- The overpaid replacement-invoice attribution result is **PASS locally / BLOCKED for staging confirmation**. The authoritative projection preserves the `$240.00` rental receipt as `rental_paid_minor`, attributes `$100.00` to `INV-00029`, reports `$0.00` outstanding and `Paid`, and leaves `$140.00` as rental/customer-level excess.
- The PDF adapter consumes document-level `settled_minor`; no arbitrary display cap was added.
- Approved staging was queried read-only and still has the pre-migration `$240.00` document settlement. The exact MP-026 migration is the only linked migration pending; it was not applied.
- PGlite and migration-chain evidence passed. Real PostgreSQL validation is now **PASS**: the established disposable harness passed 1 file / 3 tests, and the separate overpaid replacement-attribution probe passed 1 file / 1 test against the replayed authoritative migration chain.
- Remote staging remains `6c38af14e5789bb57b8fcbe0c4dae0950397048b`. Core Product exclusive staging priority and the Marketing promotion hold are recorded by owner direction; the Marketing worktree remains preserved and untouched, and no concurrent release activity was observed.
- Hostinger deployment identity, deployed SHA, trigger/branch and rollback evidence are now confirmed; hosted post-deployment indexing verification remains outstanding after the local Final Staging correction.
- Four local Edge Functions remain absent remotely: `account-closure`, `account-closure-notice`, `gps-provider`, and `mfa-reset`. They are pre-existing, unrelated to MP-026, and were not deployed.

## Final release-gate update — 2026-12-10

- Docker Desktop Linux was available and healthy (`29.10.1`, context `docker-desktop`). The exact established command passed: `1` test file / `3` tests / `83.13s`.
- A separate temporary disposable PostgreSQL probe passed `1` test file / `1` test / `86.08s`, verifying the overpaid replacement shape: rental receipt `24,000`, document settlement `10,000`, outstanding `0`, status `paid`. The temporary probe was removed; no source or migration change remains.
- The owner-approved scoped MP-026 exception covers the four pre-existing undeployed Edge Functions. They remain separate platform-parity obligations and were not deployed.
- Core Product has exclusive staging release priority. Marketing promotion remains explicitly suspended; the Marketing worktree is preserved and untouched. No concurrent migration, frontend deployment or Edge Function deployment was observed.
- Remaining blockers are staging access/indexing protection, manual PDF visual acceptance and separate controlled staging deployment authorization. The MP-026 migration remains unapplied.

See the full targeted blocker report:

`E:\pevvy-master-integration\Roadmap\Reports\PEVVY_MP026_STAGING_RELEASE_BLOCKER_RESOLUTION_REPORT.md`

## Final2 readiness consolidation — 2026-12-10

- Hostinger evidence is now recorded: current deployment `01a2540b-e847-73f1-855b-3e68327d9218`, revision `6c38af14e5789bb57b8fcbe0c4dae0950397048b`, branch `staging`, Node 22.x, Vite, `npm install`, `npm run build`, and `dist-staging`. Rollback selection/CDN clearing were confirmed; no rollback was executed.
- Historical Final2 hosted evidence was **BLOCKED**: the then-current root meta was `index, follow`, no `X-Robots-Tag` was present, and `robots.txt` allowed `User-agent: *`. No Hostinger configuration was changed. The Final Staging application fallback was subsequently implemented and validated locally; only hosted post-deployment verification remains open.
- Read-only dependency audit: full tree `12` findings (10 moderate, 1 high, 1 critical); production scope `2` findings (1 moderate, 1 high). Critical `cross-spawn` is development-only; runtime React Router advisories remain separate security debt and require review before production certification. No upgrades or lockfile changes.
- Current hosted frontend revision `6c38af14` is data-contract compatible with the corrected views: invoice API/type contracts are unchanged, view columns/types and auth boundaries are preserved, and financial records are not rewritten.
- Corrected PDF evidence generated through the production adapter:
  - `E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice-corrected.pdf`
  - `E:\pevvy-master-integration\.qa-scratch\MP026-voided-invoice-corrected.pdf`
- Final2 result: **PARTIAL / BLOCKED**. Candidate is not ready for controlled staging migration/frontend deployment until staging indexing protection, manual PDF visual acceptance and separate deployment authorization are resolved.

## Final Staging implementation and validation — 2026-12-10

- New validated application candidate: `80f76d3459a15c54e8dad8f9faa50021ecd30652`, descended from `40083aed8dd1c7371dc8a293ec3ea238678d0d1b`.
- Staging-only indexing is implemented in `scripts/build-staging.mjs` and enforced by `scripts/staging-build-guard.mjs`. The local artifact contains `noindex, nofollow, noarchive` and `robots.txt` `User-agent: * / Allow: /`; production `public/robots.txt` remains unchanged.
- Guarded build: **PASS**, 208 files, SHA-256 `a609301a2152e4d9f173151abd0f2f6be7f2cb71f249fa5b406a87157ed180d1`.
- Voided PDF correction: **PASS**. Historical figures remain; voided documents show `VOID`, `Voided`, and `Not payable`, with no misleading `Amount due` value. Fresh evidence: `E:\pevvy-master-integration\.qa-scratch\MP026-voided-invoice-final-staging.pdf`.
- Canonical regression: **263/263 files, 5,490/5,490 tests**. The intentional +1 test is recorded in `scripts/test-baseline.json`; the baseline guard passed after the update.
- TypeScript, ESLint, formatting, whitespace and targeted guard/PDF tests passed. ESLint remains 0 errors / 14 existing warnings.
- Remote staging remains `6c38af14e5789bb57b8fcbe0c4dae0950397048b`; no push or frontend deployment occurred. Marketing remains on hold, production unauthorized, and WP8 gated.

Final Staging result: **PASS for authorized local implementation and validation; hosted migration/frontend deployment is not authorized or executed.** Owner visual PDF acceptance and separately authorized hosted migration/deployment remain open gates.

Final Staging4 independent review: **PARTIAL for release governance**. The pre-existing `npm run build` alias to the guarded staging builder and the optional exact overpaid-PDF byte-level coverage enhancement were confirmed outside the authorized correction diff. No package, production SEO, Hostinger, financial, or dependency changes were made. Keep these as separate follow-ups; do not reopen MP-026 settlement semantics.

## Final Controlled migration checkpoint — 2026-12-10

- Mandatory preflight passed. The approved linked Supabase target was `yeklucfthspvejlkffln`; exactly one pending migration was identified before execution.
- `20261206100400_mp026_authoritative_invoice_settlement.sql` applied successfully. Post-migration history agrees locally/remotely and dry-run reports `upToDate=true` with no pending migrations.
- Read-only staging results: `INV-00029` total `10000`, rental receipt `24000`, settled `10000`, outstanding `0`, `paid`; `INV-00025` total `66000`, rental receipt `52800`, settled `52800`, outstanding `13200`, `part_paid`.
- View/RPC contracts and grants remain valid: `security_invoker=true`, authenticated read/execute granted, anonymous read/execute denied.
- Authenticated QA harness: **11/11 PASS** for identity assurance, tenant isolation and authorization. Target-record authenticated financial/currency verification is **BLOCKED** because the available non-service QA owner cannot see `INV-00029`; privileged SQL was not treated as equivalent.
- Exact application candidate `80f76d3459a15c54e8dad8f9faa50021ecd30652` was not promoted. Remote staging remains baseline `6c38af14e5789bb57b8fcbe0c4dae0950397048b`; Hostinger did not deploy a new frontend revision.

Final Controlled result: **BLOCKED before frontend promotion**. Migration is applied; frontend deployment, hosted indexing verification and manual acceptance remain pending the missing authorized target-tenant identity evidence.

## Financial result

For the synthetic reference shape, rental payment remains $240, document settlement is $100, outstanding is $0, invoice status is Paid, and the existing customer financial summary reports $140 to refund. No historical financial record was mutated.

## Stop state

Do not push, apply the migration to shared staging, deploy the frontend, access production, modify Marketing, deploy Edge Functions, or begin WP8. The current stop state is **BLOCKED** pending staging indexing protection, manual PDF visual acceptance and separate controlled staging deployment authorization.

## Evidence

```text
E:\pevvy-master-integration\.qa-scratch\MP026-invoice-header.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-credit-note-header.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice-corrected.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-voided-invoice-final-staging.pdf
```

## Authenticated continuation and controlled staging deployment — 2026-12-10

- Owner-authenticated staging verification is **PASS** for `RNT-2026-00019` / `INV-00029`: rental payment `$240.00`, document settlement `$100.00`, outstanding `$0.00`, customer credit `$140.00`, invoice `Paid`, PDF paid `$100.00`, PDF due `$0.00`.
- Owner-authenticated staging verification is **PASS** for `RNT-2026-00018` / `INV-00025`: rental total `$660.00`, payment and settlement `$528.00`, outstanding `$132.00`, invoice `Issued / Part paid`, PDF paid `$528.00`, PDF due `$132.00`.
- Both checks used existing staging records and created no financial transactions. The established authenticated security harness remains **11/11 PASS**. No privileged query was substituted and no shared-staging currency mutation was performed.
- Migration history remains synchronized through `20261206100400_mp026_authoritative_invoice_settlement.sql`; linked dry-run reports `upToDate=true` and no pending migrations.
- The exact application candidate was promoted non-force fast-forward: `origin/staging` is now `80f76d3459a15c54e8dad8f9faa50021ecd30652`. Current worktree HEAD is documentation-only `04fbb284ed5ad787cbc55e4e5239ddb7b090127e`; worktree is clean. The prior `6c38af14e5789bb57b8fcbe0c4dae0950397048b` commit remains an ancestor and recovery target.
- Hostinger automatic deployment propagated after the push. Hosted `/`, `/invoices`, `/customers`, and `/vehicles` return HTTP 200; each exposes `noindex, nofollow, noarchive`. The hosted runtime contains the approved Supabase project ref `yeklucfthspvejlkffln` and no production project ref.
- Hosted `staging-build-manifest.json` reports staging mode, project `yeklucfthspvejlkffln`, and 208 files. Its public hash is `d7a5f4085994e8247be702f493557c25d65156a02a9b0a28c346811874df8146`, differing from the locally guarded artifact hash `a609301a2152e4d9f173151abd0f2f6be7f2cb71f249fa5b406a87157ed180d1`; the public manifest does not expose a Git SHA, so the hash difference is retained as an environment/provenance note.
- Hosted `robots.txt` is HTTP 200 and contains `User-agent: * / Allow: /`, plus an existing `User-agent: Googlebot / Disallow: /` rule. The extra Hostinger-served rule was not changed; the HTML noindex policy is effective on the checked routes.

**Historical prior result:** MP-026 frontend was deployed to staging and ready for final manual presentation acceptance. The current Final Presentation 4 result is recorded below; do not formally close MP-026. Production, Marketing, Edge Functions, Hostinger configuration, and WP8 remain out of scope.

## Final Presentation 4 local remediation — 2026-12-10

- Preflight remains clean in `E:\pevvy-master-integration` on `integration/master-roadmap`. Current remote `origin/staging` remains the expected deployed application revision `80f76d3459a15c54e8dad8f9faa50021ecd30652`; the local changes below are not pushed.
- Authorized correction A: discrepancy banner wording now says, “Replacing it credits the remaining creditable amount and issues a new invoice for the current rental charges.”
- Authorized correction B: invoice PDFs use existing snapshot line taxability to label `Taxable subtotal` and `Untaxed charges` when needed; fully taxable invoices retain `Subtotal`; totals, tax, paid, due, currency and settlement values remain authoritative and unchanged.
- Authorized correction C: cancellation fee dialog wording now says, “The cancellation fee is charged to the customer's account. Any payment exceeding the fee remains as customer credit, which can be refunded or retained on account.” Existing controls and financial behavior remain unchanged.
- Agency identity rendering is resolved as intended existing behavior through owner configuration correction; no rendering or deduplication code changed.
- Targeted validation passed 72/72 tests. Canonical validation passed 263/263 files and 5,493/5,493 tests; baseline growth from 5,490 to 5,493 is recorded and the test-run guard passes. TypeScript, ESLint, changed-file formatting and Git whitespace checks pass; ESLint retains 14 existing warnings.
- Guarded staging build passed: 208 files, artifact SHA-256 `bb17b5490cd694f5ed356ce72b561efedd9cc891ccd3dad5d34a00a69f5c93d2`, project `yeklucfthspvejlkffln`.
- Six synthetic PDFs were generated under `E:\pevvy-master-integration\.qa-scratch\` for standard taxable, untaxed cancellation, mixed taxable/untaxed, part-paid, voided and credit-note cases. No PDF rasterizer was available; visual PASS is not claimed.

**Historical Final Presentation 4 result:** PASS — three corrections complete and validated locally; controlled staging deployment was subsequently authorized and completed below. Do not redeploy, apply migrations, access production, modify Marketing, deploy Edge Functions, or begin WP8.

## Controlled staging deployment continuation — 2026-12-11

- Mandatory preflight passed; exact candidate `22bffd9f0442e710d432e3f114d71da941415266` was promoted non-force from baseline `80f76d3459a15c54e8dad8f9faa50021ecd30652` to `origin/staging`.
- Migration history remains synchronized through `20261206100400`; linked dry-run reports `upToDate=true` with no pending migrations.
- Hostinger automatic deployment propagated. Hosted manifest reports staging mode, approved project `yeklucfthspvejlkffln`, 208 files, SHA-256 `8c71e37e873512d46b6db988f5e72ccccdcfbfa0328476c03fc5dff65573f2bb`. Public Hostinger deployment ID is not exposed; observed `Last-Modified` is `Fri, 11 Dec 2026 00:33:58 GMT`.
- Hosted `/`, `/invoices`, `/customers`, and `/vehicles` return HTTP 200 with noindex metadata. The deployed route bundle contains the corrected discrepancy and cancellation dialog wording, old wording is absent, and the PDF bundle contains `Taxable subtotal` and `Untaxed charges`.
- Existing recovery target `6c38af14e5789bb57b8fcbe0c4dae0950397048b` remains recorded; no rollback occurred. Marketing remains on hold, production unauthorized, and WP8 gated.

**Current result: PASS — deployed to staging and ready for final manual owner acceptance.** Stop after handoff; do not redeploy or formally close MP-026 without explicit final owner acceptance.

## Formal Owner 2 closure — 2026-12-11

The prior stop condition is superseded by the owner's final staging acceptance. **MP-026 — CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS.** Accepted application SHA: `22bffd9f0442e710d432e3f114d71da941415266`; approved staging project: `yeklucfthspvejlkffln`; staging host: `https://quantum-lavenderblush-buffalo-97.hostingersite.com/`.

Owner evidence: 7 tests, 6 PASS and 1 QUALIFIED PASS. The overpaid replacement invoice PDF attribution is **PASS**: `RNT-2026-00019` / `INV-00029` distinguishes the `$100.00` document settlement from the `$240.00` rental receipt, leaves `$0.00` outstanding and preserves `$140.00` customer credit. The authoritative source is `public.invoice_ledger.settled_minor`, consumed by `src/features/invoices/download.ts`; regression coverage is in `supabase/tests/invoice-ledger.test.ts` and `src/features/invoices/download.test.ts`.

Representative synthetic PDF files remain available at:

```text
E:\pevvy-master-integration\.qa-scratch\MP026-overpaid-replacement-invoice-corrected.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-invoice-header.pdf
E:\pevvy-master-integration\.qa-scratch\MP026-credit-note-header.pdf
```

The credit-note result is QUALIFIED PASS because tax breakdown and jurisdiction-specific document compliance remain future requirements. Deferred closure-register IDs: `MP026-DR-A` Do Not Rent/eligibility architecture assessment; `MP026-DR-B` configurable cancellation/no-show taxation; `MP026-DR-C` credit-note tax breakdown/document compliance. Marketing remains ON HOLD, production remains UNAUTHORIZED and WP8 remains GATED. No code, migration, financial record, Marketing, Hostinger, Edge Function or production change was made in this closure.

## Post-MP-026 roadmap reconciliation — 2026-12-11

The architecture assessment is complete in `Roadmap/Reports/PEVVY_INTERNATIONAL_TAX_PRODUCTS_AND_FINANCIAL_ARCHITECTURE_ASSESSMENT.md`. Current status remains MP-026 **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**, accepted application SHA `22bffd9f0442e710d432e3f114d71da941415266`, canonical 263/5,493, targeted 72/72, owner 7 scenarios with 6 PASS and 1 QUALIFIED PASS, authenticated harness 11/11, real PostgreSQL concurrency 3/3 and independent overpaid attribution 1/1.

`MP026-DR-A` through `MP026-DR-D` are recorded as deferred/proposed only. No implementation, migration or work-package activation occurred. Recommended next directive is `MP026-DR-B`; Marketing remains ON HOLD, production remains UNAUTHORIZED and WP8 remains GATED.

The current requirement names are `MP026-DR-B` **International Tax
Configuration & Charge Tax Integration**, `MP026-DR-C` **Financial Document
Tax Compliance** and `MP026-DR-D` **Agency Products & Fees Catalogue**.
Customer-facing selectable items are **Optional Products**. The earlier
independent cancellation/no-show tax-settings proposal is superseded. These
remain deferred and unauthorized.

## MP026-DR-B1 International Tax Foundation — 2026-12-11

Owner-authorized DR-B1 was implemented locally in source candidate
`4600b791360926aaa484a61f504583b0306639a3` on `integration/master-roadmap`.
The implementation adds exact `rate_ppm` agency tax definitions, immutable
version history, admin-only configuration RPCs/UI, per-line tax snapshot
infrastructure and reversal snapshot propagation. Existing rental, invoice,
payment, allocation, settlement, cancellation and no-show semantics were not
changed.

The legacy one-rate path now refuses new rentals when multiple active taxes or
an exact rate that cannot be represented by the legacy basis-point field is
configured. It does not choose a tax silently or round the configured exact
rate. DR-B2 remains required for charge-level selection and ordinary,
cancellation and no-show integration.

Evidence: new B1 database suite 3/3 PASS; existing rental suite 78/78 PASS;
combined focused result 81/81 PASS; real disposable PostgreSQL concurrency
5 files/26 tests PASS; TypeScript PASS; targeted ESLint PASS with 0 errors;
changed-file Prettier and Git whitespace PASS. `npm run build:staging` was
correctly blocked because the local process lacked the required approved
staging URL and browser publishable key.

Current Git evidence after the source commit: `HEAD`
`4600b791360926aaa484a61f504583b0306639a3`; `origin/staging`
`22bffd9f0442e710d432e3f114d71da941415266`; ahead/behind `5/0`; staging is an
ancestor. The worktree was clean after the source commit; report/checkpoint
updates are documentation-only changes after that point.

Full implementation report:

`E:\pevvy-master-integration\Roadmap\Reports\PEVVY_MP026_DR_B1_INTERNATIONAL_TAX_FOUNDATION_IMPLEMENTATION_REPORT.md`

DR-B1 local technical result: **PASS**. Staging migration/deployment remains
**BLOCKED and unauthorized**. Do not push, apply the migration to shared
staging, deploy the frontend, access production, modify Marketing, deploy Edge
Functions or begin WP8.

### DR-B1 final certification correction — 2026-12-11

The first canonical run exposed missing repository integration coverage for the
new public tables and security-definer RPCs. The migration was corrected to
add explicit tenant read policies, closure initialization/purge integration,
the existing billing write gate, and the repository security allowlist. The
correction was committed as `b464faf`; intentional regression growth was
recorded in `0c5a7f4`.

Final evidence is now **264/264 test files and 5,496/5,496 tests PASS**;
`check-test-files-ran` confirms the baseline is accounted for. Focused
security/foundation/closure verification is **8 files / 247 tests PASS**. The
final real PostgreSQL concurrency replay is **5 files / 26 tests PASS**.

Final local source candidate: `0c5a7f47b06a094f1209a4da36424bfd302bce2f`; current
local ahead/behind at the documentation checkpoint is `8/0` against `origin/staging` at
`22bffd9f0442e710d432e3f114d71da941415266`. The guarded staging build remains
correctly blocked by missing local approved staging URL and browser key. No
push, hosted migration or deployment occurred.

### DR-B1 current local handoff — 2026-12-11

The final local documentation state is on `integration/master-roadmap` with a
clean worktree; the live final `HEAD` and ahead/behind relationship are recorded
in the final handoff. The source candidate remains
`0c5a7f47b06a094f1209a4da36424bfd302bce2f`; all commits after it are
documentation-only. The staging baseline is an ancestor and no push occurred.

Final local evidence is **264/264 test files and 5,496/5,496 tests PASS**;
focused verification is **8 files / 247 tests PASS** and disposable PostgreSQL
concurrency is **5 files / 26 tests PASS**. TypeScript, targeted ESLint,
changed-file formatting and whitespace checks passed. The guarded staging build
is blocked by missing approved staging URL and browser publishable key.

DR-B1 is **PASS for local technical certification** and **BLOCKED / NOT
AUTHORIZED for staging deployment**. No hosted migration, frontend deployment,
production action, Marketing promotion or WP8 action occurred. DR-B2 remains a
separate authorization for charge-level tax selection and transaction
integration. Independent review was not performed by a separate reviewer; the
implementation report records that qualification.

## MP026-DR-B2 charge-level tax integration — 2026-12-11

The owner-authorized DR-B2 package is locally implemented and technically certified
in source candidate `e9ab3adad07fea920e0b16acd07eb78f212ce566`. The existing
`rental_line_items` ledger remains authoritative. Server-side selected tax identities
resolve through the DR-B1 tax definitions and immutable versions, and signed component
facts are stored in `rental_line_item_tax_snapshots`; no second ledger or display cap
was introduced.

Evidence: canonical regression **265/265 files and 5,500/5,500 tests PASS**; focused
DR-B2 **4/4 PASS**; compatibility/security/permission/purge set **211/211 PASS**;
real disposable PostgreSQL concurrency **5 files / 26 tests PASS**; TypeScript PASS;
ESLint 0 errors with 14 existing warnings; changed-file Prettier and Git whitespace
PASS. The guarded staging build was invoked and correctly blocked because approved
staging URL and browser publishable key inputs were absent from the local process.

Implementation report:
`Reports/PEVVY_MP026_DR_B2_CHARGE_TAX_INTEGRATION_IMPLEMENTATION_REPORT.md`.

The source candidate is 12 commits ahead and 0 behind live `origin/staging` at
`22bffd9f0442e710d432e3f114d71da941415266`; DR-B1 and the staging baseline are
ancestors. No push, hosted migration, staging deployment, production action,
Marketing change, Edge Function deployment or WP8 action occurred. DR-B2 is **PASS
for local technical certification / BLOCKED and NOT AUTHORIZED for staging** pending
authorized build inputs and separate owner deployment authorization. Independent
review by a separate reviewer was not available.

## International taxation clearance — 12 December 2026

**BLOCKED** at local source 2b203f9ea8c5964d8e465fb3138f86a1460952c1. Replacing a previously partially credited invoice exhausted gross value without attributable tax. DR-C owner decision and retest required. The partial multi-tax refusal remains mandatory. Five migrations pending, no promotion or hosted change. See Roadmap/Reports/PEVVY_INTERNATIONAL_TAXATION_FINAL_STAGING_RELEASE_CLEARANCE_REPORT.md.

MP-026 CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS. Marketing ON HOLD. WP8 GATED. DR-D deferred. Production UNAUTHORIZED.

## 2026-12-12 · MP026-DR-C1 credit allocation and replacement

MP-026 remains CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS. DR-B1, DR-B2 and DR-B3 are locally implemented. C1 source `b464391448b91ac77fdb64ee7519801af2627109` supports positive line allocation, successive partial credits and exact residual replacement. Canonical 267 files / 5526 tests and separate PostgreSQL concurrency 6 files / 28 tests passed. Guarded local staging build passed. Six migrations remain pending.

**BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED**. Historical partial credits without original tax attribution still prevent ordinary replacement. Signed and zero-net handling requires owner direction. Final review and authenticated UAT remain release gates. See `Roadmap/Reports/PEVVY_MP026_DR_C1_CREDIT_ALLOCATION_AND_REPLACEMENT_INTEGRITY_REPORT.md`.

DR-C2 financial document compliance deferred. DR-D Products & Fees Catalogue deferred until the taxation release checkpoint. Terminal 2 and Marketing ON HOLD. WP8 GATED. Production UNAUTHORIZED. No push, hosted migration, deployment or staging acceptance. Await separate controlled staging authorization.

## 2026-12-12 — staging operational clearance continuation

Owner aggregate assessment received. 34 issued invoices, 23 credits; 20 invoices with credits were credit-exhausted, totaling 744080 minor units. The signed-line screen flags 12 invoices with negative lines and remaining creditable balance, but line facts are incomplete/nonreconciling on all 34, so per-currency SQL classification is required. Query 04 only covered the historical cohort.

No prior restore-validation report recovered for `pevvy-staging-restore-validation`. Dashboard shows removed project, which does not prove success. Daily backup evidence is owner-reported, not independently dashboard inspected. No global write gate found. Proposed temporary database gate and operator process documented in final clearance report. Recovery policy remains proposed pending explicit owner risk acceptance.

**BLOCKED** pending per-currency cohort results, named recovery operator and risk acceptance, and authorized effective staging write protection. Source candidate unchanged. No hosted action. Terminal 2 ON HOLD; Marketing ON HOLD; Production UNAUTHORIZED.

## Owner financial assessment update — 2026-12-13

Supplemental USD results identify six actual negative-line invoices with remaining creditable balances (151000 minor units, original tax 18500), zero prior credits, absent tax-selection/line metadata and no negative-line tax components. Net reconciliation failures are zero; two tax-component flags remain unresolved and cannot be called verified inconsistencies or dismissed as metadata-only from aggregates. Earlier 12-candidate screen is broader; six are not confirmed negative-line invoices. Payment and deposit aggregates include voided activity and are not settlement balances. See final owner clearance report and supplemental SQL.

No prior restore-validation evidence recovered. Daily physical backup-only recovery is proposed for synthetic staging, pending owner acceptance and named operator. Global staging write isolation remains unverified and is the primary operational gate. **BLOCKED.**

## Final DR-C1 clearance continuation — 2026-12-13

The certified source is unchanged at `b464391448b91ac77fdb64ee7519801af2627109`. Preserve existing B1/B2/B3/C1 evidence: 267 regression test files, 5,526 passing tests, 28 passing PostgreSQL concurrency tests, guarded staging build PASS, and six pending migrations. No implementation or validation was repeated.

Owner evidence confirms six USD negative-line invoices with remaining gross of 151000 minor units and original tax 18500, zero prior credits, missing tax-selection/component facts, and zero net reconciliation failures. Two component-tax flags remain unresolved; they cannot be called actual discrepancies or metadata-only from aggregate facts. The other six records in the broader 12-invoice screen are not confirmed negative-line records. A privacy-tokenized standalone query is prepared for owner execution. Do not reconstruct tax facts or modify history. Unattributed historical credits remain blocked without original evidence; partial allocation of signed/incomplete lines is refused; full/residual correction requires established original attribution.

The six completed owner-executed financial assessment queries and their results remain preserved. The new targeted query is a follow-up for unresolved classifications and has not been run.

Recovery policy remains proposed: scheduled daily physical backups, no paid PITR, explicit synthetic-data loss acceptance, and Storage exclusion. Prior restore validation is unverified. Named operator, current backup evidence, and owner risk acceptance remain outstanding; production recovery is separate.

Infrastructure investigation found Supabase's Data API disable setting as the smallest candidate write barrier, subject to live project verification and inventory of Edge Functions, external schedulers, cron jobs, service-role routes, and direct Postgres writers. Hostinger auto-deployment pause prevents new deployments only. No infrastructure control was activated. Maintain the approved project/baseline, six-migration list, and separate controlled deployment gate.

**FINAL VERDICT: BLOCKED / NOT AUTHORIZED FOR STAGING DEPLOYMENT.** Owner financial results, recovery operator/risk acceptance, read-only infrastructure inventory, authorized isolation verification, hosted UAT, and separate deployment authorization remain required. Terminal 2 ON HOLD; Marketing ON HOLD; WP8 GATED; Production UNAUTHORIZED. See `PEVVY_MP026_DR_C1_FINAL_OWNER_POLICY_AND_STAGING_CLEARANCE_REPORT.md`.

## 2026-12-13 — owner policy acceptance and infrastructure verification

Owner approval is recorded as authoritative for the bounded historical financial restrictions and synthetic staging recovery policy. The 12-invoice screening is complete: six negative-line USD invoices (gross 151000, tax 18500, derived net 132500) and six without negative lines (gross 321600, tax 53600, net 268000); combined gross 472600, tax 72100, net 400500. All have zero prior credits, but original source attribution remains incomplete. The two component-tax flags (gross/tax/component 53000/8000/0 and 63000/10500/0) remain unresolved, not reconciled or confirmed defects. Preserve historical facts; refuse unsupported partial allocation and allow full correction/replacement only with original attribution. No historical mutations.

Owner accepts daily physical backup only for synthetic staging, no paid PITR, potential loss after the recovery point, Storage API exclusion, and unverified previous restore validation. Owner will operate recovery/maintenance subject to permissions. Current backup timestamp/retention/target and permissions are not verified.

Read-only Supabase checks confirm project ref `yeklucfthspvejlkffln`, six deployed Edge Functions, six pending migrations, and no installed pg_cron/pg_net or `cron.job` catalog. Active function bundles were not matched to local source; service-role paths and external effects exist in reviewed local function code. GitHub has an active scheduled account-closure workflow whose target project is unresolved. Direct/dormant writers are not proven absent. Data API disable is the smallest documented REST/RPC barrier, but does not by itself freeze Edge Function routes, Auth, Storage, direct Postgres or external effects; current effectiveness is therefore unverified.

Hostinger dashboard and approved frontend could not be verified due unavailable credentials (`SEC_E_NO_CREDENTIALS`). Repository/branch, deployed commit, auto-deploy, exact manual certified-artifact promotion, rollback, cache invalidation and owner permissions remain unknown. Follow the dashboard checklist and proposed isolation/UAT sequence in the final owner clearance report. No hosted setting changed.

**BLOCKED / NOT AUTHORIZED.** Owner policy decisions are complete. Operational blockers are current backup/operator verification, complete writer and function side-effect inventory, effective reversible isolation, Hostinger artifact/rollback evidence, separate isolation/deployment authorization, six migrations, hosted UAT and formal acceptance. Source candidate remains `b464391448b91ac77fdb64ee7519801af2627109`; retained certification is unchanged. No source, tests, builds, migrations, backup, restoration, deployment or push occurred. Terminal 2 ON HOLD; Production UNAUTHORIZED; Marketing ON HOLD; WP8 GATED.

## Controlled staging deployment preflight — 2026-12-13

Owner authorized the controlled release, but execution stopped before hosted changes because a complete temporary barrier could not be activated and verified with the available dashboard access. Preflight confirms clean worktree, source `b464391448b91ac77fdb64ee7519801af2627109` ancestor, remote staging baseline `22bffd9f0442e710d432e3f114d71da941415266`, approved project ref, and six pending migrations. `db push --dry-run --skip-vault` succeeded and listed those six in order. Latest completed physical backup is 2026-12-12 07:29:32.527Z; PITR off.

Downloaded deployed Edge Function sources to temporary storage: five match local source; `billing` has a narrow helper/error-path difference. The hosted helper exists as a `service_role`-only invoker wrapper. GitHub account-closure workflow target is non-staging. No active application database transaction was observed. However, Data API OFF does not block Auth signup or authenticated Storage object writes; current `storage.objects` policies allow authenticated insert/update/delete. Live website returned HTTP 200 but served JS has no Supabase project ref; verify Hostinger build environment before promotion. No toggle, temporary policy, migration, push or deployment occurred. The final owner clearance report contains consolidated owner actions, exact reversible isolation policies, and UAT checklist. Staging remains **BLOCKED at preflight**, Terminal 2 ON HOLD.

## 2026-12-13 — controlled taxation staging release execution

The later owner release directive supersedes the preflight-only status above. Three named restrictive Storage policies were created and verified. The Data API remains OFF by owner direction; anonymous REST writes and the synthetic nonexistent-agency public-booking probe fail closed; anonymous Storage writes are denied; no transaction was active. The six approved migrations applied successfully; migration parity is zero pending, and post-migration schema, grants, RLS and key function privileges were checked. Migration-level historical invoice/payment/credit/deposit rows were not updated; only legacy tax configuration metadata was inserted.

The exact certified source `b464391448b91ac77fdb64ee7519801af2627109` was pushed non-force from baseline `22bffd9f0442e710d432e3f114d71da941415266`; `origin/staging` now equals the source SHA. Hostinger serves a new asset and a 211-file manifest for project `yeklucfthspvejlkffln`, with HTTP 200 and `noindex, nofollow, noarchive`. The hPanel deployment SHA is not exposed to this runner and needs owner confirmation. Temporary Storage policies and Auth signup restrictions remain; Data API is still OFF. Authenticated smoke testing and owner UAT await controlled API reopening. No formal taxation acceptance. Terminal 2 ON HOLD.

## 2026-12-13 — final historical credit integrity remediation

Local candidate continues from `09139ec562e647be438a0562776aa6b46d54a45d`. The full-only planner previously allowed a historical full residual credit without component attribution whenever line allocation was missing. New migration `20261213110000_mp026_historical_credit_tax_attribution_gate.sql` gates the existing planner so preview, issuance and replacement require valid frozen original component facts for taxed full corrections. A sufficient frozen versioned or legacy component remains eligible; aggregate totals alone do not. Partial corrections retain the line-attribution requirement. Disposable PGlite tests cover failure atomicity and supported paths. Targeted suite is 19/19; existing real PostgreSQL concurrency suite is 28/28, with direct PostgreSQL gate/atomicity case underway. INV-00019 was read-only verified as unsupported because it contains no frozen tax components. Exact pending local migrations: `20261213100000_mp026_restore_archived_tax.sql`, `20261213110000_mp026_historical_credit_tax_attribution_gate.sql`. Candidate is local only; taxation not formally accepted; DR-D Optional Products next; Terminal 2 ON HOLD; production unauthorized.

## Final candidate verification — 2026-12-13

Full suite: 268/268 files and 5,537/5,537 tests passed; `check-test-files-ran.mjs` passes with the updated baseline. Real PostgreSQL full harness: 28/28; focused lifecycle fixture: 4/4; PGlite DR-B3 tax document: 19/19. TypeScript, full ESLint (0 errors, 14 existing warnings), and changed-file formatting pass. Guarded staging build passed for 211 files (SHA-256 `50de1f6bd3b905ab6ac17c2eb6ef1511df2fa98791a48e4f1943283915da9f64`). Five repository-wide formatting failures remain in untouched files; six were verified in the starting commit and the changed lifecycle file was formatted. Read-only linked verification found INV-00019 without frozen tax attribution, all three temporary Storage policies absent, and two pending migrations in exact order: archived-tax restore then historical credit-attribution gate. No authenticated hosted browser session was available. Candidate remains local; separate staging authorization, migration-first promotion, owner UAT and formal taxation acceptance remain outstanding.

## Authorized taxation promotion result — 2026-12-13

Exact candidate `7c1723975c8f19ef2c2d498331d60686db9375e3` was pushed non-force from `b464391448b91ac77fdb64ee7519801af2627109` to `origin/staging`. Approved project backup list shows latest completed physical backup `2026-12-13T07:29:25.983Z`. Both pending migrations applied in order and parity is zero pending. Read-only RLS/grant/function checks passed; the INV-00019 preview refuses unsupported partial and full credits, while replacement routes through the same guarded planner. Existing INV-00037 to INV-00038, three credits, 20,000 payment and 21,343 balance were verified unchanged. Hostinger serves the new 211-file artifact with correct staging project and noindex policy. No temporary Storage freeze was active or introduced. Owner UAT and formal acceptance remain open; production unauthorized; Terminal 2 ON HOLD; DR-D Optional Products next.

## 2026-12-14 — targeted taxation UAT findings

Live read-only facts show `INV-00039` has complete GST/GST1/VAT attribution and allocation availability. Its VAT component uses the migrated `legacy` compatibility code, which the UI/PDF had mistaken for absent attribution. This is a presentation classification defect only; no migration or financial correction is needed. Local work removes repeated taxable-base rows from customer-document totals, separates registration details, clarifies base-hire versus additional-charge tax selection, and removes the tax settings dangling separator. Preserved aggregate-only history remains visibly described as such, and the existing historical credit gate is unchanged. Candidate is local only; no hosted record or setting changed. Formal UAT acceptance remains open; MP-026-DR-D Optional Products remains next; Terminal 2 ON HOLD; production unauthorized.

## 2026-12-14 — local taxation remediation release candidate

Source candidate `1e2961ada62b9ec714753556e12850c3c693fcb1` remains a descendant of staging source `7c1723975c8f19ef2c2d498331d60686db9375e3`. Read-only linked staging evidence confirms INV-00039 has complete frozen GST/GST1/VAT line and invoice facts; the VAT warning was a false positive from the migrated identity's `legacy` code. No financial path or schema change, migration, hosted mutation, push, or deployment was made. Updated the existing clearance report, this checkpoint, Master Roadmap and Feature Tracker.

Full suite passed 269 files / 5,542 tests with the inventory guard; TypeScript passed; ESLint had 0 errors and 14 existing warnings; changed-file formatting passed. Guarded staging build passed for project `yeklucfthspvejlkffln`, 211 files, SHA-256 `6ec45bdc73afd327cc5bba7ae72eb526676769189839419d9ee0111601d2d160` (non-blocking `VITE_APP_NAME` and large-chunk warnings). Candidate is local only. Separate staging promotion authorization and focused owner UAT are required before formal taxation acceptance. DR-D Optional Products remains next; Terminal 2 ON HOLD; production unauthorized.

## 2026-12-14 — authorized targeted-remediation promotion; Hostinger stale

Exact source `1e2961ada62b9ec714753556e12850c3c693fcb1` was non-force promoted from expected baseline `7c1723975c8f19ef2c2d498331d60686db9375e3`; live `origin/staging` matches the candidate. Hosted site HTTP 200 retains the approved staging project ref and `noindex, nofollow, noarchive`, but continues to serve `/assets/index-C_mEOSFQ.js`. Candidate artifact entry is `/assets/index-BfU6Cx3o.js`; requesting it currently returns SPA HTML fallback (3,624 bytes), so Hostinger has not demonstrably completed the automatic deployment. No migrations, hosted financial/data mutations or configuration changes occurred. Retained local release certification is unchanged (269 files / 5,542 tests, TypeScript, lint 0 errors/14 existing warnings, changed-file formatting, guarded build SHA-256 `6ec45bdc73afd327cc5bba7ae72eb526676769189839419d9ee0111601d2d160`).

Status is **STAGING BRANCH PROMOTED — HOSTED DEPLOYMENT VERIFICATION BLOCKED**; do not mark deployed or formally accepted. Owner must inspect Hostinger Websites → Manage → Git / Deployments for the staging site, confirm completed source SHA `1e2961ada62b9ec714753556e12850c3c693fcb1`, and provide the deployment record or cause the existing staging branch deployment to complete. Then verify fresh hashed assets and complete the five focused owner checks in the taxation clearance report. The served environment chunk identifies approved project `yeklucfthspvejlkffln`; production project ref was absent. INV-00039/RNT-2026-00025 and stored PDFs remain unchanged. No migration is required. Terminal 2/Marketing ON HOLD; WP8 GATED; production unauthorized; DR-D remains separately gated.

## 2026-12-14 — invoice summary and registration correction candidate

Read-only staging snapshot for INV-00040 is financially correct: base subtotal 30,000 + frozen extras 10,000, tax 14,893, total 54,893. PDF renderer had omitted `extras_minor` because the legacy subtotal is hire-only. It now displays frozen base plus extras before a separate discount row, and renders untaxed charges as an included disclosure. Frozen tax registrations are deduplicated and moved from financial summaries to agency contact headers for invoices, credits, and agreements; long identifiers wrap. No data, migration, financial posting, settlement or stored PDF changes.

Candidate source commit `ee6653a` (full SHA in final handoff), based on staging source `1e2961ada62b9ec714753556e12850c3c693fcb1`. Generated-PDF tests passed 42/42; final agreement layout assertion passed 10/10. Full suite 269 files / 5,546 tests passed with the inventory guard after the intentional four-test baseline update. TypeScript passed; ESLint 0 errors / 14 existing warnings; changed-file formatting and whitespace passed. Guarded staging build passed: 212 files, SHA-256 `0f6976c69e045f03e0cc7a27353365731853e9ede25430e0f180e91011588b2f`.

Previous candidate's public staging assets remain stale on independent cache-busted verification: HTTP 200/noindex and approved staging environment ref, but root serves `index-C_mEOSFQ.js` and old page chunks, while local remediation build has `index-CzDjTORQ.js`. `origin/staging` remains at `1e2961ada62b9ec714753556e12850c3c693fcb1`. No push or hosted change. Local candidate is awaiting separate staging promotion authorization; corrected-document UAT is still open. Terminal 2/Marketing ON HOLD; WP8 GATED; production unauthorized; DR-D requires separate authorization.

## 2026-12-14 — final document correction promoted

Source `ee6653a8175f295a4c236824215049b04b96eb83` was promoted non-force after clean-worktree, ancestry, authenticated remote baseline, linked-project and migration-parity checks. The remote staging branch now matches the source. Staging project `yeklucfthspvejlkffln` has zero pending migrations. No database change or hosted financial mutation occurred.

Fresh public HTML is HTTP 200 with noindex/nofollow/noarchive. The current environment chunk identifies the approved staging project and contains no production reference. The active invoice query chunk references the invoice PDF asset; the active agreement chunk references the agreement PDF asset. Both served PDF chunks are byte-identical to the local certified build, with SHA-256 `521a36cf7c3c3e984a75f9855c7aa47d82278a6c861db4a700acbd92ceb39681` and `c05f346483a5112d378b1e626cb3c9681b2bf361cd2511acd853dc1d126e82ef`, respectively. No whole-site byte identity is claimed. **Status: DEPLOYED TO STAGING — FINAL TARGETED OWNER DOCUMENT ACCEPTANCE PENDING.** Owner UAT remains the fresh synthetic invoice subtotal/total check and fresh invoice, credit note and agreement registration-header/layout checks. Do not mutate or regenerate INV-00040 or RNT-2026-00026 artifacts. No production access; Terminal 2/Marketing ON HOLD; WP8 GATED; DR-D awaits separate authorization.

## 2026-12-14 — owner acceptance closeout

Owner manual staging UAT accepted the deployed source `ee6653a8175f295a4c236824215049b04b96eb83` for project `yeklucfthspvejlkffln`. All eight targeted document requirements passed. Evidence covers RNT-2026-00027 charge, reversal, selective tax, rental extension and discrepancy detection; INV-00041 and INV-00042; and RNT-2026-00028, INV-00043, its agreement, and CRN-00028. Financial values, registration display, reversal history, and preservation of source invoice/rental charges are recorded in the consolidated final owner UAT report. INV-00042 registration behavior is owner-observed and consistent with frozen snapshots; no database-level verification is asserted.

**MP-026 CLOSED — INTERNATIONAL TAXATION COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED.** 8/8 pass; 0 fail; 0 targeted tests outstanding; 0 new defects. This closeout made documentation changes only. Production NOT AUTHORIZED; Terminal 2 Marketing ON HOLD; WP8 GATED; DR-D Optional Products awaits separate owner authorization.

## 2026-12-14 — post-taxation roadmap handoff

The accepted application baseline remains `ee6653a8175f295a4c236824215049b04b96eb83` on staging project `yeklucfthspvejlkffln`. MP-026 and International Taxation are closed, deployed and owner accepted (8/8). The current repo-backed product reconciliation and proposed DR-D implementation scope are in `PEVVY_POST_MP026_ROADMAP_AND_ARCHITECTURE_ASSESSMENT.md`; that addendum supersedes earlier recommendations to implement DR-B next.

`MP026-DR-D` Optional Products is next planned, but implementation remains unauthorized pending the owner decisions documented in that handoff. `MP026-DR-A` remains separate/deferred; WP8 remains GATED; WP10 catalogue integration is later-phase; platform readiness and DR-C2 remain separate obligations. Production is NOT AUTHORIZED; Terminal 2 Marketing is ON HOLD. No application, database, or financial change was made for this roadmap reconciliation.

## 2026-12-15 — DR-D Phase 1 local implementation checkpoint

The owner approved local Phase 1 implementation and certification. Current implementation includes the tenant-scoped catalogue, three additive data structures, server-authoritative pricing/tax posting, new and existing rental selection, full-duration protection and committed standard-product guards, extension facts, timeline, Settings surface and semantic Lucide icons. Root `DESIGN.md` and `AGENTS.md` now provide the required permanent design governance.

Preflight confirmed branch `integration/master-roadmap` at accepted HEAD `885b6241a2d1459db06838a5e1226c56ad19f763`, accepted MP-026 source ancestry, remote `origin/staging` unchanged at `ee6653a8175f295a4c236824215049b04b96eb83`, linked staging project `yeklucfthspvejlkffln`, and one local migration ahead of remote (`20261214100000_mp026_dr_d_optional_products.sql`). No staging mutation or deployment occurred. Certification details, policy-by-policy status, gaps and next steps are in `PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md`. Result remains **PARTIAL** pending final canonical run and remaining lifecycle/financial fixture coverage; authenticated browser validation is unavailable. MP-026 closure remains unchanged. Marketing ON HOLD; WP8 GATED; production unauthorized.

## 2026-12-15 — DR-D Phase 1 R1 certification completion

This R1 record supersedes the preceding PARTIAL local verification status. Source candidate `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` includes additive migration `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`, following `20261214100000_mp026_dr_d_optional_products.sql`. The correction migration closes null correction-code validation and pre-service per-day repricing on schedule changes using exact reversals and frozen facts. All seven owner policies pass local technical verification. Canonical suite/inventory guard: 270 files/5,564 tests PASS; real PostgreSQL concurrency: 7 files/31 tests PASS; focused Optional Products DB: 17/17; TypeScript PASS; ESLint 0 errors/14 pre-existing warnings; formatting/whitespace PASS; guarded artifact 216 files, SHA-256 `d916a189eeb4b6688ea1b15c5c3a6ecf209b50363415b5ece283eada24c5a3d8`.

No staging migration, push, deployment, hosted financial mutation or production access occurred. Remote staging remains at `ee6653a8175f295a4c236824215049b04b96eb83`, project `yeklucfthspvejlkffln`. Authenticated browser screenshots were unavailable; owner UAT remains pending. MP-026 taxation stays CLOSED / OWNER ACCEPTED. Marketing ON HOLD; WP8 GATED; production unauthorized; DR-A and other packages not activated.

## 2026-12-15 — DR-D R1 promotion preflight

Preflight confirmed a clean worktree at `b7e099194019343dd8c640e005aa80b4af97f437`, certified source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`, and authenticated remote `staging` at expected baseline `ee6653a8175f295a4c236824215049b04b96eb83`. The linked project is `yeklucfthspvejlkffln`; the successful migration dry-run listed only the two authorized migrations in order: `20261214100000_mp026_dr_d_optional_products.sql`, `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`. The latest observed completed physical backup is `2026-12-15T07:29:24.300Z`; PITR is off. Public staging returned HTTP 200 and served the existing noindex/nofollow/noarchive directives.

Promotion is **BLOCKED BEFORE HOSTED MUTATION** pending owner dashboard confirmation of recovery-operator restore permission and separate-project target, Hostinger's current deployment/automatic-deploy/rollback settings and owner control, and no competing deployment. No isolation, migration, push, deployment or financial mutation occurred. The migration dry-run is not migration parity; the stalled migration-list command and absence of post-migration checks are recorded in the DR-D report. MP-026 taxation remains closed and accepted; Marketing ON HOLD; WP8 GATED; production unauthorized.

## 2026-12-15 — Owner blocker clearance and isolation gate

The owner-confirmed recovery, Hostinger and competing-release gates are accepted. Live migration reconciliation passes: 198 applied through `20261213110000`, exactly two authorized pending migrations, no remote-only or divergent versions. Read-only inventory found zero open transactions, no `pg_cron`/`pg_net`, and the prior temporary Storage policies absent. Six Edge Functions remain active; the current database/API write-isolation state has not been changed. **Blocked before isolation and migration** until the owner-operated temporary controls block Storage writes and prevent or establish harmlessness of service-role Edge Function and webhook writers while retaining migration access. No hosted mutation occurred. Details are in the DR-D implementation report.

## 2026-12-15 — DR-D R1 staging release execution result

The owner’s final isolation clearance supersedes the preceding blocked state. The two authorized migrations were applied in order; live history is 200 applied through `20261215100000`, with zero pending or divergent versions. Structural checks confirm RLS, tenant-scoped references, read-only table grants, authenticated-only RPC access, purge integration and product lifecycle/reversal triggers. No historical financial rows were rewritten.

Certified source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` was non-force promoted and is the current `origin/staging` SHA. Hostinger subsequently served fresh HTTP 200 HTML and valid JavaScript/CSS assets with Optional Products and lifecycle markers. The approved staging project reference and noindex/nofollow/noarchive protections were observed. Selected Optional Products and document adapter assets match local files exactly; other assets differ, so whole-artifact equivalence is not claimed. The initial stale asset response resolved after deployment propagation. The latest completed physical backup remains `2026-12-15T07:29:24.300Z`; PITR remains off.

Data API remains OFF pending owner restoration to ON. Signup and anonymous sign-in remain OFF. The three temporary restrictive Storage policies have been removed and verified absent; original unrelated policy counts and RLS were preserved. A 400-second-plus drain observed zero active database transactions/queries; Edge invocation logs were unavailable, with safety established by Data API denial, inspected database-first function source and owner confirmation that no retrying Stripe deliveries or staging schedules were active. Authenticated browser and product-specific PDF owner UAT remain outstanding. **Current: MP026-DR-D PHASE 1 R1 — STAGING DEPLOYED — DATA API RESTORATION PENDING.** Production unauthorized; Marketing ON HOLD; WP8 GATED.

## 2026-12-15 — Final DR-D post-restoration verification

Owner restoration of the staging Data API is confirmed. A valid-key read-only REST query now reaches PostgreSQL and returns the expected anonymous `42501` privilege denial rather than disabled-API `PGRST002`. Auth settings return `disable_signup=true`; anonymous sign-ins remain OFF by owner confirmation (the public settings response does not expose that flag). No authorized authenticated browser session is available, so authenticated application access remains unverified.

Storage `/version` and read-only bucket-list endpoints return HTTP 200. The three temporary release policies remain absent, Storage RLS remains enabled, and unrelated policy counts remain DELETE 8 / INSERT 8 / SELECT 8 / UPDATE 6. No Storage objects were created or modified. The webhook ledger aggregate shows 8 rows, zero failed and zero unprocessed; latest event is December 8. Stripe’s external delivery queue and Supabase function logs are unavailable; owner previously confirmed no pending retries, and no event was sent or replayed.

Migration parity remains 200 applied / zero pending / zero divergent through `20261215100000`. `origin/staging` remains `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`. **Current disposition: MP026-DR-D PHASE 1 R1 — DEPLOYED TO STAGING — OWNER UAT PENDING.** Prior Data API restoration-pending language is superseded. Product-specific authenticated browser and generated PDF acceptance remain outstanding. See the DR-D implementation report for the owner UAT checklist and fixture. Production unauthorized; Marketing ON HOLD; WP8 GATED; DR-A deferred.

## 2026-12-16 — DR-D R4 local remediation status

This is the current DR-D disposition and supersedes the R3 local blocker summary without changing accepted R1 staging. Local source candidate `99bf2bac34c1e3777f2fdf503a7cf659edef5eeb` carries standalone customer concessions through immutable replacement-invoice settlement snapshots, adds authoritative one-use replacement/extension/early-handover quotes, coordinates early handover atomically, updates the affected compact dialogues, and adds direct-bypass/concurrent early-handover PostgreSQL checks. Implementation commit `e9e4a3f04627da3912594a094c98162400cdee97` precedes the focused concurrency test commit. R2, R3, and R4 migrations remain local only. The accepted staging source is `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`; no live staging state was queried or changed during R4.

Certification: 274/274 canonical files and 5,603/5,603 tests PASS; inventory guard PASS; PostgreSQL 17.12 replay 203/203 migrations PASS; real PostgreSQL full suite 7 files / 33 tests PASS plus updated invoice-lifecycle suite 8/8, for 35 distinct concurrency assertions; TypeScript PASS; ESLint 0 errors / 14 existing warnings; changed-file format and Git whitespace PASS. Guarded staging build PASS for project `yeklucfthspvejlkffln`, 216 files, SHA-256 `3bd2d83686cf03b636a6f2a06fee2d6e9e57cc0fcb9c2e7f3e7006556c2992c2`.

Six synthetic PDFs were generated through existing document components and text-checked, but they were not loaded from database snapshots and rasterized page inspection could not run: no local PDF rasterizer is installed and Edge headless rendering is blocked by system policy. Authenticated browser certification is also outstanding because Docker Desktop could not start the local Supabase Auth/API stack. **Historical R4 local status: BLOCKED pending visual/integrated evidence; this was superseded by the authorized R4 staging promotion recorded later in this checkpoint.** The full evidence, local artifact paths, migration checksums, compatibility warning, controlled staging sequence, and focused re-UAT list are in the R4 section of the DR-D report. No shared migration, push, deployment, financial mutation, or production access occurred in that R4 local certification phase. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-17 — DR-D R4.1 owner UAT remediation

**Historical interim evidence below applies to the earlier `b9b92ac` candidate only and is superseded by the final local certification entry at the top of this checkpoint.** Its test counts and artifact hash are retained for audit history, not as the final R4.1 candidate evidence.

**Historical interim disposition (superseded 2026-12-17): DR-D R4.1 was BLOCKED pending an editable early-handover rate.** That implementation blocker is resolved in source `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` and locally certified as recorded at the beginning of this checkpoint. The R4.1 work remains unpromoted; targeted owner UAT is pending.

Certification against the current candidate: canonical **276/276 files, 5,616/5,616 tests** and inventory guard PASS; native PostgreSQL concurrency **7/7 files, 49/49 tests** PASS; TypeScript PASS; ESLint 0 errors / 14 existing warnings; changed-file Prettier and whitespace PASS. Repository-wide format check still identifies five unrelated pre-existing files. Guarded staging artifact PASS: 216 files, SHA-256 `48842e0fe8f3b4dff2ead8d5028b31b4601ba1b40da34b7cbc3831b82459cf85`. Two R4.1 migrations are local and unapplied. The early-handover dialog now triggers quotes with formatted odometer values, but server quote/commit still uses vehicle catalogue repricing and lacks an editable operator-approved rate and full settlement preview; do not promote until implemented and recertified.

No staging migration, remote push, deployment, hosted financial mutation or production access occurred. Authenticated integrated browser and actual database-backed PDF visual acceptance remain owner-approved staging UAT items. Prior deployed R4 remains the staging state. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized. See the implementation report’s consolidated R4.1 register and migration checksums.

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

## 2026-12-21 — supplemental Stripe event and C1 release gate

Owner confirms Stripe test keys and no active payment processing or payment test. Automatic retry status is still unverified. A supplied sandbox subscription-update event was checked against staging read-only: no exact event ledger row; the supplied organization and subscription are absent from staging; the supplied legacy price key is absent from the current staging catalogue. The Stripe customer ID was not supplied, so customer mapping cannot be confirmed. Do not infer retry scheduling from `pending_webhooks=1` and do not classify the event as a staging billing mutation. Full identifiers are preserved only in the restricted evidence directory; the general assessment redacts them.

Deployed v4 resolves tenants through the mapped Stripe customer ID and maps plans from exact Stripe price IDs; it does not trust event organization metadata or price nickname/lookup key. It fetches subscription state with its configured API request version and reads item-level period fields. Flexible billing is not explicitly handled as a separate branch. Generic HTTP 500 can arise from a claim failure before event persistence, but later failure paths can produce the same response. Root cause and source environment remain unestablished.

Proposed narrow C1 isolation contingency: request explicit owner authorization to temporarily disable only the staging Stripe webhook endpoint if retry status cannot be confirmed; verify that endpoint is disabled, keep it contained only for the release window, restore Data API first, then re-enable and perform read-only projection reconciliation. This change is not authorized/performed and carries an event reconciliation gap. Until retry disposition and competing scheduler/direct/service-role writer conditions are confirmed, **C1 remains held before isolation**. A recent GitHub run-list read showed no in-progress staging workflow. The public staging site and robots file responded HTTP 200 with noindex/nofollow/noarchive HTML markers and Googlebot disallow; these observations do not verify Hostinger deployment settings or all external writers. Data API, Stripe configuration, migration and remote branch remain unchanged.

Scheduler evidence refinement: the repository has a daily scheduled account-closure workflow on `main`; a recent scheduled run completed and its secret name is configured. Its Functions URL was compared without publishing the value and does not match the approved staging project URL. No function was invoked and no secret value was read. This narrows the repository workflow concern but does not establish its target/runtime effects or rule out other staging schedulers/writers. Hostinger control-plane settings remain unverified.

## 2026-12-21 — C1 fresh preflight

Fresh pre-isolation checks passed: clean C1 release checkout at exact candidate `2c4def5666582f2edd61794f0aa58e9091ddb796`; ancestry and remote staging baseline `6f9299d7c17cfe020484fac6dd0e5f514544fd7e` match; migration checksum matches; live history 215 applied through `20261230100000`, exactly one pending `20261231100000`, zero remote-only. Latest completed physical backup remains `2026-12-20T07:29:15.370Z`; PITR is off. Candidate diff is the three certified inventory/migration/test paths only.

Data API is ON/public-only; a safe table request reached the API and returned anonymous privilege denial `42501`; `app` and `graphql_public` returned `PGRST106`. Auth reports signup disabled; anonymous sign-in remains owner-attested OFF. The expected pre-C1 invoice-number function is still postgres-owned SECURITY DEFINER with empty search path, authenticated execute only, and without the tenant/billing predicates the migration is intended to add. Three legitimate invoker callers remain. Current database sample: zero active other sessions, zero idle-in-transaction, seven other idle sessions; pg_cron/pg_net absent. No in-progress GitHub staging run. The daily account-closure workflow on `main` has a configured Functions URL that does not match the approved staging project. Other staging writers and Edge runtime inactivity cannot be completely established from invocation logs.

Owner attests current Stripe test mode/no payment testing, no external scripts/cron to their knowledge, and Hostinger staging branch/automatic deployment/recovery settings. Owner has explicitly authorized temporary disablement of the staging PevvyStaging webhook and accepts the potential event gap. **Historical pre-isolation state; superseded by the 2026-12-21 execution addendum below.**

## 2026-12-21 — C1 controlled execution status

The exact certified C1 candidate `2c4def5666582f2edd61794f0aa58e9091ddb796` is now the authenticated remote `staging` SHA. Migration `20261231100000_invoice_number_authorization.sql` (SHA-256 `65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`) advanced staging from 215 to 216 applied; latest is `20261231100000`; zero pending/remote-only. Independent function/privilege/guard checks passed. Fresh isolation drain was approximately 481 seconds with six interval and one final database snapshots showing zero active other sessions and zero idle-in-transaction sessions. Edge invocation logs are unavailable.

GitHub Verify run `50732629590` passed for the exact source. Read-only hosted page/assets showed the staging project reference and indexing restrictions; no frontend source changed. Hostinger dashboard source-specific deployment record is not accessible here and is awaiting owner confirmation. Data API remains OFF pending owner restoration and independent readback. `PevvyStaging` disabled status is owner-attested, with no exact action timestamp. Do not mark staging reopened until independent restoration verification. C1 UAT remains pending; webhook remediation is separate and high severity; C2 deployment/activation remains unauthorized.

## 2026-12-21 — C1 operational restoration verification

Owner evidence now confirms Hostinger repository `atlas-car-rental-saas`, branch `staging`, status Completed and Current, displayed SHA prefix `2c4def56`, displayed timestamp `2026-12-21 00:05:49` with timezone unspecified. The independently verified full remote SHA is `2c4def5666582f2edd61794f0aa58e9091ddb796`; prefix matches. Owner confirms Data API ON. Independent public-client REST checks returned `42501` for an anonymous public table read and `PGRST106` for both `app` and `graphql_public`. Auth settings independently show `disable_signup=true` and `external.anonymous_users=false`; both signup and anonymous sign-in are disabled. Migration inventory is 216 local/remote matches, zero pending/remote-only/divergent. Home page and robots checks are HTTP 200, expected noindex markers remain, and Storage read endpoint is HTTP 200. Saved restricted evidence and checksums are recorded in the C1 report. **Current next gate:** owner re-enables only PevvyStaging and supplies its actual restoration time; then perform read-only webhook/billing reconciliation. No replay. C1 authenticated UAT remains pending; C2 is not started.

## 2026-12-21 — C1 endpoint restoration and billing ledger follow-up

Owner reports PevvyStaging enabled with the staging URL; exact saved timestamp was supplied as a placeholder and remains unknown. At 05:48:38.876524Z the ledger had 9 rows, none open or marked failed, max attempts 2; latest row was `invoice.paid` / `ignored_unknown_customer` at 04:07:07.650985Z. Since Dec 20 there was one such ignored event; it is not correlated to the isolation interval. A projection read at 05:49:55.317819Z found one test/active subscription, invoice status paid, no payment failure timestamp, latest projected event/sync Dec 20 04:48Z. The previous composite query displayed a false positive because it tested non-nullness of a boolean aggregate; corrected SQL shows zero payment-failure markers. The historical Stripe 500 failures remain unexplained and uncorrelated; projection-to-Stripe agreement is not established. The endpoint active state is owner-attested, not independently read from Stripe. No replay or mutation occurred. C1 UAT remains pending; next package is separate C2 integration/certification only, not deployment/activation.

## 2026-12-21 — current C1/C2 execution checkpoint

C1 invoice-number hardening is deployed at `2c4def5666582f2edd61794f0aa58e9091ddb796`; operational restoration checks are recorded. C1 authenticated owner UAT remains pending. Exact PevvyStaging disablement/restoration timestamps were not supplied; do not infer an isolation interval.

C2 account-closure integration is a separate candidate at `00a03c81ac2565f8363d1beee1282e151c090bde`, based on C1. Exact GitHub Verify 50827545982 passed the full 304-file/6,230-test inventory, native PostgreSQL replay of 216 migrations and 8 concurrency files/69 tests, static analysis, and guarded build (222 files; SHA-256 `f281a748b0c0a9b00e61fbb8ae9723493d8985382d1c11d3fee136184a79faf3`). C2 adds no migration. Candidate is on `integration/c2-account-closure`; it has not been promoted to staging. No account closure, notice function, schedule or purge was activated.

The C1 owner UAT guide is `PEVVY_C1_OWNER_UAT_GUIDE_20261221.md`. The staging billing-webhook HTTP 500 finding is high severity, unresolved and separate; the bounded plan is `PEVVY_BILLING_WEBHOOK_REMEDIATION_PLAN_20261221.md`. Next: C1 owner UAT may proceed without C2 deployment; any C2 deployment/activation and billing remediation require separate authorization. Marketing/Broker remain on hold; production unauthorized.

## 2026-12-21 — C1 financial owner UAT and backend verification

Owner completed authenticated financial UAT for `RNT-2026-00043`. Read-only staging database evidence reconciles INV-00054, CRN-00036 standalone concession, CRN-00037 replacement closure credit, INV-00055 concession carry, rental payment/refund, separate deposit collection/refund, and final $456 adjusted obligation / $456 net rental payments / $0 due / $0 held. C1 source remains `2c4def5666582f2edd61794f0aa58e9091ddb796`; linked staging migration inventory remains 216 through `20261231100000`, zero pending/remote-only/divergent.

**Current qualification:** no formal C1 acceptance. Exact actor role-at-authorization remains disputed/unverified (one specialist found current owner membership; lead and another found no auth/membership row). The replacement warning mixes net and gross bases while its $48 delta is only valid on comparable bases. Owner-reported PDFs were content-reviewed but repeat credit-note binary hashes differ; rendered/database-backed PDF acceptance remains open. Known deposit authorization/integrity and Stripe webhook findings stay open and separate. See `PEVVY_C1_OWNER_UAT_AND_BACKEND_VERIFICATION_REPORT_20261221.md`. C2 remains certified but undeployed; no hosted mutation occurred in this verification.

## 2026-12-21 C1 final acceptance reconciliation

The owner financial UAT on RNT-2026-00043 passes for the demonstrated scenario: INV-00054 $528, standalone CRN-00036 $120 obligation reduction, $48 Vehicle Collection charge, CRN-00037 $408 replacement closure credit, INV-00055 $576 gross with concession carried once, adjusted obligation/net payments $456, due $0, and separate $300 deposit collection/refund ending at $0 held. No repeat of this financial sequence is requested absent a specific regression.

The prior deposit-authorizer membership discrepancy is corrected: a query UUID transcription error caused the earlier empty result. The persisted actor matches an Auth user and active owner membership in the rental organization, with membership timestamps before authorization. This strongly supports historical authorization but is not complete event-sourced proof. Exact identifiers remain outside Git.

F1 direct deposit-held write and F3/INS direct active-rental insertion are confirmed security/lifecycle defects; targeted isolated PGlite reproductions passed. F2 zero deposit on public lead conversion is confirmed behavior but remains policy-dependent, not a security bypass. No fixes were made. The proposed minimum package is a separately authorized forward-only F1/F3 guard correction and native PostgreSQL certification; F2 stays outside until policy approval.

PDF binary immutability is unverified; owner reports equal extracted text but different checksums, and actual PDFs were not available for independent metadata/content comparison. The replacement warning’s $408 adjusted amount versus $576 gross amount with $48 difference is a confirmed presentation inconsistency. The responsive three-column Optional Products catalogue direction and warning correction are added to existing proposed UX planning only.

Current C1 remains deployed, financial UAT scenario passed, formal acceptance pending. C2 remains certified but undeployed. Billing webhook failures remain a separate high-severity package. Marketing/Broker ON HOLD; production unauthorized. See PEVVY_C1_FINAL_ACCEPTANCE_RECONCILIATION_REPORT_20261221.md.

## 2026-12-21 — Wave 1 conditional release gate and Wave 2 execution (historical, superseded below)

The owner authorized conditional release of Wave 1 `0583840d3fa539ea22942ee8b1b92e547571e876`. During the required native derived-amount security check, a caller-set GUC trust gap was identified. Authenticated-role direct table UPDATE is denied by current grants in the full chain; however the service-role/direct update path and the overall exception design require the nested-trigger correction. Promotion was stopped before isolation. Local correction branch: `codex/wave1-derived-amount-guard`, worktree `E:\pevvy-wave1-guard-correction`; migration and regression certification are in progress. No staging changes were made. Exact-candidate remote CI for the original SHA was not present.

Wave 2 Expenses candidate `c5b7593e33b3e0a49bee86c38a9d464d63c4e9a2` is separate and based on the Wave 1 source. Focused 19/19 and targeted gates pass, independent review found no financial semantic changes, full canonical verification and responsive visual evidence remain pending. Billing-webhook source identity is reconciled, but historical event failure cause is still unverified. This is not a runtime fix.

At that time, the next work was to finish the local guard correction/native replay, independently review it and complete candidate certification. That work is complete as recorded in the later Wave 1 correction certification section. No production, Marketing, Broker, C2 deployment, webhook replay, billing mutation or F2 policy implementation is authorized.

## 2026-12-21 — Wave 2 Expenses final evidence

Final local candidate `62bfa429c346a92e3ea614e60357a7e7995dabb8`; canonical 304/304 files and 6,238/6,238 tests pass, inventory guard pass after baseline accounts for the one added assertion, TypeScript and full lint pass (0 errors/17 existing warnings), changed format/whitespace pass, and guarded build pass (222 files, SHA-256 `533fe5ba2c692903bfe4276a0b09b267084dbeb79255acdc89862bee2d4c9c0c`). Independent review found no financial behavior change. Responsive rendered evidence outstanding. No staging deployment.

## 2026-12-21 — Wave 1 security blocker and local correction

A differential disposable PostgreSQL 17 test confirmed that the original Wave 1 GUC exception could be spoofed under the service role: both derived obligation/payment columns changed through a direct rental UPDATE. Current table grants reject the same direct statement under `authenticated` with SQLSTATE 42501. No exposed PostgREST route was demonstrated. The correction is local only: branch `codex/wave1-derived-amount-guard`, candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa`; additional migration `20270102100000_wave1_nested_derived_guard.sql`, SHA-256 `EA094D95735E0A6B06ABBE77C03BF5DDE51794E1AE36B7DB876E92552EFF9833`. Native full-chain suite passes 9 files/75 tests over 218 migrations. Canonical tests on this exact candidate are still running, and no exact-candidate remote CI or staging release exists. This supersedes any current statement that candidate `0583840` can be promoted under its previous single-migration release inventory.

## 2026-12-21 — Wave 1 correction certification complete / promotion held

The prior canonical “running” status is superseded. Corrected Wave 1 candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` passed 304/304 canonical test files and 6,237/6,237 tests; inventory guard passed. Native PostgreSQL 17 full-chain replay/concurrency passed 9/9 files, 75/75 tests, 218 migrations. TypeScript, focused lint, changed formatting, whitespace and independent security review passed. Exact-candidate remote CI is not present. This local candidate has no new guarded artifact; the prior 222-file artifact was built from unsafe ancestor `0583840` and cannot be attributed to the corrected source. Release remains held before isolation until fresh exact-source authorization, exact-candidate remote CI and fresh operational gates are satisfied. No staging mutation or push occurred.

Wave 2 Expenses remains local at `62bfa429c346a92e3ea614e60357a7e7995dabb8`; its own canonical run passed 304 files/6,238 tests, inventory guard, typecheck, lint and guarded build. It descends from the unsafe original Wave 1 source and must be integrated with the correction and recertified before any future promotion. Expenses responsive rendered evidence remains outstanding. Wave 1 Optional Products and four-stage lifecycle synthetic desktop/tablet/mobile screenshots exist under `E:\pevvy-wave1-integrated\e2e-artifacts\wave1-ux\`. Webhook investigation remains a separate high-severity package with no runtime fix or replay; historical event-specific root cause remains unverified.

The corrected Wave 1 candidate was also built with the guarded staging build procedure: 222 files, SHA-256 `fa6ce65523151944fe4eddcab251acaa280878a3f233ce3207795f7aaab18f16`, same content hash as the prior build because the frontend source is unchanged. The build ran against the approved staging project with only browser-safe configuration; its temporary local environment file was removed. No artifact was deployed.

## 2026-12-22 UTC — Wave 1 exact-SHA remote verification

Candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` is published to the dedicated branch only, and exact GitHub Verify run `50955877998` passed. Canonical 304 files / 6,237 tests; native PostgreSQL 9 files / 75 tests; static analysis; and guarded build 222 files, approved staging project, artifact SHA-256 `f07561b532093da07d2804fb7d945031d45dff012ebe34af4ffdfa1b12a9e935` all passed. The exact staging branch remains at `2c4def5666582f2edd61794f0aa58e9091ddb796`. Read-only site check confirmed staging URL, project reference and browser-safe deployment; deployed Edge Function inventory, live migration parity, fresh backup/recovery, current writers/schedulers and Hostinger recovery controls remain unverified. No staging mutation occurred. Track A release remains held on those live operational gates and separate staging authorization.

## 2026-12-22 — Wave 2 execution checkpoint

Current package hashes, migration checksums and certification boundaries are recorded in `PEVVY_WAVE_2_COMMERCIAL_IMPLEMENTATION_AND_CERTIFICATION_REPORT_20261221.md`. W2-D commit `d3c551629d7ca3a23faa95b22dc53c36cf7a2b67` has focused 64/64 UI tests; native PostgreSQL/concurrency and guarded build are outstanding. W2-E/G commit `9aa99b97c02fa20de6bd7a2d67e2fb1a8114a340` has focused 32/32 tests, TypeScript/source checks, and independent source review; its two new scoped tables are unclassified for account closure under the explicitly deferred retention/deletion policy, so closure preflight remains fail-closed. W2-I is in implementation; W2-P remains lead-owned and not started. Expenses is separate at `c09b4291a6bced9e205c48e49d4ba7f31a766cb7`, focused 28/28, with final exact-candidate canonical/review pending. No staging or production deployment is authorized or claimed.

## 2026-12-22 — Expenses exact-candidate certification checkpoint

The corrected-lineage Expenses candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7` completed 306/306 files and 6,247/6,247 tests without test failures. Only inventory guard exit is the expected lead-owned baseline mismatch (304/6,238 versus 306/6,247); baseline was not changed in the isolated worktree. TypeScript, scoped ESLint, formatting and whitespace pass. Seven screenshot states exist for populated desktop/tablet/mobile, 200% zoom and single-expense desktop/tablet/mobile. Guarded artifact and independent final review remain outstanding.

Independent review of final Expenses source candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7` found no material issue in ranking completeness, tab semantics, page-level URL filtering or inspected populated desktop/mobile/200% screenshot reconciliation. Mixed-currency visual behavior and five other screenshot states were not independently opened. Build guard remains unverified; no final artifact hash is claimed.

A separate combined deposit/eligibility integration checkpoint now exists at `E:\pevvy-wave2-commercial-integrated`, branch `codex/wave2-commercial-integrated`, SHA `345b46e9896dcd6bf5ff636b779bfc33ca392ce0`. It is based on corrected Wave 1 and applies W2-D then W2-E migrations in timestamp order. Combined TypeScript and focused 34/34 deposit/eligibility tests pass. This is not final integrated certification; W2-I/P remain outstanding and no native PostgreSQL replay has been completed.

The first combined D/E/I checkpoint `27e0861` passed TypeScript and 149/150 focused tests. One test fixture directly inserted a customer without the W2-I-required phone identity, and independent source review found that authenticated direct create/import/update paths could still forge normalized identity. The initial I commit `18dc416` is not certified; a server-authoritative write-path correction is being developed. No staging changes occurred.

## 2026-12-22 — Wave 2 commercial integrated checkpoint

Exact local candidate: `c47e81e4d20e19110690926fe414c5ef25eee398`, branch `codex/wave2-commercial-integrated`, based on corrected Wave 1 `476f6e1ab2cd1bfd436d03b000722ce2993398fa`. The integrated implementation covers owner-approved deposits, eligibility/DNR, telephone/identity, public lead conversion and eligibility governance. It has 228 ordered migrations; exact Wave 2 migration checksums are recorded in `PEVVY_WAVE_2_COMMERCIAL_IMPLEMENTATION_AND_CERTIFICATION_REPORT_20261221.md`.

TypeScript, full ESLint (0 errors/17 warnings), changed formatting, Git whitespace and guarded staging build (225 files, SHA-256 `d3de72ea295ed6920fc9b13e941ecd1a435ddf7ba12ff33fde16c6e7d743f95c`) pass. Canonical inventory is 309 files/6,277 tests; all files ran, 6,246 passed and 31 failed across four account-closure files. The fail-closed closure preflight refuses three new eligibility/identity tables because agency-closure retention/deletion remains deferred. Native PostgreSQL/concurrency and responsive authenticated browser evidence are not verified. Full technical certification is therefore blocked. No Wave 2 staging migration, promotion, deployment or owner acceptance occurred.

Next bounded requirement: resolve only the closure treatment of the three named tables (or authorize a compatible fail-closed design), then run affected closure tests, native PostgreSQL full-chain/concurrency and the remaining final certification gates. No commercial policy approval is outstanding. Marketing/Broker remain on hold; C2 remains separate; production remains unauthorized.

## 2026-12-22 — separate release-candidate verification update

The corrected Wave 1 candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` remains exact-SHA remote-certified by run `50955877998`; it is not promoted to staging. The separate Expenses candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7` has now passed its guarded local staging build: 223 files, artifact content SHA-256 `1521f7450bd6b9422fbce1a789fe3b1a3111335eee7ac1798d6b9d8b8d21a6c5`, manifest SHA-256 `0FE5865FE94F8B81E8DAFE95E7F1F24C460E675244B218406478FD76FC77162E`; no deployment occurred. It retains 306/306 files and 6,247/6,247 test success, with inventory-baseline reconciliation still outstanding and seven synthetic screenshots at `E:\pevvy-wave2-expenses-corrected\e2e-artifacts\expenses-breakdown\`. Separate billing-webhook candidate `e991a52e42087e41b0051731d1da61f8705f0779` remains locally tested but undeployed; historical staging 500 root cause remains unverified.

### 2026-12-22 — Expenses guarded build and responsive evidence completed

Supersedes the prior “guarded build not verified” statement. Separate candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7` built successfully for approved staging project `yeklucfthspvejlkffln`: 223 files, artifact content SHA-256 `1521f7450bd6b9422fbce1a789fe3b1a3111335eee7ac1798d6b9d8b8d21a6c5`, manifest SHA-256 `0FE5865FE94F8B81E8DAFE95E7F1F24C460E675244B218406478FD76FC77162E`. All seven retained populated/single synthetic screenshots across desktop, tablet, mobile and 200% zoom were visually reviewed. Build was local, not deployed. Candidate canonical run had zero test failures (306 files/6,247 tests), but the main inventory-baseline reconciliation remains outstanding. The missing `%VITE_APP_NAME%` substitution and large-chunk build warnings remain documented.

## 2026-12-22 — current Wave 1 / Wave 2 checkpoint

- **Wave 1:** corrected source `476f6e1ab2cd1bfd436d03b000722ce2993398fa`, exact Verify `50955877998`, passed. No staging release occurred. Current live migration parity and fresh recovery/writer/scheduler/Stripe/Hostinger gates remain unverified. Obtain a new consolidated release authorization before isolation.
- **Wave 2:** integrated candidate `a1279822a1aa8a7330ccb4cee05a528431f0cbaa`, branch `integration/wave2-final-certification`, dedicated non-deployment remote branch. Exact Verify run `51091730008` is being reconciled; final outcome belongs in `PEVVY_WAVE_2_FINAL_INTEGRATION_AND_CERTIFICATION_REPORT_20261222.md`.
- **E5:** owner-approved final purge classification is limited to the three eligibility/identity tables. No purge occurred. Existing architecture fails closed when an applicable retention/hold outcome cannot be determined.
- **Expenses:** integrated; seven synthetic responsive states are retained in `E:\pevvy-wave2-expenses-corrected\e2e-artifacts\expenses-breakdown\`.
- **Billing webhook:** separate candidate `e991a52e42087e41b0051731d1da61f8705f0779`; historical 500 root cause unverified; no replay or hosted mutation.
- **Status:** Wave 2 policy-approved and integrated; technical certification is being reconciled against exact Verify; not deployed or owner accepted. C1 owner financial UAT evidence remains preserved; formal C1 acceptance pending. Production, account closure/purge, Marketing and Broker remain outside authorization.

## 2026-12-22 — final exact-SHA certification result (supersedes pending-run wording)

Exact candidate `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` passed GitHub Verify run `51091730008`: 311/311 canonical files and 6,291/6,291 tests, inventory reconciliation PASS, full 229-migration disposable native PostgreSQL replay PASS, 11/11 native concurrency files and 86/86 tests PASS, static analysis and formatting/whitespace PASS, guarded staging build PASS (226 files; content SHA-256 `efd7eef33cbee2a64ba8304497dafadb477143dcf25feb9943dcad44626f9ea4`). CI manifest identifies project `yeklucfthspvejlkffln`. Wave 2 remains undeployed and owner UAT pending. Authenticated integrated browser verification is NOT VERIFIED because local Docker Desktop is unavailable; the synthetic screenshot set covers Expenses only. The full commercial authenticated UI scenarios remain in the consolidated owner UAT guide for a separately authorized staging release.

## 2026-12-22 — Wave 1 release checkpoint (supersedes “fresh preflight required” wording)

- Owner authorization for exact Wave 1 candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` and only two migrations is recorded and remains conditional on safety gates.
- Fresh read-only evidence: staging source `2c4def5666582f2edd61794f0aa58e9091ddb796`; ledger 216/216 through `20261231100000`; zero pending/divergent/remote-only; candidate tree `7e425941213d53c4a2debb2d7b8d318cb56104b4`; exact-SHA Verify `50955877998` successful. The two Git-blob hashes are in the Wave 1 execution report.
- **Release BLOCKED before isolation:** production dependency `react-router@7.18.2` is affected by the high-severity declarative/browser route-matching ReDoS. It is pre-existing, not introduced by Wave 1. The 37 Hostinger vulnerability notice is not itemized and does not reconcile to the 14 npm-audit entries. No dependency change is authorized by this release instruction.
- Owner backup/Hostinger/Stripe/no-known-writer evidence is recorded as attestation. Current database snapshot at 18:44:14 UTC had zero other active transactions; scheduler tables/extensions are not visible, and Edge invocation logs are unavailable. A continuous writer/drain gate remains mandatory after the security blocker is resolved.
- Data API/Stripe isolation: NOT STARTED. Drain: NOT STARTED. Migrations: none applied. Remote staging SHA unchanged. No restoration action applies.
- Next executable step: owner supplies Hostinger alert detail and authorizes/declines a separate dependency remediation candidate. Do not disable Data API, disable Stripe, drain, migrate or promote before that blocker is resolved. Wave 2 remains a hard stop pending separate authorization.

## 2026-12-22 — dependency security recertification checkpoint

- Wave 1 final hardened candidate: `b111b7b1a5230f7c7219eebb3d966f2d11191858` (`codex/dependency-security-wave1`), Verify `51185958106`, 305 files/6,242 tests, native PostgreSQL 9/75, migration replay 218, guarded build 222 files / `384c06cdd6dcbfe9ae8232065e04d8ea8bc841005c42f25d8cfa020bf3534714`.
- Wave 2 final hardened candidate: `b1065fcdd82c9ba0884eb5e725c869e4b19a4b57` (`codex/dependency-security-wave2`), Verify `51186159954`, 312 files/6,296 tests, native PostgreSQL 11/86, migration replay 229, guarded build 226 files / `cb8c89df5d21838fd078439d519c6e5415e234196b787d249f7777dfcb4de46e`.
- Both exact-CI results pass. Full and production npm audits are zero. Six optional Linux libc selectors were restored from the original lock baseline in the final candidates and re-certified. The React Router, cross-spawn, parse5, minimatch, semver and lint-tool findings are cleared.
- Staging source was read-only checked at `2c4def5666582f2edd61794f0aa58e9091ddb796`; no hosted operation occurred. Wave 1 remains BLOCKED BEFORE ISOLATION pending Hostinger's itemized 37 findings, exact builder Node minor, and fresh recovery/writer/scheduler/Stripe/release controls. The former source-specific authorization does not transfer. Wave 2 remains undeployed; separate deployment authorization is required.
- Authenticated browser acceptance remains NOT VERIFIED. No production, C2 activation, purge, Stripe replay, Marketing or Broker work occurred.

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
