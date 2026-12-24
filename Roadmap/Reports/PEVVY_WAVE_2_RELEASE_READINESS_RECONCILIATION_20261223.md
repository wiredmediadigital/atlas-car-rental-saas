# Pevvy — Wave 2 release readiness reconciliation

**Date:** 2026-12-23
**Scope:** read-only verification of the frozen Wave 2 candidate against source, git, and remote CI.
**Author:** Wave 2 verification pass. No source was modified, nothing was deployed, nothing was committed,
and neither frozen release candidate was altered.

---

## Status statement — read this first

**Wave 2 is NOT deployed. Wave 2 is NOT owner-accepted.**

Wave 2 remains gated on all three of the following, in order, with no automatic continuation between them:

1. A successful **Wave 1 staging release**.
2. **Targeted owner acceptance** of that Wave 1 release.
3. A **separate, explicit Wave 2 authorization** from the owner.

Nothing in this document is an acceptance, a clearance, or an authorization. Everything below is
technical evidence about what the candidate *contains*, not about what has been *released*. Remote CI
success on an exact SHA is not authenticated manual acceptance and is not a production or staging approval.

---

## 1. Verified identities

| Item | Value |
|---|---|
| Wave 2 worktree | `E:\pevvy-w2-integration` |
| Wave 2 branch | `integration/wave2-uat-remediation` |
| Wave 2 commit SHA | `1909b4a20d1a76932edc2a5031120c5c7169d2f7` |
| Wave 2 **tree** SHA | `617d3ba2adfb66fbe0117bd37c86dd3276c1dcbe` |
| Wave 2 working tree | clean (`git status --porcelain` empty) |
| Upstream tracking ref | `origin/integration/wave2-uat-remediation` |
| Remote ref value | `1909b4a20d1a76932edc2a5031120c5c7169d2f7` — **identical to local** |
| Wave 1 worktree | `E:\pevvy-w1-remediation` |
| Wave 1 branch | `integration/wave1-uat-remediation` |
| Wave 1 commit SHA | `8fcc1aca481f5c697229f3020550224a174f1434` |
| Wave 1 tree SHA | `0addb5d96e2cc71f6273da87f3a0e06cc46d5ea4` |
| Deployed staging | `origin/staging` at `6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2`, 218 migrations applied |

The reported Wave 2 HEAD matches the observed HEAD exactly. The local branch and the origin branch
point at the same object; there is nothing unpushed and nothing stale.

Wave 2 tip lineage (`git log --oneline 8fcc1ac..HEAD`, most recent first):

```
1909b4a Merge commit '8fcc1ac' into integration/wave2-uat-remediation
973218c Merge the Wave 1 owner UAT remediation into the Wave 2 commercial candidate
6bc89ad Merge Wave 1 Undici security fix into Wave 2
b1065fc merge: preserve optional Linux libc selectors
d6a251e merge: integrate Wave 2 on dependency-hardened Wave 1
a127982 test: use untouched tenant fixture for isolation assertion
```

---

## 2. Exact-SHA remote CI reconciliation

Repository: `wiredmediadigital/atlas-car-rental-saas`.

`gh run list --branch integration/wave2-uat-remediation` returns two runs:

| Run ID | Head SHA | Workflow | Conclusion | Note |
|---|---|---|---|---|
| **51497478550** | **`1909b4a20d1a76932edc2a5031120c5c7169d2f7`** | Verify | **success** | **The candidate SHA.** Created 2026-12-24T03:07:10Z UTC. |
| 51497398347 | `973218c7fa517bef4cbdfb90d7b504423ecb137f` | Verify | cancelled | Predecessor merge commit, superseded. Not the candidate. |

Run URL: `https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51497478550`

The successful run's `headSha` was read back from the GitHub API and equals the candidate SHA
character for character. This is exact-SHA evidence, not branch-tip evidence.

`gh run view 51497478550 --json jobs` reports **11 jobs, all `success`**:

| # | Job name | Conclusion |
|---|---|---|
| 1 | Guarded staging build | success |
| 2 | Static analysis | success |
| 3 | PostgreSQL concurrency and full migration replay | success |
| 4 | Canonical suite (shard 1 of 6) | success |
| 5 | Canonical suite (shard 2 of 6) | success |
| 6 | Canonical suite (shard 3 of 6) | success |
| 7 | Canonical suite (shard 4 of 6) | success |
| 8 | Canonical suite (shard 5 of 6) | success |
| 9 | Canonical suite (shard 6 of 6) | success |
| 10 | Canonical inventory reconciliation | success |
| 11 | Certification gate | success |

Note what these jobs do and do not establish. Job 3 replays the full migration chain on native
PostgreSQL — that is real database evidence. Jobs 4–9 are the canonical unit and database suite.
Job 10 enforces the recorded test inventory. **None of the eleven jobs deploys an Edge Function,
exercises the Supabase Edge runtime, or performs authenticated browser UAT.**

---

## 3. Canonical suite counts

`scripts/test-baseline.json` at the candidate SHA records:

```json
{
  "files": 314,
  "tests": 6312,
  "filesAllowedToSkipEveryTest": []
}
```

Its `_recordedFor` note reads:

> "Wave 2 commercial work integrated with the Wave 1 owner UAT remediation. Wave 2 contributed 7 files
> and 54 tests over the 305/6242 base; the remediation contributed 2 files and 16 tests, being the
> document lineage's tests, the non-taxed early handover preview regression, and the signed-agreement
> delete guard. 314 files and 6312 tests, measured on a full run rather than summed."

This matches the reported 314 files / 6312 tests. The suite was **not** re-run locally: valid exact-SHA
CI evidence already exists (jobs 4–10 above), and `scripts/check-test-files-ran.mjs` would have failed
the "Canonical inventory reconciliation" job in that run had the real counts differed in either direction.

`filesAllowedToSkipEveryTest` is empty, so no test file is wholly skipped by deliberate exception.

---

## 4. Migration inventory

**Total migration files at the Wave 2 candidate: 231** (`ls supabase/migrations/*.sql | wc -l`). This
matches the expected 231.

For comparison, the Wave 1 candidate (`8fcc1ac`) holds **220** migration files, and deployed staging has
**218** applied. The arithmetic is consistent: 218 applied + 2 Wave 1 migrations = 220 files at Wave 1,
+ 11 Wave 2 migrations = 231 files at Wave 2.

### The eleven Wave 2 migrations

`git diff --name-only 8fcc1ac HEAD -- supabase/migrations/` returns exactly eleven files, all additions:

1. `supabase/migrations/20270103100000_wave2_deposit_policy.sql`
2. `supabase/migrations/20270104100000_wave2_customer_eligibility.sql`
3. `supabase/migrations/20270105100000_wave2_phone_identity.sql`
4. `supabase/migrations/20270106100000_wave2_customer_phone_server_boundary.sql`
5. `supabase/migrations/20270106150000_wave2_booking_lead_phone_boundary.sql`
6. `supabase/migrations/20270107100000_wave2_booking_conversion.sql`
7. `supabase/migrations/20270108100000_wave2_deposit_draft_guard_compatibility.sql`
8. `supabase/migrations/20270109100000_wave2_public_booking_wrapper_contract.sql`
9. `supabase/migrations/20270110100000_wave2_legacy_customer_import_policy.sql`
10. `supabase/migrations/20270111100000_wave2_eligibility_billing_gate.sql`
11. `supabase/migrations/20270112100000_wave2_eligibility_closure_guard.sql`

Timestamp ordering is strictly ascending, so `supabase db push` will apply them in the order listed.
No existing migration file was edited or deleted in the Wave 2 range.

### Wider change surface

`git diff --name-only 8fcc1ac HEAD` reports **82 files** changed in total: the 11 migrations above,
4 Edge Function sources and 2 Edge Function test files, 16 database tests under `supabase/tests/`,
3 concurrency tests, the test baseline, lint/package manifests, and the rest in `src/`.

---

## 5. Wave 1 lineage preservation

Two independent checks, both passing:

**Ancestry.** `git merge-base --is-ancestor 8fcc1ac HEAD` exits 0. The Wave 1 remediation commit
`8fcc1aca481f5c697229f3020550224a174f1434` is a genuine ancestor of the Wave 2 candidate
`1909b4a20d1a76932edc2a5031120c5c7169d2f7`. This is confirmed structurally by the tip commit itself,
`1909b4a "Merge commit '8fcc1ac' into integration/wave2-uat-remediation"`.

**Migration presence.** Both Wave 1 remediation migrations exist in
`E:\pevvy-w2-integration\supabase\migrations\`:

- `20270102120000_wave1_document_evidence.sql` — present
- `20270102130000_wave1_signed_agreement_delete_guard.sql` — present

Their timestamps (`20270102…`) precede every Wave 2 timestamp (`20270103…` onward), so the Wave 1
remediation applies before the Wave 2 chain in any clean replay. The CI job "PostgreSQL concurrency and
full migration replay" exercised exactly this ordering on the candidate SHA and passed.

---

## 6. Wave 2 feature presence — file by file

Every row below was confirmed by reading the named file at the candidate SHA. "Migration" means the
database contract; "Source" means the application or Edge Function code.

| Feature | Evidence | Verified detail |
|---|---|---|
| **Agency deposit policy** | `supabase/migrations/20270103100000_wave2_deposit_policy.sql`; `src/features/rentals/components/DepositPanel.tsx`, `DepositRequirementDialog.tsx`; tests `deposit-panel.test.tsx`, `deposit-requirement-dialog.test.tsx`, `concurrency/wave2-deposit-policy.concurrency.test.ts` | Freezes the agency deposit requirement when a rental becomes reserved and requires it before handover when positive. Adds `public.rental_deposit_requirement_adjustments` with `adjustment_kind in ('adjust','waive')`, a mandatory 3–1000 char reason, and a retained `actor_id` kept as provenance rather than a live membership FK. Reuses the existing `organization_settings.default_deposit_minor` rather than adding a parallel setting. Existing rentals are deliberately **not** backfilled. Draft-state compatibility is handled separately by `20270108100000_wave2_deposit_draft_guard_compatibility.sql`. |
| **Customer eligibility and DNR** | `supabase/migrations/20270104100000_wave2_customer_eligibility.sql`; `src/features/customers/components/CustomerEligibilityPanel.tsx`, `CustomerBadges.tsx`; tests `supabase/tests/customer-eligibility.test.ts`, `concurrency/customer-eligibility.concurrency.test.ts` | Introduces `public.customer_eligibility_state` with four values: `can_rent`, `flagged`, `restricted`, `do_not_rent`. Transitions out of `do_not_rent` and into `restricted`/`do_not_rent` are guarded in the migration; a comment states explicitly that "direct authenticated INSERTs cannot mint Restricted or DNR state." Billing and closure interactions are extended by migrations 10 and 11 below. |
| **International phone identity** | `supabase/migrations/20270105100000_wave2_phone_identity.sql`; `src/lib/phone.ts`; `src/features/customers/schemas.ts`, `CustomerForm.tsx` | Adds `customers.phone_country_code` and `customers.phone_e164` under a paired-null check with the E.164 pattern `^\+[1-9][0-9]{1,14}$`, plus a partial index `customers_phone_e164_idx` on `(organization_id, phone_e164)`. The column comment records that there is **no historical backfill** — only new or explicitly normalized values carry the qualified identity. `public.customer_import_create` is updated to carry both columns. |
| **Public booking identity and conversion** | `supabase/migrations/20270107100000_wave2_booking_conversion.sql`; `20270106150000_wave2_booking_lead_phone_boundary.sql`; `src/features/leads/components/ConvertLeadDialog.tsx`, `convert-lead-dialog.test.tsx`; `supabase/tests/booking-lead-conversion.test.ts` | `public.convert_booking_lead(p_lead_id uuid, …)` converts a public request into a reserved rental atomically. It takes a `for update` lock on the lead, requires at least `staff` via `app.has_min_role`, raises `42501` with "Sign in with an agency account to convert this request." for unauthenticated callers, and calls `app.billing_require_write` before writing. |
| **Confidential management eligibility history** | `supabase/migrations/20270104100000_wave2_customer_eligibility.sql`; `src/features/customers/components/RestrictedCommitmentReview.tsx` and `RestrictedCommitmentReview.test.tsx` | `public.customer_eligibility_events` carries a `confidential_explanation text` column capped at 4000 characters. The table is `enable row level security`, then `revoke all … from public, anon, authenticated, service_role`, then `grant select … to authenticated` behind the `customer_eligibility_events_management_read` policy — so visibility is management-scoped rather than open to any signed-in user. Indexed `(organization_id, customer_id, created_at desc)`, with FKs to the customer, the related rental and the related incident. |
| **Expense breakdown and reporting** | `src/features/expenses/components/ExpenseBreakdown.tsx` and `ExpenseBreakdown.test.tsx`; `ExpenseSummary.tsx`; `src/features/expenses/api.ts`, `queries.ts`; `src/pages/expenses/ExpensesPage.tsx` and `ExpensesPage.test.tsx`; `src/features/expenses/expenses-ui.test.tsx` | **Application-layer only in the Wave 2 range.** The underlying read models `expense_summary` and `expense_category_breakdown` are defined in the pre-existing `supabase/migrations/20260817100100_expense_read_models.sql`, not in any of the eleven Wave 2 migrations. Wave 2 adds the collapsible breakdown panel and the access/filtering corrections on top of that existing contract (commits `523d18d`, `c09b429`, `4534966`). This is a deliberate observation, not a gap: the feature needs no new migration. |
| **Customer phone identity Edge Function** | `supabase/functions/customer-phone-identity/index.ts`; `supabase/functions/_shared/customer-phone-identity.ts`; `supabase/functions/tests/customer-phone-identity.test.ts`; backed by `supabase/migrations/20270106100000_wave2_customer_phone_server_boundary.sql` and `supabase/tests/customer-phone-identity-security.test.ts` | New Edge Function slug. The server-boundary migration revokes direct authenticated customer insert so that interactive customer writes must pass through this function; the approved import RPC path is preserved. Commits `27e0861` (normalize) and `e11c873` (validate at server boundary). |
| **Public booking Edge Function compatibility** | `supabase/functions/public-booking/index.ts`; `supabase/functions/_shared/public-booking.ts`; `supabase/functions/tests/public-booking.test.ts`; `supabase/migrations/20270109100000_wave2_public_booking_wrapper_contract.sql`; `supabase/tests/public-booking-wrappers.test.ts` | The entrypoint now imports `libphonenumber-js@1.13.19` and passes `p_phone_country_code` / `p_phone_e164` to the booking RPC — an **11-argument** call where the deployed function makes a **9-argument** call. `parseRequestBody` gains a validator requiring `phone.isValid()`, a matching country, and a matching E.164 number. The wrapper-contract migration drops the old public wrapper. The function source carries a comment confirming the earlier `service.schema('app')` form "answered HTTP 503 to every" request, consistent with the standing rule that the private `app` schema is never exposed to recover booking functionality. |
| **Temporary public booking maintenance gate** | **NOT PRESENT in the Wave 2 candidate.** See section 7. | It lives on a separate branch at `5bcc100630191ee428cccfd135ba8c630f707bbb`. |

---

## 7. The temporary public booking maintenance gate

This is the most important discrepancy in this reconciliation, so it is reported at length.

### 7.1 It is not in the Wave 2 candidate

A grep of `supabase/functions/` and `supabase/migrations/` at the Wave 2 candidate for "maintenance"
returns no booking gate at all. The hits are unrelated: vehicle-maintenance domain features
(`20261203101400_maintenance_cost_one_currency.sql` and others) and a `'maintenance-documents'`
collection name inside `supabase/functions/_shared/account-closure.ts`. The 82-file Wave 2 diff
contains no gate file. **The gate is not part of the frozen Wave 2 release candidate and would not be
deployed by deploying Wave 2.**

### 7.2 Where it actually is

| Item | Value |
|---|---|
| Commit | `5bcc100630191ee428cccfd135ba8c630f707bbb` |
| Branches | `codex/wave2-public-booking-maintenance-gate` **and** `codex/wave2-gate-certification` (both at the same commit) |
| Worktrees | `E:\pevvy-wave2-public-booking-maintenance-gate`, `E:\pevvy-wave2-gate-certification` |
| Parent commit | `a127982` — the pre-remediation Wave 2 commercial candidate |
| Pushed to origin? | **Yes.** `git ls-remote origin codex/wave2-public-booking-maintenance-gate` returns `5bcc1006…`. |

### 7.3 What it does

`supabase/functions/public-booking/index.ts` on that branch is reduced to three effective lines:

```ts
import { createMaintenanceResponse } from '../_shared/public-booking-maintenance-gate.ts'
Deno.serve((request: Request): Response => createMaintenanceResponse(request))
```

`supabase/functions/_shared/public-booking-maintenance-gate.ts` (29 lines) does exactly this:

- `OPTIONS` → **204** with permissive CORS headers (`Allow-Origin: *`, `Max-Age: 86400`).
- Everything else → **503** with a JSON body
  `{"error":"Public booking is temporarily unavailable. Please try again later."}`,
  `Retry-After: 3600`, `Cache-Control: no-store`, and the same CORS headers.

It has **no database call, no network call, and no environment-variable dependency**. That is the
point: it cannot fail because of the schema transition it is covering.

### 7.4 Enabled or disabled by default — the honest answer

**It has no default state, because it has no switch.** It is not a feature flag, an environment
variable, a settings row, or a per-agency toggle. It *replaces* the public booking entrypoint wholesale.

Therefore:

- **While it is not deployed** (the situation today) it has no effect whatsoever.
- **The moment it is deployed** to the `public-booking` slug it is unconditionally on for every caller,
  with no way to exempt a request.
- **The only way to turn it off** is to deploy the real certified Wave 2 `public-booking` function over it.

Treat it as a switch whose only positions are "not deployed" and "fully on". There is no partial state
and no runtime escape hatch. `verify_jwt=true` is *not* a substitute control here: the endpoint is
public by design, and a public API key can satisfy gateway JWT verification.

### 7.5 Certification status — FAILED, and the existing document is wrong about it

`Roadmap/Reports/PEVVY_WAVE_2_COORDINATED_DEPLOYMENT_PLAN_20261222.md` states of this candidate:

> "Not pushed; no remote CI; no full canonical/native database certification; no hosted deployment"

**Two of those four clauses do not reconcile with what is on the remote today.** The branch *is* pushed,
and remote CI *did* run on the exact commit — and it **failed**.

`gh run list --branch codex/wave2-public-booking-maintenance-gate`:

| Run ID | Head SHA | Workflow | Conclusion |
|---|---|---|---|
| 51217507576 | `5bcc100630191ee428cccfd135ba8c630f707bbb` | Verify | **failure** |

Run URL: `https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51217507576`

Job breakdown — 9 of 11 passed, 2 failed:

| Job name | Conclusion |
|---|---|
| Guarded staging build | success |
| Static analysis | success |
| PostgreSQL concurrency and full migration replay | success |
| Canonical suite (shards 1–6 of 6) | success (all six) |
| **Canonical inventory reconciliation** | **failure** |
| **Certification gate** | **failure** |

The likely mechanism, from source: the gate commit adds `supabase/functions/tests/public-booking-maintenance-gate.test.ts`
(1 file, 2 tests) but leaves `scripts/test-baseline.json` on that branch at **311 files / 6291 tests**.
`scripts/check-test-files-ran.mjs` fails on any difference in either direction, which is exactly what
"Canonical inventory reconciliation" reports, and the certification gate fails downstream of it. The
baseline's own `_why` field documents this contract: "Update this file in the same commit that changes
the suite." That did not happen.

This is a bookkeeping failure, not evidence of a broken gate — but it is a **real failed certification
on the exact SHA**, and the gate must not be described as uncertified-but-clean. It is certified-and-failing.

### 7.6 Lineage problem — the gate is not cut from the Wave 2 candidate

The gate's parent is `a127982`, which predates the Wave 1 owner UAT remediation merge. Confirmed on
that worktree:

- Its `scripts/test-baseline.json` reads **311 files / 6291 tests**, not Wave 2's 314 / 6312.
- Its `_recordedFor` describes the "Integrated Wave 2 commercial and Expenses candidate, based on
  corrected Wave 1" with a 309/6277 predecessor — an earlier lineage.
- **Neither Wave 1 remediation migration exists on that branch.** A grep for
  `wave1_document_evidence|wave1_signed_agreement` in its `supabase/migrations/` returns 0 matches.
- `git diff --stat 1909b4a 5bcc100` shows both Wave 1 migrations and ~2180 lines being *removed*
  relative to the Wave 2 candidate, across 38 files including `src/features/rentals/*` and
  `supabase/tests/*`.

**Operationally this is survivable but it must be understood.** A `supabase functions deploy public-booking`
pushes only that one function's code; it does not touch the database, the migration history, or the
hosted frontend. So deploying the gate from this branch will not roll back Wave 1 migrations. But the
branch is *not* a safe source for anything else, and nobody should run `db push`, a frontend promotion,
or a second function deploy from that worktree.

### 7.7 Edge runtime evidence versus database and local evidence — be precise

This distinction matters more for the gate than for anything else in Wave 2, because the gate's entire
job is to behave correctly at the edge.

**What exists:**

- **Local unit test evidence.** `supabase/functions/tests/public-booking-maintenance-gate.test.ts`,
  2 vitest tests, calling `createMaintenanceResponse()` as an in-process JavaScript function with a
  synthetic `new Request('https://edge.test/public-booking', …)`. One asserts status 503,
  `retry-after: 3600`, the JSON content type and the exact error body; the other asserts the OPTIONS
  path returns 204 with `access-control-allow-origin: *`. These passed in CI shards on the exact SHA.
- **Static analysis evidence.** ESLint and Prettier pass for the helper and the test. Per the existing
  deployment plan, the Edge entrypoint itself is intentionally excluded from the ESLint configuration —
  so the three-line `Deno.serve` wrapper is covered by neither lint nor unit test.

**What does not exist:**

- **No Edge runtime evidence of any kind.** The function has never been deployed. There is no
  `supabase functions deploy public-booking` for this source, no ACTIVE version carrying this code, no
  recorded version id or bundle digest, and no observed HTTP response from a real Supabase Edge endpoint.
  Nobody has seen this gate return 503 from anywhere other than a Node test process.
- **No database-level evidence, and none is possible.** The gate makes no database call, so there is
  nothing for a migration replay or a PGlite test to prove about it. Its correctness is entirely a
  runtime-behaviour question, and runtime behaviour is exactly the evidence class that is missing.
- **No authenticated browser or public-visitor evidence.** No one has loaded a `/book/:slug` page
  against a deployed gate.

**State this plainly whenever the gate is discussed: a passing in-process unit test is not proof that a
Deno function serves 503 at the edge.** `Deno.serve` registration, bundle resolution of the
`../_shared/` import, the gateway's own JWT handling, and CORS behaviour through the real gateway are
all untested. The only way to obtain that evidence is to deploy it and observe it — which is precisely
why the sequencing below puts verification immediately after deployment and before anything irreversible.

### 7.8 Recommended safe deployment sequence

Context for why the gate is needed at all: the Wave 2 wrapper migration
(`20270109100000_wave2_public_booking_wrapper_contract.sql`) **drops the old public booking wrapper**,
and the deployed `public-booking` function calls the old 9-argument RPC. So there is an unavoidable
window in which the deployed function and the database contract are incompatible, on a **public,
unauthenticated endpoint**. The compatibility matrix is:

| Deployed function | DB at 218/220 (Wave 1) | DB at 231 (Wave 2) |
|---|---|---|
| Current function (9-arg RPC) | compatible | **incompatible** — wrapper dropped |
| Certified Wave 2 function (11-arg RPC) | **incompatible** — wrapper absent | compatible |
| Maintenance gate | safe 503, no DB call | safe 503, no DB call |

The gate is the only row that is safe in both columns. That is the whole argument for it, and it is why
the sequence cannot simply omit it.

**Recommended sequence, assuming all three gating conditions in the status statement are already met:**

0. **Fix the gate's certification first.** Do not deploy a commit whose exact-SHA CI is failing. Produce
   a corrected gate commit — ideally **rebased onto the Wave 2 candidate `1909b4a` rather than `a127982`**,
   so the deployed source shares the release lineage — with `scripts/test-baseline.json` updated in the
   same commit, and obtain a green Verify run on that exact SHA. Record the new SHA in the release record.
   Only the two gate files and the baseline should differ from the candidate.
1. **Confirm the project.** `supabase/.temp/project-ref` must equal the project in `.env.local` and the
   project the owner named. Staging is `yeklucfthspvejlkffln`. Stop and ask on any mismatch.
2. **Take a fresh backup** and open the agreed release window.
3. **Deploy the gate to the existing `public-booking` slug** —
   `npx supabase functions deploy public-booking` from the corrected gate source. **Deploy no other function.**
   Preserve `verify_jwt=false` on this slug; the endpoint is public at the application level and a
   `verify_jwt` flip is not the control here.
4. **Obtain the Edge runtime evidence that section 7.7 says is missing.** Before touching the database,
   verify against the live endpoint: the function version is ACTIVE; record its version id and bundle
   digest; a `POST` returns **503** with `Retry-After: 3600` and the expected JSON body; an `OPTIONS`
   returns **204** with the CORS headers. If any of that does not hold, **stop** — the barrier is not
   established and the migrations must not be applied.
5. **Only then** apply isolation and drain: Data API off after identity and control confirmation, drain
   in-flight requests for more than 400 seconds with interval database-activity checks, and confirm that
   direct PostgreSQL writers, service-role writers, schedulers and external integrations are contained.
   Data API off alone does not stop Edge Function or direct PostgreSQL writers.
6. **Apply the Wave 1 remainder if not already present, then the eleven Wave 2 migrations in the
   timestamp order listed in section 4.** Use `npx supabase db push` after a `--dry-run` and explicit
   approval. Never through the SQL editor and never via MCP `apply_migration`. Verify the full count and
   the schema, grants, RLS and function contracts before restoring any code.
7. **Deploy `customer-phone-identity`, then the certified Wave 2 `public-booking` from `1909b4a`.** The
   second of these is what *removes* the gate — there is no other way to turn it off. Preserve
   `verify_jwt=true` for `customer-phone-identity` and `verify_jwt=false` for `public-booking`. Verify
   source identity, JWT mode and the 11-argument RPC contract while isolation is still effective. Confirm
   the gate is gone by observing a real booking request succeed rather than 503.
8. **Promote the exact Wave 2 frontend source** through the approved non-force procedure, verify the full
   remote SHA and the served assets, then restore the Data API with **only `public` exposed**. `app` and
   `graphql_public` stay unexposed — restoring schema exposure to recover booking is never an option,
   including when the page is answering 503. Keep sign-up and anonymous sign-in disabled.
9. **Restore only the specifically paused schedulers and controls**, re-verify the public request and
   conversion paths, phone identity, and the deposit and eligibility paths, then **stop for authenticated
   owner UAT.** Do not continue automatically.

**Stop conditions.** Stop before migrating on any checksum, inventory, project-ref, backup, isolation,
drain or writer-containment failure. Stop on any partial or unexpected migration state and preserve that
state as found. If the database has moved to 231 but a compatible Edge and frontend deployment is not
verified, **keep the gate deployed and keep Data API isolation effective** rather than reverting the
schema. A frontend rollback is not a database rollback.

---

## 8. Verified directly versus taken from an existing document

### 8.1 Verified directly from source, git, and the GitHub API during this pass

- Wave 2 commit SHA `1909b4a2…`, tree SHA `617d3ba2…`, branch name, clean working tree, and the
  identical origin ref — `git rev-parse`, `git status --porcelain`, `git ls-remote`.
- Wave 1 commit SHA `8fcc1aca…` and tree SHA `0addb5d9…` from the `E:\pevvy-w1-remediation` worktree.
- CI run 51497478550 on the exact candidate SHA, conclusion `success`, and all eleven job names and
  conclusions — `gh run list` and `gh run view --json jobs`.
- The existence and `cancelled` status of superseded run 51497398347 on `973218c7…`.
- The full contents of `scripts/test-baseline.json`: 314 / 6312, empty skip list, and its `_recordedFor` text.
- The migration file counts: 231 at Wave 2, 220 at Wave 1 — counted on disk.
- The eleven Wave 2 migration filenames — `git diff --name-only 8fcc1ac HEAD -- supabase/migrations/`.
- The 82-file Wave 2 change surface and the `8fcc1ac..HEAD` commit log.
- `git merge-base --is-ancestor 8fcc1ac HEAD` exiting 0, and the physical presence of both Wave 1
  remediation migration files.
- Every row of the section 6 feature table, by reading the cited migrations and source files: the
  deposit adjustments table and its constraints, the four eligibility states and the DNR guards, the
  E.164 column pattern and partial index and no-backfill comment, the `convert_booking_lead` lock /
  role check / `42501` message / `billing_require_write` call, the `confidential_explanation` column
  with its revoke-then-grant and management read policy, the `libphonenumber-js@1.13.19` import and the
  two new RPC parameters in the public booking entrypoint.
- That `expense_summary` and `expense_category_breakdown` are defined in
  `20260817100100_expense_read_models.sql` and in **no** Wave 2 migration.
- That no maintenance gate exists anywhere in the Wave 2 candidate's functions or migrations.
- The gate commit `5bcc1006…`, both branch names pointing at it, its parent `a127982`, and the full
  text of its 29-line helper, its 3-line entrypoint and its 2 tests — read from
  `E:\pevvy-wave2-public-booking-maintenance-gate`.
- That the gate branch **is** pushed to origin — `git ls-remote`.
- That gate CI run 51217507576 on the exact gate SHA **failed**, with "Canonical inventory
  reconciliation" and "Certification gate" as the two failing jobs and the other nine passing.
- That the gate branch's baseline is 311 / 6291 and that it contains **zero** Wave 1 remediation migrations.

### 8.2 Taken from an existing document, not independently re-verified here

All of the following come from `Roadmap/Reports/PEVVY_WAVE_2_COORDINATED_DEPLOYMENT_PLAN_20261222.md`
and are reproduced as that document's claims:

- The PGlite contract rehearsal results at 216, 218 and 229 — that the old 9-argument wrapper exists at
  216/218 and is absent at 229, and that direct authenticated customer insert is denied at 229. Not re-run.
- The characterisation of billing webhook failures as independently high severity.
- The claim that local Docker is unavailable and that no staging mutation has been performed.
- The claim that the Edge entrypoint is intentionally excluded from the ESLint configuration.
- The "2/2 focused local tests pass" figure for the gate. I confirmed the two tests exist and read them,
  and they passed within the CI shards on the gate SHA; I did not execute them in isolation.
- The migration numbering convention used in that document ("Wave 1 DB 218", "Wave 2 DB 229"), which
  counts applied migrations rather than files on disk. The file counts I verified are 220 and 231.
- The general shape of the rollout sequence in section 7.8, which adapts that document's steps. The
  additions that are mine, from this pass, are step 0 (fix the gate's failing certification and rebase it
  onto the Wave 2 lineage) and step 4 (obtain Edge runtime evidence before applying any migration).

### 8.3 Claims in that existing document that this pass contradicts

- "Not pushed" — **false as of today.** The gate branch is on origin at `5bcc1006…`.
- "no remote CI" — **false as of today.** Run 51217507576 exists on the exact gate SHA, and it failed.

Both statements may well have been accurate when that document was written on 2026-12-22. They are not
accurate now, and the deployment plan should be corrected rather than relied upon for the gate's status.

### 8.4 Not attempted, by design

No test suite was re-run locally. No migration was applied. No Edge Function was deployed. No staging or
production system was contacted. No commit, branch, tag or working tree was modified in any repository.
No remote command was run against any Supabase project.

---

# Addendum — the maintenance gate is now certified on the correct lineage (lead, 2026-12-23)

The gate's certification was outstanding and **failed**, and this addendum closes it. Neither frozen
candidate was modified; `8fcc1ac` and `1909b4a` are untouched.

## What was wrong

| | |
| --- | --- |
| Gate commit | `5bcc100630191ee428cccfd135ba8c630f707bbb` on `codex/wave2-public-booking-maintenance-gate` |
| Its exact-SHA CI | **FAILED** — [run 51217507576](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51217507576), 9 of 11 |
| Failing jobs | Canonical inventory reconciliation · Certification gate |
| Cause | The commit adds one test file carrying two tests and leaves `scripts/test-baseline.json` at **311/6291**. `check-test-files-ran.mjs` fails on drift in either direction |
| Lineage | Parent `a127982` **predates** the Wave 1 UAT remediation. `8fcc1ac` is **not** an ancestor, so diffing the gate against Wave 2 shows both Wave 1 migrations being removed |

All four of the above were verified directly by the lead, not taken from a report.

**`PEVVY_WAVE_2_COORDINATED_DEPLOYMENT_PLAN_20261222.md` records the gate as "Not pushed; no remote
CI". Both halves of that statement are false** — the branch is on `origin`, and its remote CI ran
and failed. That document should be corrected before it is used to sequence a release.

## What was done

A new branch carries the gate's three files onto the Wave 2 candidate, so it is certified against
the lineage it would actually be deployed alongside:

| | |
| --- | --- |
| Branch | `integration/wave2-maintenance-gate` |
| Head | **`70c10c405c6145308d46deebac10dcb2d6ebb5d4`** |
| Base | `1909b4a` (Wave 2 candidate), unmodified |
| Test baseline | **315 files / 6314 tests** — Wave 2's 314/6312 plus the gate's one file and two tests |
| Local check | The Wave 2 public booking suite still passes with the gate entrypoint in place: **38 tests across both files** |
| Type check · lint · format | clean · 0 errors · clean |
| **Exact-SHA remote CI** | **11/11 green** — [run 51502760925](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51502760925) |

## What this does and does not change

**Certified, not deployed.** No Edge Function was deployed, and this addendum authorizes nothing.

The findings about the gate's *behaviour* are unchanged and still govern its use:

- It has **no switch**. It replaces `public-booking/index.ts` wholesale, so its only positions are
  "not deployed" and "fully on". The only way off it is deploying the real Wave 2 function over it.
- It still has **zero Edge runtime evidence**. Certification proves the code builds, lints and
  passes its tests in-process; it does not prove `Deno.serve` registration, `../_shared/` bundle
  resolution, or real-gateway CORS. That evidence can only come from a deployment, and the
  recommended sequence still requires obtaining it **before** any database change.
- Its purpose is unchanged: `20270109100000_wave2_public_booking_wrapper_contract.sql` drops the old
  public wrapper while the deployed function still makes the old call, and the gate is the only
  configuration safe against **both** database states on a public unauthenticated endpoint.
