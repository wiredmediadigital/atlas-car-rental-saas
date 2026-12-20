# Account Closure Lineage Integration — Proposal

**Planning only. No merge, no deployment and no schedule activation is authorized by this document.**

The certified account closure environment isolation sits on a lineage that diverged from the current
integration branch. This proposal establishes exactly what is stranded, what it would take to reunite
the two, and why the two closure Edge Functions are held out of the current release manifest until
that happens.

## 2026-12-19 — The divergence, measured

Both are **planning only**. Neither is implemented, and neither is authorized for implementation.

### Account closure integration — smaller than it looked

The two lineages diverged at `5e4d1d3`. The certified closure isolation is `08d0adf`, reached through
`b4a06c8` (the environment label) and `1f42d26` (the isolated staging runner workflow), and it is an
ancestor of `integration/master-roadmap` only — **not** of staging and **not** of the certified
security candidate. `resolveEnvironmentLabel` appears **zero** times in
`integration/security-remediation`'s `_shared/closure-notice.ts`, which is the gap stated as a fact
rather than a worry.

A three-way merge was **simulated read-only** with `git merge-tree --write-tree`, not performed. The
result corrects an earlier expectation:

    Auto-merging supabase/functions/account-closure-notice/index.ts     <- CLEAN, no conflict
    CONFLICT (content): Merge conflict in scripts/test-baseline.json    <- the only conflict

The two sides touch that Edge Function in different regions — the closure side adds an import and one
`environment:` line in `Deno.serve`, the security side rewrites four `.rpc` call sites inside
`buildDeps` — so git reconciles them without help. **The only conflict is the canonical baseline**,
which is centrally owned and could never have been auto-merged anyway, because the two numbers are
not addable.

Exact arithmetic for the integration:

| | Files | Tests |
| --- | --- | --- |
| `integration/master-roadmap` (closure) | 277 | 5,687 |
| `integration/security-remediation` | 302 | 6,198 |
| Test files unique to the closure lineage | **1** — `supabase/tests/closure-notice-environment.test.ts` | **11** cases |
| Test files unique to the security lineage | 26 | — |
| **Combined** | **303** | **6,209** |

So the proposal is: merge the closure lineage into the security lineage, hand-resolve exactly one
file to 303/6,209 with a full accounting, re-certify, and only then may the two closure Edge
Functions be deployed — with the environment isolation intact. **No merge, no deployment and no
schedule activation is authorized here.**
