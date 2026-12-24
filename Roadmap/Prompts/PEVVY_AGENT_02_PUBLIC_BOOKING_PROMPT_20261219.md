# PEVVY - Agent 02 Assignment: Public Booking and Reservation Conversion

**Dispatched:** 2026-12-19
**Wave:** Wave 2 (dispatched after Wave 1 completed, so Wave 1 findings could be injected)
**Execution authority:** ASSESSMENT ONLY - implementation, deployment, production access and git
commits/pushes are NOT authorized.
**Deliverable:** exactly one file - `Roadmap/Reports/PEVVY_PUBLIC_BOOKING_ASSESSMENT_20261219.md`

> This records the brief as dispatched. The full specification for this agent is in
> `Roadmap/Prompts/PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_20261219.md` section 7.

---

## Boundaries given to the agent

- No modification of any application source, migration, test, config or CI file.
- No migrations, no database changes, no deployment, no `supabase` state-changing commands.
- No production access (`ysnumxtzcgzyabrghxwq`).
- No state-changing git: no commit, push, checkout, reset, clean, stash, merge or rebase; no bare
  `git stash`.
- No access to the primary checkout at `E:\pevvy-car-rental-saas-main` or any Marketing worktree.
- Writing the single assessment document named above is the only file creation permitted.
- Never print a secret. **No live booking request and no real agency email** - identify controlled test-recipient requirements instead.

## Design constraints given to the agent

Read `DESIGN.md`. Preserve the Depot design language, existing primitives, typography, spacing,
semantic status colours, icons, compact operational layouts, progressive disclosure, responsive
behaviour, keyboard accessibility, focus management, accessible validation and 200% zoom. No
competing design system, no unnecessary pages, no oversized dialogs, no multi-step wizards.
Distinguish existing interface, proposed change, illustrative mockup and verified running
application - and never present a mockup as an implemented screenshot.

## Wave 1 findings injected so the agent would not re-derive them

- Public booking was restored and is live: enabled agency returns HTTP 200, unknown slug 404,
  disabled agency 404, no private vehicle fields in the payload, verified anonymously in a browser.
- `convert_booking_lead` **unconditionally inserts a new customer** - no select against
  `public.customers`, no `on conflict`, no `p_customer_id`. Its only lock is `booking_leads FOR
  UPDATE`, so two different leads from the same person convert with no contention.
- The lead-conversion path has **zero duplicate detection** today.
- The name split is lossy: it splits on the last space, so a single-token name yields a null last
  name.
- Conversion creates **no `customer_documents` row**, so a converted lead can never become a
  strong-match candidate later.
- **`convert_booking_lead` never writes `deposit_minor`** - verified, zero occurrences - so
  public-booking rentals are created with a zero deposit and the pricing guard then refuses client
  changes. Any deposit gate keyed on a required figure would be **silently inert across the whole
  public-booking funnel**.
- `src/lib/supabase/errors.ts` special-cases this function's messages; a new refusal sentence needs a
  mapping entry or it surfaces as "You do not have permission to do that."
- Agent 1's identity architecture is authoritative for this agent - it must be consumed, not
  reinvented. Agent 5's deposit design is authoritative for disclosure.

## Tasks assigned

1. Verify the current implementation: slug resolution, enabled and disabled pages, vehicle opt-in,
   the public projection, availability, pricing, specifications, request submission, confirmation
   page, agency notifications, staff request management and conversion. Confirm the private schema
   boundary is preserved.
2. Form design requiring only **name, telephone, email**. No mandatory date of birth, licence,
   passport, address, document uploads, account registration or payment. If the owner's preferred
   design screenshots are not accessible, say so plainly and present a provisional design rather
   than claiming visual compliance.
3. Confirmation page design, with deposit disclosed **separately** from estimated charges, implying
   neither a confirmed reservation nor any payment taken, and exposing no eligibility, internal notes
   or matching results.
4. Conversion interface consuming Agent 1's design: existing customer selection, duplicate review,
   permitted new creation, internal eligibility warnings, authorized identity resolution, clear
   refusal messages, transactional revalidation. A public request must never be silently refused
   because details match a restricted customer, and restriction information must never reach the
   anonymous requester.
5. Deposit disclosure consuming Agent 5's design; collect nothing at request time; revalidate at
   conversion; address policy changes between request and conversion.
6. Prepare, do not execute, the full verification scenario set.

## Mandatory report metadata required of the agent

Report title; execution date 2026-12-19; workstream; assigned agent; execution authority; repository;
worktree; branch; full commit SHA; sources inspected; evidence references; confirmed findings;
assumptions; recommendations; outstanding decisions; dependencies; blockers; verification
limitations; exact next action. File and line references where practical, and an explicit split
between findings verified by the agent and claims inherited from Wave 1.
