# PEVVY GLOBAL EXPANSION — PROJECT 1000

# PROMPT M1.2A — FINAL REGRESSION REMEDIATION, PRODUCT OWNER ACCEPTANCE AND TECHNICAL RELEASE READINESS

**Version:** 2.0 — Consolidated  
**Date:** December 6, 2026  
**Product:** Pevvy  
**Company:** Adera Labs Inc  
**Execution agent:** Codex  
**Execution scope:** Local technical remediation, validation and release preparation  
**Staging deployment:** NOT AUTHORIZED  
**Production deployment:** NOT AUTHORIZED  
**Publication:** NOT AUTHORIZED

---

## 1. EXECUTIVE DIRECTIVE

Complete the remaining technical validation and remediation requirements arising from the M1.2 marketing implementation.

The product owner has reviewed the revised marketing website and confirmed acceptance of all 10 submitted functional and visual review requirements.

Do not repeat completed marketing implementation work.

Do not redesign accepted marketing components.

The objective of this phase is to establish a technically validated, regression-tested, SEO-ready marketing implementation that can subsequently proceed to controlled staging and release authorization.

This directive supersedes the previous M1.2A prompt and product-owner acceptance addendum.

Execute all independent authorized stages autonomously without unnecessary interruptions.

Stop only when a material security, architectural, environmental or authorization blocker prevents safe continuation.

---

## 2. REPOSITORY AND WORKSPACE

Repository:

`https://github.com/wiredmediadigital/atlas-car-rental-saas`

Primary workspace:

`E:\pevvy-car-rental-saas-main`

Current implementation branch:

`marketing/m1-priority-country-pages`

Isolated worktree:

`E:\pevvy-car-rental-saas-main\.superpowers\worktrees\marketing-m1-priority-country-pages`

Existing M0 draft Pull Request:

`https://github.com/wiredmediadigital/atlas-car-rental-saas/pull/2`

Historical M1 implementation commit:

`748b0825aed34b5136350f9f1f7125326c078552`

Verify the actual current HEAD before execution.

Do not reset the branch to the historical M1 commit.

Preserve all completed M1.1 and M1.2 implementation changes.

Do not modify unrelated worktrees or user changes.

---

## 3. MANDATORY PRE-EXECUTION REVIEW

Read the existing marketing roadmap and relevant implementation reports, including:

- MARKETING_M1_MASTER_COMPLETION_REPORT.md
- MARKETING_M1_1_MASTER_COMPLETION_REPORT.md
- MARKETING_M1_1_DATABASE_DEPENDENCY_REPORT.md
- MARKETING_M1_1_SEO_RENDERING_REPORT.md
- MARKETING_M1_1_INDUSTRY_SOLUTIONS_REPORT.md
- MARKETING_M1_2_MASTER_COMPLETION_REPORT.md
- MARKETING_M1_2_FULL_REGRESSION_REPORT.md
- MARKETING_M1_2_UNIFIED_NAVIGATION_REPORT.md
- Existing provider isolation reports.
- Existing pricing resilience reports.
- Existing canonical URL reports.
- Existing prerender implementation reports.
- Existing production artifact audit reports.
- Existing visual validation reports.
- Existing product capability and leasing assessments.

Identify any missing reports.

Do not assume that a reported implementation has been fully validated.

Inspect actual source code, test evidence and generated artifacts.

---

## 4. ESTABLISHED IMPLEMENTATION BASELINE

The existing marketing implementation includes:

| Deliverable | Quantity |
|---|---:|
| Revised homepage | 1 |
| Country directory | 1 |
| Solutions directory | 1 |
| Revised country landing pages | 10 |
| Industry solution pages | 12 |
| Total marketing page footprint | 25 |
| Country registry entries | 30 |
| Deferred leasing opportunities | 2 |

Additional completed implementation work includes:

- Expanded vehicle rental and fleet management positioning.
- Shared marketing header.
- Shared marketing footer.
- Unified navigation configuration.
- Solutions dropdown.
- Countries dropdown.
- Responsive mobile navigation.
- Route-aware marketing provider isolation.
- Publication-aware prerendering.
- Canonical and multilingual URL handling.
- Sitemap infrastructure.
- Structured data infrastructure.
- Production artifact audit controls.

Preserve these implementations.

Do not introduce additional country or industry solution pages during this phase.

---

## 5. FORMAL PRODUCT OWNER ACCEPTANCE

The product owner manually reviewed the revised marketing website on December 6, 2026.

The following requirements have been explicitly accepted:

- [x] Homepage shows Solutions and Countries.
- [x] Pricing remains visible in the navigation.
- [x] Solutions dropdown opens correctly.
- [x] Countries dropdown opens correctly.
- [x] Truck and exotic rental pages open correctly.
- [x] Navigation remains consistent across pages.
- [x] Footer links work correctly.
- [x] Mobile navigation works correctly.
- [x] Existing pricing is unchanged.
- [x] Sign-in and registration links work.

**Acceptance result: 10/10 — OWNER-CONFIRMED PASS.**

Record this acceptance in the project governance documentation.

Do not request the product owner to repeat the same acceptance exercise unless a subsequent material change invalidates the reviewed functionality.

This acceptance applies specifically to the 10 confirmed requirements.

It does not constitute:

- Comprehensive individual acceptance of all 25 marketing pages.
- Automated browser testing.
- Full regression acceptance.
- Production infrastructure acceptance.
- Commercial or legal publication approval.
- Staging deployment authorization.
- Production deployment authorization.

---

## 6. ACCEPTED MARKETING DESIGN FREEZE

The existing reviewed marketing design is now subject to a design freeze.

Preserve:

- Homepage layout.
- Pevvy branding.
- Green and white visual design.
- Typography.
- Product illustrations.
- Shared marketing header.
- Shared marketing footer.
- Solutions dropdown.
- Countries dropdown.
- Mobile navigation.
- Pricing presentation.
- CTA destinations.
- Existing page structure.

Only modify accepted components where necessary to correct a verified:

- Functional defect.
- Accessibility defect.
- Security issue.
- Regression.
- Broken link.
- SEO implementation defect.
- Production compatibility issue.

Document any changes affecting owner-accepted functionality.

Do not undertake speculative redesigns.

---

## 7. FULL REGRESSION REMEDIATION

The previous M1.2 regression execution reported:

| Metric | Result |
|---|---:|
| Passing test files | 171 |
| Passing tests | 3,601 |
| Worker-start errors | 12 |
| Reported assertion failures in completed suites | 0 |
| Typecheck | PASS |
| Production build | PASS |
| Full regression acceptance | PARTIAL |

The previous execution used:

`npm run test -- --pool=threads --maxWorkers=1`

The reported worker-start errors were attributed to local machine resource constraints.

This explanation remains subject to verification.

Do not classify the full regression suite as passing until complete execution coverage has been established.

---

## 8. TEST INFRASTRUCTURE ROOT CAUSE INVESTIGATION

Inspect the local execution environment.

Review:

- Available physical memory.
- Available virtual memory.
- CPU utilization.
- Node.js version.
- Node.js process inventory.
- Vitest worker processes.
- Existing Vite development servers.
- Test runner configuration.
- Worker pool configuration.
- Worker startup resource requirements.
- Test isolation behaviour.
- Process contention.
- Potential orphaned test processes.
- Operating system resource limitations.

Identify whether the worker-start errors are attributable to:

- Memory pressure.
- CPU contention.
- Worker pool configuration.
- Test initialization.
- Application import behaviour.
- Test infrastructure defects.
- Other environmental conditions.

Use actual diagnostic evidence.

Do not terminate unrelated user processes.

Do not stop an active user development server without authorization.

Do not change production application behaviour merely to resolve test runner resource limitations.

Do not increase timeouts indiscriminately.

---

## 9. MANDATORY FAILED-SUITE RECOVERY

Independently execute the following 12 affected test suites:

1. `help-search.test.tsx`
2. `help-meta.test.tsx`
3. `help-routing.test.tsx`
4. `SignUpPage.test.tsx`
5. `SettingsPage.test.tsx`
6. `help-a11y.test.tsx`
7. `booking/components/request-form.test.tsx`
8. `EnrollFactorPage.test.tsx`
9. `CountryLandingPage.test.tsx`
10. `team.test.tsx`
11. `FinancingNewPage.test.tsx`
12. `AcceptInvitePage.test.tsx`

Resolve the actual file paths from the repository.

Use an appropriate supported Vitest execution configuration.

Prefer:

- Individual test execution where necessary.
- Small deterministic batches.
- Resource-appropriate worker counts.
- Supported fork or thread pools.
- Existing repository test conventions.

For every suite, record:

- File path.
- Exact execution command.
- Worker pool.
- Worker count.
- Execution duration.
- Number of tests passed.
- Number of tests failed.
- Number of tests skipped.
- Infrastructure errors.
- Final outcome.

Do not remove, skip or weaken tests.

Do not report unexecuted tests as passing.

If actual assertion failures are discovered, investigate and correct verified regressions within the authorized scope.

---

## 10. COMPLETE REGRESSION COVERAGE

After recovering the affected suites, attempt the complete repository verification process:

`npm run verify`

Inspect the existing package scripts before execution.

If a single full-suite run remains resource-limited, implement a deterministic, non-overlapping batch execution strategy.

The alternative execution strategy must establish:

- Complete expected test file inventory.
- Complete executed test file inventory.
- No omitted test files.
- No duplicate result counting.
- No unreported failures.
- No unreported skipped tests.
- No unresolved infrastructure errors.
- Consistent source revision across all test batches.

Record the actual source commit used for each validation run.

If source code changes during remediation, rerun all affected tests and ensure final acceptance evidence applies to the final source revision.

Clearly distinguish:

- Full single-run verification.
- Complete reconciled batched verification.
- Partial verification.
- Blocked verification.

Run and record:

- Formatting validation.
- ESLint validation.
- TypeScript typecheck.
- Complete test coverage execution.
- Production build.
- Production artifact audit.

Compare against the historical M1 baseline:

- 178 passing test files.
- 3,842 passing tests.
- Zero failed tests.
- Zero skipped tests.
- Zero lint errors.
- 12 pre-existing lint warnings.
- Successful production build.

Do not assume the final test count must equal the historical baseline. Reconcile additions, removals and modifications using repository evidence.

---

## 11. UNIFIED MARKETING NAVIGATION VERIFICATION

The product owner has accepted the unified marketing navigation.

Verify that one authoritative shared navigation configuration serves:

- Homepage.
- Country directory.
- All 10 country landing page previews.
- Solutions directory.
- All 12 industry solution previews.
- Compatible public marketing routes.

The accepted navigation order is:

**Pevvy logo → Features → Solutions → Operations → Insights → Countries → Pricing → Sign in → Start your agency**

Verify:

- One authoritative marketing header.
- One authoritative marketing footer.
- One shared navigation configuration.
- Shared desktop and mobile navigation.
- Registry-driven Solutions entries.
- Registry-driven Countries entries.
- Publication-aware navigation filtering.

Ensure both Solutions and Countries coexist in local development previews.

Do not create duplicate homepage, header or footer implementations.

Preserve the accepted design.

---

## 12. NAVIGATION AND ACCESSIBILITY TESTING

Verify the existing navigation implementation for:

- Desktop rendering.
- Tablet rendering.
- Mobile rendering.
- Dropdown opening and closing.
- Keyboard navigation.
- Tab order.
- Focus management.
- Escape-key dismissal.
- Outside-click dismissal.
- Accessible menu labels.
- Active navigation states.
- Horizontal overflow.
- Nested-route navigation.
- Homepage section anchors.
- Logo navigation.
- Pricing navigation.
- Sign-in navigation.
- Registration navigation.
- Footer links.

Confirm that Features, Operations, Insights and Pricing links resolve correctly when accessed from nested country or industry pages.

Confirm that development previews expose both marketing directories.

Confirm that production navigation excludes unpublished entries.

Do not redesign accepted navigation solely to satisfy aesthetic preferences.

---

## 13. MARKETING PROVIDER ISOLATION VERIFICATION

Review the actual implementation of:

- `src/App.tsx`
- `AppProviders`
- `PublicMarketingProviders`
- `AuthProvider`
- `isPublicMarketingPath()`
- Router initialization.
- Route-specific configuration enforcement.
- Shared marketing components.
- Supabase client initialization.
- Pricing dependencies.

Confirm that public static marketing content does not unnecessarily depend on Supabase authentication or database availability.

Validate the following scenarios:

| Scenario | Expected behaviour |
|---|---|
| Missing Supabase configuration | Static marketing content renders |
| Valid Supabase configuration | Marketing content renders |
| Supabase network requests blocked | Static marketing content remains available |
| Supabase authentication failure | Static marketing content remains available where appropriate |
| Direct marketing navigation | Correct marketing layout renders |
| Marketing to sign-in | Existing authentication flow initializes correctly |
| Marketing to registration | Existing registration flow initializes correctly |
| Protected route without configuration | Existing configuration safeguards remain enforced |
| Protected route without authentication | Existing authentication safeguards remain enforced |
| Existing authenticated session | Existing session behaviour remains intact |

Review every public route allowlist entry.

Pay particular attention to:

- Booking routes.
- Public booking forms.
- Help Centre routes.
- Legal routes.
- Registration entry points.
- Authentication callbacks.

Do not classify database-dependent booking functionality as database-independent static marketing content.

Use controlled local network interception or equivalent isolated testing.

Do not disrupt staging or production services.

---

## 14. AUTHENTICATION AND TENANT ISOLATION

Verify that marketing provider isolation has not weakened:

- Authentication.
- Authorization.
- Session handling.
- MFA enforcement.
- Agency registration.
- Invitation acceptance.
- Tenant isolation.
- Protected routes.
- Customer data access controls.
- Existing configuration validation.

Do not:

- Introduce mock authentication into production code.
- Introduce fake Supabase credentials.
- Bypass authorization.
- Modify row-level security policies.
- Modify database schemas.
- Expose protected data through marketing providers.

Record the evidence supporting preservation of existing security boundaries.

Do not claim tenant isolation is comprehensively verified solely because marketing component tests passed.

---

## 15. PRICING PRESERVATION AND RESILIENCE

The product owner has confirmed that existing pricing remains unchanged.

The authorized pricing baseline is:

| Plan | Monthly price | Fleet limit |
|---|---:|---|
| Starter | $59 | Up to 5 vehicles |
| Pro | $119 | Up to 20 vehicles |
| Business | $199 | Up to 50 vehicles |
| Enterprise | Talk to Sales | More than 50 vehicles |

Preserve:

- Existing billing currency.
- Existing annual pricing.
- Existing annual savings.
- Existing trial period.
- Existing subscription entitlements.
- Existing Stripe integration.
- Existing checkout behaviour.
- Existing billing calculations.

Inspect the existing public pricing function.

Determine whether pricing remains visible when:

- Supabase configuration is missing.
- Supabase network requests fail.
- The public pricing function fails.
- The pricing response is malformed.
- The pricing service is temporarily unavailable.

Where an authoritative and safely maintained pricing source exists, verify the implemented resilience mechanism.

Do not introduce a second conflicting pricing source.

Do not hardcode pricing independently of authoritative commercial configuration.

Do not change Stripe or billing architecture.

If pricing cannot safely remain visible during an outage, ensure the existing failure behaviour is safe and clearly documented.

Record pricing resilience as:

- VERIFIED.
- PARTIALLY VERIFIED.
- BLOCKED.
- DEFERRED.

Owner acceptance of normal pricing presentation does not establish outage resilience.

---

## 16. CANONICAL URL VERIFICATION

The historical country URL structure was:

`/car-rental-software/{country-slug}`

The preferred broader vehicle rental positioning is:

`/vehicle-rental-software/{country-slug}`

M1.2 reported implementation of canonical handling, multilingual eligibility and compatibility routes.

Inspect the actual implementation.

Establish and document:

- Current authoritative country canonical URL structure.
- Current industry solution canonical URL structure.
- Legacy route compatibility behaviour.
- Redirect requirements.
- Multilingual route conventions.
- Canonical metadata generation.
- Hreflang eligibility.
- Sitemap consistency.
- Internal link consistency.

Ensure that every eligible marketing page has one authoritative canonical URL.

Do not introduce duplicate indexable URLs.

Do not silently change the canonical architecture again.

If the implementation differs from the preferred structure, document the reason and obtain owner acceptance before release.

Preserve all development preview paths.

---

## 17. ACTUAL HTML PRERENDERING VALIDATION

M1.2 reported implementation of Vite-compatible, publication-gated prerendering.

Verify actual generated HTML.

Do not accept manifest generation alone as proof of completed prerendering.

Inspect the existing build pipeline and generated production artifacts.

Verify that eligible marketing HTML includes:

- Meaningful initial HTML content.
- Page-specific title.
- Meta description.
- Canonical URL.
- Appropriate robots directives.
- Open Graph metadata.
- Main page heading.
- Substantive marketing body content.
- Relevant internal links.
- Valid structured data where applicable.

Confirm that meaningful marketing content is available without executing client-side JavaScript.

Validate:

- Homepage initial HTML.
- Homepage indexability.
- Non-indexable SPA fallback.
- Eligible country HTML generation using isolated synthetic fixtures.
- Eligible industry solution HTML generation using isolated synthetic fixtures.
- Static asset references.
- Client-side hydration or initialization behaviour, as applicable.
- Existing application routing.

Do not migrate the application to Next.js.

Do not introduce a persistent Node.js production server.

Preserve the existing React, TypeScript and Vite architecture.

---

## 18. PUBLICATION GOVERNANCE VERIFICATION

All 30 actual country registry entries must remain:

- `DRAFT`
- Non-indexable.
- Unpublished.

All 12 actual industry solution entries must remain:

- `DRAFT`
- Non-indexable.
- Unpublished.

The two leasing opportunities must remain deferred unless existing capability evidence and separate authorization establish otherwise.

Verify:

- Draft route exclusion.
- Review-state route exclusion.
- Approved-but-unpublished route exclusion.
- Suspended route exclusion.
- Archived route exclusion.
- Development preview isolation.
- Sitemap filtering.
- Navigation filtering.
- Prerender filtering.
- Canonical eligibility.
- Hreflang eligibility.
- Cache behaviour.
- Publication transition safeguards.

Use isolated synthetic fixtures for testing publication-eligible routes.

Never publish actual country or industry pages to validate the publication mechanism.

Ensure synthetic fixtures are not included in production artifacts.

---

## 19. SITEMAP AND STRUCTURED DATA VALIDATION

Inspect the implemented sitemap infrastructure.

Verify that generated sitemaps include only eligible public URLs.

Preserve existing valid Help Centre sitemap entries.

Exclude:

- Unpublished country pages.
- Unpublished industry pages.
- Development preview routes.
- Authentication routes.
- Protected application routes.
- Suspended entries.
- Archived entries.
- Synthetic test fixtures.

Validate:

- XML syntax.
- Canonical URL consistency.
- Duplicate URL prevention.
- Absolute URL correctness.
- Publication filtering.
- Robots directives.
- Existing sitemap integration.

Inspect structured data implementation.

Verify that structured data contains only supported, accurate information.

Do not fabricate:

- Customer reviews.
- Aggregate ratings.
- Customer counts.
- Country-specific offices.
- Business addresses.
- Regulatory certifications.
- Unsupported product capabilities.
- Pricing currency.
- Leasing functionality.

---

## 20. HOSTINGER COMPATIBILITY ASSESSMENT

The current implementation uses React and Vite-generated static assets with Hostinger-compatible SPA fallback behaviour.

Review the existing `.htaccess` configuration and M1.2 hosting proposal.

Determine whether the generated marketing HTML and existing SPA application can coexist safely.

Validate locally or through an isolated compatible hosting simulation:

- Homepage static HTML resolution.
- Nested marketing route resolution.
- Browser refresh behaviour.
- Static asset loading.
- Directory index behaviour.
- Trailing slash handling.
- Canonical consistency.
- SPA fallback behaviour.
- Protected application route resolution.
- Missing route handling.
- Draft route handling.
- Preview route exclusion.
- Cache-control behaviour.
- Robots header behaviour.
- HTTP status codes.

Distinguish between:

- Actual HTTP 404 responses.
- Client-side not-found components returned with HTTP 200.
- Redirect responses.
- Static HTML responses.
- SPA fallback responses.

Prepare a documented hosting compatibility proposal where changes are required.

Do not modify live Hostinger configuration.

Do not claim hosted compatibility has been verified if only local simulation was performed.

---

## 21. PRODUCTION ARTIFACT AUDIT

Generate a fresh production build from the final validated source revision.

Inspect the actual generated `dist` directory and associated release artifacts.

Verify:

- Homepage prerendered HTML exists.
- Homepage HTML contains meaningful marketing content.
- Homepage metadata is correct.
- SPA fallback is non-indexable where intended.
- Static assets resolve correctly.
- No actual draft country HTML is publicly generated.
- No actual draft industry HTML is publicly generated.
- No development preview routes are exposed.
- No synthetic approved fixtures are included.
- No sensitive credentials are included.
- No customer information is included.
- No protected tenant content is included.
- No service-role credentials are included.
- No unauthorized environment files are included.
- No unrelated development artifacts are included.

Review production JavaScript bundles for unintended draft content exposure where required by the existing publication governance.

Do not assume that removing preview route markers alone establishes complete draft content isolation.

Record:

- Build command.
- Build result.
- Build duration.
- Generated artifact inventory.
- Relevant HTML paths.
- Relevant sitemap paths.
- Artifact scan results.
- Source commit.
- Artifact hashes where appropriate.

Do not deploy the generated artifacts.

---

## 22. BROWSER AND VISUAL VALIDATION

The product owner has already accepted the 10 reviewed functional and visual requirements.

Do not repeat the accepted design exercise.

However, comprehensive browser evidence remains outstanding.

Investigate available browser tooling on the actual workstation.

Consider:

- Microsoft Edge.
- Google Chrome.
- Chromium.
- Firefox.
- Playwright.
- Existing browser automation dependencies.
- Existing browser testing infrastructure.

Where permitted, use an existing browser installation.

If an additional browser automation dependency is necessary, use an isolated and controlled installation that does not unnecessarily modify the application dependency tree.

Capture desktop and mobile evidence for:

- Homepage.
- Country directory.
- All 10 country previews.
- Solutions directory.
- All 12 industry solution previews.
- Desktop navigation.
- Mobile navigation.
- Solutions dropdown.
- Countries dropdown.
- Footer.

Validate:

- Actual rendered page content.
- Responsive behaviour.
- Typography.
- Product illustrations.
- Image loading.
- Content overflow.
- Broken links.
- CTA behaviour.
- Pricing presentation.
- Browser console errors.
- Accessibility behaviour.

Save screenshots under:

`Roadmap/Marketing/QualityAssurance/M1.2A/`

If browser automation remains unavailable:

- Document the precise blocker.
- Preserve the existing owner-confirmed acceptance.
- Provide manual verification instructions for unreviewed requirements.
- Do not fabricate screenshots.
- Do not classify browser automation as PASS.

HTTP 200 responses alone do not establish successful visual rendering.

---

## 23. LOCAL PREVIEW ACCESS

Preserve the existing local preview infrastructure.

Use the verified direct Vite startup method where appropriate:

```powershell
node .\node_modules\vite\bin\vite.js --host 127.0.0.1 --port 4173
```

Do not unnecessarily interrupt an existing development server.

Provide the actual working preview URLs for:

- Homepage.
- Country directory.
- Solutions directory.
- All 10 country pages.
- All 12 industry solution pages.

Do not mark content as published to make previews accessible.

Do not expose development previews through production artifacts.

---

## 24. PRODUCT CAPABILITY AND LEASING CLAIMS

Review the existing product capability assessment and leasing capability assessment.

Confirm that marketing claims accurately reflect implemented Pevvy functionality.

Pevvy's accepted primary product category remains:

**Vehicle Rental & Fleet Management Software**

Supported marketing positioning includes verified capabilities for:

- Car rental businesses.
- Truck rental businesses.
- Van rental businesses.
- Luxury vehicle rental businesses.
- Exotic vehicle rental businesses.
- Commercial vehicle rental businesses.
- Mixed-fleet rental businesses.
- Other verified rental business models.

Do not introduce unsupported claims regarding:

- Comprehensive vehicle leasing administration.
- Commercial truck leasing.
- Lease accounting.
- Residual value management.
- Buyout administration.
- Specialized insurance verification.
- Automated regulatory compliance.
- Unsupported telematics functionality.

Preserve the two deferred leasing opportunities in the roadmap.

Do not implement new leasing functionality during this phase.

---

## 25. GIT AND WORKTREE GOVERNANCE

Before execution, record:

- Current branch.
- Current HEAD.
- Git status.
- Existing uncommitted changes.
- Relevant M1.1 commits.
- Relevant M1.2 commits.
- Relationship to the M0 baseline.
- Existing remote tracking status.

Preserve unrelated user changes.

Do not use destructive Git commands.

Do not reset or delete branches.

Do not overwrite unrelated files.

After successful remediation:

- Review the final Git diff.
- Run an appropriate secret scan.
- Verify no credentials or environment files are staged.
- Commit validated local changes.
- Record the final commit SHA.
- Record the final worktree status.

Do not push.

Do not merge.

Do not create or modify a pull request.

Prepare a proposed Git handover plan for the next authorized release-readiness phase.

The main branch remains a production deployment boundary.

---

## 26. EXECUTION SEQUENCE

Execute the following internal work packages.

### M1.2A-WP1 — Baseline and owner acceptance

- Verify workspace and branch.
- Review previous reports.
- Record owner-confirmed acceptance.
- Establish the accepted design freeze.
- Inventory outstanding technical requirements.

### M1.2A-WP2 — Regression infrastructure remediation

- Investigate worker-start errors.
- Recover all 12 affected test suites.
- Establish a reliable execution strategy.
- Complete full regression coverage reconciliation.

### M1.2A-WP3 — Architecture and security verification

- Verify marketing provider isolation.
- Verify backend failure behaviour.
- Verify authentication preservation.
- Verify tenant isolation boundaries.
- Verify pricing preservation and resilience.

### M1.2A-WP4 — SEO and publication validation

- Verify canonical URL architecture.
- Verify actual prerendered HTML.
- Verify sitemap generation.
- Verify structured data.
- Verify publication controls.

### M1.2A-WP5 — Production artifact and hosting assessment

- Generate production build.
- Audit production artifacts.
- Review Hostinger compatibility.
- Document hosting limitations.

### M1.2A-WP6 — Browser and accessibility validation

- Preserve owner-confirmed acceptance.
- Capture comprehensive browser evidence where feasible.
- Verify navigation consistency.
- Document remaining visual limitations.

### M1.2A-WP7 — Final technical handover

- Complete final verification.
- Reconcile all test results.
- Update roadmap and acceptance registers.
- Commit validated local work.
- Generate mandatory reports.
- Stop for separate release authorization.

Continue automatically between independent work packages.

Do not stop after documentation or initial investigation.

Where one work package is blocked, continue other independent authorized work.

---

## 27. MANDATORY REPORTS

Save the authoritative consolidated prompt to:

`Roadmap/Prompts/MARKETING_M1_2A_FINAL_TECHNICAL_ACCEPTANCE_V2.md`

Create the following reports:

1. `MARKETING_M1_2A_PRODUCT_OWNER_ACCEPTANCE_REPORT.md`
2. `MARKETING_M1_2A_REGRESSION_REMEDIATION_REPORT.md`
3. `MARKETING_M1_2A_TEST_COVERAGE_RECONCILIATION.md`
4. `MARKETING_M1_2A_PROVIDER_AND_SECURITY_VALIDATION_REPORT.md`
5. `MARKETING_M1_2A_PRICING_RESILIENCE_REPORT.md`
6. `MARKETING_M1_2A_SEO_AND_CANONICAL_VALIDATION_REPORT.md`
7. `MARKETING_M1_2A_PRODUCTION_ARTIFACT_REPORT.md`
8. `MARKETING_M1_2A_HOSTINGER_COMPATIBILITY_REPORT.md`
9. `MARKETING_M1_2A_NAVIGATION_AND_VISUAL_REPORT.md`
10. `MARKETING_M1_2A_GIT_AND_RELEASE_HANDOVER_REPORT.md`
11. `MARKETING_M1_2A_MASTER_COMPLETION_REPORT.md`

All reports must be saved to:

`E:\pevvy-car-rental-saas-main\Roadmap\Reports`

Preserve version-controlled copies inside the isolated M1 worktree.

Provide non-destructive handover copies to the primary Reports directory.

Do not overwrite unrelated user files.

---

## 28. MASTER COMPLETION REPORT REQUIREMENTS

The master completion report must include:

- Executive summary.
- Verified repository baseline.
- Final branch and commit.
- Product-owner acceptance evidence.
- Accepted design freeze status.
- Worker-start root cause findings.
- Individual results for all 12 affected test suites.
- Complete test inventory reconciliation.
- Final test file count.
- Final passing test count.
- Final failed test count.
- Final skipped test count.
- Remaining infrastructure errors.
- Formatting results.
- Lint results.
- Typecheck results.
- Production build results.
- Unified navigation verification.
- Marketing provider isolation findings.
- Backend failure scenario results.
- Authentication preservation evidence.
- Tenant isolation evidence and limitations.
- Pricing preservation.
- Pricing resilience status.
- Authoritative canonical URL structure.
- Actual prerendered HTML evidence.
- Sitemap validation.
- Structured data validation.
- Publication governance evidence.
- Production artifact audit.
- Hostinger compatibility findings.
- Browser and screenshot evidence.
- Remaining limitations.
- Git diff summary.
- Final commit SHA.
- Final worktree status.
- Outstanding release gates.
- Recommended next action.

Use the following classifications consistently:

- PASS.
- FAIL.
- OWNER-CONFIRMED.
- LOCAL-ONLY.
- PARTIAL.
- BLOCKED.
- UNVERIFIED.
- DEFERRED.
- NOT AUTHORIZED.
- NOT APPLICABLE.

Do not combine different evidence classifications into an unsupported overall PASS.

---

## 29. FINAL ACCEPTANCE MATRIX

Complete the following matrix using actual evidence.

| Acceptance requirement | Required outcome |
|---|---|
| Owner review | OWNER-CONFIRMED — 10/10 |
| Accepted design preservation | PASS |
| All 12 affected suites recovered | PASS |
| Complete regression coverage | PASS |
| Unresolved test assertion failures | 0 |
| Unresolved worker-start errors | 0 |
| Unexplained skipped tests | 0 |
| Formatting | PASS |
| Typecheck | PASS |
| Lint | PASS, with documented existing warnings |
| Production build | PASS |
| Unified navigation | PASS |
| Marketing provider isolation | Verified or explicitly qualified |
| Authentication preservation | PASS within tested scope |
| Tenant isolation preservation | Verified within tested scope |
| Pricing preservation | PASS |
| Pricing resilience | Verified or explicitly qualified |
| Canonical URL consistency | PASS |
| Actual HTML prerendering | PASS |
| Sitemap filtering | PASS |
| Structured data validation | PASS |
| Production artifact safety | PASS |
| Browser automation | Actual result |
| Comprehensive visual evidence | Actual result |
| Hostinger hosted compatibility | UNVERIFIED until authorized hosted validation |
| All 30 countries unpublished | PASS |
| All 12 industry pages unpublished | PASS |
| Leasing claims controlled | PASS |
| Local Git commit | PASS |
| Staging deployment | NOT AUTHORIZED |
| Production deployment | NOT AUTHORIZED |
| Publication | NOT AUTHORIZED |

Do not declare full local technical acceptance if mandatory regression coverage remains incomplete.

Where optional or environment-dependent validation is blocked, clearly identify its impact on release readiness.

---

## 30. ROADMAP AND GOVERNANCE UPDATE

Update:

`Roadmap/Marketing/PEVVY_PROJECT_1000_MARKETING_ROADMAP.md`

Reflect the actual completion status of:

- M0 — International marketing foundation.
- M1 — First 10 country pages.
- M1.1 — Expanded positioning and industry solution pages.
- M1.2 — Marketing architecture, SEO and unified navigation.
- M1.2A — Final regression remediation and technical acceptance.
- M1.3 — Product-owner acceptance.
- M1.4 — Staging and release readiness.

Record M1.3 as owner-confirmed for the 10 accepted requirements.

Retain comprehensive page-level visual acceptance as a separate gate where evidence remains incomplete.

Preserve future phases:

- M2 — Lead generation and conversion.
- M3 — Next 10 countries.
- M4 — Final 10 countries.
- M5 — Additional specialized solutions.
- M6 — Content marketing and SEO.
- M7 — International sales infrastructure.
- M8 — Scale to 1,000 paying businesses.

Do not execute future phases.

---

## 31. ABSOLUTE EXECUTION RESTRICTIONS

Do not:

- Merge into main.
- Push changes to GitHub.
- Create a new pull request.
- Modify M0 Pull Request #2.
- Delete branches.
- Reset unrelated worktrees.
- Deploy to staging.
- Deploy to production.
- Publish country pages.
- Publish industry solution pages.
- Enable indexing of unpublished pages.
- Modify production environment variables.
- Modify production databases.
- Modify database schemas.
- Modify row-level security policies.
- Modify Stripe.
- Change subscription pricing.
- Modify DNS.
- Modify live Hostinger configuration.
- Introduce new core product functionality.
- Redesign accepted marketing components without verified necessity.
- Execute M2, M3 or later phases.

All existing security, publication and release governance remains effective.

---

## 32. FINAL HANDOVER AND STOP CONDITION

At completion, provide a concise execution summary containing:

### Implementation status

- Completed work packages.
- Blocked work packages.
- Deferred requirements.
- Material corrective changes.

### Validation status

- Total expected test files.
- Total executed test files.
- Total passing tests.
- Total failing tests.
- Total skipped tests.
- Remaining infrastructure errors.
- Typecheck result.
- Lint result.
- Production build result.

### Owner acceptance

- 10/10 OWNER-CONFIRMED.
- Accepted design preserved.
- Any changes requiring renewed owner review.

### Release readiness

- Marketing architecture status.
- SEO rendering status.
- Production artifact status.
- Hosting compatibility status.
- Browser evidence status.
- Publication governance status.
- Final Git commit.
- Remaining release gates.

### Final verdict

Select the verdict supported by actual evidence:

**LOCAL TECHNICAL ACCEPTANCE — PASS — READY FOR SEPARATE RELEASE-READINESS AUTHORIZATION**

OR

**LOCAL TECHNICAL ACCEPTANCE — PARTIAL — REMAINING VALIDATION REQUIRED**

OR

**LOCAL TECHNICAL ACCEPTANCE — BLOCKED — MATERIAL ISSUES REQUIRE RESOLUTION**

Do not automatically advance to staging or production.

Do not interpret owner visual acceptance as deployment authorization.

Stop after local remediation, validation, documentation and Git handover.

Await separate authorization for M1.4.

# END OF CONSOLIDATED PROMPT M1.2A — VERSION 2.0

