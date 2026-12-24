# PEVVY — Wave 2 Commercial Policy Approval and Implementation Authority

Date: 2026-12-21

## Formal owner decision

The owner has explicitly approved all four commercial policy packages without changes:

- Automatic deposits: APPROVED
- Customer eligibility and DNR: APPROVED
- Public booking and identity: APPROVED
- Data governance: APPROVED

Record these approvals in the canonical Owner Decision Register, Wave 2 Owner Decisions report, Master Roadmap, Feature Tracker and execution checkpoint. Preserve previously settled commercial principles. This directive authorizes local implementation, integration and technical certification. It does not authorize staging or production deployment.

## Package W2-D — Automatic security deposits

- Agency-level configurable default deposit; zero is a valid requirement.
- Freeze the contractual requirement when the reservation is confirmed and preserve it when agency defaults later change.
- Apply the agency default during public booking conversion, with no retrospective application to existing confirmed reservations.
- Require deposit satisfaction before checkout where the requirement exceeds zero.
- Manager or higher may adjust or waive the requirement with a mandatory recorded reason.
- Preserve original requirement, adjustment provenance, actor and audit history.
- Satisfaction is based on currently available held funds, excluding pending releases and amounts already applied or refunded. Do not use cumulative historical collections as proof.
- Keep deposit liability separate from rental payment, invoice, credit and tax accounting.
- Address F2. Exclude vehicle/category hierarchies and automatic card preauthorization.
- Enforce the requirement through authoritative server operations, not frontend controls alone.

## Package W2-E — Customer eligibility and Do Not Rent

Implement agency-scoped states: Can rent; Flagged (warning, no extra approval); Restricted (manager+ approval with recorded reason for a new rental commitment); Do not rent (prohibit new commitments until authorized reinstatement).

Authority: staff may view status; manager+ may flag, restrict and approve restricted commitments; owner or agency admin may declare DNR; manager+ may reinstate flagged/restricted; only owner or agency admin may reinstate DNR. Confidential reasons are management-only. Implement explicit audited transitions and reinstatements.

Check hirers and all additional drivers, including reassignment, across rental creation entry points and direct-write boundaries. Preserve confirmed obligations: no automatic cancellation and no blocking return, payment, refund or settlement. Distinguish new commitments from fulfillment. Customer creation/import remains allowed; eligibility is enforced at commitment. Do not infer restrictions from debt; no cross-agency blacklist or automated DNR.

## Package W2-I — International telephone and identity matching

- Require country-qualified phone capture in applicable new customer/public-booking workflows; add a country selector, validate and normalize to E.164, and preserve original input when appropriate.
- Tenant-scoped matching by document identifiers, normalized phone and email.
- Staff review for ambiguous matches, existing customer reuse and persisted authorized different-person determinations.
- Prevent duplicates without auto-merging on weak email/phone matches.
- Preserve historical record and import/export compatibility. Never invent missing country codes or silently normalize ambiguous legacy numbers.

## Package W2-P — Simplified public booking and conversion

Public booking remains a lead/request workflow. Require name, international phone and email; retain selected vehicle, dates/times, duration and transparent pricing; provide a neutral request reference. Submission creates no confirmed reservation or vehicle commitment and requires no account registration, document upload, payment or deposit.

Staff conversion must review identity matches, allow existing customer reuse, preserve lead history/provenance, revalidate availability and authoritative pricing, enforce eligibility for all applicable people, require recorded manager approval for Restricted customers, refuse DNR, apply the deposit requirement and prevent duplicate/concurrent conversions. Never expose confidential eligibility or identity-match details publicly. Integrate existing conversion RPC variants coherently and preserve tax behavior.

## Package W2-G — Eligibility data governance

Implement protected reasons and confidential support, standard reason categories, optional rental/incident links, audited state changes/reinstatement, optional review dates without automatic expiry, persisted identity decisions, management-scoped evidence, export exclusion and tenant isolation.

Agency-closure retention/deletion is explicitly deferred. Identify affected tables and closure-inventory requirements. Escalate only a specific unresolved governance decision if needed to implement or certify safely.

## Integration and certification

Use corrected Wave 1 lineage `476f6e1ab2cd1bfd436d03b000722ce2993398fa` or a subsequently certified successor. Preserve candidates/worktrees. Continue Wave 1 remote certification, Expenses completion and separate webhook remediation. Maximum three concurrent specialists. Recommended order: deposit and eligibility foundations in parallel; telephone/identity; integrated public booking conversion; complete commercial certification. One integration owner controls rental creation, checkout, customer matching and conversion. Lead controls migration ordering, generated DB types and canonical test inventory. Use forward-only migrations and preserve contracts/history.

Certification must cover deposit freeze/settings/zero/collection/release/refund/application/adjustment/checkout/atomicity; eligibility states, roles, people, reassignment, entry points, existing obligations, tenant/confidential access; international normalization and legacy cases; ambiguous matching and durable decisions; public privacy; existing-customer conversion, duplicate/concurrent conversion, deposit/eligibility and tax regressions. Run native PostgreSQL authorization/atomicity/concurrency, full replay, inventory, TypeScript, lint, formatting, guarded build, independent security/product review and synthetic responsive evidence.

## Reporting and exclusions

Save implementation/certification under `Roadmap/Reports/PEVVY_WAVE_2_COMMERCIAL_IMPLEMENTATION_AND_CERTIFICATION_REPORT_20261221.md`. Keep statuses separate: policy approved, implemented, technically certified, deployed, owner accepted.

No staging/production deployment, hosted migration or financial mutation, Stripe replay, Edge deployment or account-closure activation is authorized. Marketing/Broker stay on hold; C2 remains separate; production is unauthorized. Continue without intermediate approval except a real authorization boundary, security finding or unresolved approved-policy interpretation.
