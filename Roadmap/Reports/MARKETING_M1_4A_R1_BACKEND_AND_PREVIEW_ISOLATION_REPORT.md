# Marketing M1.4A-R1 Backend and Preview Isolation Report

Date: 2026-12-07
Scope: read-only environment and artifact boundary assessment.

## Evidence classification

- OWNER-CONFIRMED: staging hostname and expected staging project reference supplied for handover.
- OWNER-SUPPLIED OBSERVATION: separate Hostinger targets and M0 preview behavior.
- VERIFIED READ-ONLY: source-controlled variable names, staging guard in origin/staging, workflow permissions, and local artifact scan results carried forward.
- LOCAL-ONLY: source and artifact inspection; it does not prove hosted configuration.
- UNVERIFIED: actual Hostinger-injected variables, current production/staging Supabase identity, preview backend isolation, and customer-data isolation in any future preview.
- BLOCKED: hosted isolation acceptance.
- NOT AUTHORIZED: configuration changes, database operations, deployment, or preview creation.

## Known intended separation

- Production website: https://pevvy.io/.
- Staging website: https://quantum-lavenderblush-buffalo-97.hostingersite.com/.
- Expected staging Supabase project: Pevvy-Staging.
- Expected staging project reference: yeklucfthspvejlkffln.
- Expected staging endpoint: https://yeklucfthspvejlkffln.supabase.co.

Separate hostnames and separate observed deployment histories are useful evidence, but they are not proof that environment variables or backend credentials are separated.

## Read-only source and artifact findings

The origin/staging ref includes a staging-build-guard and scripts/build-staging.mjs. The guard requires VITE_SUPABASE_URL to point to the expected staging endpoint, requires VITE_SUPABASE_PUBLISHABLE_KEY with the publishable-key shape, rejects legacy VITE_SUPABASE_ANON_KEY and unknown VITE_SUPABASE_* variables under the guarded contract, writes only to dist-staging, and verifies the generated artifact.

The M1 worktree has no staging guard and normal Vite output is dist. It therefore cannot be uploaded or treated as a staging artifact by assumption.

The prior local artifact scan reported no service-role credential markers, environment files, private-key markers, preview paths, or synthetic approved fixtures. This is LOCAL-ONLY and limited to the inspected artifact; it does not verify Hostinger or future previews.

The GitHub Verify workflow has contents:read and no deployment or database step. No production customer data was used in the recorded local tests. No CI run was executed in this phase.

## Preview isolation decision

Preview backend isolation remains UNVERIFIED. The M0 preview proves a preview can be created, but the available evidence does not reveal its environment-variable source or backend target.

A CI-only strategy can avoid preview creation only if the feature branch is not pushed and no PR is created, which is the current state. If a future remote handover is authorized, it must first establish that the Hostinger integration will not create an unauthorized preview or that the preview is demonstrably isolated from production and staging.

## Required evidence before authorization

1. Read-only Hostinger effective environment-variable and branch/PR filter evidence.
2. Confirmation that preview builds cannot receive privileged production credentials.
3. Confirmation that preview artifacts contain no service-role or secret values.
4. Verification of expected staging endpoint/ref during authorized staging validation.
5. Synthetic staging accounts only; no production customer data.
6. Independent post-write verification of any preview, production, or staging event.

## Verdict

BLOCKED / UNVERIFIED. No backend configuration was changed and no preview or deployment was created.

