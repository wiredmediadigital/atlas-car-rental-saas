# PEVVY - Agent 04 Assignment: Core Security, Edge Functions, MFA and Account Closure

**Dispatched:** 2026-12-19
**Wave:** Wave 1
**Execution authority:** ASSESSMENT ONLY - implementation, deployment, production access and git
commits/pushes are NOT authorized.
**Deliverable:** exactly one file - `Roadmap/Reports/PEVVY_CORE_SECURITY_ASSESSMENT_20261219.md`

> This records the brief as dispatched, including the established-fact context injected by the lead
> so the specialist would not re-derive completed work. The full specification for this agent is in
> `Roadmap/Prompts/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_20261219.md` section 9.

---

## Boundaries given to the agent

- No modification of any application source, migration, test, config or CI file.
- No migrations, no database changes, no deployment, no `supabase` state-changing commands.
- No production access (`ysnumxtzcgzyabrghxwq`).
- No state-changing git: no commit, push, checkout, reset, clean, stash, merge or rebase; no bare
  `git stash`.
- No access to the primary checkout at `E:\pevvy-car-rental-saas-main` or any Marketing worktree.
- Writing the single assessment document named above is the only file creation permitted.
- Never print a secret. No live exploit attempts of any kind. Staging is read-only to this agent.

## Reading position

Repository `E:\pevvy-master-integration`, branch `integration/master-roadmap`, SHA
`213008b88c8447845655f89550d2a56c3f2c7d5f`. Application source at `E:\pevvy-followon` is `2c4def5`.

## Prior work the agent was told to build on rather than repeat

- `Roadmap/Reports/PEVVY_CORE_SECURITY_REMEDIATION_AND_STAGING_DEPLOYMENT_REPORT.md`
- `Roadmap/Reports/PEVVY_EDGE_FUNCTION_QUALITY_GATE_PROPOSAL.md`
- `Roadmap/Reports/PEVVY_TWO_PHASE_MFA_RECOVERY_PROPOSAL.md`
- `Roadmap/Reports/PEVVY_ACCOUNT_CLOSURE_LINEAGE_INTEGRATION_PROPOSAL.md`
- Captured staging schema and data dumps (paths given to the agent).

## Established facts injected (verify only if doubted, and say so)

- Staging is `6f9299d`: 215 migrations, 302 files, 6,198 tests, CI `50569166220`.
- The invoice candidate is `2c4def5`: 216 migrations, 303 files, 6,219 tests, CI `50575306232`,
  certified and **not** deployed.
- `app` is unexposed and answers `PGRST106`.
- 27 public wrappers exist; none is `SECURITY DEFINER`; all pin `search_path`.
- `billing` v7, `billing-webhook` v4, `mfa-reset` v3 deployed; both account-closure functions are
  **not** deployed.

## Tasks assigned

1. Independently verify candidate `2c4def5` - SHA, certification evidence, migration contents, the
   authorization predicate, tenant isolation, invoice and credit-note numbering compatibility,
   effective grants, regression coverage - then establish the safest integration and release sequence.
2. Assess private schema protection across owners, SECURITY DEFINER usage, search paths, effective
   grants, underlying authorization, direct invocation, anonymous access, authenticated cross-tenant
   access and service-role boundaries, confirming the wrapper pattern across all 27.
3. Separate confirmed evidence, remaining uncertainty, required owner audit-log retrieval, retention
   urgency and potentially affected operations for the historical exposure. Do not claim no incident
   occurred merely because no counter anomaly was found.
4. Assess billing and billing-webhook, including what the 2026-12-08 cut-off in the webhook event
   data implies now that the fix is deployed.
5. Review MFA recovery against the twelve points in the directive, stating plainly that the ordering
   defect is not resolved by what shipped.
6. Verify the Edge Function certification gaps and propose staged adoption, quantifying the day-one
   failure count and splitting real defects from typing friction.
7. Reconcile the account closure lineages and **recalculate the combined test inventory from actual
   source** rather than relying on the earlier predicted 303 files / 6,209 tests.

## Mandatory report metadata required of the agent

Report title; execution date 2026-12-19; workstream; assigned agent; execution authority; repository;
worktree; branch; full commit SHA; sources inspected; evidence references; confirmed findings;
assumptions; recommendations; outstanding decisions; dependencies; blockers; verification
limitations; exact next action. File and line references where practical, and an explicit split
between findings verified by the agent and claims inherited from prior reports.
