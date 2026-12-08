# PEVVY — M1.2 SUPPLEMENTAL DIRECTIVE

## Unified Marketing Layout and Navigation Consolidation

During product-owner visual review, inconsistent marketing headers were identified.

### Observed header A

- Features
- Operations
- Insights
- Solutions
- Sign in
- Start your agency

Missing: Pricing and Countries.

### Observed header B

- Features
- Operations
- Insights
- Pricing
- Countries
- Sign in
- Start your agency

Missing: Solutions.

This inconsistency is not acceptable for the final marketing website.

## 1. Root cause investigation

Inspect the existing M0, M1, M1.1 and current M1.2 implementation.

Identify:

- Duplicate homepage implementations, if any.
- Duplicate marketing header components.
- Duplicate footer components.
- Route-specific navigation configurations.
- Conditional preview navigation properties.
- Development-only navigation behaviour.
- Differences between country and solution layouts.
- Stale development servers or incorrect worktree usage.
- Missing or inconsistent shared layout integration.

Do not assume duplicate homepages exist until verified.

## 2. Unified marketing architecture

Consolidate public marketing pages into one reusable marketing layout wherever architecturally appropriate.

Use one authoritative:

- Marketing header.
- Marketing footer.
- Navigation configuration.
- Mobile navigation implementation.
- Solutions navigation registry.
- Countries navigation registry.
- Publication eligibility mechanism.

Do not create another competing header or homepage implementation.

Reuse existing components wherever possible.

## 3. Authoritative navigation order

Implement the following consistent desktop navigation:

1. Pevvy logo — homepage.
2. Features.
3. Solutions.
4. Operations.
5. Insights.
6. Countries.
7. Pricing.
8. Sign in.
9. Start your agency.

Preserve existing branding, typography, colours and CTA destinations.

## 4. Solutions dropdown

Implement an accessible Solutions dropdown containing eligible industry solution pages.

Group entries by vehicle type and business type.

Include a View all solutions link to the solutions directory.

Use the existing industry solution registry as the authoritative data source.

Do not hardcode a separate navigation list that requires independent maintenance.

## 5. Countries dropdown

Implement an accessible Countries dropdown containing eligible country landing pages.

Include a View all countries link to the country directory.

Use the existing country registry as the authoritative data source.

The dropdown must accommodate future expansion to all 30 countries without requiring a navigation redesign.

## 6. Consistent navigation across routes

Validate the same shared marketing header and footer across:

- Homepage.
- Country directory.
- All 10 country previews.
- Solutions directory.
- All 12 industry solution previews.
- Other compatible public marketing routes.

Features, Operations, Insights and Pricing links must resolve correctly when clicked from nested marketing pages.

Where links target homepage sections, ensure navigation returns to the correct homepage section rather than attempting to resolve a nonexistent section on the current page.

## 7. Publication governance

In controlled local development previews, both Solutions and Countries navigation must be available simultaneously.

In production:

- Only eligible published entries may appear.
- Unpublished entries must remain inaccessible.
- Empty public dropdowns must not appear.
- Preview routes must not be exposed.
- Existing M0 publication controls must remain authoritative.

Do not publish content merely to enable navigation.

## 8. Responsive navigation

Validate:

- Desktop header.
- Tablet header.
- Mobile hamburger menu.
- Dropdown behaviour.
- Keyboard accessibility.
- Focus management.
- Escape-key dismissal.
- Outside-click dismissal.
- Active navigation states.
- Internal link correctness.
- Horizontal overflow.

## 9. Footer consolidation

Apply the same consolidation principles to the marketing footer.

Include consistent product, solutions, countries, support and legal navigation.

Filter unpublished entries according to the existing publication governance.

## 10. Regression validation

Add focused automated tests proving:

- A single authoritative marketing navigation configuration is used.
- Solutions and Countries coexist in development previews.
- Pricing is not omitted.
- All expected navigation items appear consistently.
- Homepage section links work from nested routes.
- Mobile navigation exposes the same eligible destinations.
- Production navigation excludes unpublished entries.
- Authentication and protected application navigation remain unaffected.

Run the complete existing verification suite.

## 11. Reporting

Save this supplemental directive to:

`Roadmap/Prompts/MARKETING_M1_2_UNIFIED_NAVIGATION_ADDENDUM.md`

Create:

`MARKETING_M1_2_UNIFIED_NAVIGATION_REPORT.md`

Save the report to:

`E:\pevvy-car-rental-saas-main\Roadmap\Reports`

Include root cause, affected components, consolidation changes, route validation, screenshots where available, test results and remaining limitations.

Update the M1.2 master completion report and acceptance matrix.

## 12. Execution restrictions

Continue on the existing M1 branch and isolated worktree.

Do not repeat completed implementation phases.

Do not change subscription pricing, billing, Stripe, database schemas, authentication security or tenant isolation.

Do not merge into main, push, publish or deploy.

Complete this directive as part of the current M1.2 execution.

# END OF SUPPLEMENTAL DIRECTIVE
:::
