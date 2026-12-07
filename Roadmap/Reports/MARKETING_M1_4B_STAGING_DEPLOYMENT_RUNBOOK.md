# Marketing M1.4B Staging Deployment Runbook

Status: **PREPARED ONLY — NOT AUTHORIZED, NOT EXECUTED.**

## Proposed targets

- Proposed hostname: `staging.pevvy.io` (not confirmed or bound).
- Historical Hostinger target: `quantum-lavenderblush-buffalo-97.hostingersite.com` (re-verify ownership before use).
- Proposed backend: authorized `Pevvy-Staging` Supabase project reference `yeklucfthspvejlkffln` (verify current identity before use).
- Required environment names: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and any separately approved public build variables. Never place secrets in client variables or reports.

## Authorization and isolation gates

Obtain explicit product-owner and release-owner authorization, confirm Hostinger branch/build filters, confirm the staging hostname and backend identity, create synthetic staging accounts only, and prove that no production customer data, database, Stripe, DNS, or live Hostinger configuration is touched.

## Proposed sequence

1. Freeze and record the exact CI-validated commit and artifact hashes.
2. Verify staging host/backend identity and approved environment configuration without printing values.
3. Build the authorized staging artifact using the staging-only procedure; the current branch's normal output is `dist`, while historical staging documentation references `dist-staging`, so resolve this mismatch before deployment.
4. Upload/deploy only to the approved staging target using the approved Hostinger procedure.
5. Validate static HTML, `.htaccess`/LiteSpeed rewrites, direct deep links, refreshes, assets, HTTP statuses, caching, robots, canonical/hreflang, draft exclusion, and preview exclusion.
6. Validate sign-in, registration, callbacks, MFA, protected routes, public booking, synthetic tenant isolation, backend outage behavior, and pricing failure behavior.
7. Run browser desktop/mobile/accessibility/console checks.
8. Record rollback artifact, previous build identity, rollback command/owner, and evidence.

## Stop conditions

Stop on any production identity, unexpected customer data, unapproved Hostinger setting, schema/RLS/Stripe request, draft publication/indexing, failed tenant isolation, or unclear rollback state. This runbook authorizes no deployment by itself.

