# Marketing M1.4B Staging Deployment Runbook

Status: **PREPARED ONLY — NOT AUTHORIZED, NOT EXECUTED.**

## Authoritative target

- Hostname: https://quantum-lavenderblush-buffalo-97.hostingersite.com/
- Hosting provider: Hostinger.
- Connected deployment branch observed by owner: staging.
- Expected Supabase project: Pevvy-Staging.
- Expected project reference: yeklucfthspvejlkffln.
- Expected endpoint: https://yeklucfthspvejlkffln.supabase.co.

The hostname is OWNER-CONFIRMED. The dashboard branch/commit history is OWNER-SUPPLIED OBSERVATION. Actual hosted environment variables and backend identity remain UNVERIFIED.

## Current baseline and integration rule

The current available origin/staging baseline is 9d7e1043d74e949efa54a9006ebd3227b2ede454. It is a read-only observation, not a permanent commit lock. Any future staging candidate must begin from a clean, current origin/staging-based integration candidate. Do not merge M0 separately: the M1 branch already contains the M0 marketing history. Do not rebase this worktree, modify staging, cherry-pick into staging, or create an integration branch during this handover.

## Guarded staging build contract

On the current origin/staging ref:

1. npm run build:staging invokes scripts/build-staging.mjs.
2. The script runs tsc -b, then Vite build --mode staging.
3. The authoritative output directory is dist-staging.
4. The staging-build-guard validates the project and generated artifact.
5. Required public variables are VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY with an sb_publishable_ shape; VITE_APP_NAME is optional.
6. The expected URL is https://yeklucfthspvejlkffln.supabase.co.
7. VITE_SUPABASE_ANON_KEY and unknown VITE_SUPABASE_* variables are rejected under the guarded contract.
8. .env.staging.local is not the frontend source.

The M1 worktree does not contain the staging guard and its normal build outputs dist. It is not a direct staging artifact. Do not resolve this by uploading a local dist directory.

## Hostinger provenance and deployment mechanism

Hostinger rebuilds from the connected Git branch; a local artifact is not assumed byte-identical to a Hostinger rebuild. On the connected staging branch, the effective Hostinger command is `npm run build`, which must resolve to the guarded staging build and produce `dist-staging`; the local preflight command is `npm run build:staging`. Record the exact integrated candidate SHA, guarded command, build mode, `dist-staging/staging-build-manifest.json`, environment-variable names, output manifest, content hash, file count, and Hostinger deployment identity after separately authorized execution. Do not modify Hostinger settings or variables.

The owner-supplied staging dashboard observation was `0e5b577a`, while the current read-only `origin/staging` ref is `9d7e1043d74e949efa54a9006ebd3227b2ede454`. This drift must be reconciled against the live Hostinger deployment record before any staging authorization. Neither SHA is a permanent rollback or deployment lock.

## Required authorization gates

Obtain separate authorization for the integration candidate, staging deployment, synthetic accounts, and hosted validation. Verify that the candidate cannot receive production credentials or customer data. Use synthetic staging accounts only. Do not perform database, RLS, Stripe, DNS, environment-variable, or production operations.

## Hosted validation

Validate LiteSpeed rewrites, direct deep links, refreshes, HTTP statuses, cache behavior, robots and canonical metadata, sitemap filtering, authentication, registration, MFA, tenant isolation, backend outage behavior, pricing resilience, accessibility, draft/noindex exclusion, preview isolation, and core-product regression. HTTP 200 alone is insufficient.

## Rollback and previous deployment restoration

No approved rollback commit or Hostinger deployment identifier is currently independently verified. Before any authorized deployment, record the live staging source commit, deployment ID/history entry, representative served-content evidence, named rollback owner, and restoration procedure. Rollback is then by authorized Hostinger branch/commit restoration to that recorded prior deployment, followed by a fresh Hostinger rebuild and read-only verification of representative routes, headers, hashes, and backend reference. Do not assume direct local upload is available or safe. Record the restored branch/commit, deployment identity, owner, time, and evidence. Stop if branch restoration or prior-artifact provenance cannot be verified. Frontend rollback does not reverse database migrations or Edge Functions; any backend recovery requires separate authorization.

## Stop condition

This runbook authorizes no deployment by itself. Staging deployment is NOT AUTHORIZED and NOT EXECUTED. Production deployment, publication, canonical redirect activation, and any M1-to-core integration are also NOT AUTHORIZED.

