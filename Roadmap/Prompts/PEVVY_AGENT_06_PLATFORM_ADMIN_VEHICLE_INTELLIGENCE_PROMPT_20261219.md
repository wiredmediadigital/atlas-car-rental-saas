# PEVVY - Agent 06 Assignment: Platform Administration and Vehicle Intelligence

**Dispatched:** 2026-12-19
**Wave:** Wave 2 (dispatched after Wave 1 completed, so Wave 1 findings could be injected)
**Execution authority:** ASSESSMENT ONLY - implementation, deployment, production access and git
commits/pushes are NOT authorized.
**Deliverable:** exactly one file - `Roadmap/Reports/PEVVY_PLATFORM_ADMIN_AND_VEHICLE_INTELLIGENCE_ASSESSMENT_20261219.md`

> This records the brief as dispatched. The full specification for this agent is in
> `Roadmap/Prompts/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_20261219.md` section 11.

---

## Boundaries given to the agent

- No modification of any application source, migration, test, config or CI file.
- No migrations, no database changes, no deployment, no `supabase` state-changing commands.
- No production access (`ysnumxtzcgzyabrghxwq`).
- No state-changing git: no commit, push, checkout, reset, clean, stash, merge or rebase; no bare
  `git stash`.
- No access to the primary checkout at `E:\pevvy-car-rental-saas-main` or any Marketing worktree.
- Writing the single assessment document named above is the only file creation permitted.
- Never print a secret. No DNS, no external infrastructure, no paid subscription. These are strategic planning packages, not implementation authority.

## Design constraints given to the agent

Read `DESIGN.md`. Preserve the Depot design language, existing primitives, typography, spacing,
semantic status colours, icons, compact operational layouts, progressive disclosure, responsive
behaviour, keyboard accessibility, focus management, accessible validation and 200% zoom. No
competing design system, no unnecessary pages, no oversized dialogs, no multi-step wizards.
Distinguish existing interface, proposed change, illustrative mockup and verified running
application - and never present a mockup as an implemented screenshot.

## Wave 1 findings injected so the agent would not re-derive them

- **The `app` schema is private and must never be exposed through PostgREST** - now recorded in
  `CLAUDE.md`. 68 of its 259 functions are granted to `authenticated`, so exposure turns each into a
  callable endpoint.
- The approved pattern for reaching `app` from outside is a thin `public` wrapper: invoker rights
  (never `security definer`), `set search_path = ''`, revoked from `public, anon, authenticated`,
  granted to `service_role` alone, with a verification block that refuses to apply unless that holds.
- `app.has_min_role` already requires a verified second factor.
- `app.organization_purge_tables()` **raises** unless every `public` table carrying
  `organization_id` is registered. Any new tenant-scoped table must be registered in the same change
  that creates it.
- The equipment catalogue is a Postgres enum with 17 values; Agent 3 is assessing expansion to 75.
- `vehicles.category` is nullable free text with no enum, FK or index, and CSV import aliases
  `category`, `segment` and `class` onto it. Nothing structural may be keyed on it.

## Tasks assigned

1. **Verify** whether any platform administration surface already exists rather than assuming none
   does - search for admin routes, platform roles, cross-tenant queries, frontend service-role usage
   and any operator concept distinct from agency membership. Report what is found, including nothing.
2. Compare architectures (separate frontend and build; isolated route group; shared repository;
   deployment, authentication and authorization boundaries; shared versus isolated infrastructure)
   and give a clear recommendation with reasoning.
3. Satisfy and state explicitly: no unrestricted impersonation, cross-tenant access, billing override
   or destructive operation; **no service-role credential may reach a browser**, with a precise
   explanation of how platform operations reach the database instead; the private schema stays
   private; platform authorization is enforced server-side.
4. Produce the phased roadmap PA-00 to PA-11 and propose the smallest secure first release, with the
   cut justified.
5. Assess an internal Global Vehicle Catalogue, treating dataset sourcing and licensing as a real
   question: name candidate sources only where their licence can be stated, and say so where it
   cannot. Do not assume public accessibility implies a commercial redistribution licence.
6. Assess dynamic onboarding and duplication against two invariants: catalogue changes must not
   silently modify existing agency vehicles or historical rentals, and the catalogue must not become
   a runtime dependency for checkout, return or existing rental operations. Duplication must not copy
   plate, VIN, odometer, current readings, condition, compliance dates, financing, acquisition
   records, photos, tracking identifiers, rental history or public booking opt-in.
7. Treat as explicitly deferred: VIN decoding and scanning, external live vehicle APIs, plate lookup,
   build-sheet integration, cross-agency contributions and paid automotive subscriptions.

## Mandatory report metadata required of the agent

Report title; execution date 2026-12-19; workstream; assigned agent; execution authority; repository;
worktree; branch; full commit SHA; sources inspected; evidence references; confirmed findings;
assumptions; recommendations; outstanding decisions; dependencies; blockers; verification
limitations; exact next action. File and line references where practical, and an explicit split
between findings verified by the agent and claims inherited from Wave 1.
