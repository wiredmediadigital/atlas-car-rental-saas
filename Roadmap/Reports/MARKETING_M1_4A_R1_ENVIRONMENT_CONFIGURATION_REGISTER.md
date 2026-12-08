# Marketing M1.4A-R1 Environment Configuration Register

Date: 2026-12-07
Scope: read-only configuration register; no environment file or hosted setting was changed.

## Evidence classification

- OWNER-CONFIRMED: public production and staging hostnames.
- OWNER-SUPPLIED OBSERVATION: dashboard-associated deployment branches and observed commits.
- VERIFIED READ-ONLY: local refs and source-controlled build/workflow contracts inspected without printing secret values.
- LOCAL-ONLY: prior local build, test, and artifact evidence.
- UNVERIFIED: actual variables currently injected by Hostinger, hosted Supabase identity, and preview isolation.
- BLOCKED: hosted configuration comparison and remote-write preflight.
- NOT AUTHORIZED: environment changes, deployments, or database operations.

## Register

| Environment or candidate | Host / branch | Commit evidence | Backend/configuration state | Status |
|---|---|---|---|---|
| Production | https://pevvy.io/; Hostinger; main | OWNER-SUPPLIED OBSERVATION: current 31383a97 | Expected production Pevvy project; effective hosted variables not independently visible here | OWNER-CONFIRMED hostname; backend UNVERIFIED |
| Existing staging | https://quantum-lavenderblush-buffalo-97.hostingersite.com/; Hostinger; staging | OWNER-SUPPLIED OBSERVATION: current 0e5b577a; preceding 70b4c27b | Expected Pevvy-Staging; expected ref yeklucfthspvejlkffln; endpoint https://yeklucfthspvejlkffln.supabase.co | Hostname OWNER-CONFIRMED; hosted backend UNVERIFIED |
| Local M1 worktree | marketing/m1-priority-country-pages | VERIFIED READ-ONLY: source-validation baseline 1990e50; later closeout commits are documentation-only | No staging deployment environment was selected; normal M1 build uses dist | LOCAL-ONLY; not a staging candidate |
| Remote M0 baseline | origin/marketing/m0-project2-execution-20261205 | VERIFIED READ-ONLY: 0f0f6df80c44000537e4fbf6f9f57d1e77bf7ff5 | M0 PR #2 remains owner-reported open, draft, unmerged, and based on main | PR state OWNER-SUPPLIED; ref VERIFIED READ-ONLY |
| Remote main | origin/main | VERIFIED READ-ONLY: 31383a97eb8e000f9189913b255af4da22bf3a26 | Production branch association is owner-observed | Ref VERIFIED READ-ONLY |
| Remote staging | origin/staging | VERIFIED READ-ONLY: 9d7e1043d74e949efa54a9006ebd3227b2ede454 | Contains the guarded staging build contract | Ref and source contract VERIFIED READ-ONLY |

## Staging build contract on the current staging ref

The origin/staging ref contains:

- npm run build:staging invoking scripts/build-staging.mjs.
- npm run build mapped to the same guarded staging script on that ref.
- TypeScript build followed by Vite build --mode staging.
- Output directory dist-staging.
- A staging-build-guard that checks the target project and artifact.
- Required public variable names VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.
- Expected URL https://yeklucfthspvejlkffln.supabase.co and an sb_publishable_ key shape.
- Optional VITE_APP_NAME.
- Rejection of VITE_SUPABASE_ANON_KEY and unknown VITE_SUPABASE_* variables under the guarded contract.
- No use of .env.staging.local as the frontend source.

The M1 source-validation baseline does not contain scripts/build-staging.mjs or the staging guard and its package build command produces dist. Therefore M1 cannot be treated as a direct staging candidate without a separately authorized integration into a current origin/staging-based candidate.

## Configuration handling

No secrets, service-role keys, database passwords, Stripe secrets, GitHub tokens, Hostinger credentials, or webhook secrets are included in this register. Public project reference and endpoint are recorded because they are required handover identifiers.

## Verdict

PARTIAL and BLOCKED. The intended environment map is documented, but actual hosted variables and backend identity remain UNVERIFIED. No environment settings were changed.

