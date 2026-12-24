# PEVVY Core Security Assessment — Edge Functions, MFA and Account Closure

| Field | Value |
| --- | --- |
| **Report title** | PEVVY Core Security Assessment — Edge Functions, MFA and Account Closure |
| **Execution date** | 2026-12-19 |
| **Workstream** | Core Security, Edge Functions, MFA and Account Closure |
| **Assigned agent** | Agent 4 |
| **Execution authority** | **ASSESSMENT ONLY.** Implementation authority NOT granted. No source, migration, test, config or CI file was modified. No migration was created or applied. Nothing was deployed. No webhook was replayed, no Stripe setting changed, no closure executed, no scheduler touched. Production (`ysnumxtzcgzyabrghxwq`) was not accessed. Staging (`yeklucfthspvejlkffln`) was read only through pre-existing dumps — no `supabase` command of any kind was run. No state-changing git command was run and nothing was committed. This document is the only file created. |
| **Repository** | `E:\pevvy-master-integration` |
| **Worktree** | `E:\pevvy-master-integration` (clean at start and at end) |
| **Branch** | `integration/master-roadmap` |
| **Full commit SHA** | `213008b88c8447845655f89550d2a56c3f2c7d5f` |

### Sources inspected

| Source | What it supplied |
| --- | --- |
| `E:\pevvy-master-integration` @ `213008b8…` | Git lineage, branch topology, read-only merge simulation, the four prior reports |
| `E:\pevvy-followon` @ `2c4def5666582f2edd61794f0aa58e9091ddb796` | The invoice candidate: migration, tests, Edge Function source, tsconfig, eslint config, `supabase/config.toml` |
| `…\scratchpad\post-20261230-schema.sql` (36,405 lines) | The deployed staging schema after `20261230100000` — function bodies, security modes, search paths, owners, ACLs |
| `…\scratchpad\staging-data.sql` (1,646 lines) | Staging row data — counters, issued documents, webhook ledger, billing projection, security events |
| `…\scratchpad\g1.txt` / `g2.txt` | Pre- and post-migration grant ledgers (1,276 / 1,330 lines) |
| `…\scratchpad\fns.json`, `fns2.json` | Edge Function deployment inventory snapshots (2026-12-18) |
| GitHub Actions (`gh run view`, read-only) | Certification runs 50575306232, 50569166220, 50508775380 |

Full scratchpad paths, in one piece:
`C:\Users\Oni\AppData\Local\Temp\claude\23ee9259afd0df44\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\scratchpad\post-20261230-schema.sql`
`C:\Users\Oni\AppData\Local\Temp\claude\23ee9259afd0df44\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\scratchpad\staging-data.sql`

### Prior work consumed, not repeated

`Roadmap/Reports/PEVVY_CORE_SECURITY_REMEDIATION_AND_STAGING_DEPLOYMENT_REPORT.md`,
`…/PEVVY_EDGE_FUNCTION_QUALITY_GATE_PROPOSAL.md`,
`…/PEVVY_TWO_PHASE_MFA_RECOVERY_PROPOSAL.md`,
`…/PEVVY_ACCOUNT_CLOSURE_LINEAGE_INTEGRATION_PROPOSAL.md`.

Every load-bearing number in those four was re-derived here from source or from the dumps. Where I reproduce a figure I say so; where I could not reach the evidence I say that instead, and where I disagree the disagreement is stated as a correction with its measurement.

---

## 1. Verified security candidate inventory

### 1.1 The candidates

| Candidate | Full SHA | Migrations | Test files | Tests | Certification | Deployed? |
| --- | --- | --- | --- | --- | --- | --- |
| Deployed staging | `6f9299d7c17cfe020484fac6dd0e5f514544fd7e` | 215 | 302 | 6,198 | run **50569166220**, success, 11/11 | **YES** — `origin/staging` |
| Invoice hardening | `2c4def5666582f2edd61794f0aa58e9091ddb796` | **216** | **303** | **6,219** | run **50575306232**, success, 11/11 | **NO** |
| Closure isolation | `08d0adfb640bc9cd5dea7065b833c6461c695f81` | 210 | 277 | 5,687 | run **50508775380**, success | **NO** (functions held) |
| Divergence point | `5e4d1d36e62e7a415ea7521abc3c6caf58141635` | 210 | 276 | 5,676 | — | — |

**Verified by me.** Migration counts by `git ls-tree -r --name-only <branch> supabase/migrations/ | grep -c '\.sql$'`. Test-file counts by globbing each tree with the project's own `TEST_INCLUDE` from `scripts/test-include.mjs:7-11`. Certification runs by `gh run view`: all three return `"conclusion":"success"` against exactly the SHAs claimed, and 50575306232 lists **11 jobs, all `success`** — Guarded staging build, six canonical shards, PostgreSQL concurrency and full migration replay, Static analysis, Canonical inventory reconciliation, Certification gate. `require_staging_build=true` is corroborated by the Guarded staging build job having run rather than been skipped.

The claim that `2c4def5` is **not deployed** is consistent with every probe available to me but is **not independently re-verified**: confirming it needs a live read of the staging function and migration inventory, which this authority does not permit. See §9.

### 1.2 What `2c4def5` actually contains

`git diff --stat 6f9299d 2c4def5` — three files, nothing else:

```
 scripts/test-baseline.json                                 |   6 +-
 supabase/migrations/20261231100000_invoice_number_authorization.sql | 209 +++
 supabase/tests/invoice-number-authorization.test.ts        | 610 +++++++++++
```

No frontend file, no Edge Function file, no existing migration touched. The guarded-build hash being byte-identical to `6f9299d`'s is therefore structurally necessary, not a coincidence — it is a database-only change. I did not re-compute the build hash.

### 1.3 The defect, verified against the deployed schema

`…\post-20261230-schema.sql:1369-1412` — the function as it runs on staging **today**:

```
CREATE OR REPLACE FUNCTION "app"."assign_invoice_number"("p_organization_id" "uuid", "p_kind" "public"."invoice_kind") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
```

and its first executable statement is `update public.organization_settings … where organization_id = p_organization_id`. There is **no** `has_min_role`, **no** `is_org_member`, **no** `auth.uid()`, **no** `require_*` anywhere in the body. `…:33190-33191` shows `REVOKE ALL … FROM PUBLIC` then `GRANT ALL … TO "authenticated"`.

**Confirmed: a SECURITY DEFINER cross-tenant write primitive, granted to every signed-in user, with its organization taken verbatim from an argument.** The defect is real and it is still live in the deployed schema.

### 1.4 The authorization predicate

`supabase/migrations/20261231100000_invoice_number_authorization.sql:95-100`:

```sql
if current_setting('role', true) = 'authenticated'
   and (not app.has_min_role(p_organization_id, 'staff'::public.org_role)
        or not app.billing_may_write(p_organization_id)) then
  raise exception 'You cannot issue a document for this agency.' using errcode = '42501';
end if;
```

Both predicates resolved against the deployed schema:

- `app.has_min_role` (`…\post-20261230-schema.sql:6015`) is `select app.has_second_factor() and coalesce(app.role_rank(app.current_role_in(p_organization_id)) >= app.role_rank(p_minimum), false)`. It therefore demands **aal2 and membership at or above the rank**. `staff` is the lowest rank, so this is the weakest predicate that still binds `p_organization_id` to the caller — which was precisely the missing link.
- `app.billing_may_write` (`…:2528`) is `select app.may_write(p_organization_id)`, and `app.may_write` (`…:6611`) is `billing_access_state_of(...) <> 'restricted' and closure_state_of(...) = 'open'`.

**Verified: the predicate ties the argument to the caller's own membership and cannot be satisfied for an agency the caller is not a member of.** The fix addresses the defect rather than a proxy for it.

### 1.5 Why the revoke would have broken the product — independently confirmed

The report under review states all three legitimate callers are SECURITY INVOKER. I resolved the enclosing function of every `assign_invoice_number` call site in the **deployed** dump rather than in the migration source:

| Call site | Enclosing function | Header | Security |
| --- | --- | --- | --- |
| `…:20682` | `public.rental_credit_allocate` | `…:20618` | **SECURITY INVOKER** (no `SECURITY DEFINER` clause) |
| `…:20811` | `public.rental_credit_note_issue` | `…:20749` | **SECURITY INVOKER** |
| `…:21604` | `public.rental_invoice_issue` | `…:21555` | **SECURITY INVOKER** |

Three call sites, no others. **Confirmed: revoking EXECUTE from `authenticated` would have broken every invoice issue, every credit note and every credit allocation in the product.** The report's self-correction is right, and the in-function boundary is the correct shape.

### 1.6 Tenant isolation, numbering compatibility and grants

- **Signature, owner, volatility, definer flag, `search_path ''`, both counter branches, the `P0002` on a missing settings row, the prefix/year formatting and the `update … returning` under its row lock** are byte-identical between `…\post-20261230-schema.sql:1369-1407` and the new migration's lines 102-127. Verified by direct comparison. **Numbering and credit-note numbering are unaffected.**
- **Grants are restated, not widened** (`:136-137`): `revoke all … from public, anon` then `grant execute … to authenticated`. Matches the deployed ACL exactly.
- The migration's terminal `do $verify$` block (`:151-209`) pins five premises before it will apply: the function exists; it is still SECURITY DEFINER; its body carries both predicates; `authenticated` can still execute it and `anon` cannot; all three callers still exist and are still **not** SECURITY DEFINER; and `anon` has no USAGE on `app`. **That last assertion is verified true today** — `…:33138-33139` grants `USAGE ON SCHEMA "app"` to `authenticated` and `service_role` only.

### 1.7 Two corrections to the migration's own reasoning

**(a) The comment about definer frames is wrong.** Lines 64-67 claim the `current_setting('role', true)` guard "leaves `service_role`, `postgres` and any trigger or definer context exactly as they were, so nothing internal changes behaviour." The first two are right. The third is not: PostgreSQL's `SECURITY DEFINER` changes `current_user`, it does **not** clear the `role` GUC, which only `SET ROLE` sets. Inside a definer frame entered from a PostgREST `authenticated` request, `current_setting('role')` is still `'authenticated'` and **the guard fires**. The same is true of a trigger firing in an authenticated transaction.

In practice this is benign and arguably safer — the only definer path that reaches the function is `rental_invoice_reissue_confirm → rental_invoice_issue → assign_invoice_number`, where the actor is a manager of the same agency and satisfies the predicate, and the candidate's test suite covers exactly that path. But the reasoning as written would license a future definer function that deliberately escalates past the caller's membership, and that function would be refused at runtime with a 42501 nobody predicted. **Severity: MEDIUM — a documentation defect with a latent behavioural consequence.** The remedy is a comment correction, not a code change.

**(b) `app.has_min_role` requires aal2.** That is not stated in the migration's reasoning, and it is load-bearing: every invoice issue now implicitly requires a verified second factor at the moment of issue. Pevvy mandates TOTP for every user, so no legitimate session is at aal1, and the candidate tests the aal1 refusal deliberately. But the coupling should be written down, because an MFA recovery flow that ever left a user transiently at aal1 would silently block invoicing. **Severity: LOW — record it.**

### 1.8 Left alone deliberately — confirmed and endorsed

`public.rental_credit_allocate` is granted to `authenticated, service_role` while `app.assign_invoice_number` is granted to `authenticated` only, so a `service_role` call to the former already fails at the nested EXECUTE. Pre-existing, unchanged by `2c4def5`, and correctly recorded for decision rather than quietly widened. **No action in this release.**

### 1.9 Regression coverage

`supabase/tests/invoice-number-authorization.test.ts` — 610 lines, **21 cases** (counted; the baseline's `_recordedFor` narrative at `scripts/test-baseline.json` agrees). The cases that carry the weight assert cross-tenant invocation refused on **both** counters **with the counter asserted unmoved**, and read `prosecdef` and the `authenticated`/`anon` privileges directly from `pg_proc`, so the boundary cannot drift unnoticed. The concurrency case runs in PGlite (one connection) and therefore does not reach genuine two-session contention — but the locking statement is byte-identical to the deployed one, and the repository's `supabase/tests/concurrency/invoice-numbering.concurrency.test.ts` runs against real PostgreSQL in the dedicated CI job, which passed in run 50575306232 ("PostgreSQL concurrency and full migration replay :: success"). **Coverage is adequate for release.**

---

## 2. Git lineage

Two integration lineages diverged at `5e4d1d36e62e7a415ea7521abc3c6caf58141635` and neither is an ancestor of the other.

```
                                   ┌─ b4a06c8 ─ 1f42d26 ─ e5b3035 ─ 08d0adf ─┐
5e4d1d3 ──────────────────────────┤  (closure environment isolation)          ├─ bec81a3 … 213008b   integration/master-roadmap
  (276 files / 5,676 tests)        │                                          ┘   (+ docs only)
  (210 migrations)                 │
                                   └─ … ─ 14ad267 ─ ab7a0ed ─ 48ea50f ─ 0b4d2ba ─ 6f9299d ─ a6fb194 ─ 2c4def5
                                        (wrappers, CSV, MFA)        │                       integration/invoice-hardening
                                                                    └── origin/staging = 6f9299d  (DEPLOYED)
```

Verified relationships:

- `git merge-base integration/master-roadmap integration/security-remediation` → `5e4d1d3…`.
- MB → `integration/master-roadmap`: **0 migrations added**, 1 test file added, 2 test files modified, 1 workflow added, `_shared/closure-notice.ts` and `account-closure-notice/index.ts` modified, plus `CLAUDE.md` and `Roadmap/` documents.
- MB → `integration/invoice-hardening`: **6 migrations added** (`20261226…` through `20261231…`), 27 test files added, 14 modified.
- `resolveEnvironmentLabel` occurs **2×** in `supabase/functions/_shared/closure-notice.ts` on `integration/master-roadmap` and **0×** on `integration/invoice-hardening`, `integration/security-remediation` and `origin/staging`. `CLOSURE_NOTICE_ENVIRONMENT` appears at `.github/workflows/account-closure-staging.yml:78` and `supabase/functions/account-closure-notice/index.ts:164` on master-roadmap only.

**Confirmed: the certified account-closure environment isolation is stranded, and deploying the two closure functions from the invoice candidate would ship them without it.** Holding them out of the manifest is correct.

Note for the record: `origin/integration/master-roadmap` is at `bec81a356642aa16529443cc6834f0a0a4a9e1d2`; the local branch is 11 documentation commits ahead at `213008b8…`. No code differs.

---

## 3. Private schema protection — the wrapper pattern, verified across all 27

Measured against the deployed schema dump, not against the migration.

| Property | Result | Evidence |
| --- | --- | --- |
| All 27 wrapper names exist in `public` | **27 / 27** | names extracted from `supabase/migrations/20261230100000_edge_function_public_wrappers.sql`, matched against `CREATE … FUNCTION "public"."…"` in the dump |
| None is `SECURITY DEFINER` | **27 / 27 invoker** | no `SECURITY DEFINER` clause on any of the 27 headers |
| `search_path` pinned to `''` | **27 / 27** | `SET "search_path" TO ''` on every one |
| Owner | `postgres` | `ALTER FUNCTION … OWNER TO "postgres"` |
| Granted to | **`service_role` only** on all 27 | each has exactly 2 ACL lines: `REVOKE ALL … FROM PUBLIC` + `GRANT ALL … TO "service_role"`. **Zero grants to `anon` or `authenticated`.** |
| Each delegates to its same-named `app` function | **27 / 27** | body of every wrapper references `app.<same name>` |
| `record_security_event` overload ambiguity | **none** | exactly one `public.record_security_event`, 5 required args, no default (`…:19188`); the 4-argument form is absent, so a PostgREST call cannot be ambiguous |
| `app` schema USAGE | `authenticated`, `service_role`; **`anon` has none** | `…:33138-33139` |
| Grant ledger delta | **1,276 → 1,330; 54 added, 0 removed, 0 to `anon` or `authenticated`** | `diff` of `g1.txt` and `g2.txt` — 54 = 27 revokes + 27 grants |

**The wrapper pattern is correctly and uniformly applied. The boundary held.** An invoker-rights wrapper carries no privilege of its own, so `service_role`'s existing EXECUTE on the inner `app` function remains the only gate, and a wrapper cannot become a route around a boundary it does not hold.

### 3.1 The single point of failure, stated plainly

`authenticated` **retains** `USAGE ON SCHEMA "app"` — it must, because SECURITY INVOKER `public` functions such as `rental_invoice_issue` call `app.*` as the signed-in role. The *only* thing that keeps 68 `app` functions off the HTTP surface is the PostgREST **exposed-schemas configuration value** — a setting, not a privilege.

`supabase/config.toml:13` declares `schemas = ["public", "graphql_public"]`, and `git log --all -S'"app"' -- supabase/config.toml` returns **nothing**: `"app"` has never appeared in that file on any branch. **Confirmed.** So the exposure was never declared in source and was applied out of band — in the Supabase dashboard, or by a tool writing that setting directly.

This is why §1's in-function boundary is not merely defence in depth. It is the only control that survives someone re-adding `app` to the exposed list.

### 3.2 The `app` function population, re-classified from the dump

259 functions in `app` (`grep -c '^CREATE … FUNCTION "app"\.'` = 259; 259 matching `ALTER FUNCTION … OWNER TO`). **68 granted to `authenticated`. 0 granted to `anon`.** Both figures reproduce the prior report exactly.

Of the 68, my classifier (which is conservative — it treats any occurrence of an authorization helper in the body as "guarded") reaches **11** that are `SECURITY DEFINER`, reachable by `authenticated`, and carry no authorization of their own:

| Function | Consequence if directly reachable |
| --- | --- |
| **`app.assign_invoice_number`** | **cross-tenant WRITE** — increments another agency's statutory counter and returns its prefix. The only mutator in the class. Fixed by `2c4def5`, undeployed. |
| `app.validate_rental_driver_commitments` | **error-channel disclosure.** Its `RAISE` messages interpolate another tenant's driver `display_name`, rental `reference`, start/end timestamps, `registration_plate`, `make` and `model`. Verified at `…:12558-12580`. No RLS policy can filter a `RAISE` string, because it is not a row. |
| `app.rental_deposit_position` | returns **nine financial columns** for any rental id (`…:10639`). |
| `app.may_write` | one-bit oracle: is another agency billing-restricted or closing? |
| `app.rental_charges_purge_exempt`, `app.rental_is_finalized`, `app.assignment_lifecycle_engaged`, `app.deposit_applied_to_line`, `app.lock_driver_commitment`, `app.report_window`, `app.has_second_factor` | low-consequence readers; `has_second_factor` is identity-derived and carries no cross-tenant risk at all |

The count of 11 reproduces the prior report; the **membership differs**, because that report placed `has_second_factor` and `may_write` in its "identity-derived" class and counted other functions instead. The two disclosure findings it named — `validate_rental_driver_commitments` and `rental_deposit_position` — are both confirmed by direct reading. All ten readers require an unguessable UUID first.

---

## 4. Historical exposure — what is known, what is not, what the owner must retrieve

The prior assessment's counter analysis is sound and I reproduce it below. But it answers one question about one function, and the directive is right to insist that it must not be read as an all-clear. This section separates the four categories.

### 4.1 Confirmed evidence

**(a) The exposure was real and was live for at least three weeks.** This is a finding I derived here and it is not in the prior reports. The `billing-webhook` function wrote every one of its database calls through `service.schema('app')` until `20261230100000`. The staging ledger holds **eight** events (`staging-data.sql`, `billing_webhook_events`), the earliest received `2026-11-24 15:48:52+00` and the latest `2026-12-08 16:49:27+00`, **every one `applied` or `ignored_unknown_customer`, none failed, attempts 1 or 2**. Those writes are only possible through an exposed `app` schema.

> **Therefore: `app` was exposed through PostgREST on staging from at or before 2026-11-24 15:48 UTC until at or after 2026-12-08 16:49 UTC.** That is a hard, evidence-backed lower bound on the exposure window. (Public booking being confirmed working end-to-end on 2026-11-15 pushes the likely start earlier still, but I did not verify that independently.)

**(b) The counters show no unauthorized use of `assign_invoice_number`.** Re-measured by me, scoped to `public.rental_invoices` rather than to the whole dump:

| Agency | `invoice_number_next` | `credit_note_next` | `rental_reference_next` |
| --- | --- | --- | --- |
| `489f43f8-…` (Tenant A) | **54** | **36** | 42 |
| `1d4574ce-…` | 1 | 1 | 1 |
| `ec40765c-…` | 1 | 1 | 1 |
| `96992360-…` | 1 | 1 | 1 |

`public.rental_invoices` holds 88 rows, of which **53 carry an `INV-` number and 35 a `CRN-` number** (53 `'invoice'` kinds and 35 `'credit_note'` kinds; the remainder are unnumbered drafts). Both sequences are **consecutive from 00001 with no gaps**, and each counter sits **exactly one above the highest number consumed**. The three other agencies — the obvious cross-tenant targets — are untouched at 1.

*A methodological note, because it nearly produced a false alarm:* a naive grep for `INV-#####` across the whole data dump returns a 54th value, `INV-09111`. It is at `staging-data.sql:566`, in `public.expenses`, as a **supplier's** invoice reference typed by a user on a `CLEANING` expense. It is not a Pevvy document number and it does not indicate a burned counter.

**(c) The function increments unconditionally**, so any call — successful or not in producing a document — leaves a gap. No gap exists. **Nothing burned a number without producing a document.**

### 4.2 Remaining uncertainty — and why (b) is not an all-clear

1. **The counter evidence speaks only to `assign_invoice_number`.** It is the one function in the risk class that mutates, which is exactly why it is the one the data can answer. The other ten are **read oracles, and reads leave no trace anywhere in the database.** There is no row, no counter and no timestamp that could distinguish "never called" from "called a thousand times".
2. **The ledger cannot record its own unreachability.** `billing_webhook_events` has no `failed` rows — but a webhook that failed *because the `app` schema had become unreachable* could not write to that ledger either, since `billing_claim_webhook_event` is reached through the same broken path. **Absence of failure rows is not evidence of no failures.** Only Stripe's own delivery log can answer that.
3. **The exposure's end date is unknown.** I established a lower bound of 2026-12-08 16:49 UTC. I could not establish when, or by whom, `app` left the exposed list.
4. **The cause is unproven.** `supabase config push` rewriting the setting from `supabase/config.toml` is a hypothesis with a plausible mechanism. It is not a confirmed cause, and `CLAUDE.md` forbids running that command to test it.
5. **Production was not examined at all.** Everything above is staging. Whether production ever carried the same exposure is unknown to this assessment and must not be inferred from it.

### 4.3 Owner audit-log action checklist — with retention urgency

Only the project's own logs can close §4.2. All of these are the owner's to retrieve; none is available to an agent, and several expire.

| # | Action | Where | What it proves | Retention urgency |
| --- | --- | --- | --- | --- |
| **A1** | Export the **PostgREST / API gateway request log** for staging, filtered on the request header `Content-Profile: app` (and `Accept-Profile: app`). | Supabase Dashboard → Logs → API / Edge | **The discriminator.** An ordinary Pevvy request never sets that header. Any request that does is a direct call into the private schema. This is the single piece of evidence that can convert "executable" into "exploited" or "not exploited". | **CRITICAL — act first.** Supabase log retention on non-enterprise plans is measured in **days**, typically 1–7. Evidence covering the confirmed 2026-11-24 → 2026-12-08 window is **probably already gone**. Retrieve whatever remains today and preserve it outside the platform. |
| **A2** | Export the API log filtered on `POST /rest/v1/rpc/assign_invoice_number`, `…/validate_rental_driver_commitments`, `…/rental_deposit_position` and the remaining eight names in §3.2. | same | Names the specific oracles that were called, if any, and by which JWT subject. | **CRITICAL — same window, same expiry.** |
| **A3** | Export the **Stripe test-mode webhook delivery log** for the endpoint, 2026-12-08 → today. | Stripe Dashboard → Developers → Webhooks → the endpoint → delivery attempts | Whether any event was delivered during the broken window, what response it received, and whether retries were exhausted. **This is the only source that can show a permanently lost event.** | **HIGH.** Stripe retains webhook delivery attempts for a limited period and retries for ~3 days before giving up. Retrieve within days. |
| **A4** | Capture the **current** exposed-schemas setting for staging **and production**, with a screenshot. | Dashboard → Project Settings → API → Exposed schemas | Establishes the present state of the invariant on both projects and gives a baseline to detect a future regression. | **MEDIUM — do it, then re-check monthly.** |
| **A5** | Retrieve the **Supabase project audit / activity log** for staging covering 2026-11-01 → today. | Dashboard → Organization → Audit logs | Who changed the exposed-schemas setting and when — the only route to the actual cause. | **HIGH.** Audit-log retention is plan-dependent and short on lower tiers. |
| **A6** | Retrieve the **Auth (GoTrue) log** for staging for the same window. | Dashboard → Logs → Auth | Which signed-in subjects were active during the exposure, bounding who *could* have made a direct call. | **MEDIUM.** |
| **A7** | Record a dated decision stating whether production was ever exposed, based on A4 and A5 for the production project. | Decision register | Closes the only question in §4.2 that this assessment could not even bound. **Production access requires explicit owner authorization.** | **MEDIUM.** |

### 4.4 Potentially affected operations, by consequence

| Operation | Exposure consequence | Status |
| --- | --- | --- |
| Statutory invoice / credit-note numbering for any agency | cross-tenant counter increment + prefix disclosure | **No evidence of use** (§4.1b). Boundary fix certified at `2c4def5`, **undeployed**. |
| Driver-conflict validation | cross-tenant PII in an error string: driver name, rental reference, dates, plate, make, model | **Unknowable from the database.** Needs A1/A2. No fix proposed yet. |
| Rental deposit position | cross-tenant financial figures (9 columns) for any rental UUID | **Unknowable.** Needs A1/A2. No fix proposed yet. |
| Billing / closure state probing | one-bit oracle per organization UUID | **Unknowable.** Low consequence. |
| Billing webhook processing | every call failed while `app` was unreachable; the ledger could not record the failures | Fixed by `20261230100000`, **deployed**. Needs A3 to establish whether events were lost. |
| MFA factor removal recording | every reset took the unrecorded path while `app` was unreachable | Plumbing fixed and deployed; **ordering defect remains** (§6). |

---

## 5. Billing and `billing-webhook`

### 5.1 Signature verification — sound

`supabase/functions/_shared/stripe-signature.ts`, read in full:

- `:88-91` — only the `v1` scheme is accepted; `v0` and every other scheme are discarded, which is Stripe's own instruction against downgrade.
- `:104-117` — HMAC-SHA256 over `${timestamp}.${rawBody}`, hex, via Web Crypto.
- `:126-134` — **constant-time comparison.** The length check runs in variable time, which is safe: the length of a SHA-256 hex digest is not a secret.
- `:168-181` — 300-second tolerance, checked in **both** directions, and `DEFAULT_TOLERANCE_SECONDS` is documented as never to be set to 0.
- `:154-158` — multiple `v1` signatures accepted, which is required during a secret rotation.

`supabase/functions/billing-webhook/index.ts:288-295` reads `await request.text()` **before** anything parses it and verifies **before** any database client is constructed (`:326`). `:277-285` fails closed with HTTP **503** when the webhook secret is absent — never 200. `:315-318` refuses a signed event from the other Stripe mode.

**Verified: signature verification runs before any database call, and the wrapper deployment did not weaken it.**

### 5.2 Idempotency, retry and error handling

- **Idempotency** — `claimEvent` (`:77-87`) calls `billing_claim_webhook_event` and returns `'duplicate'` when the ledger already holds the event id. A claim that *errors* is deliberately treated as unclaimed and retryable (`:85`), never as done.
- **Retry contract** — `SETTLED` (`:266-272`) enumerates the five outcomes that mean "we have dealt with this"; anything else returns HTTP 500 (`:337-343`) so Stripe retries. A ledger write that fails throws `ledger_failed` (`:101`, `:109`) rather than being answered 2xx. The reasoning at `:96-100` is correct: an event neither recorded nor retried is the one outcome worse than either.
- **Ordering** — `fetchSubscription` (`:112-124`) re-reads the object from Stripe rather than trusting a possibly stale payload, which is Stripe's own remedy for its lack of ordering guarantees.
- **`markCustomerDeleted`** (`:246-261`) is now an RPC. The comment records the prior defect precisely: it was a direct table update, the guard trigger refused it, supabase-js returned the refusal as a value rather than throwing, the refusal was discarded, and the event was recorded as applied. **That class of bug is the single most important thing this codebase has learned, and it recurs below.**

### 5.3 Billing write restrictions and subscription state

`app.may_write(p_organization_id)` = `billing_access_state_of(...) <> 'restricted' AND closure_state_of(...) = 'open'` is **the** write gate; policies and definer functions both end at it. `2c4def5` wires `assign_invoice_number` into the same gate, which is consistent rather than novel.

Staging subscription state, from `staging-data.sql`: one `billing_subscriptions` row — Tenant A, `mode = 'test'`, `status = 'active'`, `business_monthly`, USD 19900/month, `trial_start 2026-11-24`, `trial_end 2026-12-08`, `current_period_start 2026-12-08 15:48:49+00`, `current_period_end 2027-01-08 15:48:49+00`, `cancel_at_period_end false`, `latest_invoice_status 'paid'`. `billing_platform_state` reports `stripe_configured = true`, `stripe_mode = 'test'`, as of `2026-12-18 16:38`. Two `billing_customers`, two `billing_checkout_sessions` (one completed, one open).

**Stripe is in test mode on staging. Confirmed read-only; nothing was changed.**

### 5.4 What the 2026-12-08 cut-off actually implies — a correction

The directive asks what it implies now that the fix is deployed. The honest answer is **less than it looks, and the prior report's expectation of a retry backlog is probably wrong.**

The last webhook event is `invoice.paid` at 2026-12-08 16:49, which is the first real charge after the trial ended at 15:48 that same day. The subscription's next period boundary is **2027-01-08**. **No further event was due.** The silence since 2026-12-08 is explained by the billing cycle, not by breakage.

Consequently:

- There is **no observable backlog** and no reason to expect one to arrive. The prior report's line that "Stripe may now deliver a backlog of retried events that were failing before" is a reasonable precaution but is **not supported by the data**; on staging there is nothing to deliver.
- Conversely, **the absence of failures proves nothing** — see §4.2.2. The ledger cannot record a failure that occurred because the ledger was unreachable.
- Therefore the question "were any events lost?" is answerable **only** from Stripe's delivery log (action **A3**), and only while it is retained.
- A corollary worth stating: because no event is due until 2027-01-08, **the webhook fix will not be exercised by ordinary traffic on staging for three weeks.** It must be exercised deliberately or it goes to production unproven.

### 5.5 Reconciliation

`supabase/functions/_shared/billing-reconcile.ts` is the correct fix for the false-success defect. `:124-130` destructures `error` and **throws** on it; `:138-145` treats a failed `billing_note_event` as a failed reconciliation. The reasoning at `:22-27` is the sharpest sentence in the repository: the schema fix alone would have made the false success *rare* instead of *certain*, "which is worse, because nobody looks at a path that usually works."

Covered by `supabase/functions/tests/billing-reconcile.test.ts` — **8 cases**, driving the real reconcile through a fake `rpc` port that returns the literal `{data, error}` answer shape rather than rejecting, because a throwing port would pass whether or not the error is read.

### 5.6 Test coverage

| File | Cases (counted) |
| --- | --- |
| `supabase/tests/billing-stripe-contract.test.ts` | 73 |
| `supabase/tests/billing.test.ts` | 72 |
| `supabase/tests/billing-restricted-access.test.ts` | 56 |
| `supabase/tests/billing-catalogue.test.ts` | 16 |
| `supabase/functions/tests/billing-change-plan.test.ts` | 15 |
| `supabase/functions/tests/billing-portal.test.ts` | 13 |
| `supabase/functions/tests/billing-reconcile.test.ts` | 8 |

The signature implementation is cross-checked against the official Stripe SDK's own generator in `supabase/tests/billing-stripe-contract.test.ts`, so "matches Stripe" is asserted rather than asserted-by-comment. **Coverage is strong.** There is **no test file for `billing-webhook/index.ts` itself**, and there cannot be: it calls `Deno.serve` at module scope with no export (§7).

### 5.7 Outstanding authenticated UAT — billing

None of the following was performed, and none can be performed by an agent:

| # | Scenario | Why it is still open |
| --- | --- | --- |
| **U1** | Sign in as an owner of Tenant A and open the Billing page; confirm plan, period and invoice status render from the projection. | Needs a signed-in aal2 session. The deployment probes proved only HTTP 401 on an unauthenticated POST. |
| **U2** | Trigger **Refresh from Stripe** (reconcile) and confirm a `reconciled` row appears in `billing_events` and that `applied` is reported truthfully. | The reconcile fix is deployed but **has never run against staging with a real Stripe read**. |
| **U3** | Send a genuine signed test event from the Stripe dashboard (e.g. `customer.subscription.updated`) and confirm a new `billing_webhook_events` row with `result = 'applied'` and a **non-null `organization_id`**. | The tenant-column fix (`resolveOrganization`) has **never been observed populating the column** — every one of the 8 existing rows predates it. See defect **F-5**. |
| **U4** | Replay a duplicate event id and confirm `ignored_duplicate` with no second application. | Idempotency is unit-tested, never observed live. |
| **U5** | Confirm `vehicle_limit_of` / `vehicle_count_of` fleet-tier checking fires through the new wrappers. | Depends on U3. |
| **U6** | Plan change and billing-portal flows. | Needs a signed-in session. |

---

## 6. MFA recovery — architecture position

### 6.1 What shipped, and what it did not fix

`supabase/functions/_shared/mfa-reset.ts:143-179`. The shape, verified by reading:

```
removeAllFactors:
  for each factorId: await deps.deleteFactor(...)        ← DESTRUCTIVE
  …
  try { await record(removed) }                           ← AUDIT
  catch { return { removed, auditRecorded: false } }
  return { removed, auditRecorded: true }
```

**The deletion still precedes the recording.** The shipped correction stops a reset that *happened* being reported as one that did not — `auditRecorded` is returned, `supabase/functions/mfa-reset/index.ts:72-73` logs loudly when it is false, and the user-facing response is unchanged. That is the right minimal fix and it is correctly scoped.

**The ordering defect is NOT resolved by what shipped.** A recording failure after a successful deletion still leaves the audit trail permanently missing, and on the owner path every agency the subject works in silently fails to learn that its member's protection was removed. What changed is that the defect no longer fires on *every* reset — it fired on every reset while `app` was unreachable, because `record_security_event` addressed the unexposed schema — and that it no longer lies about the outcome.

**Corroborating evidence from staging:** `public.security_events` holds **three** rows, all `factor_enrolled` (2026-11-21 ×2, 2026-11-27). There is **not one `factor_removed` row**. Either no MFA reset has ever been performed on staging, or every one failed to record. The two are indistinguishable from the database — which is the defect, demonstrated.

### 6.2 The two-phase proposal against the twelve points

| # | Point | Proposal's position | My assessment |
| --- | --- | --- | --- |
| 1 | **Authorization** | Unchanged in character; decided in TypeScript because `app.has_min_role` requires aal2 and these users cannot produce a second factor. | **Correct and necessary.** `app.has_min_role` is `app.has_second_factor() and …` — verified. A database-side check is structurally impossible on this path. |
| 2 | **Durable pending intent** | A row written after authorization and **before** the first deletion, asserting only that an authorized operation *started*. | **The governing rule is right.** A record written before deletion must not assert that deletion happened. |
| 3 | **Recovery-code consumption** | The code is consumed as part of authorization, before `pending` is written. | **Incomplete — gap identified.** Today (`mfa-reset.ts:195-197` then `:199`) the code is spent and then `removeAllFactors` can throw with **nothing deleted**. The user has burned a recovery code and still has their factor. The proposal does not say what happens to the code in the `failed` state. **It should: a `failed` settlement with `factors_removed = 0` ought to restore the code, or the design should state explicitly why it does not.** |
| 4 | **Factor removal** | Unchanged order; `factor_ids` captured **before** deletion, opaque ids only. | Sound. Capturing the ids beforehand is what makes reconciliation possible. |
| 5 | **Outcome recording** | `completed` / `failed` / `unresolved`, with `unresolved` reserved for "deleted but not recorded". | Sound. Naming the ambiguous state is the whole point. |
| 6 | **Partial failure** | "anything in between" → `unresolved`. | Sound, but see point 3 — partial failure has a recovery-code dimension the proposal omits. |
| 7 | **Idempotency** | `id` is the operation identifier and the idempotency key for retries. | Sound. |
| 8 | **Concurrency** | Unique **partial** index on `(subject_user_id) where state = 'pending'`. | **Correct and the right mechanism** — it makes a second concurrent reset impossible rather than merely unlikely. Existing tests already cover two concurrent recovery-code resets letting exactly one through. |
| 9 | **Reconciliation** | A sweep compares recorded `factor_ids` against the subject's **actual current factors** via the GoTrue admin API. | **The strongest part of the design.** It verifies real authentication state rather than trusting either record, which is what makes `unresolved` finite. |
| 10 | **Owner-visible audit** | Owners keep the per-agency `security_events` fan-out; the operation table is the reconciliation surface, RLS-scoped on `organization_id`. | Sound, and it preserves what owners see today. |
| 11 | **Retention** | "must be decided explicitly, because this is security-audit evidence." | **Open, and it is more than a policy question.** `security_events` is in `app.organization_purge_tables()` (verified, §8.3) — a closing agency's security events are **deleted**. If the new table is purge-registered the same way, the audit trail of a factor removal vanishes when the agency closes. If it is retained, it holds `subject_user_id` after closure. **That is a genuine commercial and privacy decision and it must be made before the migration is written.** |
| 12 | **Authorization of reconciliation** | Not addressed beyond "service-role RPCs reached by a `public` wrapper". | **Gap.** The sweep can settle an operation to `completed` and write `security_events` rows on behalf of agencies. Who may run it, how it authenticates, and whether it is a scheduler (like `account-closure`, with a dedicated runner secret compared in constant time — `supabase/config.toml:554-561`) or an operator action are **undecided**. The closure runner is the pattern to copy, including its dedicated secret and its production-ref guard. |

### 6.3 Position

**Endorsed as the right architecture, with three additions required before any implementation plan:** the recovery-code disposition on `failed` (point 3), the retention decision with its purge-registration consequence (point 11), and the reconciliation authorization model (point 12). The migration is additionally bound by §8.3: a table carrying `organization_id` that is in neither purge list will cause `app.organization_purge_lists_agree()` to refuse.

**Not authorized, not started, and correctly so.**

---

## 7. Edge Function certification — current state and staged adoption

### 7.1 The gaps, re-verified

| Claim | Verified? | Evidence |
| --- | --- | --- |
| Entrypoints are in no tsconfig `include` | **YES** | `tsconfig.app.json` includes `["src"]`; `tsconfig.test.json:39-45` includes `supabase/tests`, `supabase/functions/tests`, `supabase/functions/_shared`, `src/**/*.node.test.ts`, `src/**/*.node.ts`. **No tsconfig names `supabase/functions/<slug>`.** |
| Entrypoints are ESLint-ignored | **YES** | `eslint.config.js:26-35` ignores all ten: `gps-provider`, `team-invitations`, `billing`, `billing-webhook`, `pricing`, `account-closure`, `account-closure-notice`, `mfa-reset`, `public-booking`, `customer-messages`. |
| `_shared` **is** covered by both | **YES** | present in `tsconfig.test.json`, absent from the ignore list. |
| Prettier is the only coverage | Consistent with the above; I did not enumerate the Prettier config. |

**Confirmed: eleven green CI gates do not cover the ten Edge Function entrypoint files.**

### 7.2 Day-one failure count — inherited, NOT verified by me

The proposal states `deno check` produces **10 errors in 3 files**, of which **3 are real defects** (a null header typed as `string`, a dead import, an unused parameter) and **7 are typing friction** in `gps-provider`, where an untyped `.rpc().maybeSingle()` yields `{}`.

**`deno` is not on this machine's PATH.** I could not reproduce the count and I do not assert it. What I *did* verify by reading:

| Defect | Verified | Evidence |
| --- | --- | --- |
| **F-1** `billing-webhook` imports `normalizeSubscription` and never uses it | **YES** | `supabase/functions/billing-webhook/index.ts:32` — exactly one occurrence in the file, the import itself. |
| **F-2** `team-invitations` leaks `error.message` verbatim for unmapped codes | **YES** | `supabase/functions/team-invitations/index.ts:417-426` — `42501 → 403`, `P0002 → 404`, `55006 → 429`, **everything else → `failure('rejected', error.message ?? …, 400)`**. A raw constraint name or Postgres hint reaches an authenticated caller. Called at `:232` and `:250`. Audience is a tenant member, not the public. **Severity: MEDIUM.** |
| **F-3** `public-booking` builds its service client with `?? ''` fallbacks before any guard and outside any try/catch | **YES** | `supabase/functions/public-booking/index.ts:283-287` — first statement after the OPTIONS branch in `Deno.serve`. By contrast `billing-webhook/index.ts:320-324` checks both and returns a clean `not_configured` 503. **Booking is the inconsistent one. Severity: MEDIUM** (a missing env var becomes an unhandled rejection rather than a clean 503). |
| **F-5** `billing-webhook`'s `resolveOrganization` discards its error | **YES** | `supabase/functions/billing-webhook/index.ts:177-183` — `const { data } = await service.from('billing_customers')…`; **no `error`**. A failed lookup silently yields `null` and the ledger's tenant column stays empty — the exact defect the change was meant to fix. **Severity: MEDIUM.** |
| **F-6** `customer-messages` discards the error on its outcome write *after* a customer email has been sent | Consistent with my scan (1 data-only destructuring in that file); not read line by line. |
| **F-7** two HIGH false-success defects in `gps-provider` | Not re-verified. `gps-provider` has **5 data-only destructurings and 5 with `error`** — the highest concentration in the repository, which corroborates the claim. **`gps-provider` is not deployed**, so there is no live impact. |

**The discarded-error class, re-counted.** A crude scan for `const { data… } = await` without `error` across all ten entrypoints gives **10 sites** (account-closure-notice 1, billing-webhook 1, billing 2, customer-messages 1, gps-provider 5). The proposal says nine. The difference is methodology, not disagreement — my regex is approximate and some sites may legitimately not need the error. **Call it nine to ten.**

**One correction to the proposal.** It states "two entrypoints already carry the right primitive, a `must<T>()` helper". `must<T>` is **defined once**, at `supabase/functions/account-closure/index.ts:54`, and **used in two** entrypoints — `account-closure` (13 call sites) and `public-booking` (4+ call sites). The conclusion is unaffected and the recommended refactor — lift `must<T>` into `_shared`, where it is typechecked and testable, and adopt it at the nine-to-ten sites — is **the right fix and better than any lint rule**, because no test can reach an entrypoint and no lint rule fires on a variable that was never destructured.

### 7.3 Proposed staged adoption plan

Deliberately four stages, because opening a gate at `mandatory` on day one would fail the build on seven items that are not bugs.

| Stage | Action | Gate behaviour | Exit criterion |
| --- | --- | --- | --- |
| **S0 — Baseline** | Add `deno.json` (ten lines) and a `npm run check:functions` script wrapping `deno check supabase/functions/**/*.ts`. Record the exact failure list, file by file, in the repository. | **Not wired to CI.** | The recorded baseline matches a second local run. |
| **S1 — Advisory** | Add a CI job that runs the check and reports. `continue-on-error: true`. | **Reports, never fails the build.** | One full CI run showing the job green-or-advisory and the count matching S0's baseline. |
| **S2 — Resolve** | Fix the real defects first, then the typing friction. Split as below. | Still advisory. | The check reports **zero** findings on `integration/*`. |
| **S3 — Mandatory** | Remove `continue-on-error`; add the job to the certification gate's required set, taking it from 11 gates to 12. | **Blocking.** | A deliberate regression (e.g. reintroduce F-1) fails CI. |

**S2, split real defects from typing friction:**

| Class | Items | Shape of fix |
| --- | --- | --- |
| **Real defects, one line each** | null header typed as `string`; dead import (**F-1**); unused parameter | Three one-line edits. Do these first — they are the gate's entire justification. |
| **Typing friction** | the 7 `gps-provider` findings, all of the form "untyped `.rpc().maybeSingle()` yields `{}`" | One shared typed RPC helper, or an explicit return type per call. **Zero behaviour change.** Not urgent; `gps-provider` is undeployed. |
| **Out of scope for the gate** | **F-2** message leak, **F-3** unguarded env, **F-5**/**F-6**/**F-7** discarded errors | `deno check` catches **none** of these. They need the `must<T>` lift and a mapped-error policy. Do not let the gate's green light imply they are fixed. |

**Routes measured and rejected** (inherited, and the reasoning is sound): removing the ESLint ignores alone yields ten `Parsing error: … was not found by the project service`, because `projectService` needs the files inside a tsconfig — ESLint coverage and tsconfig coverage are one problem; and a tsconfig `paths` entry keyed on the `jsr:` specifier yields `TS2307` in all ten, with a workaround that then typechecks against the **npm** supabase-js types rather than the jsr build the runtime loads, so it can be green while production is wrong. `deno check` resolves `jsr:` natively and strictly dominates. Across all ten entrypoints the only external specifier is `jsr:@supabase/supabase-js@2`, once per file, and the only Deno globals are `Deno.serve` and `Deno.env` — I confirmed `_shared` has no external imports, which is why it fits the existing tsconfig.

### 7.4 The `verify_jwt` test — nearly free, recommended

`supabase/config.toml` contains **eight** `[functions.*]` blocks for **ten** functions:

```
team-invitations  billing-webhook  pricing  public-booking
account-closure   account-closure-notice   mfa-reset  customer-messages
```

**`billing` has a rationale comment at `supabase/config.toml:549-551` but no block** — a dangling paragraph attached to the next function's heading. **`gps-provider` has neither block nor comment.** `deno check` can never see a TOML setting, so a unit test asserting every function has an explicit `verify_jwt` block or sits on a documented inherits-the-default list is the only thing that can guard it. **Recommended as a standalone item, independent of S0–S3.**

---

## 8. Account closure integration

### 8.1 The two lineages reconciled

Both closure functions are **NOT deployed** (consistent with the 2026-12-18 inventory showing seven deployed functions: `billing`, `billing-webhook`, `customer-messages`, `mfa-reset`, `pricing`, `public-booking`, `team-invitations` — and neither closure function among them).

Read-only merge simulation, **against the current candidate** rather than against the superseded one:

```
git merge-tree --write-tree --name-only integration/invoice-hardening integration/master-roadmap
  → tree 0e7917a22f42c95cc1dc37d7e3a43ec4cb386d10
  Auto-merging supabase/functions/account-closure-notice/index.ts     ← CLEAN
  Auto-merging scripts/test-baseline.json
  CONFLICT (content): Merge conflict in scripts/test-baseline.json    ← the only conflict
```

**Confirmed: exactly one conflict, and it is the canonical baseline** — a centrally-owned file whose two numbers were never addable. The Edge Function the two sides share reconciles cleanly because they touch different regions of it: the closure side adds an import and one `environment:` line in `Deno.serve`, the security side rewrote the `.rpc` call sites inside `buildDeps`.

**A fact that materially simplifies the release and is not stated in the prior proposal: the closure lineage adds ZERO migrations.** `git diff --name-status 5e4d1d3 integration/master-roadmap -- supabase/migrations/` is empty. The merge therefore carries **216 migrations, unchanged from `2c4def5`** — it is an Edge Function and workflow change only.

### 8.2 The combined test inventory — RECALCULATED FROM SOURCE

The earlier proposal recorded **303 files / 6,209 tests**. Recomputed here from the actual trees and the actual files:

| | Test files | Tests |
| --- | --- | --- |
| Divergence point `5e4d1d3` | 276 | 5,676 |
| `integration/master-roadmap` (closure) | **277** | **5,687** |
| `integration/security-remediation` `6f9299d` | **302** | **6,198** |
| `integration/invoice-hardening` `2c4def5` | **303** | **6,219** |
| Test files unique to the closure lineage | **1** — `supabase/tests/closure-notice-environment.test.ts` | **11** cases |
| Test files unique to the security lineage vs. closure | **27** (26 at `6f9299d`, +1 at `2c4def5`) | — |
| **Combined (`2c4def5` + closure)** | **304** | **6,230** |

**Method, so it can be checked:**

1. Test files enumerated by globbing each git tree with the project's own `TEST_INCLUDE` (`scripts/test-include.mjs:7-11`): `src/**/*.{test,spec}.{ts,tsx}`, `supabase/tests/**/*.test.ts`, `supabase/functions/tests/**/*.test.ts`. Counts: 276 / 277 / 302 / 303. **All four match their recorded baselines.**
2. `comm` on the sorted file lists: the closure lineage contributes exactly **one** file the security lineage does not have, and the security lineage contributes **27**. 277 + 27 = **304**; equivalently 303 + 1 = **304**.
3. The closure lineage changes exactly **three** test files relative to the divergence point: `A supabase/tests/closure-notice-environment.test.ts`, `M supabase/tests/closure-notice-email.test.ts`, `M supabase/tests/closure-restore-email.test.ts`.
4. The new file contains **11** `it(…)` cases, counted individually (lines 81, 92, 99, 106, 112, 124, 133, 145, 155, 167, 176) with **no** `.each` multiplier.
5. The two modified files gained **no** case: `closure-notice-email.test.ts` 22 → 22 and `closure-restore-email.test.ts` 25 → 25, each with 4 insertions — the `environment: null` pins. **This is the step the earlier figure assumed rather than measured; it holds.**
6. **No shared test file is touched by both lineages**, and the security lineage touches no closure file. So the deltas are additive with no interaction: 5,676 + 543 + 11 = **6,230**, and equivalently 6,219 + 11 = **6,230**.
7. Cross-check: 276 + 27 + 1 = 304 ✓; 210 migrations + 6 + 0 = 216 ✓.

> ### Verdict on the earlier arithmetic
>
> **303 / 6,209 was arithmetically correct, and is now stale.** It was computed against `integration/security-remediation` (`6f9299d`), which was the live candidate when it was written. `6f9299d` has since been superseded by `2c4def5`, which adds one test file and twenty-one cases. **The correct combined inventory for the merge that should actually happen is 304 files / 6,230 tests, over 216 migrations.** Resolving `scripts/test-baseline.json` to 303/6,209 would fail the Canonical inventory reconciliation gate.

### 8.3 Environment notices, scheduler isolation, purge governance

**Environment-specific notices.** `resolveEnvironmentLabel` + `CLOSURE_NOTICE_ENVIRONMENT` exist only on `integration/master-roadmap` (`supabase/functions/account-closure-notice/index.ts:164`). The eleven certified cases pin that an absent, blank or `production` setting in any casing returns `null` — keeping production's email byte-identical — that anything else is treated as non-production (failing safe in the right direction), that a CRLF cannot open a second header line in the subject, that the label is bounded, and, as the substantive finding, that the Stripe instruction is **replaced** rather than prefixed, because an operator who skims to the instruction never reads a banner.

**Scheduler isolation — verified strong.** `.github/workflows/account-closure-staging.yml`:

- A **separate workflow file** from the production nightly scheduler. Separate `concurrency: group: account-closure-staging, cancel-in-progress: false` (`:38-40`), so a staging run and the nightly production run never queue behind or cancel one another.
- **Different secret and variable names** — `STAGING_ACCOUNT_CLOSURE_RUNNER_SECRET` and `STAGING_SUPABASE_FUNCTIONS_URL`. Neither `ACCOUNT_CLOSURE_RUNNER_SECRET` nor `SUPABASE_FUNCTIONS_URL` appears as a consumed value in this file, so configuring staging **cannot** repoint or break the production purge.
- **`permissions: {}`** (`:36`).
- **No `schedule:` trigger** — `workflow_dispatch` only, and the `purge` input defaults to `false`, so the step that actually deletes is off unless a person asks for it by name (`:26-33`).
- An explicit **production-reference guard** that refuses if the resolved URL matches `*ysnumxtzcgzyabrghxwq*` (`:70`).

**Purge governance — verified, and it binds future work.** `app.organization_purge_lists_agree()` (`…:7912-7962`) requires that every `public` table carrying `organization_id` appears in `app.organization_purge_tables()` or `app.organization_retained_tables()`, and that nothing is named that does not exist. It is asked by the purge claim **before anything is swept**, and again by `organization_purge_data`.

Measured against the deployed schema: **72 `public` tables, 63 carrying `organization_id`. The purge list names 56, the retained list names 7. 56 + 7 = 63. Nothing is missing and nothing is named that lacks the column.** The invariant holds exactly today.

The retained list is `billing_checkout_sessions`, `billing_customers`, `billing_events`, `billing_subscriptions`, `billing_webhook_events`, `account_closure_events`, `account_closure_objects` — billing records and closure evidence. **Note that `security_events` is in the PURGE list**, which is the fact §6.2 point 11 turns on.

**Do future DR-A / deposit tables need purge registration? YES — unconditionally, if they carry `organization_id`.**

| Future table | Registration required | Likely list |
| --- | --- | --- |
| Two-phase MFA operations table (§6) | **Yes** — the proposal already names this constraint | **Undecided.** Purge erases security-audit evidence on closure; retain preserves `subject_user_id` after closure. Decide before the migration. |
| DR-A customer eligibility / identity tables | **Yes** if org-scoped | Likely purge, alongside `customers` and `customer_documents` — but identity-verification evidence may have a statutory retention period that forces the retained list. **Owner decision.** |
| Security-deposit tables beyond `rental_deposit_releases` | **Yes** if org-scoped | Likely purge, alongside `payments` / `rental_deposit_releases`. |

A migration that adds an org-scoped table without registering it does not fail at review — it fails at the next **purge claim**, which is the worst possible moment to discover it. The self-check is good; the discipline it demands should be written into the migration checklist.

### 8.4 Integration proposal

1. Merge `integration/master-roadmap` into the **invoice candidate's** lineage (not into `6f9299d`).
2. Hand-resolve the single conflicted file, `scripts/test-baseline.json`, to **304 files / 6,230 tests**, with a `_recordedFor` entry that shows the full accounting — 276 base, +27 security files / +543 cases, +1 closure file / +11 cases — so the next reader can check it without re-deriving it.
3. Re-certify the merged head: all eleven gates, `require_staging_build=true`. The Canonical inventory reconciliation gate will reject any other pair of numbers, which is the point.
4. Only then may `account-closure` and `account-closure-notice` be deployed, **with the environment isolation intact**.
5. The merge carries **no migration**, so there is no database step in it at all.

**No merge, no deployment, no re-certification and no schedule activation is authorized by this document.**

---

## 9. Security findings register

Ranked by consequence. "Verified" means I read the evidence named in the row.

| ID | Severity | Finding | Verified | Location | Status |
| --- | --- | --- | --- | --- | --- |
| **S-1** | **CRITICAL** | `app.assign_invoice_number` is SECURITY DEFINER, granted to `authenticated`, and carries no authorization. A cross-tenant statutory-counter write primitive whenever `app` is exposed. | **YES** | `post-20261230-schema.sql:1369-1412`, `:33190-33191` | **Fix certified at `2c4def5`, NOT DEPLOYED.** Highest-value pending change. |
| **S-2** | **HIGH** | The `app` schema's privacy rests on a **configuration setting**, not a privilege. `authenticated` retains `USAGE ON SCHEMA app` (and must). `"app"` has never been in `supabase/config.toml` on any branch, so the exposure was applied out of band and can be re-applied the same way. | **YES** | `supabase/config.toml:13`; `git log --all -S'"app"'` empty; `post-20261230-schema.sql:33138-33139` | Mitigated for one function by S-1's fix. **Structurally open for the other ten.** |
| **S-3** | **HIGH** | Forensic window closing. API-gateway, Stripe and Supabase audit logs are the only sources that can answer whether the ten read oracles were called. Retention is days. | **YES** (the gap; the logs themselves are the owner's) | §4.3 A1–A3, A5 | **Owner action, urgent.** |
| **S-4** | **HIGH** | MFA ordering defect persists: factors are deleted before the audit is written, and a recording failure after deletion leaves the trail permanently missing. Staging holds **zero** `factor_removed` rows. | **YES** | `_shared/mfa-reset.ts:143-179`; `staging-data.sql` `security_events` (3 rows, all `factor_enrolled`) | Misreporting fixed and deployed. **Ordering open.** Two-phase proposal not authorized. |
| **S-5** | **MEDIUM** | `app.validate_rental_driver_commitments` discloses another tenant's driver name, rental reference, dates, plate, make and model through `RAISE` text, which no RLS policy can filter. SECURITY DEFINER, granted `authenticated`, unguarded. | **YES** | `post-20261230-schema.sql:12493`, `:12558-12580` | **No fix proposed.** Needs the same in-function boundary treatment as S-1. |
| **S-6** | **MEDIUM** | `app.rental_deposit_position` returns nine financial columns for any rental UUID. SECURITY DEFINER, granted `authenticated`, unguarded. | **YES** | `post-20261230-schema.sql:10639` | **No fix proposed.** |
| **S-7** | **MEDIUM** | **F-2.** `team-invitations` returns `error.message` verbatim for any unmapped Postgres code — raw constraint names and hints reach an authenticated tenant member. | **YES** | `supabase/functions/team-invitations/index.ts:417-426`, called at `:232`, `:250` | Open. Needs a mapped-error policy; a gate will not catch it. |
| **S-8** | **MEDIUM** | **F-5.** `billing-webhook`'s `resolveOrganization` discards its `error`; a failed lookup silently leaves the ledger's tenant column null — the very defect the change set out to fix. | **YES** | `supabase/functions/billing-webhook/index.ts:177-183` | Open. Fixed by the `must<T>` lift. |
| **S-9** | **MEDIUM** | **F-3.** `public-booking` constructs its service client with `?? ''` before any guard and outside any try/catch; a missing env var becomes an unhandled rejection rather than a clean 503. `billing-webhook` does it correctly. | **YES** | `public-booking/index.ts:283-287` vs `billing-webhook/index.ts:320-324` | Open. |
| **S-10** | **MEDIUM** | The invoice migration's own comment asserts the `current_setting('role')` guard leaves definer and trigger contexts unchanged. It does not: `SECURITY DEFINER` does not clear the `role` GUC. Benign today; licenses a wrong assumption tomorrow. | **YES** | `20261231100000_invoice_number_authorization.sql:62-67` | **New finding.** Comment correction. |
| **S-11** | **MEDIUM** | Nine-to-ten `{ data }` destructurings across entrypoints discard a `{ data, error }`. No test can reach them (module-scope `Deno.serve`, no export) and no lint rule fires (`error` was never destructured). | **YES** (count approximate) | `gps-provider` ×5, `billing` ×2, `account-closure-notice` ×1, `billing-webhook` ×1, `customer-messages` ×1 | Open. **Fix: lift `must<T>` from `account-closure/index.ts:54` into `_shared`.** |
| **S-12** | **MEDIUM** | Ten Edge Function entrypoints are outside every tsconfig and explicitly ESLint-ignored. Eleven green gates do not cover them. | **YES** | `tsconfig.test.json:39-45`; `eslint.config.js:26-35` | Open. §7.3 plan. |
| **S-13** | **LOW** | `billing` has a `verify_jwt` rationale comment but no `[functions.billing]` block; `gps-provider` has neither. Eight blocks for ten functions. A TOML setting no typechecker can see. | **YES** | `supabase/config.toml:515-605`, comment at `:549-551` | Open. §7.4 test. |
| **S-14** | **LOW** | Every invoice issue now implicitly requires aal2, because `app.has_min_role` begins `app.has_second_factor() and …`. Correct today; undocumented coupling. | **YES** | `post-20261230-schema.sql:6015` | Record it. |
| **S-15** | **LOW** | `public.rental_credit_allocate` is granted to `authenticated, service_role` while `app.assign_invoice_number` is granted to `authenticated` only, so a `service_role` call already fails at the nested EXECUTE. Pre-existing. | **YES** | migration `:134-137`; dump `:33190-33191` | **Correctly left alone.** Decision item, not a release blocker. |

---

## 10. Proposed integration and release sequence

Four releases, each independently certifiable and independently reversible. The ordering is driven by one rule: **nothing that depends on an undeployed migration is deployed, and nothing that depends on an unmerged safeguard is deployed.**

| # | Release | Contents | Migration | Functions | Depends on | Reversal |
| --- | --- | --- | --- | --- | --- | --- |
| **R0** | *(done)* | `c64f674 → 6f9299d` fast-forward | `20261230100000` (27 wrappers) | `billing` v7, `billing-webhook` v4, `mfa-reset` v3 | — | 27-statement drop, written before the migration ran |
| **R1** | **Invoice boundary** | `2c4def5` | `20261231100000` — **the only pending migration** | **none** | R0 | `create or replace` back to the `…:1369` body. Purely additive to the function body; grants unchanged. |
| **R2** | **Closure lineage merge** | merge `master-roadmap` into the R1 head; resolve `scripts/test-baseline.json` to **304 / 6,230**; re-certify | **none** | **none yet** | R1 | Revert the merge commit. Nothing deployed. |
| **R3** | **Closure functions** | deploy `account-closure` and `account-closure-notice` from the R2 head | none | `account-closure`, `account-closure-notice` | R2 **and** `CLOSURE_NOTICE_ENVIRONMENT` configured in staging | Functions are new deployments; the staging workflow has no schedule and its purge input defaults to false. |

**Why R1 before R2.** R1 is one migration and zero function deployments, carries a certified 11/11 run at the exact SHA, and closes the only CRITICAL finding. R2 is a hand-resolved merge requiring a fresh certification run. Serialising them means a failure in the merge cannot delay the security fix, and a problem after R1 is attributable to one migration.

**Why R3 is separate from R2.** Merging restores the environment isolation in **source**. Deploying the functions still requires `CLOSURE_NOTICE_ENVIRONMENT` to be **set in the staging Supabase project** — an owner action outside the repository. Deploying before that would ship functions whose notices are indistinguishable from production's, which is the exact failure the isolation exists to prevent. A function is not safe because its source is correct; it is safe when its environment is too.

**R1 preconditions, in order:**

1. Confirm `supabase/.temp/project-ref` equals `yeklucfthspvejlkffln` and the `.env.local` project, and that the owner has confirmed it. `npm run setup:check` fails when they differ — stop and ask.
2. `npx supabase db push --dry-run` showing **exactly one** pending migration, `20261231100000_invoice_number_authorization.sql`.
3. Owner approval naming the project, the migration and the operation.
4. Apply with `npx supabase db push`. **Never through the SQL editor or an MCP `apply_migration`** — that records a different history, and several migrations are not safe to run twice.
5. Post-apply verification, read-only: `prosecdef` still true; `prosrc` contains both predicates; `has_function_privilege('authenticated', …, 'EXECUTE')` true and `anon` false; all three callers still invoker. **The migration's own `do $verify$` block asserts all of this and refuses to apply otherwise — so a successful apply is itself the proof.**
6. **No Edge Function deployment is required by R1.** The change is entirely inside the database.

---

## 11. Migration and release dependency map

```
20261229100000_public_booking_public_wrappers        [DEPLOYED, R0-]
        │  established the wrapper pattern; fixed public-booking's 503s
        ▼
20261230100000_edge_function_public_wrappers         [DEPLOYED, R0]
        │  27 service_role-only invoker wrappers in public
        │  grant ledger 1276 → 1330, +54, −0, none to anon/authenticated   ✔ verified
        ├─────────────► billing          v7   ACTIVE   (claimed)
        ├─────────────► billing-webhook  v4   ACTIVE   (claimed)
        ├─────────────► mfa-reset        v3   ACTIVE   (claimed)
        ├ ─ ─ ─ ─ ─ ─ ► account-closure         HELD — needs 08d0adf merged (R2) + env var
        └ ─ ─ ─ ─ ─ ─ ► account-closure-notice  HELD — same
        ▼
20261231100000_invoice_number_authorization          [R1 — PENDING]
        │  requires: app.has_min_role, app.billing_may_write           ✔ both present
        │  requires: 3 callers present AND NOT SECURITY DEFINER        ✔ all three invoker
        │  requires: anon has no USAGE on app                          ✔ verified
        │  deploys:  NO Edge Function
        ▼
merge 08d0adf lineage                                 [R2 — PENDING]
        │  migrations added: 0
        │  conflicts: scripts/test-baseline.json ONLY → 304 / 6,230
        │  re-certify 11/11, require_staging_build=true
        ▼
deploy closure functions                              [R3 — PENDING]
           blocked additionally on CLOSURE_NOTICE_ENVIRONMENT in staging

FUTURE, NOT AUTHORIZED, each bound by app.organization_purge_lists_agree():
   two-phase MFA operations table   → purge-or-retain decision required first
   DR-A eligibility / identity      → purge-or-retain decision required first
   deposit tables beyond rental_deposit_releases → purge-or-retain decision required
```

---

## 12. Staging release readiness checklist

| # | Item | State |
| --- | --- | --- |
| 1 | `2c4def5` certified 11/11 at the exact SHA, `require_staging_build=true` | **✔ verified** (run 50575306232) |
| 2 | `2c4def5` contains exactly three changed files; no existing migration edited | **✔ verified** |
| 3 | The boundary predicate ties `p_organization_id` to the caller's membership | **✔ verified** |
| 4 | All three callers still SECURITY INVOKER in the deployed schema | **✔ verified** |
| 5 | Grants unchanged: `authenticated` keeps EXECUTE, `anon` and PUBLIC refused | **✔ verified** |
| 6 | Numbering, both counter branches, lock, P0002 and formatting byte-identical | **✔ verified** |
| 7 | 21 regression cases, incl. cross-tenant refusal with the counter asserted unmoved | **✔ verified** |
| 8 | 27 wrappers: invoker, `search_path ''`, `service_role` only, delegating correctly | **✔ verified (27/27)** |
| 9 | `anon` has no USAGE on `app`; `app` absent from `config.toml` on every branch | **✔ verified** |
| 10 | Grant ledger delta +54 / −0, none to `anon` or `authenticated` | **✔ verified** |
| 11 | Purge-list agreement holds (63 org-scoped = 56 purge + 7 retained) | **✔ verified** |
| 12 | Closure functions NOT deployed; isolation NOT in the candidate | **✔ verified** |
| 13 | Project ref confirmed equal across `.env.local`, `supabase/.temp/project-ref` and the owner's statement | **☐ OWNER — do immediately before R1** |
| 14 | `npx supabase db push --dry-run` shows exactly one pending migration | **☐ PENDING** |
| 15 | Owner approval naming project, migration and operation | **☐ PENDING** |
| 16 | `2c4def5` confirmed not already applied (live migration list) | **☐ NOT VERIFIABLE BY ME** — see §13 |
| 17 | Deployed function versions `billing` 7 / `billing-webhook` 4 / `mfa-reset` 3 | **☐ INHERITED, not re-verified** — my latest inventory snapshot is 2026-12-18 |
| 18 | Authenticated billing UAT U1–U6 | **☐ OUTSTANDING** (§5.7) |
| 19 | An authenticated invoice-issue UAT after R1: a staff user issues an invoice and a credit note for their own agency and is refused for another | **☐ OUTSTANDING — this is the one that proves R1 did not break issuance** |
| 20 | An authenticated MFA reset producing a visible `factor_removed` row | **☐ OUTSTANDING** — staging has never produced one |
| 21 | Stripe webhook delivery log retrieved (A3) | **☐ OWNER, urgent** |
| 22 | API-gateway `Content-Profile: app` log retrieved (A1/A2) | **☐ OWNER, urgent — evidence is expiring** |
| 23 | `CLOSURE_NOTICE_ENVIRONMENT` set in staging | **☐ OWNER — blocks R3** |
| 24 | Merged head re-certified at 304 / 6,230 | **☐ blocks R3** |

---

## 13. Assumptions, dependencies, blockers, limitations

### Assumptions (each is falsifiable; none is load-bearing for a CRITICAL finding)

- **A-1.** `post-20261230-schema.sql` and `staging-data.sql` faithfully represent staging as of 2026-12-19. Their internal consistency — 259 `app` functions matching 259 owner statements, 27 wrappers matching the migration's 27 names, counters matching documents — supports this.
- **A-2.** `2c4def5` has not been applied to staging. Everything I can see is consistent with it; see §9 limitation L-1.
- **A-3.** No branch other than those enumerated carries security-relevant work. Based on the worktree and branch listing, not exhaustive.
- **A-4.** PostgREST sets `role` via `SET LOCAL ROLE`, so `current_setting('role', true)` returns `authenticated` for a browser request and something else for `service_role`. This is standard Supabase behaviour and is the premise the shipped guard rests on. **Inference**, stated as such.
- **A-5.** My reading that `SECURITY DEFINER` does not clear the `role` GUC (S-10) follows from PostgreSQL's distinction between `SetUserIdAndSecContext` and `SET ROLE`. **Inference from documented behaviour**, not measured against a live server.

### Dependencies

- R1 → R0 (deployed). R2 → R1. R3 → R2 **and** an owner-set staging environment variable.
- The two-phase MFA table, DR-A tables and any new deposit table → a purge-or-retain decision **before** the migration is written.
- Every forensic conclusion about the ten read oracles → owner log retrieval (A1, A2, A5), which is expiring.

### Blockers

| ID | Blocker | Blocks | Owner |
| --- | --- | --- | --- |
| **B-1** | Owner approval for applying `20261231100000` to staging, with the project ref reconfirmed | R1 | Owner |
| **B-2** | Merge, baseline resolution to 304/6,230, re-certification | R3 | Engineering, on authorization |
| **B-3** | `CLOSURE_NOTICE_ENVIRONMENT` set in the staging Supabase project | R3 | Owner |
| **B-4** | Log retrieval A1/A2/A3/A5 — **time-limited** | Closing §4.2 | Owner |
| **B-5** | Purge-or-retain decision for MFA operation records | Any two-phase MFA migration | Owner |
| **B-6** | Authenticated UAT for billing, invoicing and MFA | Any production conversation | Owner |

### Verification limitations — what I could not establish

- **L-1.** **I could not confirm the live state of staging.** No `supabase` command was run. Deployed function versions, the applied-migration list and the current exposed-schemas setting are taken from dumps dated 2026-12-19 and a function inventory dated 2026-12-18.
- **L-2.** **`deno` is not on this machine's PATH**, so the "10 errors in 3 files / 3 real, 7 friction" day-one count in the Edge Function proposal is **inherited and unverified**. I verified three of the named defects by reading (F-1, F-2, F-3) and a fourth (F-5) that the gate would *not* catch.
- **L-3.** **No test suite was executed.** Test-case counts are static counts of `it(…)` / `test(…)` at statement position. They agree with every recorded baseline, but a `.each` or a dynamically generated case could in principle make a static count differ from a runtime one. I confirmed the one file that drives the closure arithmetic contains no `.each`.
- **L-4.** **Exploitation cannot be proved or disproved from the database for ten of the eleven risk-class functions**, because reads leave no trace. Only the API gateway log can answer, and it is the owner's and expiring. **Do not read §4.1(b) as an all-clear: it speaks to `assign_invoice_number` alone.**
- **L-5.** **No live exploit was attempted**, as instructed. Every conclusion about reachability is derived from the schema's grants and security modes.
- **L-6.** **Production was not accessed.** Nothing here should be read as a statement about `ysnumxtzcgzyabrghxwq`.
- **L-7.** **No authenticated session exists for staging**, so no end-to-end authenticated behaviour — billing, invoicing, MFA, closure — was observed. Every such item is listed as outstanding UAT rather than asserted.
- **L-8.** The claim that `account-closure` and `account-closure-notice` remain undeployed rests on the 2026-12-18 inventory plus the prior report. **Consistent, not independently re-verified today.**
- **L-9.** My `app`-function classifier parsed 249 of 259 function bodies cleanly; the remaining ten were resolved by hand for the four that are granted to `authenticated`. The totals (259 functions, 68 granted to `authenticated`, 0 to `anon`) are from direct `grep` counts and are exact.

---

## 14. Recommendations

1. **Deploy R1 first.** It closes the only CRITICAL finding, is one migration, deploys no function, is certified 11/11 at the exact SHA, and carries its own refusal-to-apply assertions. **Then run UAT item 19** — a staff user issuing an invoice and a credit note for their own agency — because that is the single test that proves the boundary did not break issuance.
2. **Start the log retrieval today (A1, A2, A3, A5).** It is the only item in this report that gets *worse* while nothing happens. Everything else can wait a week; this cannot.
3. **Treat S-5 and S-6 as the unfinished half of S-1.** `validate_rental_driver_commitments` and `rental_deposit_position` are the same defect shape — SECURITY DEFINER, granted `authenticated`, no authorization — and no fix is proposed for either. The in-function boundary pattern from `20261231100000` applies directly. A follow-on migration covering both, with the same `do $verify$` discipline, is the obvious next security work.
4. **Correct the invoice migration's definer-frame comment (S-10)** in that follow-on migration rather than by editing a migration that has been applied. Record the aal2 coupling (S-14) at the same time.
5. **Lift `must<T>` into `_shared` before building the Edge Function gate.** It closes nine-to-ten discarded-error sites at their source, in code that is typechecked and testable. A lint gate is the wrong tool for a problem a shared helper solves outright — and S-11's sites are precisely the ones `deno check` will *not* flag.
6. **Run the Edge Function gate advisory for at least one full cycle (S1) before making it blocking.** Seven of ten day-one failures being typing friction is the whole argument.
7. **Add the `verify_jwt` block test (§7.4) independently of the gate.** It is nearly free, it guards a setting no typechecker can see, and it flags `billing` and `gps-provider` today.
8. **Resolve the merged baseline to 304 / 6,230, not 303 / 6,209.** The earlier figure was right for a candidate that has been superseded. The Canonical inventory reconciliation gate will reject anything else.
9. **Make the purge-or-retain decision before writing the two-phase MFA migration.** `security_events` is purged on closure; whether a factor-removal record should share that fate is a privacy and evidentiary decision, not an implementation detail.
10. **Do not let the webhook fix reach production unexercised.** No Stripe event is due on staging until 2027-01-08, so ordinary traffic will not test it for three weeks. Send a deliberate signed test event (U3) and confirm the ledger's `organization_id` column is populated — it never has been.

---

## 15. Outstanding decisions for the owner

| # | Decision | Why it cannot be made by an agent |
| --- | --- | --- |
| **D-1** | Apply `20261231100000` to staging? | A remote schema change. Requires the project ref reconfirmed and explicit approval. |
| **D-2** | Authorize the closure lineage merge and re-certification? | Changes the canonical baseline and a security-relevant Edge Function. |
| **D-3** | Set `CLOSURE_NOTICE_ENVIRONMENT` in staging and authorize R3? | An owner-held project setting; without it the isolation is inert. |
| **D-4** | Retrieve and preserve the four log exports (A1, A2, A3, A5)? | Owner-only dashboards, and the evidence is expiring. |
| **D-5** | Was production ever exposed? | Requires production access, which needs explicit authorization. |
| **D-6** | Authorize remediation of S-5 and S-6? | New security work, not covered by any existing authorization. |
| **D-7** | Purge or retain MFA operation records on agency closure? | Commercial, privacy and evidentiary. |
| **D-8** | Recovery-code disposition when a reset fails with nothing deleted? | Product behaviour: does the user get the code back? |
| **D-9** | Who may run MFA reconciliation, and how does it authenticate? | Authorization model for a privileged background process. |
| **D-10** | Widen `app.assign_invoice_number` to `service_role` (S-15), or leave it? | Pre-existing asymmetry; widening a grant is a deliberate act, never a side effect. |
| **D-11** | Adopt the four-stage Edge Function gate and take certification from 11 gates to 12? | Changes the definition of certified. |

---

## 16. Exact next action

> **Retrieve the staging API-gateway log filtered on the request header `Content-Profile: app`, for 2026-11-24 onward, and export it out of the Supabase platform before it ages out.**

It is first because it is the only item that degrades with delay. The confirmed exposure window — **2026-11-24 15:48 UTC to at least 2026-12-08 16:49 UTC**, established here from the webhook ledger — is already outside the retention period of most Supabase log plans, so part of this evidence is probably gone and the rest is going. Every other action in this report will be exactly as available next week.

The second action, once that export is in hand or confirmed unavailable, is **D-1**: confirm the staging project reference, run `npx supabase db push --dry-run` to show exactly one pending migration, obtain the owner's approval naming the project and the operation, apply `20261231100000`, and then run UAT item 19.

---

*Prepared under ASSESSMENT-ONLY authority. No application source, migration, test, configuration or CI file was modified. No migration was created or applied. Nothing was deployed. No webhook was replayed, no Stripe setting changed, no account closure executed and no scheduler altered. Production was not accessed. Staging was read only through pre-existing dumps; no `supabase` command was run. No state-changing git command was run and nothing was committed. This document is the only file created.*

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

## 2026-12-21 — supplementary event-level investigation

The owner supplied one sandbox subscription-update event for targeted read-only correlation. Full identifiers and the supplied payload facts are preserved outside Git at `E:\\pevvy-evidence\\20261220_CORE_SECURITY_STABILIZATION\\stripe-event-owner-supplemental-20261221.txt`, SHA-256 `1b96a8c14330df62b5243199d5f1ecf1e4676a67f423e9ddb86edf031edef707`. General reports omit the full IDs.

### Correlation and mapping

- **Confirmed by read-only staging query:** no staging webhook-ledger row matches the exact event ID; its supplied organization metadata ID is absent from staging; its subscription ID has no staging subscription row or organization mapping; and its legacy price lookup key is absent from the staging catalogue. An event from another sandbox environment is plausible, but its source environment is not proved.
- **Not verified:** the Stripe customer ID was not supplied, so customer-to-organization mapping could not be checked directly. The empty ledger result does not prove successful acknowledgement or identify why the delivery returned HTTP 500.
- Deployed v4 resolves tenant from the canonical Stripe customer ID mapped in `billing_customers`; it does not select a tenant from event organization metadata. An unmapped customer reaches the existing unknown-customer ignore path only after claim and processing reach that point. If the customer maps to another staging organization, the customer mapping drives attribution. Safe ignoring of this exact event is therefore **not established**.
- Subscription projection uses the first subscription item's canonical price ID, currency, amount, recurring interval and item quantity. It does not use metadata `plan_key`, price nickname or `lookup_key` as mapping precedence; the database maps by exact configured Stripe price ID. If an unknown price occurs on insert, the plan mapping can be null; on update, existing plan key can be retained. This is a possible issue only if the event maps to an existing staging subscription, which is not established.
- The event API version describes the event snapshot. This handler uses the subscription ID to fetch current subscription state with its separately configured Stripe request API version; snapshot price fields are not its projection source. The parser reads current-period timestamps from subscription items, consistent with Stripe's item-level period fields ([Stripe changelog](https://docs.stripe.com/changelog/basil/2025-03-31/deprecate-subscription-current-period-start-and-end)). This source review is not live replay or comprehensive compatibility certification for the supplied version.
- No explicit flexible-billing-mode branch was found in the normalized subscription path. The code consumes status and item price/period facts. Whether flexible-mode semantics create an unsupported downstream state is **not established**.
- Claim RPC failure before the event-specific processing try block can return the observed generic 500 before event persistence. Later exceptions, including failed failure-ledger recording, can also yield the same body. The exact exception for this event is unknown.

### Projection and release impact

The previous aggregate showed one active test-mode subscription projection with a paid latest invoice and no payment-failure marker. It cannot be reconciled to this supplied event because its organization/subscription are absent from staging and its Stripe customer ID is unavailable. Projection staleness relative to the source environment is **not verified**; do not call this event a staging billing mismatch.

The owner now confirms test keys and no active payment processing or payment testing. This supersedes uncertainty about active testing, but does not establish current automatic retry state. `pending_webhooks = 1` is not proof that a retry is scheduled. No historical screenshots or payloads are requested again.

The high-severity webhook-delivery finding remains separate from C1. C1 is held before isolation while retry state and competing writers remain unresolved. Proportionate staging-only control proposal: if the owner confirms this is the sole staging webhook endpoint and accepts a temporary event reconciliation gap, the owner may explicitly authorize disabling only `PevvyStaging` for the brief migration window, verify it is disabled before Data API isolation, keep it disabled through migration/promotion, then re-enable after Data API restoration and perform read-only billing projection reconciliation before any replay decision. Endpoint disablement is a Stripe configuration change and is **not authorized or performed**; it must not be treated as proof that attempts are cleared. Without explicit authorization or adequate endpoint/retry verification, C1 remains held. Stripe documents automatic retry behavior and an endpoint disable control ([Stripe support](https://support.stripe.com/questions/why-is-stripe-trying-to-reach-my-webhook-endpoints), [Stripe API](https://docs.stripe.com/api/webhook_endpoints/update)). No replay is proposed.

### Current release checks and limits

- Owner-attested: sandbox/test keys and no active payment processing or payment test.
- Read-only GitHub run-list check: no active staging workflow was returned; this does not cover Hostinger automation or external schedulers.
- Read-only public site check: staging HTML and `robots.txt` returned HTTP 200; HTML contains `noindex`, `nofollow`, and `noarchive`; robots.txt disallows Googlebot. This does not verify Hostinger branch, build, automatic-deployment or recovery controls.
- Still required before isolation: current Stripe delivery/retry disposition; current confirmation of no competing staging scheduler, direct PostgreSQL writer or service-role Storage writer; and Hostinger staging branch/auto-deploy/recovery controls. Edge Function invocation logs remain unavailable. No Data API isolation, migration, push, deployment, Stripe setting change or billing mutation occurred.

### Scheduler check refinement

The GitHub repository has a daily scheduled account-closure workflow on `main`; a recent scheduled run completed, and the repository secret name is configured. The read-only `SUPABASE_FUNCTIONS_URL` value was compared without recording or exposing it and does **not** match the approved staging project URL. No endpoint was called and no secret value was read. This does not identify the workflow's configured target in this report, prove runtime effects, or rule out other staging schedulers/writers. The earlier “no active staging workflow” observation means no in-progress staging-branch workflow run; it does not mean no scheduled workflow exists.


## 22 December 2026 EST | Controlled staging decision and pre-isolation checkpoint

The owner explicitly authorized Wave 1 only, codex/undici-wave1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, project yeklucfthspvejlkffln. Authority covers the certified pair from 216 to 218, temporary staging Data API and if needed PevvyStaging sandbox isolation, non-force promotion and restoration. Supersedes earlier requests for fresh Wave 1 approval. **Authorized, held before isolation on current operational checks. Neither wave has been deployed or accepted.**

Temporary owner risk acceptance applies only to this staging programme. Hostinger Node and embedded Undici version and backport verification, provider rescan, scanner revision, paths, workload and residual infrastructure uncertainty remain OPEN and deferred. Do not wait for support or reintroduce this gate solely for Wave 2. No exception for new material application vulnerabilities or production. All recovery and operational controls remain mandatory. No Payments, C2, purge, billing deployment, replay, Marketing or Broker activity.
