# PEVVY — Current execution checkpoint, 2026-12-24 (night)

**Supersedes** `PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261223.md`. Read this one first.

---

## 1. Where the programme stands

|            |                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Wave 1** | **ACCEPTED (decision D-1)** and deployed to staging at `8fcc1aca481f5c697229f3020550224a174f1434`. 220 migrations applied |
| **Wave 2** | **Certified and independently reviewed. NOT deployed.** Awaiting a separate explicit release authorization                |
| Production | **Untouched and unauthorized** (`ysnumxtzcgzyabrghxwq`)                                                                   |

## 2. The two certified successors — use these, not anything older

|                  | Application                                                                   | Maintenance gate                               |
| ---------------- | ----------------------------------------------------------------------------- | ---------------------------------------------- |
| Branch           | `integration/wave2-successor`                                                 | `integration/wave2-gate-successor`             |
| **Commit**       | **`a8335dec726c4915335d4735a4967beea394fe7b`**                                | **`533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`** |
| Tree             | `f1c31ddb7bf6f207a90822ec7572f41fd09c2cc9`                                    | `ed1e8accf94e2e6de3cf84e0a972b6d5cfc5e04c`     |
| Worktree         | `E:\pevvy-w2-successor`, clean, pushed                                        | `E:\pevvy-gate-successor`, clean, pushed       |
| CI               | **11/11**, run 51676375340                                                    | **11/11**, run 51676486929                     |
| Inventory        | **323 / 6,512**, 0 failed, 0 pending, 0 todo                                  | **324 / 6,514**, same                          |
| Migrations       | 233                                                                           | 233                                            |
| Artifact         | 226 files, `8a20146777b83cfba4839d7f6c42742a2111d6d0ef3b4417154fe3dddfa5c7cf` | **identical**                                  |
| Promotion target | **YES**                                                                       | **NEVER**                                      |

The gate descends from the application successor, so **a fast-forward from `staging` to the gate
would succeed silently** and leave public booking permanently at 503. Its tree carries
`DO-NOT-PROMOTE-THIS-BRANCH.md` because an instruction in a document is not a control.

### Superseded — do not build, test or deploy from any of these

| Commit                    | Status                                                                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1909b4a2…` / `70c10c40…` | Declined by the owner (D-6). 231 migrations, 314/6312 — both figures wrong now                                                                              |
| `a118c9a8…` / `fce789df…` | **Measurement runs.** CI 51616198495 and 51616244276 **failed inventory reconciliation by design.** Preserved as evidence; **never describe them as green** |
| `5d66f04d…` / `467542d1…` | Green at 322/6503 and 323/6505, superseded by the independent-review corrections                                                                            |

## 3. How the test inventory was established

**Measured from one completed integrated run. Never summed from individual agent results.**

The first push of each successor was a _measurement_ run: every job passed except inventory
reconciliation, which failed on deliberate baseline drift and printed the measured figures.
`scripts/test-baseline.json` was set from those figures and the exact-SHA runs re-ran clean with
`reconciled: true`. The later corrections were predicted arithmetically **and then confirmed by
measurement** — 323/6512 and 324/6514 exactly.

## 4. Documents that are now authoritative

| Document                                                                              | What it carries                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Roadmap/Reports/PEVVY_WAVE_2_FINAL_RELEASE_AUTHORIZATION_PACKAGE_20261224.md`        | Candidate identities, findings A–L dispositions, the independent review (§6a), the coordinated release sequence, the recovery correction (§7.3), outstanding decisions, and **the required authorization wording (§9)** |
| `Roadmap/Reports/PEVVY_WAVE_2_MIGRATION_MANIFEST_20261224.md`                         | **New.** 220 → 233, thirteen files with SHA-256 of exact Git bytes, dependencies, transaction characteristics, catalog delta, and the disposable-PostgreSQL upgrade from the real 220 boundary                          |
| `Roadmap/Reports/PEVVY_WAVE_2_OWNER_UAT_GUIDE_20261222.md`                            | 14 scenarios + 4 regressions. Retargeted at `a8335de`; W2-08 gained steps (j) and (k); §1.4a is new; **fixture budget unchanged**                                                                                       |
| `Roadmap/Reports/PEVVY_WAVE_2_COORDINATED_DEPLOYMENT_PLAN_20261222.md`                | Banner replaced with the second revision; superseded identities tabulated                                                                                                                                               |
| `Roadmap/Reports/PEVVY_WAVE_1_WAVE_2_CONSOLIDATED_OWNER_ACTION_CHECKLIST_20261222.md` | What the owner is being asked for, in order                                                                                                                                                                             |
| `Roadmap/Reports/PEVVY_OWNER_DECISION_REGISTER_20261220.md`                           | D-1…D-6 discharged; **ten decisions outstanding**                                                                                                                                                                       |

## 5. Confirmed defects registered but NOT folded into this candidate

| Severity | Defect                                                                                                                                                                                                                                                                          | Why it is out                                                                                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HIGH** | `rental_line_item_deposits` is a frozen `select l.*` view created before `distance_role` and `tax_selection_recorded` existed. A below-estimate distance reconciliation is never classified as a reversal on screen although `app.recalculate_rental_totals` counts it that way | **Pre-existing Wave 1 defect.** Totals agree; only the classification differs. Fixing it needs a fourteenth migration and mixes a Wave 1 financial fix into a Wave 2 release |
| MEDIUM   | `plan_allows_public_booking` is called as a `public` RPC but exists only in `app` → `PGRST202`                                                                                                                                                                                  | Fails open; nothing breaks, but the plan entitlement gate is dead code. Fix is a `public` wrapper — **never schema exposure**                                                |
| MEDIUM   | CSV-imported customers are not linked to the authorization that allowed them; no row cap                                                                                                                                                                                        | Audit attribution. Needs a schema change                                                                                                                                     |
| MEDIUM   | An agency that has used identity or eligibility features cannot be purged                                                                                                                                                                                                       | Fail-closed and correct; no clearance capability exists. Owner-deferred in source                                                                                            |
| LOW      | A demoted manager keeps import authority until their session expires                                                                                                                                                                                                            | One-predicate change in `app.customer_import_session_claim`                                                                                                                  |
| LOW      | Cross-tenant state oracle in the eligibility RPCs (needs a guessed UUID)                                                                                                                                                                                                        | Check membership before any state-dependent message                                                                                                                          |
| LOW      | The column-level `revoke update (eligibility_state)` does nothing; the trigger is the only real control, and it is sound                                                                                                                                                        | Correct the comment; do not rely on the revoke                                                                                                                               |

## 6. Standing constraints, unchanged

- The **`app` schema is private and must never be exposed** through PostgREST. A booking page
  answering 503 is never a reason to move a tenant boundary.
- **Never edit an applied migration.** A change is a new, later-dated file.
- Apply migrations only with `npx supabase db push` after `--dry-run` and approval — never the SQL
  editor, never MCP `apply_migration`. **Eight of the thirteen are non-idempotent.**
- **Never deploy the Wave 2 eleven-argument `public-booking` function against the Wave 1 database**,
  including as recovery. Recovery uses the Wave 1 function archived at `8fcc1aca`.
- Preserve `E:\pevvy-car-rental-saas-main`. Never bare `git stash`. Never force-push.
- Staging is `yeklucfthspvejlkffln`; production `ysnumxtzcgzyabrghxwq` is **prohibited**.

## 7. Not authorized

Wave 2 staging deployment, hosted database migrations, hosted Edge Function deployment, staging
branch promotion, hosted record mutation, production access, Stripe replay, billing webhook
deployment, C2 activation, account purge, destructive recovery, migration history repair.

## 8. Housekeeping

A scratch file `E:\q_tmp.mjs` was created outside every worktree by a review agent. It is harmless —
five lines that list local database names, no secrets — but the safety check refused to delete it
and **the owner should remove it**.
