# PEVVY - Agent 01 Assignment: Customer Identity, Duplicate Prevention and DR-A

**Dispatched:** 2026-12-19
**Wave:** Wave 1
**Execution authority:** ASSESSMENT ONLY - implementation, deployment, production access and git
commits/pushes are NOT authorized.
**Deliverable:** exactly one file - `Roadmap/Reports/PEVVY_CUSTOMER_IDENTITY_DRA_ASSESSMENT_20261219.md`

> This records the brief as dispatched, including the established-fact context injected by the lead
> so the specialist would not re-derive completed work. The full specification for this agent is in
> `Roadmap/Prompts/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_20261219.md` section 6.

---

## Boundaries given to the agent

- No modification of any application source, migration, test, config or CI file.
- No migrations, no database changes, no deployment, no `supabase` state-changing commands.
- No production access (`ysnumxtzcgzyabrghxwq`).
- No state-changing git: no commit, push, checkout, reset, clean, stash, merge or rebase; no bare
  `git stash`.
- No access to the primary checkout at `E:\pevvy-car-rental-saas-main` or any Marketing worktree.
- Writing the single assessment document named above is the only file creation permitted.
- Never print a secret. Never export customer personal data - counts and patterns only.

## Reading position

Repository `E:\pevvy-master-integration`, branch `integration/master-roadmap`, SHA
`213008b88c8447845655f89550d2a56c3f2c7d5f`. Application source at `E:\pevvy-followon` is `2c4def5`.

## Prior work the agent was told to build on rather than repeat

- The existing detailed customer-domain audit (session tool-result file, path given to the agent).
- `Roadmap/Reports/PEVVY_DR_A_COMMERCIAL_POLICY_DECISION_REGISTER.md` - the mandatory reference,
  authoritative on settled commercial policy.
- `Roadmap/Reports/PEVVY_DR_A_CUSTOMER_ELIGIBILITY_AND_IDENTITY_ARCHITECTURE_PROPOSAL.md`.

## Established facts injected (verify only if doubted, and say so)

- `public.find_customer_duplicates` already exists, is tenant-checked, and matches on documents
  (strong), email and phone (weak). **Its strong branch is dead code** - no caller passes
  `p_documents`.
- **Exactly one** server-side function inserts into `public.customers`: `convert_booking_lead`.
  Everything else is a direct PostgREST write from the browser under RLS, so an all-paths gate must
  be a TRIGGER, not an RPC check.
- Telephone uniqueness does **not** exist, by documented decision: families and companies
  legitimately share a number.
- `customers.phone_normalized` is a generated **digits-only** column, never E.164; no phone library
  exists in the project.
- `customer_documents_unique_number_idx` is a hard per-agency identity key that deliberately spans
  archived customers.
- `convert_booking_lead` unconditionally inserts a customer; its only lock is `booking_leads FOR
  UPDATE`, so two different leads from the same person convert with no contention.

## Tasks assigned

1. Reconcile the decision register, including the apparent inconsistencies in its blocking
   classifications, and report the definitive set of decisions required before implementation, by ID.
2. Assess the four-state eligibility model; produce a state transition matrix and a role and
   authorization matrix.
3. Produce an entry-point enforcement matrix, verifying whether the register's five principal rental
   creation paths remain a complete inventory.
4. Design identity resolution by extending the existing matcher - E.164 versus the digits-only key,
   shared and recycled numbers, archived customers, concurrency, tenant-scoped indexing, migration
   and backfill.
5. Design the booking conversion resolve-or-create flow with locking and an exact transaction
   boundary.
6. Distinguish new creation from confirmed reservations, active rentals, extensions, checkout, return
   and settlement; verify nothing proposed breaks settled protection of existing obligations.
7. Assess data protection: reason visibility by role, customer CSV privacy, account closure purge
   registration (`app.organization_purge_tables()` raises unless new tenant-scoped tables are
   registered), retention.
8. Produce certification scenarios and recommended implementation slices.

**Mandatory:** state explicitly whether the design closes the booking-conversion duplicate-record
bypass. DR-A must not be certifiable while that bypass remains.

## Mandatory report metadata required of the agent

Report title; execution date 2026-12-19; workstream; assigned agent; execution authority; repository;
worktree; branch; full commit SHA; sources inspected; evidence references; confirmed findings;
assumptions; recommendations; outstanding decisions; dependencies; blockers; verification
limitations; exact next action. File and line references where practical, and an explicit split
between findings verified by the agent and claims inherited from prior reports.
