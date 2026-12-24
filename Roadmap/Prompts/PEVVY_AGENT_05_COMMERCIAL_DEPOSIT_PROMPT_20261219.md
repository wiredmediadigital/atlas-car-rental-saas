# PEVVY - Agent 05 Assignment: Security Deposit Policy and Commercial Integrity

**Dispatched:** 2026-12-19
**Wave:** Wave 1
**Execution authority:** ASSESSMENT ONLY - implementation, deployment, production access and git
commits/pushes are NOT authorized.
**Deliverable:** exactly one file - `Roadmap/Reports/PEVVY_COMMERCIAL_AND_DEPOSIT_ASSESSMENT_20261219.md`

> This records the brief as dispatched, including the established-fact context injected by the lead
> so the specialist would not re-derive completed work. The full specification for this agent is in
> `Roadmap/Prompts/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_20261219.md` section 10.

---

## Boundaries given to the agent

- No modification of any application source, migration, test, config or CI file.
- No migrations, no database changes, no deployment, no `supabase` state-changing commands.
- No production access (`ysnumxtzcgzyabrghxwq`).
- No state-changing git: no commit, push, checkout, reset, clean, stash, merge or rebase; no bare
  `git stash`.
- No access to the primary checkout at `E:\pevvy-car-rental-saas-main` or any Marketing worktree.
- Writing the single assessment document named above is the only file creation permitted.
- Never print a secret. Introduce no accounting policy. Do not activate WP8.

## Reading position

Repository `E:\pevvy-master-integration`, branch `integration/master-roadmap`, SHA
`213008b88c8447845655f89550d2a56c3f2c7d5f`. Application source at `E:\pevvy-followon` is `2c4def5`.

## Prior work the agent was told to build on rather than repeat

- `Roadmap/Reports/PEVVY_WP8_ACCOUNTING_DECISION_REGISTER.md` - 12 decisions, 4 blocking.
- `Roadmap/Reports/PEVVY_DOCUMENT_INTEGRITY_ASSESSMENT.md` - investigation complete, remediation not
  authorized.
- `Roadmap/Handover/Claude/03_COMMERCIAL_POLICIES_AND_INVARIANTS.md` and
  `04_DR_D_CURRENT_STATE_AND_OPEN_DEFECTS.md`.
- Existing WP5 deposit material in `Roadmap/Reports/` and `Roadmap/Prompts/`.

## Established facts injected (verify only if doubted, and say so)

- A required deposit is **not** a collected deposit; that distinction governs the whole design.
- Direct PostgREST writes to `public.rentals` exist, so an all-paths gate must be a trigger - the
  same constraint that shapes DR-A enforcement.
- A DR-D native PostgreSQL concurrency gate is recorded INVALIDATED in `FEATURE_TRACKER.md` with no
  re-run recorded, yet the lineage was promoted.

## Tasks assigned

1. Establish what already exists in the deposit domain - data model, the Take a deposit dialog,
   collection, application, refund and settlement mechanisms, `rental_deposit_position`, release
   machinery and existing invariants - with file and line citations.
2. Assess the configurable policy: enable and disable, agency default, category and vehicle
   overrides, explicit zero, and the proposed vehicle then category then agency-default precedence.
   Recommend for or against a simpler agency-default-only first release.
3. Determine the exact contractual point at which a requirement freezes, and what is frozen with it.
   Guarantee that changing an agency setting cannot silently alter existing reservations.
4. Design server-side checkout enforcement across missing, partial, full, refunded, applied, waived,
   adjusted, concurrent, direct-RPC-bypass and alternative handover paths.
5. Design the deposit satisfaction calculation. A cumulative collection total must not prove the
   requirement is still satisfied after a refund or an application to charges.
6. Produce an explicit financial invariant matrix.
7. Review DR-D acceptance, distinguishing implemented, certified, deployed and owner accepted, and
   **resolve the INVALIDATED concurrency-gate question**.
8. Verify the Document Integrity assessment against current source and propose an architecture.
9. Update the WP8 decision register content within this report, without editing the existing
   register.

## Mandatory report metadata required of the agent

Report title; execution date 2026-12-19; workstream; assigned agent; execution authority; repository;
worktree; branch; full commit SHA; sources inspected; evidence references; confirmed findings;
assumptions; recommendations; outstanding decisions; dependencies; blockers; verification
limitations; exact next action. File and line references where practical, and an explicit split
between findings verified by the agent and claims inherited from prior reports.
