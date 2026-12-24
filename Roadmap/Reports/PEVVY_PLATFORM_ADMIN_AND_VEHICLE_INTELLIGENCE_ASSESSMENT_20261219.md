# PEVVY Platform Administration and Vehicle Intelligence Assessment

| Field | Value |
| --- | --- |
| **Report title** | PEVVY Platform Administration and Vehicle Intelligence Assessment |
| **Execution date** | 2026-12-19 |
| **Workstream** | Platform Administration, Internal Global Vehicle Catalogue, Dynamic Vehicle Onboarding and Duplication |
| **Assigned agent** | Agent 6 (Wave 2) |
| **Execution authority** | **ASSESSMENT ONLY. Implementation authority NOT granted.** No application source, migration, test, config or CI file was modified. No migration was created. Nothing was deployed. No `supabase` command of any kind was run. No database was accessed; production (`ysnumxtzcgzyabrghxwq`) and staging (`yeklucfthspvejlkffln`) were both untouched. No DNS, external infrastructure or paid subscription was created or configured. No state-changing git command was run; nothing was committed, staged, stashed or checked out. `E:\pevvy-car-rental-saas-main` and the Marketing worktrees were not touched. No secret is printed in this document. **This document is the only file created.** |
| **Repository** | `E:\pevvy-master-integration` |
| **Worktree** | `E:\pevvy-master-integration` — working tree identical at start and at end (one pre-existing modification and eight pre-existing untracked files, none of them mine, plus this report) |
| **Branch** | `integration/master-roadmap` |
| **Full commit SHA** | `213008b88c8447845655f89550d2a56c3f2c7d5f` |
| **Application source verified against** | `E:\pevvy-followon` @ `2c4def5666582f2edd61794f0aa58e9091ddb796` |

---

## Sources inspected

| Source | What it supplied |
| --- | --- |
| `E:\pevvy-followon` @ `2c4def5…` | **Every application-source claim in this report.** 216 migrations, `src/`, `supabase/functions/`, `supabase/tests/`, `supabase/config.toml`, `scripts/`, `docs/security/`, `.github/workflows/`, `vite.config.ts`, `package.json`, `index.html`, `DESIGN.md`, `AGENTS.md`, `INFRASTRUCTURE.md` |
| `E:\pevvy-master-integration` @ `213008b8…` | `CLAUDE.md` (the `app`-schema privacy invariant), `DESIGN.md`, `Roadmap/RoadMapFiles/MASTER_ROADMAP.md`, `Roadmap/Prompts/PEVVY_AGENT_03_FLEET_PROMPT_20261219.md`, sibling Wave-2 reports for house style |
| Public web (delegated research) | Licence and terms pages for candidate vehicle datasets — §B.4 |

### A correction applied mid-task

My brief originally named `E:\pevvy-master-integration` as the reading position for application source. The coordinator corrected this: `integration/master-roadmap` is the **documentation** lineage, diverged at `5e4d1d3`, and does not carry the Fleet and CSV work. **Every application-source claim below was already gathered from `E:\pevvy-followon` @ `2c4def5`**, and both delegated repository investigations were pointed at that tree from the outset, so no citation required re-basing. The two governing documents were compared directly:

- `DESIGN.md` — **byte-identical** across both trees. Citations to it are valid against either.
- `CLAUDE.md` — **differs.** See the finding at §A.1.6, which is material.

---

## Evidence conventions

Every claim about the existing repository carries a `file:line` reference and was read at source. Three classes of statement are distinguished throughout and are never blended:

| Marker | Meaning |
| --- | --- |
| **FINDING** | Verified by reading the cited file at the cited lines in `E:\pevvy-followon` @ `2c4def5`. |
| **INFERENCE** | My reasoning from findings. Labelled wherever it appears. Not verified. |
| **PROPOSAL** | Design I am recommending. **Not a finding.** Nothing in §A.3–§A.5, §B.1–§B.3, §B.5 or §C exists in the product. |

**Sections A.3 onward, all of §B except §B.4's licence findings, and all of §C are PROPOSALS.** They describe a product that has not been built, authorized or started. Where this document describes a screen, it describes an *illustrative layout in words*. **This document contains no mockup images and no screenshots. Nothing in it is a picture of a running application, and no layout described here has been visually certified** — `DESIGN.md:57` is explicit that source inspection alone is not visual certification.

---

## Confirmed findings (summary)

1. **No platform administration surface exists in the application.** Verified by five independent searches — routes, role vocabulary, cross-tenant policy, frontend service-role usage, and a whole-tree identifier sweep. §A.1.
2. **Platform administration exists today as four human runbooks** in `docs/security/` (635 lines), executed by hand against the Supabase SQL editor. §A.1.5.
3. **Three vestigial operator touchpoints exist in the database and server, none reachable from any browser**, and one of them is not reachable from an Edge Function either. §A.1.4.
4. **The two governance documents contradict each other on service-key custody.** `access-review.md` requires that no human hold the service-role key; `second-factor-recovery.md` requires a human to use it in the SQL editor. §A.1.6.
5. **No browser-side service-role credential exists, and the application actively refuses to start if one is configured.** §A.2.1.
6. **Cross-tenant read is structurally unavailable to every browser role.** `organizations_select` is `app.is_org_member(id)`; there is no operator exception anywhere. §A.2.2.
7. **The private-to-public wrapper pattern is established, machine-verified and directly reusable** for platform operations. §A.2.3.
8. **No global vehicle reference data of any kind exists** — no makes table, no models table, no seed file. §B.1.
9. **Trim-level and specification data is not available under any open licence**, in any jurisdiction checked. Make→model→year is. §B.4.
10. **The codebase already encodes the two catalogue invariants as existing practice** — copy-at-write-time, and frozen document snapshots. §C.2.
11. **Duplication's exclusion list is partly enforced by the database already**, not merely by policy. §C.3.

---

# A. Platform Administration

## A.1 Verification — does a platform administration surface already exist?

The owner's position is that none exists. I did not assume it. **FINDING: the owner's position is correct for the application, and incomplete for the system.** A surface does exist; it is made of documents and direct database access rather than code.

### A.1.1 Routes — none

**FINDING.** `src/app/routes/paths.ts` is 139 lines and contains **zero** matches for `admin`, `platform`, `operator`, `internal`, `console` or `staff`.

**FINDING.** `src/app/routes/AppRouter.tsx:365-378` defines one authenticated route tree and no sibling:

```
RequireAuth → RequireSecondFactor → WithWorkspace → RequireOrganization → AppShell
```

`AppShell` is the single authenticated frame. `src/components/layout/AppShell.tsx:34` begins `const { organization } = useWorkspace()` — unconditionally, as its first statement. `src/features/workspace/workspace-context.ts:41-47` makes `useWorkspace()` throw outside the provider. **INFERENCE: there is no frame in this application that can render without an agency, and no route group that could host one without new code.**

### A.1.2 Roles — four, tenant-scoped, and a fifth explicitly declined

**FINDING.** `src/lib/authz/permissions.ts:14` — `export const ORG_ROLES = ['owner', 'admin', 'manager', 'staff'] as const`. There is no fifth role.

**FINDING.** `src/lib/authz/permissions.test.ts:48` asserts `expect(isOrgRole('superadmin')).toBe(false)` — the absence is tested, not merely true.

**FINDING.** `supabase/migrations/20260821100000_team_membership.sql:56` lists, among things deliberately out of scope: *"custom roles, SSO/SCIM, domain auto-join, **a global superadmin**, and any…"*.

**FINDING.** `src/lib/authz/permissions.ts:1-12` states the authorization model plainly: *"nothing here grants anything. Authorization is enforced by Row Level Security in `supabase/migrations/20260813090600_rls.sql`… Hiding a button is a courtesy, not a control."*

### A.1.3 Whole-tree identifier sweep — three hits, none of them a product surface

**FINDING.** A sweep of `src`, `supabase`, `e2e`, `scripts` and `docs` for `platform_admin`, `platformAdmin`, `super_?admin`, `pevvy_admin`, `back_?office`, `/admin`, `adminRoute`, `operator_role`, `platform_role`, `is_operator`, `isOperator` returned exactly three classes of hit, all benign:

| Hit | What it is |
| --- | --- |
| `supabase/.temp/pgdelta/catalog-…json:81201` — `"is_super_admin"` | GoTrue's own `auth.users` column in a cached catalogue dump. **FINDING: `is_super_admin` appears nowhere in `supabase/migrations/` or `src/`** — Pevvy never references it. |
| `supabase/migrations/20260821100000_team_membership.sql:56` | The out-of-scope list quoted above. |
| `scripts/qa/auth-admin.mjs` (+ `supabase/tests/qa-auth-admin.test.ts:88`) | A staging QA identity-provisioning tool hitting GoTrue's `/auth/v1/admin/users`. Its own header, `scripts/qa/auth-admin.mjs:11-12`: *"The privileged key creates users and nothing else."* `scripts/` is eslint-ignored (`eslint.config.js:15`) and is not in the browser bundle. |

### A.1.4 What *does* exist — three vestigial operator touchpoints

These are real and they matter, because they establish both the precedent and the gap.

**(i) One operator operation, with actor provenance, unreachable from anywhere.**

**FINDING.** `supabase/migrations/20261109100410_vehicle_limit_override_provenance.sql:56-95` defines `app.set_vehicle_limit_override(p_organization_id uuid, p_limit integer, p_actor uuid)` — `security definer`, `set search_path = ''`, and at `:93-95` revoked from `public, anon, authenticated` and granted to `service_role` alone. Its comment at `:90-91`: *"Sets one agency's bespoke vehicle ceiling together with who set it and when… service_role only."*

**FINDING.** The column comment at `20261109100410:110` reads: *"An **operator**-set vehicle ceiling… Service role only: no screen, role or self-serve path may raise an agency's own ceiling."*

**FINDING.** Three mechanisms defend it jointly:
- `20261109100000_plan_vehicle_limits.sql:85-112` — trigger `organizations_guard_vehicle_limit_columns`, deliberately *not* `security definer* so `current_user` is the caller, refusing any change to the three override columns made as `authenticated` or `anon` with errcode `42501`.
- `20261109100410:101-108` — check constraint `organizations_vehicle_limit_override_provenance`, so an override without a timestamp cannot be stored at all.
- `20261109100410:93-95` — the grant.

**FINDING — and this is the gap.** `app.set_vehicle_limit_override` **has no `public` wrapper.** It is absent from the 27-wrapper list verified in `supabase/migrations/20261230100000_edge_function_public_wrappers.sql`, and no `public.set_vehicle_limit_override` is created in any of the 216 migrations. **INFERENCE: because PostgREST exposes only `public` (`supabase/config.toml:13`), the one platform-operator write operation that exists cannot be invoked by any Edge Function. It is reachable only from a direct database session — that is, from the SQL editor, by a human holding the service key.**

**(ii) One operator audit category that nothing writes.**

**FINDING.** `supabase/migrations/20261112100000_security_events.sql:23-32` defines `public.security_event_type` with five values, one of which is `factor_reset_by_operator` (`:28`).

**FINDING.** `supabase/migrations/20261112100500_security_events_reach_their_subject.sql:4-11` audits its own table and records:

```
--   factor_reset_by_operator nothing wrote it (it is a runbook, not a feature:
--                            docs/security/second-factor-recovery.md)
```

**That phrase — "a runbook, not a feature" — is the most accurate available description of Pevvy's entire platform-administration surface today.**

**(iii) One operator email address.**

**FINDING.** `supabase/functions/account-closure-notice/index.ts:166` — `operatorAddress: Deno.env.get('CLOSURE_OPERATOR_EMAIL')`. `supabase/functions/_shared/closure-notice.ts:82-83`: *"the operator is the only recipient, and its address is server configuration."* `:143`: *"the operator email is the only way the operator learns of a closure."*

### A.1.5 Platform administration today: four runbooks, 635 lines, executed by hand

**FINDING.** `E:\pevvy-followon\docs\security\` contains four governance documents:

| File | Lines | Owner | Nature |
| --- | --- | --- | --- |
| `access-review.md` | 122 | Adera Labs Inc | Quarterly credential and access review |
| `data-retention.md` | 164 | Adera Labs Inc | Retention and deletion policy |
| `incident-response.md` | 173 | Adera Labs Inc | Security incident response |
| `second-factor-recovery.md` | 176 | *"the operator of the Supabase project"* | Operator runbook; **"Needs: service-key access to the project's SQL editor"** (`:5`) |

**FINDING.** `docs/security/second-factor-recovery.md:16-17` states a design position that constrains this entire workstream:

> *"It is a runbook and not a feature on purpose. A button that removes a second factor on the strength of an email is a second factor that is worth nothing."*

**This is a correct position and the roadmap below respects it.** Not every operator capability should become a screen. §A.5 PA-09 is scoped accordingly.

### A.1.6 Two findings the owner should see

**(a) The governance documents contradict each other on service-key custody.**

**FINDING.** `docs/security/access-review.md:33` — the access table row for the Supabase service-role key reads, under *"Who should hold it"*: **"No human; held only as an Edge Function secret."** The review procedure at `:76-77` makes it a check: *"Confirm no human holds the service-role key, and that it appears only as an Edge Function secret."*

**FINDING.** `docs/security/second-factor-recovery.md:5` — **"Needs: service-key access to the project's SQL editor."**

**INFERENCE: these cannot both be satisfied. Performing the second-factor recovery runbook violates the access-review control; honouring the access-review control makes the runbook impossible.** The same contradiction applies to `app.set_vehicle_limit_override`, which per §A.1.4(i) is reachable *only* that way. This is the single strongest argument for a platform administration portal: **the portal's purpose is to replace human service-key use with named, authorized, audited operations, so that `access-review.md:33` becomes true.** I note that `access-review.md:32` separately grants Supabase *dashboard* access to "Named individuals only", and the dashboard exposes project secrets — so the "no human holds it" control is already aspirational in a second way. That is an owner decision to record, not mine to resolve.

**(b) The `app`-schema invariant is recorded only in the documentation lineage.**

**FINDING.** `CLAUDE.md` differs between the two trees. The invariant *"The `app` schema is private and must never be exposed through PostgREST"* — including the sentence *"This invariant also binds any future Platform Administration work: a platform portal gets its own authorization surface, not the private schema"* — is present at `E:\pevvy-master-integration\CLAUDE.md:69-83` and **absent from `E:\pevvy-followon\CLAUDE.md`** (zero matches).

**INFERENCE: an engineer working in the application checkout does not see the invariant that most directly governs this workstream.** Reconciling the two `CLAUDE.md` files is a prerequisite I have listed as a dependency in §Dependencies. I have not changed either file.

### A.1.7 Verification verdict

> **No platform administration surface exists in the Pevvy application** — no route, no role, no table, no screen, no permission, no Edge Function. Verified against `2c4def5` by route-path search, role-vocabulary search, RLS policy inspection, frontend service-role search and a whole-tree identifier sweep.
>
> **Platform administration does exist as a practice**: four written runbooks, one `service_role`-only RPC with actor provenance and no reachable caller, one audit enum value that nothing writes, and one operator email address. Every one of these is executed by a human with direct database access.

This matches, and independently corroborates, `Roadmap/RoadMapFiles/MASTER_ROADMAP.md:587-590` — *"PEVVY has no platform administration portal… The private-schema invariant binds it: a platform portal gets its own authorization surface, never the `app` schema."*

---

## A.2 The constraints any design must satisfy

### A.2.1 No service-role credential may reach a browser — already enforced

**FINDING.** `SUPABASE_SERVICE_ROLE_KEY` appears **zero** times in `src/`.

**FINDING.** `src/lib/supabase/client.ts:46-53` constructs the one and only browser client, using `result.env.supabasePublishableKey`.

**FINDING.** `src/lib/config/env.ts:84-89` defines `isPrivilegedKey()` — true for `sb_secret_` prefixes and for any JWT whose `role` claim is `service_role`. `src/lib/config/env.ts:160-172` runs it over both `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_ANON_KEY` and records a startup problem: *"This is a secret (service_role or sb_secret_) key. It bypasses Row Level Security and must never be exposed to a browser."* The rationale at `:80-82`: *"pasting the service key into a VITE_ variable is a plausible mistake with unlimited blast radius."*

**INFERENCE: the guard is generic. A second (operator) build inherits it automatically provided it reuses `src/lib/config/env.ts` and `src/lib/supabase/client.ts`. The design below requires that it does.**

### A.2.2 Cross-tenant read does not exist for any browser role

**FINDING.** `supabase/migrations/20260813090600_rls.sql:117-119`:

```sql
create policy organizations_select on public.organizations
  for select to authenticated
  using (app.is_org_member(id));
```

There is no operator exception, here or in any of the 216 migrations.

**FINDING.** `app.is_org_member` and `app.has_min_role` both require a verified second factor. `supabase/migrations/20261112100200_require_second_factor.sql:57-65` defines `app.has_second_factor()` as `(auth.jwt() ->> 'aal') = 'aal2'`, and `:84`, `:103` conjoin it into both helpers. `:204` grants it to `authenticated` and `service_role`.

**FINDING — schema-wide invariants that bind any new table.** `supabase/tests/permission-matrix.test.ts` asserts:

| Lines | Assertion |
| --- | --- |
| `:317-329` | **Every** table in `public` has RLS enabled **and** at least one policy |
| `:331-339` | `anon` holds no table grant anywhere in `public` |
| `:376-392` | `anon` holds no EXECUTE on any `public` or `app` function |
| `:440-453` | **No policy may target `PUBLIC` or `anon`** — every policy is `to authenticated` |
| `:282-292` | Every declared `Permission` maps to a real policy or is explicitly excused |

### A.2.3 The approved route from outside into the private schema

**FINDING.** `supabase/config.toml:13` — `schemas = ["public", "graphql_public"]`. `"app"` is absent.

**FINDING.** `supabase/migrations/20261230100000_edge_function_public_wrappers.sql` establishes the pattern at scale: 27 thin wrappers in `public`, each `language sql`, `set search_path = ''`, invoker rights, delegating to its `app` counterpart. Its header at `:48-52` is explicit about why invoker rights and not definer: *"The wrappers carry no privilege of their own… a wrapper cannot become a way around a boundary it does not hold."*

**FINDING.** The migration refuses to apply unless the boundary holds. `20261230100000` (tail, `do $verify$` block) loops all 27 wrappers and raises if `anon` or `authenticated` can execute any of them, if `service_role` cannot, if the count is not exactly 27, or if `anon` holds `USAGE` on the `app` schema.

**FINDING — the caller-authorization pattern.** `supabase/functions/billing/index.ts:336-369` is the reference implementation, and its own header at `:19-23` states the rule: *"Every action establishes the caller from their own JWT, then checks their role through a client carrying THEIR token, so row-level security applies exactly as it does to a browser. Only after that is a service-role client constructed, and it is never handed an identifier the caller supplied and this function has not already checked."*

The sequence, verified line by line:

| Line | Step |
| --- | --- |
| `:336-337` | Require an `Authorization` header; 401 otherwise |
| `:341` | Read `SUPABASE_SERVICE_ROLE_KEY` from `Deno.env` — server-side only |
| `:346-349` | Build `asUser` from the **anon** key plus the caller's own `Authorization` header |
| `:351-352` | `asUser.auth.getUser()` establishes identity |
| `:359` | `roleIn(asUser, …)` — the authorization check runs **through the caller's client, under RLS** (`:130-143`) |
| `:360-363` | A non-member gets the same 404 a nonexistent agency gets — *"Confirming that another tenant's agency exists is itself a leak"* |
| `:365-367` | Insufficient role → 403 |
| `:369` | **Only now** is the service-role client constructed |

---

## A.3 Architecture comparison and recommendation

**PROPOSAL. Nothing in this section exists.**

### A.3.1 The options, measured against this codebase

| Dimension | (1) Isolated route group in the existing SPA | (2) Separate build, shared repository | (3) Separate repository |
| --- | --- | --- | --- |
| Operator code in tenant browsers | **Yes** — one bundle, one origin | No | No |
| Browser origin / storage partition | Shared with tenants | **Separate** | Separate |
| Deploy coupling | **Total** — one `dist/`, one `origin/main` push (`INFRASTRUCTURE.md:21`) | Independent | Independent |
| Schema and generated types | Shared, no drift | **Shared, no drift** | **Drifts** — schema lives in `supabase/migrations/` here |
| Depot tokens and `src/components/ui` | Shared | **Shared** | Duplicated or vendored |
| CI gate reuse (`verify.yml`, 11 jobs) | Reused | **Reused** | Rebuilt |
| Incremental cost | Lowest | Moderate — a second Vite entry | Highest |
| Blast radius of an operator-side defect | **Every agency user** | Operators only | Operators only |

### A.3.2 Recommendation

> **Build the platform administration portal as a second Vite entry point inside this same repository, producing a separate bundle, deployed to a separate origin from the tenant application.**

Three reasons, each grounded in a finding rather than a preference.

**1. The repository must be shared, because the schema is here and types are generated from it.** The database schema *is* the migration history (`CLAUDE.md:38-39`), and `src/types/database.ts` is the shared contract every feature reads. A separate repository would mean either a duplicated migration lineage — which the project forbids outright — or a published type package, which is drift with extra steps. The design system is equally non-duplicable: `DESIGN.md:15` names `src/styles/index.css` as the single token source, and `DESIGN.md:25` requires reuse of `src/components/ui` before any new control. Option 3 is rejected.

**2. The build must be separate, because the current one is single-entry and an operator route group would ship operator code to every agency.** **FINDING:** `index.html:64-65` is the only HTML entry; `vite.config.ts:110-140` has no `rollupOptions.input` and no `build.lib`; the only output variation is `dist/` versus `dist-staging/` (`vite.config.ts:112`). A route group inside the existing SPA means every agency user downloads the operator module graph. That is not a credential leak — §A.2.1 guarantees no service role is present — but it publishes the shape of every platform operation to every tenant, and it makes an operator-side defect a tenant-side defect. Option 1 is rejected.

**3. The origin must be separate, because deployment is branch-watching and origins are the real isolation boundary.** **FINDING:** `INFRASTRUCTURE.md:21,61-63` — Hostinger serves `dist/` and *"A push to `origin/main` is the deploy. There is no CI config in the repo for it."* `.github/workflows/verify.yml:21-25` confirms *"Nothing here deploys, and nothing here can."* With one origin, an operator release and a tenant release are the same event. A separate origin additionally gives the operator app its own storage partition, its own session cookie scope, its own CSP, and the option of network restriction — none of which a route group can offer.

**INFERENCE on auth identity.** A Supabase project has one GoTrue instance, so operator accounts necessarily live in the same `auth.users` table. This is acceptable and in one respect advantageous: an operator holding **no agency membership** is returned nothing by every tenant policy in §A.2.2 automatically, with no new exclusion rule to maintain. I recommend making that structural — see PA-02.

### A.3.3 Hard constraints the design satisfies, stated explicitly

| Constraint | How it is met |
| --- | --- |
| **No service-role credential in a browser** | The operator bundle reuses `src/lib/config/env.ts` and `src/lib/supabase/client.ts` unchanged. The guard at `env.ts:160-172` refuses startup on a privileged key. The service role exists only in the Deno runtime (`Deno.env.get`), exactly as at `billing/index.ts:341`. |
| **No unrestricted agency impersonation** | No operator session ever acquires an agency JWT, and no "sign in as" exists in any phase. Support capability is a finite set of named, parameterised, audited operations. |
| **No cross-tenant data access** | Operators hold no agency membership, so every tenant RLS policy returns them nothing. Cross-tenant reach exists only through named server operations, each individually authorized and each writing an audit row. |
| **No billing overrides** | Stripe remains the source of truth. PA-06 is read-only. The one pre-existing exception, `vehicle_limit_override`, already records actor and time by constraint (`20261109100410:101-108`). |
| **No destructive operations** | Purge remains inside the account-closure lifecycle and its scheduler. No operator delete, no operator purge trigger, in any phase. |
| **The private schema stays private** | No new grant on `app`. Every operator call reaches `app` through a `public` wrapper: invoker rights, `set search_path = ''`, revoked from `public, anon, authenticated`, granted to `service_role` alone, with a `do $$` block refusing to apply otherwise — the `20261229100000` / `20261230100000` pattern. |
| **Platform authorization is enforced server-side** | The operator record is checked inside the Edge Function through the caller's own RLS-bound client before any privileged client exists — `billing/index.ts:355-367` applied to `platform_operators`. The browser's copy of the operator role is presentation only, exactly as `permissions.ts:1-12` says of tenant roles. |

### A.3.4 How platform operations reach the database without a browser-side service role

**PROPOSAL.** Seven steps, each mirroring a verified existing mechanism.

1. **The operator browser holds only the publishable key.** Same client, same guard as the tenant app (§A.2.1).
2. **It calls one Edge Function — `platform-admin` — carrying its own user JWT**, never a secret.
3. **The function builds `asUser`** from the anon key plus the caller's `Authorization` header and calls `auth.getUser()` (`billing/index.ts:346-352`).
4. **It reads the caller's operator record through `asUser`** — i.e. under RLS. A revoked operator reads nothing and is refused; a forged claim is impossible because the row, not the request, is the authority. This is `roleIn()` (`billing/index.ts:130-143`) applied to a new table.
5. **aal2 is enforced by the policy, not by hand.** The `platform_operators` select policy includes `app.has_second_factor()`, which is already granted to `authenticated` (`20261112100200:204`). A session without a verified second factor reads no operator row, so step 4 fails closed. This reuses the mechanism that already protects every tenant table rather than inventing a parallel check.
6. **Only then is the service-role client constructed** from `Deno.env` (`billing/index.ts:369`).
7. **It calls named `public` wrappers only** — service_role-only, invoker rights, `set search_path = ''`, each delegating to one `app` function, with a `do $verify$` block asserting the grants. It never calls `service.schema('app')`, which PostgREST refuses anyway with `PGRST106` (`20261230100000:11-13`).

**The decisive negative design choice.** Operators must **not** be granted an RLS bypass. The tempting shortcut — adding `or app.is_platform_operator()` to tenant policies — would distribute the platform boundary across every policy in the schema, make every future policy a potential cross-tenant leak, and silently widen `app.has_min_role`, on which §A.2.2 shows the entire tenant model rests. **Operators reach tenant data only through a finite, enumerable, individually audited set of server operations.** The number of such operations is itself the security budget, and it should be reviewable on one page.

---

## A.4 Design language

**FINDING.** `DESIGN.md` is byte-identical in both trees, and binds this work:

- `DESIGN.md:10` — *"Reuse existing components and patterns. Do not add competing workflows, visual systems or dependencies."*
- `DESIGN.md:15` — Tailwind 4 and the Depot tokens in `src/styles/index.css` (no `tailwind.config.*` exists; tokens are `@theme` at `index.css:28-112`).
- `DESIGN.md:21` — **"Light appearance is the current supported theme… do not imply dark-mode support or add a second theme as part of an unrelated feature."** The operator portal is light-theme only.
- `DESIGN.md:25` — reuse `src/components/ui` first.
- `DESIGN.md:33` — `lucide-react` only; no new icon package.
- `DESIGN.md:57` — *"source inspection alone is not visual certification."*

**FINDING — a real cost to budget.** There is **no generic data table and no generic filter toolbar** in this codebase. 29 files under `src/features/**` hand-roll a `<table>`; ten bespoke toolbars exist. The only cross-cutting list primitive is `src/components/ui/ListPagination.tsx`. **INFERENCE: an operator console is mostly tables with filters, so PA-01 must either build the first genuinely reusable table primitive or accept the same hand-rolling. I recommend the former, built in `src/components/ui`, so the tenant app can adopt it later — but note that doing so is net-new shared-surface work and must not retrofit existing tenant tables as a side effect.**

**FINDING.** The nearest existing audit view, `src/features/team/components/TeamActivity.tsx:17-19`, disclaims the role: *"this is the last twenty things that happened to the team, **not a compliance ledger**."* PA-02's audit view is a different and heavier thing.

---

## A.5 Phased roadmap PA-00 … PA-11

**PROPOSAL.** None of this is authorized or started. Sequence is load-bearing: PA-00 through PA-02 are prerequisites for everything after them.

| Phase | Scope | Notes and constraints |
| --- | --- | --- |
| **PA-00** | **Architecture and security assessment.** Ratify §A.3; resolve the `access-review.md` ↔ `second-factor-recovery.md` contradiction (§A.1.6a); reconcile the two `CLAUDE.md` files (§A.1.6b); decide the operator origin and hosting; decide whether operator accounts may ever hold agency membership. | Produces decisions, not code. **Must also close the CI gap:** `eslint.config.js:20-24` excludes Deno entry points from lint and typecheck, so a new `platform-admin/index.ts` would land outside both gates. `MASTER_ROADMAP.md:580-583` records this. The most privileged function in the product must not be the least checked. |
| **PA-01** | **Application shell.** Second Vite entry, separate bundle and origin; operator `AppShell` with its own nav; the first reusable filtered data-table primitive (§A.4). | No business capability. Reuses Depot tokens and `src/components/ui` unchanged. Light theme only. |
| **PA-02** | **Operator identity, MFA, permissions and audit.** `platform_operators` table; operator role ladder; aal2 via the select policy (§A.3.4 step 5); the `platform-admin` Edge Function skeleton; `platform_audit_events` append-only, written only by a `security definer` function granted to `service_role`, with no write policy. | Modelled on `security_events` (`20261112100000:2-15`: *"Writes arrive only through `app.record_security_event`. No role that browsers use holds INSERT, UPDATE or DELETE… so the trail cannot be edited by the people it describes."*). **`platform_operators` must not carry `organization_id`** — see §A.6. Every operation from PA-03 onward writes an audit row, and an operation that cannot write one does not ship. |
| **PA-03** | **Global Vehicle Catalogue administration.** CRUD over §B's model; verification status; revision history; source and licence registry. | **Blocked on §B.4.** Do not build an import path before the licence of what it imports is established. |
| **PA-04** | **Dataset imports.** Staged operator import: choose → map → review → apply, with a dry run and a per-source licence acknowledgement. | Reuses the established three-step shape of `VehicleImportDialog.tsx:26` (`'choose' \| 'map' \| 'result'`) and the all-or-nothing transactional RPC shape of `vehicles_import_batch`. Every imported row carries its source FK (§B.2). |
| **PA-05** | **Agency directory.** Read-only list and detail: name, plan, status, fleet count, lifecycle state. **No tenant business rows.** | The first release's only capability. See §A.7. |
| **PA-06** | **Subscription and billing visibility.** Read-only projection over `billing_subscriptions`, `billing_events`, `billing_webhook_events`. The one write ever permitted here is `set_vehicle_limit_override`, which already exists and already records its actor. | Stripe remains authoritative. No refunds, no plan changes, no credits — ever, in any phase. |
| **PA-07** | **System health.** Edge Function deployment inventory, migration drift, webhook ledger failures, closure-run outcomes, scheduler health. | `account-closure.yml:35-36` is *"the only scheduler Pevvy has"*; its failures are currently visible only in GitHub Actions. |
| **PA-08** | **Account lifecycle oversight.** Visibility of closure state, purge claims, retention windows, restore eligibility. **Read-only.** | The destructive path stays in the closure lifecycle and its scheduler. No operator-triggered purge, in any phase. |
| **PA-09** | **Controlled support operations.** A deliberately short, enumerated list. Each one: named, parameterised, reason-required, audited, and individually justified against the runbook it replaces. | **Governed by `second-factor-recovery.md:16-17`.** Second-factor reset is the strongest candidate — it already has an audit category waiting (`factor_reset_by_operator`) and a documented eligibility test — **but only if the portal preserves the runbook's identity-verification discipline. A button that removes a second factor on the strength of an email must not be the outcome of this phase.** If that discipline cannot be encoded, the capability stays a runbook and the portal records the action instead of performing it. |
| **PA-10** | **Platform analytics.** Cross-tenant aggregates only — counts, distributions, cohort trends. No tenant row reaches an operator screen. | Aggregation happens server-side in `app`, reached through a `public` wrapper. |
| **PA-11** | **Advanced configuration.** Plan catalogue and `plan_vehicle_limits` administration, feature flags, operator-managed server configuration. | `plan_vehicle_limits` is currently authored only in migrations (`20261109100000:41-48`) with an explicit deny-all policy (`:50-61`). Moving it to runtime administration is a real security decision, not a convenience; it belongs last. |

### A.6 A constraint that will bite if it is missed

**FINDING.** `supabase/migrations/20261110100400_closure_purge_lists_agree.sql:51-71` defines `app.organization_purge_lists_agree()`, which compares `pg_catalog` against the two purge lists **in both directions**:

```sql
select not exists (select name from carrying except select name from listed)
   and not exists (select name from listed except select name from carrying);
```

**FINDING.** It is asked by the purge *claim*, before anything is swept (`:20-22`), and again by `organization_purge_data`. A mismatch stops account closure for every agency.

**Two consequences for this workstream, both INFERENCE from the above:**

- **`platform_operators`, `platform_audit_events` and every catalogue table must NOT carry `organization_id`.** They are not tenant data. A table named in the purge lists that does not carry the column fails the check just as surely as the reverse.
- **Any tenant-scoped table this workstream does add must be registered in `app.organization_purge_tables()` in the same migration that creates it.** The current authoritative definition is `supabase/migrations/20261214100000_mp026_dr_d_optional_products.sql:96-128` — the function has been restated whole 14 times, and ordering matters because children must precede parents.

### A.7 The smallest secure first release, and why it is cut there

> **First release = PA-00 + PA-01 + PA-02 + PA-05 read-only.**
>
> An operator can sign in to a separate origin with a verified second factor, see a list of agencies with plan, status, lifecycle state and fleet count, open one, and read nothing else. **Every operator action in the release is a read. The release is structurally incapable of changing a single row of tenant data.**

**Why that is the floor.** PA-00 through PA-02 are not severable. A portal without operator identity, aal2 and an audit trail is not a smaller portal; it is an unaudited one. The audit table in particular must exist before the first privileged operation, not after — retrofitting a trail means the first operations are the ones with no evidence.

**Why PA-05 and not something smaller.** PA-00–PA-02 alone deliver no capability and would be impossible to validate end to end. A read-only directory exercises the entire pipeline — browser → `platform-admin` Edge Function → caller-authorization under RLS → operator record → service-role client → `public` wrapper → `app` function → audit row — with the destructive blast radius set to zero. **It proves the architecture is correct while the cost of being wrong is still nil.** That is the property worth paying for in a first release.

**Why the obvious candidates are cut.**

- **PA-06's vehicle limit override is cut, although it is tempting.** It is the single most shovel-ready write in the product: the function, its provenance constraint and its guard trigger all exist and were reviewed (§A.1.4(i)), and it needs only a `public` wrapper. **It is still cut, because including it would make the first release capable of changing tenant-visible state, and "the first release cannot write" is a far easier property to verify than "the first release can write exactly one thing."** It should be the first write of the second release.
- **PA-03 and PA-04 are cut because §B.4 is unresolved.** Shipping catalogue administration before the licence position is settled builds the mechanism that would carry the problem.
- **PA-09 is cut on principle**, per `second-factor-recovery.md:16-17`.
- **PA-11 is cut** because runtime plan administration is a larger security decision than the portal itself.

---

# B. Internal Global Vehicle Catalogue

**PROPOSAL throughout, except §B.1 and §B.4, which are findings.**

## B.1 What exists today — nothing

**FINDING.** There is **no global vehicle reference data in Pevvy of any kind.** Classifying all 77 `create table` statements across the 216 migrations, the complete set of `public` tables without `organization_id` is: `profiles`, `organizations`, `gps_rate_limits`, `billing_platform_state`, `billing_plans`, `plan_vehicle_limits`, `mfa_recovery_codes`, `notification_event_recipients`, `rental_line_item_tax_snapshots`. **None of them is vehicle reference data.**

**FINDING.** There is no `supabase/seed.sql`. The only seeded reference rows anywhere in the product are the six in `plan_vehicle_limits` (`20261109100000:41-48`).

**FINDING.** `make` and `model` are free text on each tenant's own row (`20260813090300_fleet.sql:24-25`, each `check (char_length(btrim(…)) between 1 and 60)`). The fleet filter's make list is built by selecting distinct makes from the agency's own vehicles — `src/features/vehicles/api.ts:219-230`.

**FINDING.** `vehicles.category` is `text check (category is null or char_length(category) <= 60)` — `20260813090300_fleet.sql:35`. Nullable free text, no enum, no FK, no index. `src/features/vehicles/csv.ts:57` aliases `category`, `segment` and `class` onto it, and `csv.ts:146-151` records that body type is *"DELIBERATELY NOT aliased to 'category', 'segment' or 'class'."* **Per my brief and confirmed here, nothing structural is keyed on `category` in any proposal below.**

**FINDING — the existing design position this catalogue must not violate.** `supabase/migrations/20261227100000_fleet_vehicle_specifications_and_equipment.sql:25-26`:

> *"NOTHING IS INFERRED FROM MAKE OR MODEL, anywhere, ever. A Clio is not assumed to be a hatchback."*

and `:21-23`: *"a body type nobody recorded stays unrecorded, because a plausible guess from 'SUV-ish' is the kind of thing that gets quoted to a customer."*

**This is the catalogue's governing constraint. A catalogue that silently fills fields is this rule violated at scale.** Everything in §C.1 follows from it.

## B.2 Proposed model

**PROPOSAL.** Nine global tables, none carrying `organization_id` (§A.6):

| Table | Holds |
| --- | --- |
| `vehicle_catalogue_manufacturers` | Canonical make, aliases, active range |
| `vehicle_catalogue_models` | Model under a manufacturer, aliases |
| `vehicle_catalogue_model_years` | Model × year |
| `vehicle_catalogue_markets` | Market/region, so a model-year can differ by market |
| `vehicle_catalogue_trims` | Trim under a model-year-market |
| `vehicle_catalogue_specifications` | The scalars that map onto existing `vehicles` columns only — `fuel_type`, `transmission`, `seats`, `doors`, `body_type`, `drivetrain`, `luggage_capacity` |
| `vehicle_catalogue_equipment_suggestions` | Trim → `public.vehicle_equipment[]`, as **suggestions** |
| `vehicle_catalogue_sources` | **Source name, licence identifier, licence URL, retrieval date, attribution string, redistribution permitted (bool)** |
| `vehicle_catalogue_revisions` | Append-only change history: what changed, which operator, when, why |

**The structural answer to the licensing problem.** Every row in the first seven tables carries a **non-null FK to `vehicle_catalogue_sources`**, and that source carries the licence. There is then no such thing as a catalogue row whose provenance is unknown, and "where did this come from and may we ship it?" is answerable by query rather than by memory. **A row whose source has `redistribution_permitted = false` must not be served to any agency screen.**

**Verification status** is an enum per row — `unverified`, `source_verified` (matches a cited licensed source), `operator_verified` (an operator confirmed it). Operator-authored rows start `unverified` and are never presented as authoritative.

**RLS.** Each table: RLS enabled with exactly one policy, `to authenticated`, `using (app.has_second_factor())`. Grant `select` to `authenticated`; grant `anon` nothing. All writes are `service_role` only, through PA-03. This satisfies `permission-matrix.test.ts:317-329`, `:331-339` and `:440-453` simultaneously. **The catalogue must not be readable by `anon`** — it must not leak into the public booking surface.

## B.3 Specification scope

**PROPOSAL.** The catalogue stores **only fields that already exist as columns on `vehicles`.** It introduces no new vehicle attribute. **INFERENCE: this is what keeps the catalogue optional — if it stores nothing the product cannot already record, then deleting the whole catalogue costs the product nothing but convenience.** That property is worth protecting and is the reason I reject a richer specification model.

## B.4 Dataset sourcing and licensing

**FINDINGS from delegated web research, 2026-12-19.** Primary licence pages were read where reachable; live API and SPARQL probes were used to test coverage claims rather than assume them. Items the research could not confirm from a primary source are listed as such and must not be relied on.

Each item below carries one of three statuses, and the distinction is load-bearing:

| Status | Meaning |
| --- | --- |
| **VERIFIED** | The actual licence or terms text was read at a primary URL |
| **SEARCH-DERIVED** | Summarised from search results; the terms page was **not** read directly. Treat as unverified |
| **COULD NOT ESTABLISH** | Reached but unresolvable, or unreachable |

Two sources were degraded during the research and this is material: **fueleconomy.gov was down for maintenance throughout** (read via a 2026-12-02 archive snapshot), and **EEA online services were partially disrupted** (the SDI catalogue returned 503; discodata served a disruption page).

### B.4.1 Verdicts

| Source | Content | Licence (as read) | Verdict |
| --- | --- | --- | --- |
| **UK DfT vehicle licensing statistics** (`VEH0120`, `VEH0124`, `VEH0160`, `VEH0220`) | Make, generic model, model, year first used, body type, fuel type, engine size. GB from 1994 Q4 | **Open Government Licence v3.0**, read in full. Grants the right to *"exploit the Information commercially… by including it in your own product or application"* | **USABLE** — the cleanest explicit grant found. Attribution required, no share-alike |
| **NRCan Fuel Consumption Ratings** (Canada) | Model-year fuel ratings, 1995–2026, CSV per year | **Open Government Licence – Canada**: *"worldwide, royalty-free, perpetual, non-exclusive… including for commercial purposes"* | **USABLE WITH CONDITIONS** — attribution required. **Column names were not verified from a primary source**; confirm before schema design |
| **US EPA/DOE fueleconomy.gov** | Make/model/year + displacement, cylinders, transmission, drive, fuel. 1984–2026 bulk CSV/XML | **No licence, terms or copyright statement on the download or web-services page.** Public domain by operation of **17 U.S.C. § 105** | **USABLE WITH CONDITIONS** — site was down during research; confirmed via a 2026-12-02 archive snapshot |
| **NHTSA vPIC** | 12,491 makes (unfiltered registry — first entries are `#1 ALPINE CUSTOMS`, `1/OFF KUSTOMS, LLC`); 19 models for Toyota 2020; 154 VIN-decode fields including `Trim` | **No licence statement found.** § 105 basis. NHTSA's own Web Policies page returns 403 with no archive | **USABLE WITH CONDITIONS, heavily filtered.** **Structural limit: `Trim` is returned only by VIN decode, never by year/make/model query, and the bulk download is explicitly *"limited to VIN Decoding functionality only"*** |
| **EEA CO2 monitoring (Reg. EU 2019/631)** | Manufacturer, make, commercial name, type/variant/version, fuel, capacity, power. 2010–2025, EU | EEA legal notice: *"EEA materials are published under the CC-BY license"*, commercial reuse permitted, EEA must be acknowledged | **USABLE WITH CONDITIONS** — **item-level licence field could not be verified** (EEA services disrupted during research). Re-check before use |
| **Wikidata** | 13,640 automobile-model items; 10,691 with a manufacturer; **622 with any year**; trim not modelled | **CC0** — *"released into the public domain"*. Cleanest licence of any source | **Licence USABLE / data NOT USABLE as a catalogue.** ~4.6% carry even a year. Enrichment and alias layer only |
| **DBpedia / Wikipedia-derived** | Vehicle entities | **CC BY-SA 3.0 + GFDL — share-alike attaches** | **NOT USABLE** for a closed-source product database |
| **DVLA bulk data set (V995/1)** | VRN-keyed vehicle identification | Terms not published; vetted-buyer contract product | **COULD NOT ESTABLISH** |
| **DVSA MOT History API** | Vehicle history, GB from 2005 | OGL v3 appears as the standard GOV.UK page footer; registration required; separate privacy notice | **COULD NOT ESTABLISH** whether the footer extends to the API payload |
| **JATO, DataOne, Chrome Data / J.D. Power, Edmunds** | Trim, equipment, dimensions, OEM build data | **All paid and contract-bound.** Edmunds closed non-partner API access effective 15 Feb 2018. JATO's terms reportedly bar commercial use unless the order form allows it | **NOT USABLE without a commercial licence.** All four are **SEARCH-DERIVED** — none of these terms pages was read directly |
| **CarQuery, Auto.dev** | Year/make/model/trim + specs; VIN decode and specs | Pricing verified from archived pages; **terms COULD NOT BE ESTABLISHED** for either. CarQuery's site has a TLS/host misconfiguration with no archive of its T&C page, its **provenance is unstated**, and its last visible data update is 2019 Q1 | **NOT USABLE** — an unstated provenance is the same risk as a scraped one |
| **GitHub make/model dumps** | Various | `abhionlyone/us-car-models-data` is CC BY with **no provenance statement**; `arthurkao/vehicle-make-model-data` is MIT with none; `rebrowser/autotrader-dataset` is **scraped**; `ajhenry/searchable-car-database` is MIT and **states its data is from fueleconomy.gov** — the only one with clean, verifiable provenance | **NOT USABLE as a source of record**, except the last, which is only as good as its upstream |

### B.4.2 The load-bearing conclusion

> **A make → model → model-year catalogue can be built legitimately from openly licensed data. A trim and specification catalogue cannot.**

**FINDING, and the research treats it as structural rather than incidental:** vPIC exposes `Trim` only through VIN decode and ships a VIN-decode-only bulk file; the EEA has type-approval `type/variant/version` codes rather than consumer trim names, EU-only; fueleconomy.gov and NRCan carry powertrain but no equipment, options or dimensions; Wikidata has effectively nothing. Every source that *does* carry trim with equipment and dimensions is paid, and the two largest differentiate specifically on **OEM build data licensed from manufacturers** — which is precisely the thing no open source can replicate.

### B.4.3 Recommended position

**PROPOSAL.**

1. **Do not ship a seeded trim or specification catalogue.** Not from an open source, because none exists; not from a scraped source; and not from a plausible-looking GitHub dump, because a repository licence is a grant from the uploader and cannot convey rights the uploader never held.
2. **Seed make → model → model-year only**, from OGL v3 (UK), OGL-Canada, and US federal § 105 material, each row carrying its source and attribution. Compliance footprint: two attribution strings plus an EEA acknowledgement if CO2 data is used. **No share-alike anywhere.**
3. **Leave trim, specification and equipment operator-curated or unrecorded.** A field nobody recorded stays unrecorded — `20261227100000:21-23`.
4. **Record the deferred option** that EU Regulation 2018/858 Article 12(2) obliges Member States, from 5 July 2026, to make certificate-of-conformity data publicly accessible as structured data. That is essentially make/type/variant/version plus full technical specification, and it is the only development on the horizon that could change §B.4.2. **Whether it is live, where, and under what licence could not be established** and warrants its own check.
5. **Do not fabricate.** The repository already models this: `docs/samples/fleet-electric-sample.csv` labels all ten of its rows *"Synthetic sample record — not a real vehicle"*.

**FINDING — the in-repo precedent for exactly this posture.** `src/features/gps/components/FleetMap.tsx:18-26` handles a licensed third-party data source as configuration rather than a constant, carries its licence's attribution in `VITE_MAP_ATTRIBUTION`, and degrades honestly when unconfigured:

> *"hard-coding a public demo endpoint would put an entire product's load onto an account that never agreed to carry it… With neither set the map still works… and says, in as many words, that no basemap is configured. **That is worth more than a beautiful map served from somebody else's bandwidth.**"*

**The same sentence, applied here: an empty catalogue an agency fills itself is worth more than a full one Pevvy is not licensed to ship.**

## B.5 Equipment suggestions — coordination with Agent 3

**FINDING.** `public.vehicle_equipment` is a Postgres enum with exactly 17 values (`20261227100000:77-99`), stored as an **array column** `vehicles.vehicle_equipment public.vehicle_equipment[] not null default '{}'` (`:105`) with a GIN index (`:144-145`). No migration adds a value. The migration rejects both alternatives by name at `:31-39`: a junction table *"would buy per-row provenance nobody asked for"*, a definitions table *"would make an agency administer a vocabulary the product ships"*.

**FINDING.** `Roadmap/Prompts/PEVVY_AGENT_03_FLEET_PROMPT_20261219.md:61-68` assigns the 17→75 expansion, the canonical identifiers and the CSV identifier contract to **Agent 3**. I have not duplicated that work.

**PROPOSAL / DEPENDENCY.** `vehicle_catalogue_equipment_suggestions` stores `public.vehicle_equipment[]` and therefore consumes whatever vocabulary Agent 3 lands. It must not define, rename or extend identifiers. **FINDING:** `src/features/vehicles/equipment.ts:218-221` — `normaliseEquipment()` canonicalises to enum order and dedupes, so merging a confirmed suggestion set with an operator's selections is a set union followed by that call, with no ordering hazard.

---

# C. Dynamic vehicle onboarding and duplication

**PROPOSAL throughout, except the cited findings.**

## C.1 The three pathways converge on the existing form

**FINDING.** `src/features/vehicles/components/VehicleForm.tsx:42-45` already accepts `defaultValues?: VehicleFormInput`, and the same component serves both create (`src/pages/vehicles/VehicleNewPage.tsx`) and edit (`src/pages/vehicles/VehicleDetailPage.tsx:582-584`, via `vehicleToFormInput(vehicle)`).

**FINDING.** `src/features/vehicles/components/VehicleForm.tsx:89` destructures only `formState: { errors }` — the form tracks no dirty state and writes nothing until submit.

**PROPOSAL.** All three pathways are therefore **prefill producers for one existing form**, not three forms:

| Pathway | Produces |
| --- | --- |
| **Catalogue** | Searchable dependent selections — make → model → year → market → trim — then a confirmation step, then a `VehicleFormInput` |
| **Copy existing vehicle** | `{ ...emptyVehicleForm(currency), ...allowedSubset }` from a source vehicle read under RLS |
| **Manual** | `emptyVehicleForm(currency)` — today's behaviour, unchanged |

**INFERENCE: this satisfies `DESIGN.md:10` ("Do not add competing workflows") at the lowest possible cost, satisfies "editable unsaved form" with no new machinery, and guarantees that every field a pathway does not fill falls back to a reviewed default rather than to whatever was in scope.**

**Confirmed catalogue data populates an editable, unsaved form. Missing information stays unrecorded** — a catalogue row with no `luggage_capacity` leaves the field empty, never zero, honouring `20261227100000:132-133`: *"Null is unrecorded; 0 is a vehicle with no luggage space, which is a different and equally real answer."*

**Equipment suggestions are reviewed, never silently selected.** **FINDING:** the form already renders equipment as grouped `<fieldset>` checkboxes (`VehicleForm.tsx:380-396`), all unchecked by default. **PROPOSAL:** catalogue suggestions appear as a distinct, visibly-labelled "Suggested from the catalogue" set that the user ticks across into the real field. Nothing arrives pre-ticked. Per `DESIGN.md:38`, suggestion state is carried by a visible label, not by colour alone.

## C.2 The two invariants

### C.2.1 Catalogue changes must not silently modify existing vehicles or historical rentals

**PROPOSAL: the catalogue is a write-time source and never a read-time join. No foreign key is added from `vehicles` to any catalogue table, and no catalogue table is ever joined to render a vehicle, a rental or a document.**

**I further recommend adding no column to `vehicles` at all for catalogue provenance.** Provenance of a catalogue-assisted creation belongs in the PA-02 audit trail. **FINDING — the reason this matters more than it looks.** `20261227100000:155-163` records a real past defect (UAT-001): the staff form is fed from the `public.vehicle_fleet` **view** and saves a flat row back to the **table**, so a column the view fails to project opens blank and is written back blank on the next unrelated save. The TypeScript half of the guard is making those keys non-optional in `vehicleToFormInput` (`VehicleForm.tsx:635-654`); the database half is `supabase/tests/view-contract.test.ts:185-195`. **Adding a column to `vehicles` means appending to `vehicle_fleet` — which `20260818100200:4-8` restricts to append-at-the-end only, because `gps_fleet` and `fleet_status_counts` depend on it — and extending the view-contract test. Avoiding the column avoids that entire class of hazard for zero functional loss.**

**FINDING — the codebase already works this way, in three places:**

| Precedent | Evidence |
| --- | --- |
| Currency is copied, not referenced | `20260813090300_fleet.sql:40-41` — *"Currency is stored per vehicle so changing the agency default never silently reinterprets an existing rate."* |
| Rental pricing is snapshotted from the vehicle at creation | `20261203100200_rental_pricing_inheritance.sql:147` copies `pricing_model, daily_rate_minor, base_charge_minor, distance_rate_minor, included_distance` onto the rental |
| Contracts render from a frozen snapshot | `20260815100100_rental_contracts.sql:107` — `snapshot jsonb not null`, commented *"Everything the document says, frozen. Rendered from this alone."* |

**FINDING.** `DESIGN.md:47` already states the invariant as policy: *"Never update an issued document to make a display match a new catalogue value."*

**INFERENCE: historical rentals are therefore already immune by construction, and existing vehicles become immune the moment the catalogue holds no FK. The invariant is satisfied by declining to add a reference, not by adding a safeguard.**

### C.2.2 The catalogue must not become a runtime dependency

**FINDING — the runtime vehicle read paths, which the catalogue must stay out of:**

| Path | Evidence |
| --- | --- |
| Checkout | `20261118120000_assignment_lifecycle_operations.sql:85-115` — locks the vehicle row, reads `odometer` |
| Check-in | `:119-146` — updates `odometer` |
| Rental creation | `20261203100400_rental_create.sql:154-155` (derives the rental's tenant from the vehicle) and `:192` (takes `v.currency`) |
| Pricing inheritance | `20261203100200:147` |
| Availability | `vehicles_available_between` (`20260814100100:253+`, rewritten `20261125130000`) |
| Rentals read model | `20260815100200_rental_read_models.sql:83-86` |
| Public booking | `app.public_booking_vehicles` (`20261227100000:230-312`) via wrapper `public.public_booking_vehicles` (`20261229100000:68-107`) |
| Staff fleet reads | `public.vehicle_fleet`, `security_invoker = true` (`20261226100000:41`) |

**PROPOSAL: make this assertable rather than merely intended.** Add a test — or a `do $$` block in the catalogue migration — asserting that **no function, view or policy outside the catalogue's own schema objects references any `vehicle_catalogue_*` relation.** The repository already does exactly this kind of thing twice: the 27-wrapper grant loop in `20261230100000`, and the public-booking projection assertion recorded at `20261229100000:107` (*"still no registration plate, VIN, odometer, acquisition figure, maintenance record or note"*). **INFERENCE: an invariant with a test is a different object from an invariant with a comment, and this one will be under pressure the first time somebody wants a prettier model name on an invoice.**

## C.3 Duplication

### C.3.1 What may be copied

Make, model, model year, category, body type, drivetrain, fuel type, transmission, seats, doors, luggage capacity, equipment — and **pricing only when the user explicitly selects it.**

**FINDING — pricing must be copied as a whole tuple or not at all.** `20261202100100_flexible_rental_pricing.sql:125-144` defines `vehicles_pricing_model_shape`, a `case pricing_model` check forcing the unused fields to zero per model. Copying `daily_rate_minor` without `pricing_model` would violate it.

**FINDING — and duplication of a legacy-priced vehicle will be refused.** `20261205100100_withdraw_starting_charge_pricing.sql:61-124` defines `app.guard_withdrawn_pricing_model()`, a trigger `before insert or update of pricing_model` that refuses **new** vehicles on `base_distance` and `base_included` while leaving existing rows editable. **INFERENCE: duplicating a vehicle that still carries a withdrawn pricing model will fail at insert. The interface must detect this before submit and say so plainly — offering the copy without pricing — rather than surfacing a database exception.** This is the one non-obvious failure mode in the whole duplication feature.

### C.3.2 What must not be copied — and what already prevents it

| Must not copy | Enforcement that already exists |
| --- | --- |
| **Registration plate** | `20260813090300_fleet.sql:27` NOT NULL; `:77-79` unique partial index `vehicles_plate_unique_idx` on `(organization_id, upper(btrim(registration_plate))) where archived_at is null`. **A copied plate is a constraint violation, not merely a policy breach.** `emptyVehicleForm` defaults it to `''` (`schemas.ts:466`) |
| **VIN** | `:81-83` unique partial index `vehicles_vin_unique_idx`. Default `''` (`schemas.ts:467`) |
| **Odometer** | Default `'0'` (`schemas.ts:478`) |
| **Current fuel / battery reading** | **No such column exists.** `src/features/vehicles/readings.ts:33-35`: *"There is no vehicle-level percentage column. `pickup_fuel_percent` and `return_fuel_percent` on `public.rentals` are the only persistent readings."* |
| **Current condition** | No such column. Condition lives on `rentals` and `rental_condition_photos` |
| **Compliance dates** | Default `''` (`schemas.ts:493-495`) |
| **Financing** | Not on `vehicles`; `financing_agreements.vehicle_id` points the other way (`20260818100000:474`) |
| **Acquisition records** | Present on `vehicles` but **absent from `VehicleWritePayload`** (`src/features/vehicles/api.ts:299-327`, exclusions documented `:329-340`) |
| **Photos** | Separate table `public.vehicle_images` (`20260814100200:26-57`) |
| **Tracking identifiers** | Separate table `public.gps_unit_assignments` (`20260819100000:307`) |
| **Rental history** | Separate tables, FK'd to the vehicle |
| **Public booking opt-in** | Default `false` (`schemas.ts:492`). **FINDING — the precedent is explicit.** `20261228100000_vehicles_import_batch_specifications.sql:24-29` deliberately omits `public_booking_enabled` from bulk import *"because publishing a vehicle to a public page is a decision somebody makes per vehicle, not a column a bulk file should be able to flip on."* **The same reasoning applies verbatim to duplication.** |
| **Operational status** | Absent from `VehicleWritePayload`; the insert takes the column default `'available'`. **FINDING:** `app.guard_vehicle_status` is `before update of status` (`20261125130000:95-97`), so it does not fire on insert — the default is what applies. Consistent with `CLAUDE.md`: *"A form that submits the whole vehicle row must not carry the column."* |

**PROPOSAL — the mechanism, stated as a property rather than a list.** Duplication builds `{ ...emptyVehicleForm(currency), ...copiedSubset }`. **Anything not explicitly copied falls to a reviewed blank default.** The exclusion list is therefore enforced by omission rather than by deletion, which fails safe when the schema grows: a column added to `vehicles` next quarter is not copied unless somebody adds it to the copy list.

### C.3.3 Tenant isolation

**FINDING.** Cross-tenant duplication is structurally impossible in both directions, with no new code:

- Reading the source: `vehicles_select … using (app.is_org_member(organization_id))` — `20260813090600_rls.sql:176-178`.
- Writing the copy: `vehicles_insert … with check (app.has_min_role(organization_id, 'manager'))` — `:181-183`.

Both helpers require aal2 (§A.2.2). **FINDING:** `20261109100100_vehicle_limit_enforcement.sql:69-79` — `vehicles_enforce_limit_on_insert` means a duplicate counts against the agency's plan limit and is refused with errcode `55000` when it does not fit.

## C.4 Explicitly deferred

**Not designed for, not referenced in any proposal above:** VIN decoding, VIN scanning, external live vehicle APIs, registration plate lookup, manufacturer build-sheet integration, cross-agency data contributions, paid automotive subscriptions.

**The existing manual VIN field is unaffected** — `vehicles.vin`, `20260813090300_fleet.sql:28`, with its unique partial index at `:81-83`, keeps its column, constraint and form field exactly as they are.

---

## Assumptions

1. Operator accounts will live in the same Supabase project and the same `auth.users` table. A second GoTrue instance is not available without a second project, which would fragment the schema. **Not verified against any owner decision.**
2. The operator origin will be a separate hostname served from the same repository's build. **No hosting arrangement has been priced, provisioned or confirmed** — see Blockers.
3. Agent 3's equipment expansion will keep the enum-array storage model and stable snake_case identifiers. If it moves to a definitions table, §B.5 changes materially.
4. "Market" is worth modelling in the catalogue because specifications differ by market. **This is my judgement, not a requirement I was given**, and it is the cheapest thing in §B.2 to cut.
5. The research agent's licence readings are accurate as of 2026-12-19. Licences change; the sources marked "could not establish" are not merely incomplete, they are unresolved.

## Recommendations

1. **Build the portal as a second Vite entry in this repository, separate bundle, separate origin.** §A.3.2.
2. **Ship PA-00 + PA-01 + PA-02 + PA-05 read-only as the first release**, structurally incapable of writing tenant data. §A.7.
3. **Never grant operators an RLS bypass.** Reach tenant data only through named, audited server operations. §A.3.4.
4. **Resolve the service-key custody contradiction before PA-01**, and treat it as the portal's success criterion. §A.1.6a.
5. **Reconcile the two `CLAUDE.md` files** so the application lineage carries the invariant that governs this work. §A.1.6b.
6. **Close the Edge Function lint/typecheck gap in PA-00**, before writing the most privileged function in the product. §A.5.
7. **Seed make → model → year only. Do not ship trim or specification data.** §B.4.3.
8. **Add no FK and no column from `vehicles` to the catalogue.** §C.2.1.
9. **Make "the catalogue is not a runtime dependency" a test, not a comment.** §C.2.2.
10. **Handle the withdrawn-pricing duplication refusal in the interface**, before submit. §C.3.1.

## Outstanding decisions (owner)

1. May an operator account ever also hold agency membership? I recommend forbidding it by constraint; it makes tenant isolation automatic and keeps the audit trail unambiguous.
2. Is second-factor reset (PA-09) to become a feature, given `second-factor-recovery.md:16-17`? If the runbook's identity-verification discipline cannot be encoded, it should not.
3. Which market(s) does the catalogue serve first? This determines whether the UK OGL v3 sources or the North American ones are seeded first, and they are not interchangeable.
4. Is a paid trim/specification licence in scope at any horizon? If never, §B.2's trim and specification tables should be cut to keep the model honest about what it can hold.
5. Where is the operator portal hosted, and is it network-restricted?
6. Does `plan_vehicle_limits` move from migration-authored to runtime-administered (PA-11)? This is a security decision, not a convenience.

## Dependencies

| Depends on | For |
| --- | --- |
| **Agent 3** — equipment vocabulary (17→75), canonical identifiers, CSV identifier contract | §B.5, §C.1. The catalogue consumes this vocabulary and must not define it |
| **`CLAUDE.md` reconciliation** | PA-00. The governing invariant is currently invisible from the application checkout |
| **Service-key custody decision** | PA-00, PA-02, PA-09 |
| **Licence confirmation for each seeded source** | PA-03, PA-04. Blocking |
| **`app.organization_purge_tables()` discipline** | Any tenant-scoped table this workstream adds. §A.6 |
| **Edge Function CI gate** | PA-00, before `platform-admin` exists |

## Blockers

1. **PA-03 and PA-04 are blocked on §B.4.** The catalogue's content licensing is unresolved for exactly the tier (trim, specification) the feature is most wanted for.
2. **Several licences could not be established** and must not be relied on: NHTSA's own Web Policies page (HTTP 403, no archive), DVLA V995/1 terms and eligibility, CarQuery terms and provenance, Auto.dev terms (caching, storage and redistribution rights), the EEA CO2 dataset's item-level licence field, whether EU Reg. 2018/858 Art. 12(2) public CoC access is live and under what licence, and whether the DVSA MOT History API's OGL footer extends to the API payload.
3. **Five vendor positions are search-derived, not read:** JATO, Chrome Data / J.D. Power, DataOne, Edmunds and the DVLA VES API. They are summaries and must be treated as unverified if any of them becomes a real option.
4. **Whole categories were not checked at all:** non-EU and non-North-American national registries (Japan, Australia, India and others), Open Data Commons-licensed aggregators, and manufacturers' own press and media site terms. **If the first market is outside the UK, EU, US or Canada, §B.4's recommended stack does not apply and the question is reopened.**
5. **No hosting decision exists** for a second origin. Nothing was provisioned.
6. **No owner authorization exists** for any phase. `MASTER_ROADMAP.md:598` — *"Neither is authorized and neither has been started."*

## Verification limitations

**State of each class of claim, by tree.**

| Claim class | Verified against | Status |
| --- | --- | --- |
| Migrations, `src/`, Edge Functions, tests, `config.toml`, `scripts/`, `docs/security/`, build and CI config | `E:\pevvy-followon` @ `2c4def5666582f2edd61794f0aa58e9091ddb796` | **Verified at source**, file:line |
| `DESIGN.md` | Both trees | **Verified** — byte-identical, so citations hold against either |
| The `app`-schema privacy invariant | `E:\pevvy-master-integration\CLAUDE.md:69-83` **only** | **Verified in the documentation lineage; absent from the application lineage.** §A.1.6b |
| `MASTER_ROADMAP.md`, Agent 03 prompt | `E:\pevvy-master-integration` @ `213008b8…` | Verified; documentation lineage is the correct source for these |
| Dataset licences | Public web, 2026-12-19, delegated | **Mixed.** Verdicts and unresolved items are itemised in §B.4.1 and Blockers 2 |

**What I could not establish.**

1. **No database was accessed, at all.** Every schema statement is read from migration source. Runtime grants, actual policy expressions as deployed, and the effect of any out-of-band change are therefore **not** verified. In particular `CLAUDE.md:71-72`'s *"68 of the 259 `app` functions are granted to `authenticated`"* **could not be reproduced**: static analysis of the migrations finds **252 distinct `app.` function names** created (246 by `create or replace`, 6 by `create function`), which is consistent in magnitude with 259 once overloads are counted, but grants and overload resolution cannot be determined without querying the catalogue. I rely on the figure as recorded, not as re-measured.
2. **Nothing was deployed, run or browser-validated.** No screenshot exists. Per `DESIGN.md:57`, source inspection alone is not visual certification. **No layout described in this document has been seen running, and nothing here is or depicts an implemented screen.**
3. **I did not verify that `2c4def5` is or is not deployed anywhere.** That needs a live read this authority does not permit.
4. **Agent 3's equipment work is in progress and was not inspected.** §B.5 states a dependency rather than a design.
5. **Two of the three repository investigations and the licence research were delegated.** Their findings are reproduced here with their citations; I independently re-verified every claim I rely on most heavily — the admin-surface absence, the wrapper pattern, the caller-authorization sequence, `guard_vehicle_status`, the purge-list mechanism, `vehicles.category`, the equipment enum, the plate and VIN uniqueness indexes, and the form default vocabulary — by reading those files myself.
6. **Sections A.3–A.5, A.7, B.1–B.3, B.5 and C are proposals, not findings**, and are labelled as such throughout.

## Exact next action

**Take an owner decision on §A.7 — whether the first release is PA-00 + PA-01 + PA-02 + PA-05 read-only — and on Outstanding Decision 1 (may an operator hold agency membership).**

Those two answers determine the shape of `platform_operators`, which is the first object anything else depends on. **Until they are answered, the correct amount of code to write is none.**

If the answer is to proceed, the first unit of work is **PA-00**, and it is an analysis task with three concrete deliverables and no application code:

1. Reconcile `E:\pevvy-followon\CLAUDE.md` with `E:\pevvy-master-integration\CLAUDE.md` so the `app`-schema invariant binds the application lineage.
2. Resolve the `access-review.md:33` ↔ `second-factor-recovery.md:5` contradiction, and record which way.
3. Extend the CI gate to cover Edge Function entry points — `eslint.config.js:20-24` and `tsconfig.app.json` — before `platform-admin/index.ts` is written.

**No migration should be created, and no `supabase` command run, until PA-00's three deliverables are closed.**
