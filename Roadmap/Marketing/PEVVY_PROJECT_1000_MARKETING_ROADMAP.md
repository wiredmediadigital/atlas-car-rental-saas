# Pevvy Project 1000 Marketing Roadmap

Status: M1.4A-R1 is BLOCKED at the remote deployment-risk gate. The local provider correction, read-only integration assessment, and documentation handover are complete; independent GitHub CI, remote PR handover, staging, production, and publication remain unexecuted.

Product owner acceptance recorded: 2026-12-06. The reported M0 local implementation and validation results are accepted for Git/PR handoff only. This acceptance does not authorize staging or production deployment, country publication, merge, or M1 execution.

## Current phase status register

| Phase | Status |
|---|---|
| M0 | COMPLETE LOCALLY; staging/production/publication NOT AUTHORIZED |
| M1 | LOCAL IMPLEMENTATION COMPLETE; release gates open |
| M1.1 | LOCAL IMPLEMENTATION COMPLETE; deployment/publication gates open |
| M1.2 | LOCAL IMPLEMENTATION COMPLETE; technical acceptance partial |
| M1.2A | LOCAL TECHNICAL ACCEPTANCE PARTIAL |
| M1.3 | OWNER-CONFIRMED 10/10; comprehensive visual evidence open |
| M1.4A | BLOCKED at remote deployment-risk gate |
| M1.4A-R1 | BLOCKED; no push, PR, CI, staging, production, or publication |
| M1.4B | PREPARED ONLY; NOT AUTHORIZED and NOT EXECUTED |
| M1.4C | NOT AUTHORIZED and NOT EXECUTED |
| M2-M8 | NOT EXECUTED |

## Governing records

- [x] Establish canonical Version 2.1 prompt: `Roadmap/Prompts/MARKETING_M0_INTERNATIONAL_FOUNDATION_V2.1.md`.
- [x] Archive superseded Version 2.0: `Roadmap/Prompts/Archive/Marketing/MARKETING_M0_V2.0_SUPERSEDED.txt`.
- [x] Record supersession and source/replacement hashes: `Roadmap/Prompts/Archive/Marketing/MARKETING_PROMPT_SUPERSESSION_REGISTER.md`.
- [x] Record governance remediation: `Roadmap/Reports/MARKETING_M0_V2.1_GOVERNANCE_REMEDIATION_REPORT.md`.
- [x] Record M0A audit and architecture: `Roadmap/Reports/MARKETING_M0A_AUDIT_AND_ARCHITECTURE_REPORT.md`.
- [x] Record international architecture: `Roadmap/Marketing/Architecture/INTERNATIONAL_MARKETING_ARCHITECTURE.md`.

## M0A — audit and architecture

- [x] Inspect repository state, branch, worktrees, governance, and protected primary checkout.
- [x] Identify the marketing application, public routing, rendering strategy, homepage, footer, FAQ, pricing, and reusable components.
- [x] Identify current SEO metadata, robots, sitemap, canonical, analytics, and deployment evidence.
- [x] Establish a lightweight claims register with evidence and qualified/unverified boundaries.
- [x] Define the 30-country registry, language separation, route convention, publication controls, and metadata architecture.
- [x] Complete M0A documentation gate.

M0A evidence limitation: the baseline `npm run verify` run reached 3,795 passing tests but exited with two Vitest worker-start errors. Staging and production evidence were not requested or obtained.

## M0B — safe foundational implementation

- [x] Implement exactly 30 typed country registry entries, all `DRAFT`.
- [x] Implement schema validation for country identifiers, slugs, languages, content, and ownership fields.
- [x] Implement the reusable country landing template using existing marketing primitives.
- [x] Implement English country route foundation: `/car-rental-software/{country-slug}`.
- [x] Reserve and validate localized route shape: `/{language-code}/car-rental-software/{country-slug}`.
- [x] Implement publication-state and language-approval checks.
- [x] Implement direct-slug restrictions and not-found/non-public behavior.
- [x] Implement route metadata, canonical, hreflang, x-default, and noindex/X-Robots policy.
- [x] Implement published-only sitemap and directory/navigation helpers.
- [x] Document the complete 30-country keyword framework.
- [x] Create country content and claims templates without changing the existing homepage.
- [x] Create readiness/compliance ownership records.
- [x] Add focused local tests for registry, routing, metadata, publication, sitemap, and pricing preservation.
- [x] Complete the M0B implementation gate; local mandatory checks pass.

## M0C — validation and owner package

- [x] Validate registry count and schema.
- [x] Validate all publication states, direct access, preview behavior, 404 behavior, and transitions through local fixtures/source controls.
- [x] Validate language-specific approval, canonical/hreflang, noindex/X-Robots, sitemap, nav, and cache behavior through local tests/helpers.
- [x] Validate homepage regression, existing pricing, CTA destinations, and auth boundaries.
- [x] Run focused tests, typecheck, lint, format check, and local build; document warnings and limitations.
- [ ] Perform browser visual validation of the existing homepage and non-public country fixtures; not run in this local package.
- [x] Review the Git diff and verify no unauthorized production/staging changes.
- [x] Produce `MARKETING_M0B_FOUNDATION_IMPLEMENTATION_REPORT.md`.
- [x] Produce `MARKETING_M0C_VALIDATION_AND_ACCEPTANCE_REPORT.md`.
- [x] Produce `MARKETING_M0_MASTER_COMPLETION_REPORT.md`.
- [x] Record product-owner acceptance of the reported M0 local implementation and validation package for Git/PR handoff only; staging, production, merge, publication, and M1 execution remain unauthorized.

## Gates and dependencies

| Gate | Depends on | Status |
|---|---|---|
| M0A | Governance consolidation and local audit | COMPLETE |
| M0B | M0A artifacts and no safety blocker | COMPLETE LOCALLY |
| M0C | M0B implementation | COMPLETE LOCALLY; browser evidence remains separate |
| Owner acceptance | M0C package and explicit owner review | OWNER-CONFIRMED for Git/PR handoff only |
| Staging | Separate approval and credentials/evidence | NOT AUTHORIZED |
| Production/publication | Explicit product owner authorization | NOT AUTHORIZED |

## M1 — priority country landing pages

- [x] Create the isolated branch `marketing/m1-priority-country-pages` from the validated M0 commit.
- [x] Implement 10 substantive English priority-country landing page configurations using reusable architecture.
- [x] Implement controlled development-only country preview routes and the `/countries` directory.
- [x] Add unique SEO configurations and country-specific FAQ sets for all 10 priority countries.
- [x] Preserve the existing homepage, pricing, billing, authentication, core product, and M0 publication controls.
- [x] Validate with `npm run verify`: 178 test files and 3,842 passing tests; build passed; 0 lint errors and 12 known warnings.
- [x] Confirm the production artifact excludes preview route markers.
- [ ] Capture browser screenshots for all 10 pages and the directory at desktop and mobile widths; browser automation was unavailable in this execution environment.
- [ ] Obtain product-owner visual acceptance.
- [ ] Complete country-specific commercial, language, legal, privacy, payment, tax, and SEO publication reviews.
- [ ] Push, create a PR, merge, deploy, or publish; these actions are outside the M1 local implementation authorization.

M1 status: **LOCAL IMPLEMENTATION COMPLETE; OWNER VISUAL ACCEPTANCE PENDING.**

## M1.1 — marketing expansion, architecture correction, and SEO optimization

- [x] Validate product capability boundaries and record the leasing future-opportunity decision.
- [x] Broaden homepage positioning to vehicle rental and fleet management while preserving the existing visual system, pricing component, CTA destinations, authentication, billing, and core product routes.
- [x] Revise all 10 M1 country previews with vehicle and business categories, country-specific content, and existing publication controls.
- [x] Implement configuration-driven industry solution architecture with 12 DRAFT/noindex solution previews.
- [x] Add the `/solutions` development-only directory and keep preview links out of public production navigation and artifacts.
- [x] Add development-only solution navigation/footer integration and preserve the existing `/car-rental-software/{country-slug}` country canonical recommendation.
- [x] Isolate public marketing rendering from Supabase configuration failures with a static unauthenticated provider; keep protected routes on the existing configuration/authentication path.
- [x] Validate missing configuration, pricing/network failure handling, protected-route configuration enforcement, publication filtering, metadata, and synthetic prerender manifest behavior.
- [x] Record the current Vite client-rendered/static-hosting SEO limitation and add a publication-aware prerender manifest integration point without generating drafts.
- [ ] Capture browser screenshots and obtain product-owner visual acceptance; Firefox headless capture was attempted but did not complete in this environment.
- [ ] Validate prerender integration against the production Hostinger deployment path and obtain release authorization.
- [ ] Push, create a PR, merge, deploy, publish, or begin M2/M3; these remain outside this local M1.1 execution.

M1.1 status: **LOCAL IMPLEMENTATION COMPLETE; VISUAL, DEPLOYMENT, PUBLICATION, AND OWNER RELEASE GATES REMAIN OPEN.**

## M1.2 — technical completion and unified marketing navigation

- [x] Complete provider-isolation and route-aware configuration-gate correction.
- [x] Record pricing resilience behavior without changing Stripe, billing, or plan values.
- [x] Implement multilingual eligibility-aware canonical, hreflang, x-default, and compatibility route helpers.
- [x] Implement Vite-compatible publication-gated prerendering, substantive homepage HTML, noindex SPA fallback, sitemap/robots, and structured data.
- [x] Audit the production artifact and isolate development-only preview navigation imports.
- [x] Consolidate one shared marketing header, footer, and navigation model across homepage, directories, country previews, and solution previews.
- [x] Add accessible desktop dropdowns and mobile navigation with registry-driven development previews and production publication filtering.
- [x] Preserve all 30 countries and 12 solutions as `DRAFT` and non-indexable.
- [x] Add M1.2 implementation, validation, navigation, artifact, master, prompt, and ledger records.
- [ ] Resolve the local Vitest worker-start environment contention and complete a clean full regression run.
- [ ] Capture browser screenshots and obtain product-owner visual acceptance.
- [ ] Validate the static rewrite/prerender behavior on the authorized Hostinger path.
- [ ] Obtain separate staging, production, merge, deployment, and publication authorization.

M1.2 status: **LOCAL IMPLEMENTATION COMPLETE; M1.2A TECHNICAL ACCEPTANCE PARTIAL.**

## M1.2A — final regression remediation and technical release readiness

- [x] Record product-owner acceptance as OWNER-CONFIRMED 10/10; design freeze accepted.
- [x] Reconcile the 30-country registry and confirm every country remains DRAFT and non-indexable.
- [x] Execute all 12 affected regression suites; recover the help-search suite with a single-thread worker command.
- [ ] Establish a clean default full regression run with no infrastructure errors. The final default run is reconciled as 170 completed test files, 3,277 passing tests, 0 assertion failures, and 15 worker-start infrastructure errors; the gate remains PARTIAL.
- [x] Validate provider isolation, public/authenticated route boundaries, pricing preservation, artifact markers, SEO metadata, sitemap, robots, canonical, hreflang, and prerender controls locally.
- [x] Confirm no source changes touched authentication, billing, database, RLS, customer data, or deployment workflows.
- [x] Create the eleven mandatory M1.2A reports and authoritative Version 2.0 acceptance prompt copy.
- [ ] Complete browser accessibility/screenshots and hosted Hostinger/LiteSpeed validation.
- [ ] Obtain separate staging/release authorization; no push, merge, deployment, publication, or M1 execution is authorized.

M1.2A status: **LOCAL TECHNICAL ACCEPTANCE PARTIAL; REMAINING VALIDATION REQUIRED.**

## M1.3 — owner-confirmed marketing experience

- [x] Record product-owner confirmation of the reported M1.2 navigation/design criteria: 10/10.
- [ ] Complete comprehensive browser visual/accessibility evidence and route matrix.
- [ ] Keep design freeze in force unless a verified defect requires a separately approved correction.

M1.3 status: **OWNER-CONFIRMED 10/10; COMPREHENSIVE VISUAL EVIDENCE REMAINS OPEN.**

## M1.4A — controlled GitHub CI validation and release preparation

- [x] Verify the current feature branch, M1.2A baseline, M0 branch, M0 PR #2, ancestry, remotes, workflow triggers, protections, rulesets, environments, hooks, and visible deployment records.
- [x] Determine that M0 remains unmerged and that the correct proposed PR base is the stacked M0 branch.
- [x] Reproduce the valid-configuration homepage auth-restoration loading defect and correct it narrowly at `/` with a regression test; preserve protected routes and existing authentication flows.
- [x] Prepare the canonical URL recommendation without activating redirects or changing publication behavior.
- [x] Generate a fresh local production build and artifact identity record.
- [x] Correct the verified Help Centre indexing regression and router-hash Pricing navigation defect; add focused regression coverage.
- [x] Reconcile the final scoped local regression as 20 test files and 258 passing tests without double-counting supplemental focused tests.
- [x] Investigate browser tooling and preserve actual partial loading-state evidence without fabricating visual acceptance.
- [x] Prepare the M1.4B staging deployment and validation runbook.
- [ ] Establish Hostinger's effective branch/PR-preview exclusions. A Hostinger preview bot comment proves external builds occur on M0 branch pushes, but the settings do not establish safety for the M1 push or stacked draft PR.
- [ ] Push the feature branch, create the stacked draft PR, and run independent GitHub CI; blocked by the deployment-risk gate.

M1.4A status: **BLOCKED — REMOTE WRITE AND INDEPENDENT CI REQUIRE HOSTINGER DEPLOYMENT-RISK EVIDENCE.**

## M1.4A-R1 — Hostinger verification and CI resumption

- [x] Record owner-confirmed production and staging hostnames and four owner-supplied Hostinger observations.
- [x] Record current branch, HEAD, clean worktree, remote refs, absent remote M1 branch, no upstream, and no M1 PR/CI.
- [x] Inspect the CI-only Verify workflow and the guarded origin/staging build contract read-only.
- [x] Complete the core-product/marketing ancestry and shared-surface assessment.
- [x] Update the M1.4B runbook with the authoritative staging hostname, endpoint/ref, dist-staging contract, provenance, and branch-restoration rollback.
- [ ] Establish effective Hostinger branch/PR-preview filters, webhook behavior, and preview backend isolation; BLOCKED by unavailable authorized evidence.
- [ ] Push M1, create the stacked draft PR to M0, and dispatch CI; NOT AUTHORIZED and NOT EXECUTED.
- [ ] Establish complete regression, hosted browser acceptance, CI artifact identity, and staging validation.

M1.4A-R1 status: **BLOCKED — deployment-safety evidence remains insufficient for remote writes.**

## M1.4B — staging deployment and validation

- [ ] Obtain explicit staging/release authorization.
- [ ] Validate artifact identity, rewrites, deep links, cache behavior, auth/network failure states, hosted tenant isolation, and rollback readiness on authorized staging.
- [ ] Review country legal, language, commercial, payment, tax, privacy, and publication gates.
- [ ] Push or create a PR only after workflow/deployment risk is rechecked and authorization is separately granted.

M1.4B status: **PREPARED ONLY — NOT AUTHORIZED / NOT EXECUTED.**

## M1.4C — production release and publication

- [ ] Obtain product-owner and release-owner authorization.
- [ ] Validate the exact staging candidate and hosted artifact identity.
- [ ] Approve canonical redirects separately before any activation.
- [ ] Release production only after staging acceptance and rollback readiness.
- [ ] Publish only explicitly approved country and solution content; current 30 countries and 12 solutions remain DRAFT.

M1.4C status: **NOT AUTHORIZED / NOT EXECUTED.**

## Future phases M2-M8

M2 through M8 remain preserved and **NOT EXECUTED**. No lead-generation expansion, additional country waves, specialized-solution expansion, content program, international sales infrastructure, or scale-to-1,000 execution was started in M1.4A.

## Non-negotiable preservation rules

- Preserve the existing homepage headline, sections, CTA destinations, and public pricing behavior.
- Preserve `$59`, `$119`, and `$199`; do not audit, reconcile, or modify pricing or Stripe configuration in M0.
- Do not modify authentication, billing, tenant isolation, customer data, or authenticated workflows.
- Do not publish country pages, deploy, change DNS, purge production caches, or create analytics infrastructure.
- Treat every translated country variant as requiring its own approval and evidence.

