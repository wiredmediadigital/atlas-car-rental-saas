# Marketing M1.4A-R1 Stacked PR Report

Date: 2026-12-07
Scope: proposed handover only; no remote GitHub write was performed.

## Evidence classification

- VERIFIED READ-ONLY: local branch identity, remote-tracking refs, merge bases, commit counts, and absence of a remote M1 ref.
- OWNER-SUPPLIED OBSERVATION: M0 PR #2 open/draft/unmerged/clean with base main and its Hostinger preview evidence.
- UNVERIFIED: current GitHub API state beyond the supplied owner evidence and any future deployment reaction.
- BLOCKED: remote handover safety.
- NOT AUTHORIZED: push, upstream configuration, PR creation, merge, approval, auto-merge, or CI dispatch.

## Proposed stacked structure

| Field | Required value | Actual status |
|---|---|---|
| Source branch | marketing/m1-priority-country-pages | LOCAL branch exists; not pushed |
| Source assessment baseline | 1990e50 | VERIFIED READ-ONLY; later M1 closeout commits are documentation-only |
| Target branch | marketing/m0-project2-execution-20261205 | Local remote ref at 0f0f6df; preferred stacked base |
| M0 PR | #2, base main, draft, open, unmerged | OWNER-SUPPLIED OBSERVATION |
| M1 remote branch | same source branch | Absent from available remote refs |
| M1 draft PR | target M0 | Not created |
| Upstream | origin/source branch | Not configured |

The local merge base of M1 and the M0 remote ref is 0f0f6df80c44000537e4fbf6f9f57d1e77bf7ff5. M1 is 13 commits ahead of that M0 ref and has no commits behind it.

## Why the proposal is not executed

M0 remains unmerged according to the supplied evidence, so a stacked target is still the correct proposed base. However, the M0 Hostinger preview demonstrates that draft PR status does not suppress external builds. The effective behavior for an M1 push, a stacked PR, and later synchronization is unknown.

No remote write was made to discover that behavior. There is no M1 PR number or URL, no M1 upstream, and no M1 CI run.

## Required future handover sequence

After an authorized safety decision:

1. Reconfirm the exact clean source HEAD and branch.
2. Push the existing branch without force.
3. Verify branch and preview state before any further write.
4. Create a draft PR targeting the M0 branch, not main or staging.
5. Verify base/head SHA and preview behavior.
6. Dispatch Verify only if its selected workflow is confirmed CI-only and dispatch is supported.
7. Stop on any unexpected deployment or backend exposure.

## Verdict

BLOCKED — proposed stacked PR is documented but NOT AUTHORIZED and NOT CREATED.

