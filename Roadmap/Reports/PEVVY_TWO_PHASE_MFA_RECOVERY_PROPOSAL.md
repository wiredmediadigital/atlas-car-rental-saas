# Two-Phase MFA Recovery — Proposal

**Planning only. Not implemented and not authorized for implementation.**

The correction shipped in `6f9299d` stops a reset that happened being reported as one that did not.
It does **not** remove the underlying ordering defect: factors are deleted before the recording step,
and a failure after that point can still leave the audit trail missing. This proposal is the durable
fix, and it is deliberate about what it cannot do.

## 2026-12-19 — Proposed architecture

### Two-phase MFA recovery — proposed architecture

The correction already shipped stops the lie. It does not remove the ordering defect: factors are
deleted, and a later failure can still leave the trail missing. The durable fix is to make the
*intent* survive the destructive step.

**The governing rule, and the reason for the design:** a record written before deletion must not
assert that deletion happened. So the pending row records that an **authorized operation started** —
never that factors were removed.

**Data model** — one new table, tenant-scoped, append-mostly:

| Column | Purpose |
| --- | --- |
| `id` | the operation identifier; idempotency key for retries |
| `organization_id` | null on the self path; set on the owner path |
| `subject_user_id`, `actor_user_id` | who was reset, by whom |
| `mode` | `self` \| `member` |
| `state` | `pending` \| `completed` \| `failed` \| `unresolved` |
| `factor_ids` | captured **before** deletion — opaque ids only |
| `factors_expected`, `factors_removed` | expected at start; actual on settle |
| `started_at`, `settled_at`, `failure_category`, `attempts` | lifecycle |

No recovery code, no factor secret and no authenticator material is stored — only opaque ids, counts
and timestamps.

**State transitions.** `pending` is written after authorization succeeds (the recovery code consumed,
or the owner's active-owner role verified) and **before** the first deletion. Then: all factors
deleted and all per-agency events written → `completed`; nothing deleted → `failed`, and the account
is untouched; anything in between, including "deleted but not recorded" → `unresolved`.

**Reconciliation** is what makes `unresolved` finite. A sweep lists operations left `pending` or
`unresolved` beyond a threshold and compares the recorded `factor_ids` against the subject's
**actual current factors** through the GoTrue admin API — verifying real authentication state rather
than trusting either record. None of the recorded factors remaining means the deletion did happen:
settle `completed` and write the missing events. Some remaining means a human decides.

**Concurrency and idempotency.** A unique partial index on `(subject_user_id)` where
`state = 'pending'` makes a second concurrent reset for the same subject impossible rather than
merely unlikely; the loser joins the existing operation or is refused. The existing
authorise-before-delete order is unchanged.

**Authorization.** Unchanged in character: decided in TypeScript, because `app.has_min_role` requires
aal2 and the people using this path are exactly those who cannot produce a second factor. The table is
written only through service-role RPCs reached by a `public` wrapper, per the private-schema
invariant.

**Agency visibility.** Owners keep seeing the per-agency `security_events` fan-out they see today;
the operation table is the reconciliation surface, RLS-scoped by `organization_id` on the same
pattern.

**Two constraints that bind the migration.** The new table carries `organization_id`, so
`app.organization_purge_tables()` will **refuse the migration** unless it is registered in the purge
or keep list — the same self-check that guards DR-A's tables. And retention must be decided
explicitly, because this is security-audit evidence.

**Certification scenarios:** successful recovery; recording failure after deletion settling to
`unresolved` and then reconciling; deletion failure with nothing removed leaving the account intact;
partial deletion; two concurrent requests yielding one pending operation; an unauthorized request
writing no row at all; reconciliation against real factor state; tenant isolation on the visibility
query; and purge registration.

**What this does not do, stated plainly:** it does not restore deleted factors. Nothing can. It makes
the loss of the audit trail recoverable instead of permanent, and it never claims a deletion that did
not happen.
