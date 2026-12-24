# PEVVY — current execution checkpoint

**Date:** 2026-12-23 · **Lead:** Claude Code (engineering ownership assumed this date)
**Supersedes:** `PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261219.md` for Wave 1/Wave 2 disposition only.

> Status words are used strictly. *Implemented*, *integrated*, *tested*, *independently reviewed*,
> *certified*, *deployed* and *owner accepted* are different things.
> **Nothing below is deployed. Nothing below is owner accepted.**

---

## 1. Where the code is

| Candidate | Branch | Head | Migrations |
| --- | --- | --- | --- |
| Wave 1 UAT remediation | `integration/wave1-uat-remediation` | `8fcc1ac` | 220 |
| Wave 2 reintegration | `integration/wave2-uat-remediation` | `1909b4a` | 231 |
| Deployed staging (unchanged) | `origin/staging` | `6e202a1b` | 218 applied |

Ordered-name SHA-256 of the Wave 1 migration inventory:
`c19bcdee9ef1388d16865f87eeac578b43bae39ba29f26c5a168decb36e711a4`

Guarded staging build artifact (Wave 1): 222 files, SHA-256
`17c2277925a5de556427be9fa1586e6e856f2cfa9cbd405f0e26d093bfa4f163`

Upgrade path from the deployed state: **218 applied → `20270102120000` → `20270102130000` →
eleven Wave 2 migrations → 231.** The two remediation migrations are dated ahead of the Wave 2
sequence, which begins at `20270103100000`, so no reordering was required.

## 2. Corrections to the stated baseline

Both were verified against the repository, not assumed.

1. **Wave 2 does not descend from Wave 1.** Wave 2 and the Wave 1 UAT remediation both descend from
   the deployed staging baseline `6e202a1b` and diverged there. Integration is a real two-lineage
   merge. It produced exactly one conflict, in `scripts/test-baseline.json`.
2. **The uncommitted worktree drafts in `pevvy-uat1222-a/b/c` are superseded, not lost work.** They
   were last written 2026-12-22 23:36; every commit on the two branches is dated 2026-12-23
   13:37–13:42. The worktrees and the recovery archive are preserved untouched.

## 3. What was done

- Both lineages integrated: the amendment branch `673eb13` (UAT-01, 03, 04) and the document branch
  `ff14fce` (UAT-02, 05, 06).
- All six UAT findings implemented and tested. UAT-02, 05 and 06 additionally **verified by eye** in
  rendered PDFs at `E:\pevvy-evidence\w1-remediation-pdfs\`.
- UAT-01 root cause **reproduced** against native PostgreSQL 17.12, not inferred.
- One live defect found by the integration itself: a Postgres numeric typed as `number`, which
  silently suppressed the agreed daily rate that UAT-05 exists to print.
- One verified security hole closed: a manager could delete a rental and destroy its **signed**
  agreement through the FK cascade. `20270102130000` refuses that, narrowly.
- Three tests corrected that could not have failed for the reason they claimed.
- Independent security and TypeScript reviews run; findings triaged, one rejected on evidence.

## 4. Gates

| Gate | Wave 1 | Wave 2 |
| --- | --- | --- |
| Clean `npm ci` | shared modules | **done**, own install |
| Dependency audit, full and production | — | **0 vulnerabilities** |
| Type checking | **clean** | **clean** |
| Lint | **0 errors** (17 pre-existing warnings) | **0 errors** |
| Formatting | **clean** | **clean** |
| Canonical suite | **307 files / 6258 tests, 0 failures** | **314 files / 6312 tests, 0 failures** |
| Targeted document and financial regressions | **pass** | via CI |
| Migration replay (PGlite, every migration) | **pass** | **pass** |
| Native PostgreSQL end-to-end amendment scenario | **pass** | inherits |
| Guarded production build | **pass**, 222 files | **pass** via CI |
| Browser regression | **17/17** against the locally built artifact | via CI |
| PDF generation and visual inspection | **pass**, typed and drawn | n/a |
| Independent review | **done** | inherits Wave 1 |
| Exact-SHA remote CI | **11/11 green**, run 51491924200 | **11/11 green**, run 51497478550 |

A run of the Wave 1 suite on 2026-12-23 20:22 reported 305 files / 6237 tests with two worker
start-up timeouts. That was machine contention caused by running a dependency install and a lint
pass alongside it, not a product failure — no test failed. It is **not** counted, and the suite was
re-run without competing load.

## 5. Outstanding

1. **Targeted owner retest** — `Roadmap/Reports/PEVVY_WAVE_1_TARGETED_OWNER_RETEST_GUIDE_20261222.md`.
   Two synthetic rentals cover all seven checks; the three rentals that already passed are
   deliberately not asked to be repeated.
2. Owner scheduling for the ten review findings deliberately left alone, tabled in
   `PEVVY_WAVE_1_OWNER_UAT_REMEDIATION_AND_RECERTIFICATION_REPORT_20261222.md` section 7.3.

Both candidates are complete, certified locally and green on exact-SHA remote CI. Two CI failures
occurred and both were the same self-inflicted defect: debug instrumentation recovered with the
end-to-end test wrote to a hard-coded `E:/` path that cannot exist on a Linux runner. The second
occurrence was on Wave 2, which had been merged before the fix existed, and was caught by inspecting
the merged tree rather than by waiting for a second red build. The concurrency suite otherwise
passed 75 of 76 assertions against real Docker PostgreSQL, and the previously reported cleanup
errors did not reproduce.

## 6. Next owner authorization required

**A new deployment candidate.** Nothing here may reach staging or production without it. Also still
prohibited and untouched: production access, C2 activation, account purge, billing webhook
deployment and Stripe replay. Marketing and Broker remain on hold.

---

# Addendum — controlled release advancement program (2026-12-23 evening)

**Nothing in this addendum is deployed. Nothing is owner accepted.**

## Candidates and branches

| | Branch | Head | Tree | Migrations | CI |
| --- | --- | --- | --- | --- | --- |
| Wave 1 | `integration/wave1-uat-remediation` | `8fcc1aca481f5c697229f3020550224a174f1434` | `0addb5d96e2cc71f6273da87f3a0e06cc46d5ea4` | 220 | 11/11 |
| Wave 2 | `integration/wave2-uat-remediation` | `1909b4a20d1a76932edc2a5031120c5c7169d2f7` | `617d3ba2adfb66fbe0117bd37c86dd3276c1dcbe` | 231 | 11/11 |
| Maintenance gate | `integration/wave2-maintenance-gate` | `70c10c405c6145308d46deebac10dcb2d6ebb5d4` | — | 231 | **11/11** |

Live staging: **218 applied**, newest `20270102100000`, zero divergence from the Wave 1 candidate,
exactly two pending. Raw ledger at `E:\pevvy-evidence\staging-ledger-20261223.json`.

## Deliverables written

1. `Roadmap/Reports/PEVVY_WAVE_1_FINAL_RELEASE_AUTHORIZATION_PACKAGE_20261223.md`
2. `Roadmap/Reports/PEVVY_WAVE_2_RELEASE_READINESS_RECONCILIATION_20261223.md`
3. `Roadmap/Reports/PEVVY_AI_00_ARCHITECTURE_AND_GOVERNANCE_20261223.md`
4. `Roadmap/Reports/PEVVY_INTELLIGENCE_IMPLEMENTATION_ROADMAP_20261223.md`
5. `Roadmap/Reports/PEVVY_WAVE_3_IMPLEMENTATION_READINESS_20261223.md`

## The next decision is a single owner authorization

Named in §7 of deliverable 1. It covers the whole Wave 1 release sequence; no separate approval is
sought for individual preparation steps. Six owner inputs are required with it: a named recovery
operator and backup timestamp, the current deployed exposed-schema selection, acceptance of the
Storage containment classification, acknowledgement that Edge runtime inactivity cannot be
independently verified, the Stripe webhook delivery state, and the Hostinger Node minor.

## Carried forward, unchanged

Production unauthorized. C2 activation, account purge, billing webhook deployment and Stripe replay
out of scope and untouched. Marketing and Broker on hold. Wave 2 remains gated on a successful
Wave 1 staging release, targeted owner acceptance, and separate explicit Wave 2 authorization.

---

# 2026-12-24 — WAVE 1 DEPLOYED TO STAGING AND OPERATIONALLY RESTORED

**Owner acceptance is NOT claimed.** Targeted UAT is outstanding.

| | |
| --- | --- |
| Deployed candidate | `8fcc1aca481f5c697229f3020550224a174f1434` |
| Staging ledger | **220 / 220** |
| `origin/staging` | the exact candidate |
| Data API | restored, **`public` the sole exposed schema** |
| Evidence | `E:\pevvy-evidence\20261224_WAVE1_RELEASE\` with `MANIFEST.sha256` |

Wave 2 `1909b4a2…` and maintenance gate `70c10c405c6145308d46deebac10dcb2d6ebb5d4` (CI 51502760925,
11/11) remain **certified and undeployed**, gated on Wave 1 owner acceptance and separate
authorization. The 220→231 boundary is the Wave 2 migration set.

**Next action is the owner's:** the targeted retest at
`Roadmap/Reports/PEVVY_WAVE_1_TARGETED_OWNER_RETEST_GUIDE_20261222.md` — two scenarios, seven
checks.

---

# 2026-12-24 (evening) — Wave 1 UAT complete; Wave 2 package ready

| | |
| --- | --- |
| Wave 1 | **DEPLOYED** to staging, `8fcc1aca…`, 220/220. **All 7 UAT checks PASS.** Formal acceptance **NOT GIVEN** |
| Wave 2 | `1909b4a20d1a76932edc2a5031120c5c7169d2f7`, tree `617d3ba2…`, 231 migrations, CI 11/11 (51497478550). **NOT deployed** |
| Maintenance gate | `70c10c405c6145308d46deebac10dcb2d6ebb5d4`, tree `38997dab…`, CI 11/11 (51502760925). **NOT deployed** |

**Three facts that govern any Wave 2 release:**

1. The gate tree holds a **5-line 503 stub**; it is a descendant of the candidate, so **promoting it
   would leave public booking permanently at 503**. Deploy it as an Edge Function only; promote to
   `1909b4a2…`.
2. Deployed Wave 1 calls `public_booking_create_lead` with **9** args, Wave 2 with **11**, and
   `20270109100000` drops the 9-arg overload.
3. **`customer-phone-identity` is a new slug, never deployed.** Without it every staff customer
   create/update fails. Deploy it **before** `public-booking`.

Two of the eleven migrations are **non-idempotent** — forward single application only.

**Open owner decisions:** mandatory-phone enforcement on the import API path; whether to regenerate
`database.ts`; accepting findings E–L as backlog; and the maintenance window.

**Deliverables:** `PEVVY_WAVE_1_ACCEPTANCE_CLOSEOUT_20261224.md`,
`PEVVY_WAVE_2_FINAL_RELEASE_AUTHORIZATION_PACKAGE_20261224.md`,
`PEVVY_WAVE_2_OWNER_UAT_GUIDE_20261222.md` (974 lines).
