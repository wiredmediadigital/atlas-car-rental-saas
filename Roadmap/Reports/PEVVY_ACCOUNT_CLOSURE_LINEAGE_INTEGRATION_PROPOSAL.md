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

---

## 2026-12-19 (later) — CORRECTION: the arithmetic above is stale, and using it would fail the gate

The figure **303 files / 6,209 tests** in the table above was arithmetically correct **against
`6f9299d`**, which was the live candidate when this proposal was written. It is no longer the right
answer, because `6f9299d` has been superseded by `2c4def5` (+1 file, +21 cases).

**The merge that should actually happen resolves to 304 files / 6,230 tests.**

| | Files | Tests | Migrations |
| --- | --- | --- | --- |
| Divergence point `5e4d1d3` | 276 | 5,676 | 210 |
| `integration/master-roadmap` (closure lineage) | 277 | 5,687 | 210 |
| `6f9299d` (deployed staging) | 302 | 6,198 | 215 |
| `2c4def5` (invoice candidate) | 303 | 6,219 | 216 |
| **Combined `2c4def5` + closure** | **304** | **6,230** | **216** |

Resolving the baseline conflict to 303 / 6,209 would **fail the Canonical inventory reconciliation
gate**, which is exactly the kind of avoidable failure a stale predicted number causes. This is why
the directive required the arithmetic to be recalculated from actual source rather than inherited.

The underlying measurements are unchanged and were re-derived: exactly **one** closure-unique test
file carrying **11** cases; **27** security-unique files; the two modified closure test files gained
**zero** cases (22→22 and 25→25 — they are `environment: null` pins, four insertions each); and **no
shared test file is touched by both lineages**, so the deltas are additive with no interaction.

**Additional finding not in the original proposal: the closure lineage adds ZERO migrations.**
Verified — 210 migrations at both `5e4d1d3` and `integration/master-roadmap`, 216 at `2c4def5`, and
no migration file unique to the closure lineage. The merge is **Edge Function and workflow only**,
carrying 216 migrations unchanged. That materially lowers its risk: there is no schema change to
review, apply or reverse.

The merge simulation re-run against `2c4def5` reproduces the same single conflict
(`scripts/test-baseline.json`); `account-closure-notice/index.ts` still auto-merges cleanly.

**A third blocker, beyond the merge:** deploying the two closure functions additionally requires
`CLOSURE_NOTICE_ENVIRONMENT` to be set in the staging project. Correct source is not sufficient —
the safeguard is only active when the environment variable exists, and it is an owner-controlled
configuration item.
