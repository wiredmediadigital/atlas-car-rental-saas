# Marketing M1.4A-R1 Core Product Integration Assessment

Date: 2026-12-07
Scope: read-only ancestry and overlap assessment; no merge, rebase, cherry-pick, or integration branch was created.

## Evidence classification

- VERIFIED READ-ONLY: local branch refs, ancestry counts, changed-path comparison, and source-controlled build contracts.
- OWNER-SUPPLIED OBSERVATION: staging workload history and core-product deployment context.
- UNVERIFIED: future conflict resolution and hosted compatibility after integration.
- NOT AUTHORIZED: integration execution, staging deployment, production release, or branch rewriting.

## Ancestry and divergence

| Ref | Observed SHA | Relationship to M1 source-validation baseline |
|---|---|---|
| origin/main | 31383a97eb8e000f9189913b255af4da22bf3a26 | Source baseline is 16 ahead / 0 behind |
| origin/staging | 9d7e1043d74e949efa54a9006ebd3227b2ede454 | Source baseline is 16 ahead / 108 behind |
| origin/marketing/m0-project2-execution-20261205 | 0f0f6df80c44000537e4fbf6f9f57d1e77bf7ff5 | Source baseline is 13 ahead / 0 behind |
| M1 source-validation baseline | 1990e50 | Application/source revision; later commits are documentation-only |

M1 includes the M0 marketing history plus later marketing implementation, correction, and documentation commits. The available remote M1 branch is absent. No upstream is configured.

## Shared surfaces

The read-only changed-path comparison between origin/staging and M1 identifies these shared application/build surfaces:

- src/app/routes/AppRouter.tsx
- src/app/routes/paths.ts
- vite.config.ts

The comparison reports 305 insertions and 186 deletions across those three files. These surfaces require an explicit conflict review in any future candidate. The marketing branch also carries its marketing providers, public routing, prerender/static output, tests, and documentation.

No M1 database migration was identified. No integration was executed.

## Required future integration strategy

1. Reconfirm a clean, current `origin/staging` baseline at integration time. The current observed baseline is `9d7e1043d74e949efa54a9006ebd3227b2ede454`, but it is not a permanent lock.
2. Create a separately authorized clean candidate whose parent is that staging tip; do not rebase or rewrite the current M1 worktree.
3. Merge `marketing/m1-priority-country-pages` into that candidate as one reviewed non-fast-forward merge. Do not cherry-pick M0 separately: M1 already contains the M0 history. Record the actual merge SHA after conflict resolution; no resulting SHA can be predetermined safely.
4. Resolve AppRouter, paths, and Vite conflicts manually at the candidate boundary, preserving staging’s core-product routes/permissions and guarded build while adding M1’s marketing routes, provider boundary, prerendering, and publication controls.
5. Run the core-product regression suite plus the marketing route, metadata, provider, artifact, and guarded staging-build checks. Treat CI, staging, and production as separate gates.
6. Use a staging-only synthetic tenant and verify direct links, rewrites, auth/MFA, tenant isolation, backend outage behavior, pricing resilience, noindex/draft exclusion, and rollback.
7. Release to production only after separate product-owner approval and a validated staging candidate; preserve a branch-restoration rollback path.

## Status

PASS for read-only assessment within verified scope. Integration is NOT AUTHORIZED and was not performed.

