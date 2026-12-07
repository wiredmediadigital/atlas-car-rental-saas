# PEVVY GLOBAL EXPANSION — PROJECT 1000

# PROMPT M1.4A — CONTROLLED GITHUB CI VALIDATION AND RELEASE PREPARATION

**Version:** 1.0  
**Date:** December 6, 2026  
**Execution agent:** Codex  
**Product:** Pevvy  
**Company:** Adera Labs Inc

## 1. Executive directive

Complete independent GitHub CI validation of the existing Pevvy marketing implementation.

M1.2A has concluded with:

**LOCAL TECHNICAL ACCEPTANCE — PARTIAL — REMAINING VALIDATION REQUIRED**

Do not repeat M0, M1, M1.1, M1.2 or completed M1.2A implementation work.

Do not redesign accepted marketing components.

The objective is to establish reliable complete regression coverage using an independent CI environment, resolve outstanding local release-preparation issues and prepare the implementation for separately authorized staging validation.

This prompt authorizes conditional feature-branch push and draft pull request creation only after deployment-risk verification.

It does not authorize merge, staging deployment, production deployment or publication.

## 2. Repository and workspace

Repository:

`https://github.com/wiredmediadigital/atlas-car-rental-saas`

Primary workspace:

`E:\pevvy-car-rental-saas-main`

Implementation branch:

`marketing/m1-priority-country-pages`

Isolated worktree:

`E:\pevvy-car-rental-saas-main\.superpowers\worktrees\marketing-m1-priority-country-pages`

M1.2A acceptance commit:

`a248c1aceb190a8fde54054a0729dd40dfe5d7fb`

Historical M1.2A artifact source revision:

`9347e173e93f07d17f89d81c947024acacf04edf`

Existing M0 draft PR:

`https://github.com/wiredmediadigital/atlas-car-rental-saas/pull/2`

Verify the actual latest HEAD, including the documentation-only follow-up commit.

Do not reset to historical commits.

## 3. Mandatory baseline review

Read all 11 M1.2A reports and the current Project 1000 roadmap.

Verify the reported repository state.

The established baseline includes:

- 10/10 product-owner acceptance.
- Accepted marketing design freeze.
- 10 country landing pages.
- 12 industry solution pages.
- Country directory.
- Solutions directory.
- Shared marketing header and footer.
- Actual local HTML prerendering.
- Publication-aware sitemap infrastructure.
- Successful formatting.
- Successful lint with 12 existing warnings.
- Successful TypeScript validation.
- Successful local production build.
- Successful local artifact inspection.
- Partial full regression execution.
- Unverified hosted environment compatibility.

Do not misrepresent partial validation as full acceptance.

## 4. Preserve owner acceptance

The product owner has accepted:

- Homepage Solutions and Countries navigation.
- Pricing navigation.
- Solutions dropdown.
- Countries dropdown.
- Truck and exotic rental pages.
- Consistent marketing navigation.
- Footer links.
- Mobile navigation.
- Existing pricing.
- Sign-in and registration links.

Record the acceptance as OWNER-CONFIRMED 10/10.

Do not repeat the accepted design exercise.

Only make changes required to correct verified technical, security, accessibility or regression defects.

## 5. Git and deployment-risk preflight

Before any remote write operation, inspect:

- Current Git branch.
- Actual current HEAD.
- Worktree status.
- Remote URL.
- Remote main branch.
- M0 draft PR #2 status.
- M0 branch ancestry.
- M1 branch ancestry.
- Branch divergence.
- Existing pull requests.
- Repository GitHub Actions workflows.
- Branch protections.
- GitHub rulesets.
- Deployment environments.
- Deployment triggers.
- Repository webhooks and integrations, where authorized and visible.
- Hostinger automatic deployment configuration, where authorized and visible.

Determine whether any of the following could trigger deployment:

- Feature-branch push.
- Draft pull request creation.
- Pull request synchronization.
- GitHub Actions workflow execution.
- External Hostinger integration.
- Repository webhook execution.

Main is an established production deployment boundary.

Do not assume that draft PR status prevents workflow execution or deployment.

If deployment safety cannot be established, stop before remote writes and report the exact missing evidence.

Do not expose credentials or webhook secrets.

## 6. Determine correct pull request strategy

The M1 implementation was originally stacked on the M0 implementation.

Inspect whether M0 has been merged.

If M0 remains unmerged:

- Evaluate a stacked draft PR targeting the appropriate M0 branch.
- Ensure the PR isolates M1-related changes.
- Verify the selected base triggers the required CI checks.

If M0 has already been merged:

- Evaluate a draft PR targeting main.
- Confirm that creating the PR does not trigger deployment.

Do not modify M0 PR #2.

Do not rebase, force-push or rewrite shared history without separate authorization.

Document the selected PR base and justification.

If the existing CI workflow does not support the safe stacked PR strategy, report the limitation and propose an authorized CI-only alternative.

## 7. Conditional GitHub authorization

Only after the deployment-risk preflight passes:

- Push the existing M1 feature branch.
- Configure its upstream.
- Create a draft pull request.
- Record the PR number and URL.
- Trigger or observe the existing verification workflow.
- Collect GitHub Actions results.

Do not mark the PR ready for review.

Do not enable auto-merge.

Do not approve or merge the PR.

Do not push to main.

Do not create release tags.

Do not deploy.

## 8. Independent full regression validation

The previous local execution recorded:

- 170 completed test files.
- 3,277 passing tests.
- Zero assertion failures in completed tests.
- 15 worker-start infrastructure errors.

All 12 previously affected suites were recovered through individual execution and differential worker configurations.

The local workstation reported approximately 91% CPU utilization, 6.2 GB available physical memory out of 32.7 GB and numerous Node.js processes.

Do not repeat the same resource-intensive local execution without a justified reason.

Use the existing GitHub CI verification workflow to establish complete independent coverage.

Verify:

- Formatting.
- ESLint.
- TypeScript.
- Complete test inventory.
- Full regression execution.
- Production build.
- Existing security checks.

Record:

- CI run ID.
- CI run URL.
- Runner environment.
- Tested commit SHA.
- Exact test command.
- Expected test files.
- Executed test files.
- Passing tests.
- Failed tests.
- Skipped tests.
- Infrastructure errors.
- Build result.

Do not count focused tests twice.

Do not combine results from different source revisions into an unsupported final PASS.

## 9. CI failure handling

If GitHub CI reports failures:

Classify each failure as:

- Application assertion failure.
- Test contract failure.
- Worker infrastructure failure.
- Dependency installation failure.
- Environment configuration failure.
- Build failure.
- Security failure.
- Other verified failure.

Correct only verified defects within the authorized scope.

Do not remove, skip or weaken tests.

Do not indiscriminately increase timeouts.

If worker resource constraints persist in GitHub CI, evaluate deterministic low-parallelism execution or non-overlapping test batches.

Do not modify shared deployment workflows or CI infrastructure without separate authorization.

If an alternative CI configuration is required, prepare the proposal and stop at that authorization boundary.

A complete clean test run or fully reconciled non-overlapping coverage is required for regression acceptance.

## 10. Canonical URL decision package

The current local routing model contains:

`/car-rental-software/:country`

and:

`/vehicle-rental-software/:country`

Prepare the recommended authoritative structure:

`/vehicle-rental-software/{country-slug}`

Preserve industry-specific solution routes.

Prepare a compatibility and permanent redirect strategy for eligible legacy country URLs.

The strategy must ensure:

- One authoritative canonical URL per country page.
- No duplicate indexable country URLs.
- Consistent internal links.
- Consistent sitemap URLs.
- Consistent metadata.
- Publication-aware redirects.
- No exposure of unpublished pages.
- Multilingual compatibility.

Do not activate production redirects.

Document the exact proposed changes for product-owner approval.

Do not treat the recommended URL structure as already approved.

## 11. Marketing provider isolation

The M1.2A report identifies a remaining limitation:

A valid-configuration homepage still uses the existing AuthProvider/session path, and a hung authentication request may leave the application loading.

Investigate this specific limitation.

Where a narrowly scoped correction can be implemented safely, ensure static marketing content does not wait indefinitely for backend authentication.

Preserve:

- Existing authenticated session behaviour.
- Sign-in.
- Registration.
- Authentication callbacks.
- MFA.
- Protected application routes.
- Tenant isolation.
- Public booking functionality.
- Existing database configuration safeguards.

Review the public route allowlist path-shape limitation.

Do not broaden public access to protected routes.

Do not introduce fake authentication, bypasses or mock credentials into production code.

If safe remediation requires material authentication architecture changes, document the blocker rather than performing an unauthorized refactor.

Validate any corrective changes before including them in the draft PR.

## 12. Pricing preservation

Preserve existing pricing:

- Starter: $59, up to 5 vehicles.
- Pro: $119, up to 20 vehicles.
- Business: $199, up to 50 vehicles.
- Enterprise: Talk to Sales.

Preserve existing billing currency, annual pricing, trial, entitlements and Stripe integration.

The existing pricing implementation fails safely but may not display pricing during backend outages.

Retain this as a documented limitation pending hosted validation.

Do not introduce conflicting hardcoded prices.

Do not modify billing architecture, Stripe or pricing databases.

## 13. Browser evidence preparation

Investigate browser automation availability.

Where safely feasible, use existing installed Chrome or Edge through isolated browser automation tooling.

Do not unnecessarily modify the application dependency tree.

Capture desktop and mobile screenshots of:

- Homepage.
- Country directory.
- Solutions directory.
- All 10 country pages.
- All 12 industry solution pages.
- Shared navigation.
- Solutions dropdown.
- Countries dropdown.
- Mobile navigation.
- Footer.

Record actual rendered content and browser console errors.

Save evidence under:

`Roadmap/Marketing/QualityAssurance/M1.4A/`

Preserve the owner-confirmed 10/10 acceptance.

If comprehensive browser automation remains unavailable, document the precise blocker and defer the outstanding browser matrix to M1.4B.

Do not fabricate evidence.

## 14. Production artifact identity

Generate or obtain the production build associated with the final successfully validated source revision.

Inspect:

- Prerendered homepage.
- SPA fallback.
- Sitemap.
- Robots directives.
- Structured data.
- Static assets.
- Draft route exclusion.
- Preview route exclusion.
- Synthetic fixture exclusion.
- Sensitive credential exclusion.

Record artifact hashes and the exact source commit.

Reconcile the historical artifact revision with the final validated revision.

Do not represent a historical artifact as the final release artifact without establishing equivalence.

Do not deploy the artifact.

## 15. Publication governance

All 30 country entries must remain DRAFT and non-indexable.

All 12 industry solution entries must remain DRAFT and non-indexable.

Preserve the two deferred leasing opportunities.

Do not publish country or solution content.

Do not enable search-engine indexing of draft pages.

Do not introduce unsupported leasing or other product claims.

Preserve all existing publication eligibility controls.

## 16. Prepare M1.4B staging plan

Prepare a separate staging deployment and validation runbook.

Identify:

- Proposed staging hostname.
- Authorized staging hosting target.
- Staging Supabase environment.
- Required environment configuration.
- Artifact deployment procedure.
- Deployment isolation from production.
- Rollback procedure.
- Hostinger/LiteSpeed rewrite validation.
- Static HTML resolution.
- Direct deep-link behaviour.
- Browser refresh behaviour.
- Cache-control behaviour.
- Actual HTTP status codes.
- SEO metadata verification.
- Authentication validation.
- Registration validation.
- Tenant isolation validation using authorized test accounts.
- Backend outage simulation.
- Pricing failure behaviour.
- Browser accessibility validation.
- Draft content exclusion.

Do not use production customer data for testing.

Do not create or modify staging infrastructure during M1.4A.

Do not deploy to staging.

Document the exact authorization and configuration required for M1.4B.

## 17. Mandatory reports

Save this prompt as:

`Roadmap/Prompts/MARKETING_M1_4A_CONTROLLED_GITHUB_CI_VALIDATION.md`

Create:

1. `MARKETING_M1_4A_GIT_AND_DEPLOYMENT_RISK_REPORT.md`
2. `MARKETING_M1_4A_PULL_REQUEST_HANDOVER_REPORT.md`
3. `MARKETING_M1_4A_GITHUB_CI_VALIDATION_REPORT.md`
4. `MARKETING_M1_4A_TEST_COVERAGE_RECONCILIATION.md`
5. `MARKETING_M1_4A_CANONICAL_URL_DECISION_REPORT.md`
6. `MARKETING_M1_4A_PROVIDER_ISOLATION_REPORT.md`
7. `MARKETING_M1_4A_BROWSER_VALIDATION_REPORT.md`
8. `MARKETING_M1_4A_PRODUCTION_ARTIFACT_IDENTITY_REPORT.md`
9. `MARKETING_M1_4B_STAGING_DEPLOYMENT_RUNBOOK.md`
10. `MARKETING_M1_4A_MASTER_COMPLETION_REPORT.md`

Save all reports to:

`E:\pevvy-car-rental-saas-main\Roadmap\Reports`

Preserve version-controlled copies inside the isolated worktree.

Update:

`Roadmap/Marketing/PEVVY_PROJECT_1000_MARKETING_ROADMAP.md`

Preserve existing reports and historical evidence.

## 18. Final acceptance matrix

Report actual results for:

- Owner acceptance: OWNER-CONFIRMED 10/10.
- Design freeze preservation.
- Git deployment-risk verification.
- Correct PR base.
- Feature-branch push.
- Draft PR creation.
- GitHub CI execution.
- Complete regression coverage.
- Assertion failures.
- Worker infrastructure errors.
- Formatting.
- Lint.
- TypeScript.
- Production build.
- Artifact identity.
- Provider isolation.
- Pricing preservation.
- Canonical URL decision.
- Browser evidence.
- Publication governance.
- Staging runbook.
- Remaining release blockers.

Use PASS, FAIL, PARTIAL, BLOCKED, UNVERIFIED, OWNER-CONFIRMED, LOCAL-ONLY or NOT AUTHORIZED.

Do not declare complete technical acceptance without complete regression evidence.

## 19. Absolute restrictions

Do not:

- Merge into main.
- Push to main.
- Modify M0 PR #2.
- Enable auto-merge.
- Force-push.
- Delete branches or worktrees.
- Modify production deployment configuration.
- Deploy to staging.
- Deploy to production.
- Publish country pages.
- Publish industry solution pages.
- Modify production databases.
- Modify database schemas.
- Modify RLS policies.
- Modify Stripe.
- Change pricing.
- Modify DNS.
- Modify live Hostinger configuration.
- Redesign accepted marketing components.
- Execute M2 or later marketing expansion phases.

Remote feature-branch push and draft PR creation are conditional on successful deployment-risk verification.

## 20. Final verdict and stop condition

Select the verdict supported by actual evidence:

**M1.4A — CI VALIDATION PASS — READY FOR SEPARATE STAGING AUTHORIZATION**

OR

**M1.4A — PARTIAL — REMAINING VALIDATION REQUIRED**

OR

**M1.4A — BLOCKED — MATERIAL ISSUES REQUIRE RESOLUTION**

Provide:

- Final branch.
- Final commit SHA.
- Draft PR number and URL.
- GitHub CI run URL.
- Complete regression results.
- Production build result.
- Artifact identity.
- Outstanding technical limitations.
- Proposed staging target.
- Required next authorization.

Execute independent authorized work packages autonomously.

Do not automatically advance to M1.4B.

Stop and await product-owner staging authorization.

# END OF PROMPT M1.4A

