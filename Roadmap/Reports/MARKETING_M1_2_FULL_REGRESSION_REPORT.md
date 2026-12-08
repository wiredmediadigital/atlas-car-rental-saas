# M1.2 Full Regression Report

Date: 2026-12-06
Branch: `marketing/m1-priority-country-pages`
Worktree: isolated M1 marketing worktree

## Result

**PARTIAL — local assertion suites passed, but the complete run exited with infrastructure/worker-start errors.**

The fresh serial run used `npm run test -- --pool=threads --maxWorkers=1` and reported:

- 171 test files passed.
- 3,601 tests passed.
- 12 Vitest worker-start errors.
- No test assertion failures were reported by the completed files.

The 12 worker errors were `help-search.test.tsx`, `help-meta.test.tsx`, `help-routing.test.tsx`, `SignUpPage.test.tsx`, `SettingsPage.test.tsx`, `help-a11y.test.tsx`, `booking/components/request-form.test.tsx`, `EnrollFactorPage.test.tsx`, `CountryLandingPage.test.tsx`, `team.test.tsx`, `FinancingNewPage.test.tsx`, and `AcceptInvitePage.test.tsx`. The failures were worker response timeouts under the local machine load, not product assertion failures.

Focused marketing/configuration validation after the M1.2 changes covered the navigation, homepage, directories, country/solution previews, public-marketing path policy, and app configuration gate. The navigation and renderer unit suites passed (2 files, 5 tests) in the final focused run. The App suite also passed independently with one fork worker (1 file, 5 tests); its combined thread-pool invocation was blocked before execution by the same worker-start limitation.

`npm run typecheck` was rerun after the final test correction and passed. `npm run build` passed after the production prerender and navigation changes.

## Open gates

Browser screenshots, real browser keyboard testing, Hostinger behavior, staging, production, publication, and owner visual acceptance remain open. This report does not authorize any of those activities.
