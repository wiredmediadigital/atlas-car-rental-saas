# PEVVY - Agent 03 Assignment: Fleet, Vehicle Rental History, Equipment and CSV

**Dispatched:** 2026-12-19
**Wave:** Wave 2 (dispatched after Wave 1 completed, so Wave 1 findings could be injected)
**Execution authority:** ASSESSMENT ONLY - implementation, deployment, production access and git
commits/pushes are NOT authorized.
**Deliverable:** exactly one file - `Roadmap/Reports/PEVVY_FLEET_AND_RENTAL_HISTORY_ASSESSMENT_20261219.md`

> This records the brief as dispatched. The full specification for this agent is in
> `Roadmap/Prompts/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_20261219.md` section 8.

---

## Boundaries given to the agent

- No modification of any application source, migration, test, config or CI file.
- No migrations, no database changes, no deployment, no `supabase` state-changing commands.
- No production access (`ysnumxtzcgzyabrghxwq`).
- No state-changing git: no commit, push, checkout, reset, clean, stash, merge or rebase; no bare
  `git stash`.
- No access to the primary checkout at `E:\pevvy-car-rental-saas-main` or any Marketing worktree.
- Writing the single assessment document named above is the only file creation permitted.
- Never print a secret. **No import of any record into staging**, and no new rental records created to demonstrate history.

## Design constraints given to the agent

Read `DESIGN.md`. Preserve the Depot design language, existing primitives, typography, spacing,
semantic status colours, icons, compact operational layouts, progressive disclosure, responsive
behaviour, keyboard accessibility, focus management, accessible validation and 200% zoom. No
competing design system, no unnecessary pages, no oversized dialogs, no multi-step wizards.
Distinguish existing interface, proposed change, illustrative mockup and verified running
application - and never present a mockup as an implemented screenshot.

## Wave 1 findings injected so the agent would not re-derive them

- The Fleet UAT remediation is **deployed** at `6f9299d` and certified, with **no authenticated
  owner acceptance**. Rental history, clickable contract numbers, search, filtering, pagination, the
  corrected empty states, the tab-strip fix and the "Record summary" naming are live in the served
  bundle.
- Rental history reuses `fetchRentals` with the same tenancy predicate the Contracts list uses; the
  query builder's return type omits `organizationId` so the caller must supply it.
- Known limitation: a contract whose vehicle pointer has moved is listed under the vehicle it ended
  on, not the one it was planned on. Reassignment-aware history needs a view or RPC.
- Fixtures: Tenant A `DEMO-009` has two completed contracts; `EV-DEMO-006` has one. **A second
  vehicle also plated `DEMO-009` exists in Tenant B with no contracts** - opening the wrong tenant's
  car looks exactly like the feature failing.
- The CSV round-trip fix is deployed; exports produced before it still need hand-editing; a vehicle
  in maintenance or off-road is still refused on re-import because operational status is not
  editable.
- **EV-SPEC import testing remains outstanding.** Zero `EV-SPEC-###` plates exist on staging.
- The equipment catalogue is a Postgres enum with 17 values today.

## Tasks assigned

1. Assess rental activity and history against the requirement for complete historical activity with
   contract number, customer, dates, status and direct navigation; plus search, filters, pagination,
   counts, empty states, ordering, reassignment history, tenant isolation and historical references.
2. Assess Vehicle Details integrity across all six tabs, preserving the distinction between a
   compliance date and an uploaded compliance document, and never presenting unrecorded facts as
   zero, complete or valid.
3. Assess expansion of the equipment catalogue to exactly 75 features (the itemized list is in the
   master prompt section 8.3), including what adding 58 enum values costs, canonical identifier
   preservation, backward compatibility, the CSV contract, Fleet filtering and the public projection.
   GPS tracking and dash camera remain internal by default; never expose tracking identifiers,
   location or telemetry.
4. Assess Fleet CSV across exports, provenance headers, templates, the column inventory, pricing,
   distance, expiry aliases, the five specification fields, blank-versus-zero semantics, duplicates
   and unknown identifiers - and what 75 identifiers do to that contract. Prepare a collision-free
   EV-SPEC sample plan. Distinguish native automated verification from browser or live database
   verification.

## Mandatory report metadata required of the agent

Report title; execution date 2026-12-19; workstream; assigned agent; execution authority; repository;
worktree; branch; full commit SHA; sources inspected; evidence references; confirmed findings;
assumptions; recommendations; outstanding decisions; dependencies; blockers; verification
limitations; exact next action. File and line references where practical, and an explicit split
between findings verified by the agent and claims inherited from Wave 1.
