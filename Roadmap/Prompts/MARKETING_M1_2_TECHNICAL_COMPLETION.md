# PEVVY PROJECT 1000

# PROMPT M1.2 — MARKETING TECHNICAL COMPLETION AND VALIDATION

## 1. Objective

Complete the outstanding technical and validation requirements identified in the M1.1 implementation reports.

Do not repeat M0, M1 or completed M1.1 implementation work.

Preserve the revised homepage, 10 country landing pages, 12 industry solution pages, country directory and solutions directory.

Continue on the existing isolated branch:

`marketing/m1-priority-country-pages`

Worktree:

`E:\pevvy-car-rental-saas-main\.superpowers\worktrees\marketing-m1-priority-country-pages`

Production deployment remains unauthorized.

## 2. Complete outstanding M1.1 verification

Review the latest M1.1 master completion report.

Determine whether the serial verification run completed after the report was generated.

If not, rerun the complete verification suite using resource-appropriate serial execution.

Investigate:

- App lazy-loading timeout.
- Three Vitest worker-start timeouts.
- Any additional failures.
- Resource contention.
- Potential application regressions.

Do not increase timeouts merely to conceal application defects.

Do not remove, skip or weaken existing tests.

Record actual test counts, failures, skips, lint results, typecheck results and production build results.

Update the M1.1 master completion report with final evidence.

## 3. Complete marketing provider isolation

Review:

- `src/App.tsx`
- `AppProviders`
- `PublicMarketingProviders`
- `AuthProvider`
- `isPublicMarketingPath()`
- Router initialization.
- Shared marketing components.
- Pricing dependencies.

The current correction allows public marketing routes to render when Supabase configuration is missing.

Determine whether configured marketing routes still unnecessarily initialize Supabase authentication.

Where safe, select providers according to route requirements rather than solely according to configuration availability.

Preserve:

- Existing authentication.
- Existing session handling.
- Tenant isolation.
- Protected application routes.
- Registration.
- Sign-in.
- Existing authorization checks.
- Existing database configuration safeguards.

Validate route transitions between marketing, registration, authentication and protected application routes.

Review every public-route allowlist entry individually, especially booking routes.

Do not treat database-dependent booking functionality as static marketing content.

Do not expose protected data through public providers.

## 4. Pricing resilience

Investigate the existing public pricing function and failure handling.

Determine whether marketing pricing disappears during Supabase outages or failed pricing requests.

Implement a safe resilience mechanism only if an authoritative pricing source can be maintained without creating conflicting pricing configurations.

Preserve:

- Starter: $59, up to 5 vehicles.
- Pro: $119, up to 20 vehicles.
- Business: $199, up to 50 vehicles.
- Enterprise: Talk to Sales.
- Existing annual pricing.
- Existing billing currency.
- Existing trial.
- Existing Stripe configuration.
- Existing entitlement calculations.

Do not change pricing or billing.

Do not fabricate unavailable pricing.

If safe pricing resilience cannot be implemented without modifying billing architecture, document the limitation and proposed correction.

## 5. Backend failure testing

Validate actual marketing behaviour under:

1. Missing Supabase configuration.
2. Valid Supabase configuration.
3. Supabase network requests blocked.
4. Supabase authentication requests failing.
5. Pricing requests failing.
6. Direct marketing route navigation.
7. Marketing-to-registration navigation.
8. Marketing-to-sign-in navigation.
9. Protected application route navigation.
10. Existing authenticated session behaviour.

Use isolated local tests and controlled network interception.

Do not disrupt staging or production services.

Distinguish actual browser evidence from unit-test evidence.

## 6. Country canonical URL strategy

The current canonical country structure is:

`/car-rental-software/{country-slug}`

Evaluate and prepare the broader structure:

`/vehicle-rental-software/{country-slug}`

The preferred direction is:

- Broad geographic pages use vehicle rental positioning.
- Industry-specific pages retain targeted car, truck, van and other rental keywords.
- Each page has one authoritative canonical URL.

Inspect route conflicts, multilingual routes, existing registry entries, sitemap helpers and publication controls.

Implement the proposed structure only in the local branch, preserving existing preview access and providing a documented compatibility strategy.

Do not publish or introduce duplicate indexable URLs.

Record the canonical migration for product-owner acceptance.

## 7. Implement actual marketing prerendering

The M1.1 implementation introduced a publication-aware prerender manifest but does not generate static HTML.

Complete a minimal Vite-compatible build-time prerender implementation where safely feasible.

Requirements:

- Preserve the existing React application.
- Preserve the existing Vite build.
- Preserve Hostinger compatibility.
- Do not migrate to Next.js.
- Do not introduce a persistent Node.js production server unless separately approved.
- Do not require a database connection for generating static marketing content.

Generate meaningful initial HTML for eligible marketing routes.

The generated HTML must contain:

- Page-specific title.
- Meta description.
- Canonical URL.
- Appropriate robots directives.
- Open Graph metadata.
- Main page heading.
- Meaningful marketing body content.
- Relevant internal links.

Use the existing publication-aware manifest as the authoritative eligibility source.

All actual country and industry solution pages remain DRAFT.

Use synthetic approved fixtures in isolated test artifacts to validate generation of eligible country and industry HTML.

Do not include synthetic fixtures in production artifacts.

Do not generate public HTML for actual unpublished pages.

Do not expose development-only preview routes.

Do not include tenant-specific or protected application data.

## 8. Hostinger deployment compatibility

Inspect existing `.htaccess` and static hosting requirements.

Determine how generated marketing HTML would be served alongside the existing SPA fallback.

Validate locally:

- Direct navigation.
- Browser refresh.
- Static HTML resolution.
- Asset loading.
- Nested routes.
- Trailing slash behaviour.
- Canonical consistency.
- SPA fallback behaviour.
- Protected application routes.
- Missing routes.
- Draft routes.
- Preview route exclusion.

Distinguish client-side not-found rendering from actual HTTP 404 responses.

Do not modify production Hostinger configuration.

Prepare any required hosting changes as a local proposal for separate approval.

## 9. Sitemap and structured data

Implement publication-aware sitemap generation.

Preserve existing valid Help Centre sitemap entries.

Include only eligible public marketing pages.

Exclude:

- DRAFT countries.
- DRAFT solutions.
- Development previews.
- Authentication routes.
- Protected application routes.
- Suspended and archived entries.
- Synthetic fixtures.

Implement appropriate structured data using verified product information.

Do not fabricate:

- Customer reviews.
- Aggregate ratings.
- Customer counts.
- Business addresses.
- Local offices.
- Country-specific regulatory approvals.
- Unsupported product capabilities.

Validate generated XML, canonical URLs and structured data syntax.

## 10. Production artifact audit

Build the production artifact locally.

Inspect `dist` and generated files.

Verify:

- Actual prerendered homepage HTML, if implemented.
- Correct initial HTML metadata.
- No public draft HTML.
- No development preview routes.
- No synthetic approved fixtures.
- No sensitive credentials.
- No customer information.
- No protected tenant content.
- Correct static asset references.
- Existing application build integrity.

Do not claim production deployment readiness based solely on a successful local artifact audit.

## 11. Visual validation

Investigate available browser tooling on the actual Windows workstation.

Use installed Chrome, Edge or Firefox where accessible.

If permitted and necessary, install a supported browser automation dependency in the isolated development environment without disrupting the existing application dependency tree.

Capture desktop and mobile screenshots of:

- Revised homepage.
- Country directory.
- All 10 country pages.
- Solutions directory.
- All 12 industry pages.
- Navigation.
- Footer.

Save screenshots under:

`Roadmap/Marketing/QualityAssurance/M1.2/`

If browser automation remains unavailable, report the precise blocker and provide verified manual preview instructions.

Do not claim visual acceptance without evidence.

Product-owner visual approval remains separate.

## 12. Required reports

Save the authoritative prompt as:

`Roadmap/Prompts/MARKETING_M1_2_TECHNICAL_COMPLETION.md`

Create:

- `MARKETING_M1_2_FULL_REGRESSION_REPORT.md`
- `MARKETING_M1_2_PROVIDER_ISOLATION_REPORT.md`
- `MARKETING_M1_2_PRICING_RESILIENCE_REPORT.md`
- `MARKETING_M1_2_CANONICAL_URL_REPORT.md`
- `MARKETING_M1_2_PRERENDER_IMPLEMENTATION_REPORT.md`
- `MARKETING_M1_2_PRODUCTION_ARTIFACT_AUDIT.md`
- `MARKETING_M1_2_VISUAL_VALIDATION_REPORT.md`
- `MARKETING_M1_2_MASTER_COMPLETION_REPORT.md`

Also provide the previously required detailed product capability and leasing capability assessments if they exist.

Save all reports to:

`E:\pevvy-car-rental-saas-main\Roadmap\Reports`

Preserve version-controlled copies in the isolated worktree.

Update the Project 1000 marketing roadmap.

## 13. Final acceptance matrix

Report each requirement as:

- VERIFIED.
- LOCAL-ONLY.
- PARTIALLY COMPLETE.
- BLOCKED.
- DEFERRED.
- UNVERIFIED.

Include actual evidence for:

- Full regression tests.
- Production build.
- Marketing provider isolation.
- Authentication preservation.
- Tenant isolation.
- Pricing resilience.
- Canonical URL implementation.
- Actual prerendered HTML generation.
- Sitemap generation.
- Structured data.
- Production artifact safety.
- Browser rendering.
- Visual evidence.
- Git commit status.

Do not report manifest generation as completed HTML prerendering.

Do not report HTTP 200 from a Vite SPA fallback as proof that a page rendered correctly.

## 14. Git and release restrictions

Commit validated local changes to the existing M1 branch.

Do not:

- Merge into main.
- Modify M0 Pull Request #2.
- Push without authorization.
- Deploy to staging.
- Deploy to production.
- Publish country pages.
- Publish industry solution pages.
- Modify production databases.
- Modify Stripe.
- Modify DNS.
- Modify Hostinger production configuration.
- Execute M2 or M3.

Continue through all independent safe implementation stages without unnecessary interruptions.

Stop only where a material security, architecture or authorization blocker exists.

Complete local technical validation and provide the final handover.

# END OF PROMPT M1.2
