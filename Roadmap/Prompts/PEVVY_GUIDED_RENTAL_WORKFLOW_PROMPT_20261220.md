# PEVVY — Guided Rental Workflow and Booking Checklist

**Received:** 2026-12-20
**Archived by:** lead orchestrator
**Execution authority:** ASSESSMENT AND PLANNING ONLY — implementation and deployment require
separate owner authorization.
**Status:** Assessment dispatched 2026-12-20. Deliverable:
`Roadmap/Reports/PEVVY_GUIDED_RENTAL_WORKFLOW_ASSESSMENT_20261220.md`

> Directive as issued, preserved so the workstream can be resumed without chat history.

---

## Objective

Add a dedicated Guided Rental Workflow feature to the existing Core product roadmap: guide agency
staff through the complete rental lifecycle using a persistent four-step progress indicator and a
contextual operational checklist.

Proposed stages:

1. Reservation
2. Rental preparation
3. Checkout and vehicle handover
4. Return and financial settlement

## Requirements

- Display a compact numbered progress indicator on the **existing** rental details page.
- Automatically determine progress from authoritative rental, customer, document, inspection,
  payment and deposit records.
- Display completed, pending, incomplete and not-applicable requirements.
- Clearly identify the next recommended action.
- Provide direct navigation to the **existing** interface required to complete each action.
- Distinguish mandatory requirements from recommendations.
- Support agency-configurable requirements where appropriate.
- Enforce approved mandatory requirements **server-side**.
- Support direct rentals, staff-created reservations and converted public booking requests.
- Support early checkout, extensions, vehicle substitution, cancellation and early return.
- Preserve access to outstanding financial obligations after vehicle return.
- **Do not incorrectly prevent a physical return because financial settlement is incomplete.**
- Do not fabricate historical checklist completion.
- Preserve existing rental lifecycle statuses and commercial invariants.

## Architecture

Reuse existing rental workflows, dialogs, RPCs and database records.

Do not create a competing rental lifecycle, duplicate checklist data, or an unnecessary multi-page
wizard.

**Assess existing WP9 operational checklist functionality before proposing additional
infrastructure.**

Coordinate with: DR-A customer identity and eligibility · DR-D optional products · Security Deposit
Policy · Document Integrity · Fleet inspections · Vehicle availability · Public booking conversion ·
WP8 financial reporting · WP9 operational workflows.

## Documentation

Save this directive in the established `Roadmap/Prompts/` directory. Prepare a dated assessment
report at `Roadmap/Reports/PEVVY_GUIDED_RENTAL_WORKFLOW_ASSESSMENT_YYYYMMDD.md` covering the proposed
interface, stage definitions, task completion rules, mandatory enforcement matrix, dependencies,
exception handling, certification scenarios and owner UAT requirements.

Include the feature in the proposed master roadmap amendments, feature tracker, implementation plan
and execution checkpoint.

## Authorization

Assessment and planning only. Do not implement or deploy without separate owner authorization.
Broker integrations and Marketing remain on hold.

---

## Lead orchestrator's dispatch notes (2026-12-20)

Context supplied to the specialist beyond the directive itself, so the record shows what it was told:

**Reading position corrected at dispatch.** All application source is to be read from
`E:\pevvy-followon` @ `2c4def5666582f2edd61794f0aa58e9091ddb796`, **not** from
`E:\pevvy-master-integration`. The latter is the documentation lineage; 70 `src/` files differ. An
earlier wave was briefed incorrectly on this point and had to be corrected mid-run.

**Starting signals verified by the lead before dispatch:**

- WP9 exists — `supabase/migrations/20261203101000_rental_exception_kinds.sql`,
  `20261203101100_rental_exceptions.sql`, `src/features/rentals/components/RentalExceptions.tsx`,
  `src/features/rentals/exception-copy.ts`. The specialist must determine whether this is already
  the checklist substrate before proposing anything new.
- A checklist component already exists — `src/features/overview/components/SetupChecklist.tsx`.
- A wizard precedent exists — `src/features/financing/components/AgreementWizard.tsx` — noted so it
  is not reinvented, though the owner explicitly does not want a wizard here.
- `status='active'` is written in exactly one statement, inside `rental_check_out`, and
  `rental_early_handover_confirm` delegates to it. That single chokepoint matters for any
  server-side enforcement proposal.

**Cross-workstream constraints carried in from the 2026-12-19 assessments**, to be consumed rather
than restated:

- Direct PostgREST writes to `public.rentals` exist, so an RPC-only gate is insufficient; mandatory
  enforcement must be a trigger or sit at the `rental_check_out` chokepoint.
- A required deposit is **not** a collected deposit, and a cumulative collection total must not prove
  satisfaction after a refund or an application to charges.
- DR-A eligibility must not block **existing** obligations — returns, payments, refunds, credit
  notes or document access.
- `convert_booking_lead` creates rentals with a zero deposit today, so any stage keyed on a required
  deposit figure would be inert for converted public bookings.
