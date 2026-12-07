# Marketing M1.4A-R1 Deployment Safety Report

Date: 2026-12-07
Scope: read-only deployment-safety preflight; no remote write was attempted.

## Evidence classification

- OWNER-SUPPLIED OBSERVATION: Hostinger history, preview behavior, and bot comment evidence.
- VERIFIED READ-ONLY: local refs, workflow triggers, workflow jobs, branch ancestry, and worktree status.
- UNVERIFIED: effective Hostinger filters, webhook behavior, preview environment/backend isolation, and protected deployment settings not visible in the available evidence.
- BLOCKED: the remote-write safety gate.
- NOT AUTHORIZED: feature push, stacked PR creation, CI dispatch, deployment, or rollback.

## Verified local baseline

- Branch: marketing/m1-priority-country-pages.
- Source-validation baseline: 1990e50; subsequent M1 closeout commits are documentation-only.
- Worktree: clean after the documentation-only handover closeout.
- Upstream: none configured.
- Remote M1 branch: absent from the available origin refs.
- origin/main: 31383a97eb8e000f9189913b255af4da22bf3a26.
- origin/staging: 9d7e1043d74e949efa54a9006ebd3227b2ede454.
- origin/marketing/m0-project2-execution-20261205: 0f0f6df80c44000537e4fbf6f9f57d1e77bf7ff5.
- At the pre-documentation source baseline, M1 was 16 commits ahead of origin/main, 13 commits ahead of M0, and 16 commits ahead / 108 behind origin/staging; later closeout commits are documentation-only.
- No GitHub CI run, M1 PR, or M1 remote branch exists in the available evidence.

## Deployment-risk findings

The owner-supplied Hostinger bot evidence for M0 PR #2 proves that an external preview build was served and that subsequent pushes to that PR branch start another build. The dashboard observations also prove separate production and staging histories and a pull-request preview mechanism.

They do not establish:

- Whether marketing/m1-priority-country-pages pushes are excluded.
- Whether a stacked draft PR targeting M0 creates a preview.
- Whether synchronizing that PR starts a build.
- Which environment variables a preview receives.
- Whether a preview can reach production or staging Supabase.
- Whether external webhooks apply additional branch filters.

No experimental push is permitted to discover these behaviors.

## Action matrix

| Action | Evidence-based result | Decision |
|---|---|---|
| Push M1 feature branch | External build behavior for the branch is unknown | BLOCKED; NOT AUTHORIZED |
| Create stacked draft PR to M0 | Draft status is not proof of deployment suppression; preview filters are unknown | BLOCKED; NOT AUTHORIZED |
| Manually dispatch Verify | Workflow is CI-only, but dispatch against the intended remote ref requires a safe remote write first | NOT EXECUTED; NOT AUTHORIZED |
| Push later verified corrections | Same unresolved branch/PR filter risk | BLOCKED; NOT AUTHORIZED |
| Deploy staging or production | Explicitly outside this phase | NOT AUTHORIZED |

## Workflow safety boundary

The local Verify workflow has contents:read permission and performs checkout, npm ci, formatting, lint, typecheck, bounded Vitest execution, and production build. It contains no deployment step. That narrows GitHub Actions risk but does not remove the separate Hostinger external-build risk.

## Decision

BLOCKED. Required next evidence is an authorized read-only Hostinger configuration view or owner/operator evidence establishing effective branch and PR-preview exclusions and preview backend/environment isolation. Do not push, create a PR, dispatch CI, or modify Hostinger settings until that requirement is met.

