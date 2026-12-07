# Marketing M1.4A Provider Isolation Report

Date: 2026-12-07

## Correction

The valid-configuration homepage previously waited behind `AuthProvider` while `getSession()` was unresolved. A controlled browser probe reproduced the defect: with session restoration held open, the public homepage remained on `Restoring your session` and did not show its heading.

The narrow correction in local commit `a6bd75d9d1b84f356c9809b47f9f83dabd585652` moves the existing `publicHome` exception ahead of the loading branch, limited exactly to `/`. Authenticated sessions continue through the existing guards; protected routes continue to wait for restoration; sign-in, registration, callbacks, MFA, booking, and tenant safeguards were not redesigned.

## TDD evidence

- RED: `src/App.pending-session.test.tsx` failed before the correction because the homepage heading was absent and the loading state was rendered.
- GREEN: the same test passed after the correction with the session request held open.
- Scoped final run: 20 files / 258 tests passed with one thread worker after the final local corrections.
- Supplemental focused regression: 3 files / 106 tests passed; this overlaps the scoped run and is not added to its totals.
- Focused ESLint and `git diff --check`: passed.

## Remaining limitations

- Hosted/network-blocked session restoration remains unverified.
- The public path matcher accepts some trailing paths before router not-found handling; this remains a separate low-severity hardening item.
- No auth, billing, database, RLS, Stripe, pricing, or deployment architecture was changed.

