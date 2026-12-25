# PEVVY — Current execution checkpoint, 2026-12-25

**Supersedes** `PEVVY_CURRENT_EXECUTION_CHECKPOINT_20261224.md`. Read this one first.

---

## 1. Where the programme stands

|                           |                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| **Wave 1**                | **ACCEPTED (D-1)**, deployed at `8fcc1aca481f5c697229f3020550224a174f1434`, 220 migrations applied |
| **Wave 2**                | **Certified, independently reviewed, preflight complete. NOT AUTHORIZED, NOT DEPLOYED**            |
| **Financial remediation** | **Certified separately. Excluded from Wave 2. NOT DEPLOYED**                                       |
| Production                | **Untouched and unauthorized** (`ysnumxtzcgzyabrghxwq`)                                            |

**No hosted mutation has occurred at any point.**

## 2. The three candidates — all verified with remote parity on 2026-12-25

|            | Application                                    | Maintenance gate                               | Financial remediation                          |
| ---------- | ---------------------------------------------- | ---------------------------------------------- | ---------------------------------------------- |
| Branch     | `integration/wave2-successor`                  | `integration/wave2-gate-successor`             | `integration/financial-view-remediation`       |
| **Commit** | **`a8335dec726c4915335d4735a4967beea394fe7b`** | **`533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`** | **`36d523de5044af2524d96acd9c5fb2b07829cc1c`** |
| Tree       | `f1c31ddb…`                                    | `ed1e8acc…`                                    | `c3a29bd3…`                                    |
| Migrations | 233                                            | 233                                            | **234**                                        |
| Suite      | 323 / 6,512                                    | 324 / 6,514                                    | 324 / 6,530                                    |
| CI         | 11/11 · 51676375340                            | 11/11 · 51676486929                            | 11/11 · 51689290292                            |
| Role       | **promotion target**                           | **Edge Function only — NEVER promote**         | **EXCLUDED from Wave 2**                       |

**Wave 2 boundary: 220 → 233, exactly thirteen migrations.** `20270114100000` is not one of them.

## 3. Owner decisions on record

**D-1** Wave 1 accepted · **D-2** ENFORCE server-side phone · **D-3** regenerate types · **D-4** no
blanket deferral · **D-6** corrected successor prepared · **D-7** financial-view remediation
separate · **D-8** booking entitlement `public` wrapper · **D-9** demoted-manager predicate ·
**D-10** CIDR narrowing only after validating connectivity · **D-11** window after a verified fresh
backup · **D-12** recovery operator is the owner personally · **D-13** deposit compatibility PASS ·
**D-14** `BYPASSRLS` PASS.

**D-5 (the window itself) is the only one still open**, and a proposal is on the table.

> **Approval of a disposition is not implementation or deployment authorization.** D-8, D-9 and
> D-10 are **not implemented**. D-7 is implemented and certified but **undeployed**.

## 4. Two conflicts flagged, not absorbed

1. **D-8 and D-9 would collide on migration ordering.** Both need a new migration branching from
   `a8335de`, whose last is `20270113110000` — and the financial remediation has already taken
   `20270114100000`. They need agreed timestamps and an integration order **before** implementation.
   Recommended: D-7, then D-9, then D-8.
2. **D-9 cannot ship inside Wave 2.** It changes `app.customer_import_session_claim`, created by
   Wave 2 migration 12, so it needs a fourteenth migration — which the boundary excludes. "Fix
   before production" is satisfied by a separate candidate applied **after** Wave 2.

## 5. What the preflight established, and what it did not

**PASS, read-only, 2026-12-25:** candidate identities and remote parity · 13/13 migration checksums
vs the certified manifest · live ledger 220 with zero divergence · `app` schema unexposed
(`PGRST106` names `public` alone) · `anon` denied with `42501` · `anon` sees zero storage buckets ·
7 of 11 Edge Functions deployed with `verify_jwt` matching `config.toml` · the deployed
`public-booking` source byte-identical to the archived Wave 1 recovery source · dependency audit
**0 vulnerabilities** at every severity · Hostinger serving the Wave 1 build as real JavaScript,
not the SPA fallback · `origin/staging` at `8fcc1aca` with a clean fast-forward available.

**Owner-executed PASS:** deposit compatibility (**0 of 12 blocked**) and `BYPASSRLS` (`true`, with
`rolsuper` false).

**Not verifiable from here:** active transactions and live writer inventory (needs
`pg_stat_activity`; a window-time check regardless) · Stripe webhook containment (owner dashboard) ·
Auth configuration (owner-attested).

**One caveat that matters.** The deposit PASS has `with_requirement = 0`: none of the twelve
reserved rentals carries a deposit requirement, so the other figures are zero by arithmetic rather
than by funding being checked. **The guard is not exercised by this data**, and **UAT W2-01 must
configure an agency default deposit first** or the whole deposit chain will pass by doing nothing.

## 6. The restoration-order conflict — resolved

The requested sequence deployed the real `public-booking` at step 10 "while maintaining effective
containment". **Data API isolation cannot be that containment**: the function holds the service role
and bypasses PostgREST, and the database CIDR is `0.0.0.0/0` with SSL enforcement off.

Two workable options are set out in the execution directive §7. **Recommendation: keep the
maintenance gate up until the frontend is verified, and deploy the real `public-booking` at step
13a**, immediately before restoring access. The gate's 503 is the only configuration safe against
both the Wave 1 and the Wave 2 schema.

## 7. Proposed window

**2026-12-25 14:00–15:30 UTC = 09:00–10:30 EST (America/Toronto)**, contingent on a **verified**
COMPLETED physical backup dated that day. The night-time alternative (08:00 UTC = 03:00 EST) buys
six hours less recovery exposure and is **not** recommended: the recovery operator is the owner
personally, and every stop condition is a judgement call.

## 8. Authoritative documents

| Document                                           | Role                                                                                                                                                                    |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`PEVVY_WAVE_2_EXECUTION_DIRECTIVE_20261225.md`** | **The execution plan.** Sequence, stop conditions, restoration order, gate status, window, authorization statement. **Authoritative where it differs from older plans** |
| `PEVVY_WAVE_2_MIGRATION_MANIFEST_20261224.md`      | The thirteen, with checksums and re-verification                                                                                                                        |
| `PEVVY_WAVE_2_STAGING_PREFLIGHT_20261224.md`       | The read-only staging evidence                                                                                                                                          |
| `PEVVY_RESIDUAL_FINDINGS_REGISTER_20261224.md`     | Nineteen residual findings, four evidence gaps                                                                                                                          |
| `PEVVY_FINANCIAL_VIEW_REMEDIATION_20261224.md`     | The separate certified candidate                                                                                                                                        |
| `PEVVY_OWNER_DECISION_REGISTER_20261220.md`        | D-1 … D-14                                                                                                                                                              |
| `PEVVY_WAVE_2_OWNER_UAT_GUIDE_20261222.md`         | 14 scenarios + 4 regressions, post-release                                                                                                                              |

## 9. Product delivery sequence — unchanged

1. **Wave 2 deployment and owner acceptance**
2. Separately authorized financial and security remediation (D-7, D-9, D-8, D-10)
3. Remaining core product and fleet roadmap work
4. Remaining platform capabilities
5. **PEVVY Intelligence last**

**PEVVY Intelligence must not displace unfinished core product, financial integrity or security
work. No AI implementation is authorized.**

## 10. Not authorized

Data API disablement · Edge Function deployment · migration execution · staging promotion · Stripe
configuration changes or event replay · database network restriction changes · financial-view
remediation deployment · production access · C2 activation · account purge · billing webhook
deployment · destructive rollback · migration-history repair.

## 11. Housekeeping

`E:\q_tmp.mjs` — a five-line scratch file left outside every worktree by a review agent, listing
local database names, no secrets. A filesystem safety control refused the deletion and it was not
worked around. **Remove it by hand:** `del E:\q_tmp.mjs`.
