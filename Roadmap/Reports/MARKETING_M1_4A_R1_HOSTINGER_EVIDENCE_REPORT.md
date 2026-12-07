# Marketing M1.4A-R1 Hostinger Evidence Report

Date: 2026-12-07
Scope: documentation-only resumption record; no Hostinger or remote-service action was performed.

## Evidence classification

- OWNER-CONFIRMED: production hostname https://pevvy.io/; staging hostname https://quantum-lavenderblush-buffalo-97.hostingersite.com/.
- OWNER-SUPPLIED OBSERVATION: the four Hostinger dashboard views described below, observed on 2026-12-07.
- VERIFIED READ-ONLY: local Git refs, worktree identity, workflow contents, and the staging-build contract present in origin/staging.
- UNVERIFIED: effective Hostinger branch filters, PR-preview filters, webhook behavior, preview environment variables, and preview backend isolation.
- BLOCKED: safe remote-write preflight.
- NOT AUTHORIZED: push, PR creation, CI dispatch, staging deployment, production deployment, rollback, or publication.

## H1 — staging deployment history

OWNER-SUPPLIED OBSERVATION: the staging Hostinger history displayed branch staging. The observed current deployment was 0e5b577a and the preceding successful deployment included 70b4c27b. The dashboard showed the deployment as Completed — Current.

This establishes an observed staging deployment history associated with staging. It does not independently verify the effective build environment, Supabase variables, backend identity, or byte identity of the served artifact.

## H2 — staging pull-request previews

OWNER-SUPPLIED OBSERVATION: the staging dashboard displayed the instruction “Open a pull request into staging to get a preview link,” with no open previews listed at the time of inspection.

This establishes that a staging-associated pull-request preview mechanism exists. It does not establish whether a marketing/* push, a draft PR, or PR synchronization is excluded from it.

## H3 — production pull-request preview

OWNER-SUPPLIED OBSERVATION: production displayed M0 PR #2 from marketing/m0-project2-execution-20261205, preview commit 0f0f6df8, status Live, and a separate preview hostname beginning with informed-azure-ostrich-72.hostinger.

Only the beginning supplied by the owner is retained. The full preview hostname is intentionally not reconstructed.

The preview is separate from the OWNER-CONFIRMED production hostname https://pevvy.io/.

## H4 — production deployment history

OWNER-SUPPLIED OBSERVATION: the production Hostinger history displayed branch main and current commit 31383a97, status Completed — Current. The observed production deployment differed from M0 preview commit 0f0f6df8.

This supports the observation that the M0 preview had not replaced the observed production deployment at the time of inspection. It does not prove future deployment behavior for M1.

## Resolved and unresolved blocker register

The staging hostname confirmation requirement is RESOLVED as OWNER-CONFIRMED. The following remain UNVERIFIED:

1. Effective Hostinger branch filters for marketing/m1-priority-country-pages.
2. Effective PR-preview filters when a draft PR targets the M0 branch.
3. External webhook behavior for branch pushes and PR synchronization.
4. Preview environment-variable selection and backend isolation.
5. Whether a subsequent M1 push can trigger a hosted build without an approved preview boundary.

Because an external build path is proven by the owner-supplied M0 bot evidence, absence of visible local configuration is not proof of safety.

## Decision

BLOCKED — do not experimentally push the M1 branch to discover Hostinger behavior. No remote write, PR, CI dispatch, deployment, or rollback was performed in this documentation phase.

