# PEVVY — Master Multi-Agent Product Assessment and Implementation Readiness Directive

**Received:** 2026-12-19
**Archived by:** lead orchestrator
**Programme:** Core Product Stabilization and Strategic Development
**Execution mode:** Assessment, architecture, planning and independent review
**Implementation authority:** NOT GRANTED
**Deployment authority:** NOT GRANTED
**Production access:** PROHIBITED
**Marketing:** ON HOLD

> This file preserves the directive as issued, so a future agent can resume the programme without
> reconstructing it from chat history. The directive's own section numbering is kept.

---

## 1. Primary objective

Conduct a coordinated, multi-agent assessment of the current PEVVY platform, reconcile the
authoritative roadmap against actual implementation and deployment evidence, resolve architectural
dependencies, and prepare a consolidated implementation programme for owner approval.

Consolidates and supersedes all previously drafted but unsent directives concerning: core security
remediation; customer identity and duplicate prevention; customer rental eligibility and Do Not Rent
(DR-A); public booking improvements; booking request conversion; automatic security deposit
requirements; vehicle rental activity and historical rentals; fleet equipment expansion; fleet CSV
integrity; DR-D commercial acceptance; Document Integrity; financial reporting; account closure; MFA
recovery; Edge Function quality assurance; Platform Administration; Vehicle Intelligence; and
documentation and roadmap governance.

Previously proposed features are not implemented or approved merely by appearing in this directive.
The purpose is to establish implementation readiness and return a consolidated report **before**
implementation begins.

## 2. Repository and environment

| | |
| --- | --- |
| Expected primary worktree | `E:\pevvy-master-integration` |
| Expected integration branch | `integration/master-roadmap` |
| Repository | `wiredmediadigital/atlas-car-rental-saas` |
| Staging Supabase project | `yeklucfthspvejlkffln` |
| Staging application | `https://quantum-lavenderblush-buffalo-97.hostingersite.com/` |

Before assigning agents: verify the repository root; the current branch and full SHA; worktree
status; existing worktrees and integration branches; uncommitted and untracked work; the latest
remote references; staging source lineage from read-only evidence; read `AGENTS.md`, `CLAUDE.md`,
`DESIGN.md` and repository instructions; locate existing roadmap, reports, prompts, decisions and
handover documents; establish the authoritative execution checkpoint.

Do not assume the expected branch or reported staging commit remains current. Do not clean, reset,
stash, rebase, merge, cherry-pick, remove worktrees or overwrite existing work. Document any
discrepancy and assess its consequences.

## 3. Execution authorization

**Authorized:** read-only repository investigation; source inspection; git history and lineage
inspection; migration inspection; test and certification evidence inspection; read-only architecture
analysis; non-mutating local verification; staging evidence review; UI design proposals and isolated
non-production mockups; preparation of assessment reports, implementation plans, proposed roadmap
amendments, owner decision registers and future execution prompts; independent review.

Writing assessment documentation is an explicitly authorized exception to the read-only source
boundary.

**Not authorized:** application source implementation; database migrations; database configuration
changes; staging data mutations; deployment; production access; Edge Function deployment;
authentication configuration changes; Stripe configuration changes; live email delivery; account
closure execution; destructive testing; modification of certified candidates; changes to existing
commercial policies; resumption of Marketing; installation of new production dependencies; creation
of external infrastructure; paid API subscriptions; **git pushes or commits without separate
authorization**.

Successful assessment is not implementation approval. **Stop after delivering the consolidated
assessment.**

## 4. Existing technical baseline

Consume existing reports as baseline evidence. Do not repeat completed investigations unless the
source lineage changed, evidence is incomplete, or independent verification finds a discrepancy.

**4.1 Latest reported staging checkpoint** — deployed source `6f9299d`; CI run `50569166220`; gates
11/11; 215 migrations; 302 test files; 6,198 tests. Reported deployed capabilities: public booking
restoration; private application-schema RPC wrappers; billing Edge Function remediation; billing
webhook remediation; MFA reset plumbing remediation; CSV round-trip corrections. Verify these.
Deployment is not owner acceptance and not authenticated end-to-end verification.

**4.2 Certified invoice allocation security candidate** — `2c4def5`; CI run `50575306232`; gates
11/11; 216 migrations; 303 test files; 6,219 tests. Certified but not deployed. Preserve it.
Establish the safest integration and release sequence without implementing or deploying it.

**4.3 Account closure lineage** — environment-isolation safeguards exist on a separate certified
lineage that diverged from the security integration lineage. Verify the exact candidate, common
ancestor, branch relationships, merge-simulation evidence, migration inventory, shared test-baseline
conflicts, environment-specific notice safeguards, scheduler isolation and deployment dependencies.
Do not deploy closure functions without environment safeguards. **Recalculate the combined test
inventory from actual source rather than relying on earlier predicted arithmetic.**

**4.4 Security exposure findings** — the private `app` schema was previously exposed through
PostgREST and the exposure was subsequently removed; billing, billing-webhook, MFA reset and public
booking depended on calls through it; the private schema must remain unexposed; public wrappers are
the approved direction; of 68 functions previously callable by authenticated users, one confirmed
cross-tenant mutation risk involved `app.assign_invoice_number`; invoice counter evidence did not
identify unexplained number consumption; absence of counter anomalies does not establish absence of
unauthorized reads or all possible misuse.

Preserve the distinction between confirmed vulnerability, executability, observed exploitation,
absence of observed exploitation, and unavailable historical evidence. Do not claim the exposure
mechanism or responsible actor has been established without audit evidence. Identify outstanding
gateway and Supabase audit-log retrieval requirements and their retention urgency.

**4.5 Existing source documents** — locate and consume reports covering account closure lineage
integration; core security remediation; customer identity and DR-A architecture; Edge Function
quality gates; two-phase MFA recovery; Fleet UAT remediation; public booking restoration; CSV
round-trip remediation; DR-D implementation and certification; post-MP026 architecture and roadmap
assessment; current execution checkpoints. **Mandatory additional reference:**
`PEVVY_DR_A_COMMERCIAL_POLICY_DECISION_REGISTER.md`. Preserve historical content; do not create
competing reports that merely repeat findings.

## 5. Multi-agent orchestration

One lead orchestrator; six specialist agents; one independent reviewer. **Maximum concurrency:
three specialist agents**, subject to available resources. Two coordinated waves.

If the environment cannot support genuine parallel agents, report that limitation and execute
equivalent sequential assessments. **Do not fabricate agent execution.**

- **Wave 1 — operational and security foundations:** Agent 1 (customer identity, duplicate
  prevention, DR-A); Agent 4 (core security, invoice hardening, account closure, MFA, Edge
  Functions); Agent 5 (security deposit policy, commercial lifecycle, DR-D, Document Integrity, WP8).
- **Wave 2 — product experience and strategic architecture:** Agent 2 (public booking, booking
  confirmation, reservation conversion); Agent 3 (Fleet, rental history, equipment, CSV); Agent 6
  (Platform Administration, Vehicle Intelligence).

Wave 2 must consume relevant Wave 1 findings. The lead may adjust order where dependencies justify
it, preserving the concurrency limit and documenting the change.

**Shared ownership.** Only the lead prepares consolidated changes to the master roadmap, feature
tracker, programme dependency map, owner decision register and execution checkpoint. For future
implementation, identify exclusive ownership of `scripts/test-baseline.json`,
`src/types/database.ts`, migration numbering and sequencing, shared RPC signatures, shared commercial
lifecycle functions and staging release manifests. **Do not modify these application files during
assessment.** Specialists save their own reports in separate assigned files. The independent reviewer
must not reproduce specialist conclusions.

## 6. Agent 1 — customer identity, duplicate prevention and DR-A

Establish a reliable customer identity and rental eligibility architecture that prevents restricted
customers circumventing agency decisions through duplicate records or alternative rental creation
paths.

Read `PEVVY_DR_A_COMMERCIAL_POLICY_DECISION_REGISTER.md` and treat its settled principles as
authoritative unless a later explicit owner decision supersedes them. Reconcile every outstanding
decision; the document contains eight identified blocking answers plus schema-shaped and deferred
questions; **reconcile the apparent inconsistencies in its blocking classifications** and report the
definitive set required before implementation. Do not silently convert recommendations into approved
policy.

**Settled commercial principles to preserve:** agency-specific eligibility only; no cross-agency
blacklist; no automatic restriction derived from customer balances; separation of eligibility from
licence validity, archive and financial status; separate current state and append-only event
history; structured reason and mandatory explanation; authoritative transactional enforcement; public
booking remains a request or lead; existing contractual obligations remain serviceable; no automatic
cancellation of existing rentals; no blocking of returns, existing contractual checkout, extensions,
payments, refunds, credit notes, eligible Void operations or document access solely because a new
restriction was imposed.

**Proposed four states:** Can rent (normal creation); Flagged (visible internal warning); Restricted
(authorized manager approval with recorded reason); Do not rent (refuse new rental commitments). A
DNR customer must not be bypassed by an ordinary booking override. Reinstatement requires a separate
authorized and audited status change. The state set, role thresholds, acknowledgement, approval
semantics and reinstatement all require explicit owner confirmation.

**Identity resolution** — inspect `find_customer_duplicates`: match criteria, telephone and email
normalization, name matching, identity document matching, archived handling, tenant isolation,
callers, customer creation and update paths, CSV import, booking conversion. Do not build a competing
matcher if the existing one can be safely extended.

**International telephone normalization** is a primary owner requirement. Assess country calling
codes, E.164, national-format entry, country selection, leading zeros, formatting differences,
invalid and incomplete numbers, historical records, shared family/business numbers, recycled numbers,
multiple contact numbers, concurrent creation, tenant-scoped indexing, migration and backfill. A
telephone number does not uniquely prove identity. Do not introduce unconditional database uniqueness
without resolving legitimate shared-number scenarios. Proposed policy: a strong normalized telephone
match requires identity resolution before a new rental commitment. Name variation must not defeat a
strong telephone match. Do not auto-merge records or auto-transfer a restriction to a different
individual sharing a number.

**Booking conversion** — preserve request-versus-reservation. Assess replacing unconditional customer
creation with: lock the booking request; resolve normalized identity evidence; present matches; reuse
where appropriate; permit new creation only after required duplicate checks; require authorized
resolution for ambiguous strong matches; recheck eligibility; recheck availability, pricing and other
conditions; create the reservation atomically; preserve conversion and identity-resolution evidence.
Do not remove legitimate new-customer creation merely to avoid duplicates. Assess simultaneous
requests and concurrent conversions.

**Server-side enforcement** — verify all creation paths including `public.rental_create_taxed`,
`public.rental_create_taxed_with_optional_products`, `public.rental_create`,
`public.convert_booking_lead`, direct PostgREST writes to `public.rentals` and
`public.rental_drivers`, `rental_confirm`, customer and driver reassignment, and any new path. The
register identified five principal paths — verify that inventory remains complete. Assess reuse of
`app.lock_driver_commitment`, ordered advisory locks, deferred driver commitment validation, existing
confirmation locking and tenant authorization patterns. Cover hirer, primary driver and additional
drivers. Enforcement must not be bypassable through direct authenticated writes; do not rely on
frontend warnings, hidden buttons or RPC-only checks where direct writes remain possible. Do not
trust caller-set session or transaction configuration as authorization unless its integrity is
independently established.

**Existing obligations** — distinguish new creation, draft confirmation, new driver addition,
customer substitution, confirmed reservation, active rental, contractual extension, checkout of an
existing commitment, return and settlement. Propose showing affected future reservations when
eligibility changes; do not automatically cancel or financially modify them.

**Administration** — profile badge; directory filters; booking request warnings; rental creation
warnings; reason categories; mandatory explanations; optional rental and incident references;
temporary and indefinite restrictions; review dates; expiry behaviour; authorized reinstatement;
append-only history; role-based visibility; customer CSV privacy; account closure purge registration;
retention and data protection. Do not introduce jurisdictional licence or minimum driver age rules
without separate approval.

**Deliverables:** architecture and gap analysis; identity matching design; state transition matrix;
role and authorization matrix; entry-point enforcement matrix; transaction and concurrency design;
booking conversion design; data-protection assessment; migration and compatibility proposal; UI
proposals; certification scenarios; owner decision register; recommended implementation slices.

**DR-A must not be certified complete if booking conversion remains a known duplicate-record
bypass.**

## 7. Agent 2 — public booking and reservation conversion

Improve the public booking experience while preserving its request-based architecture and
coordinating safe conversion with Agent 1.

Verify the latest implementation and reported restoration: agency slug resolution; enabled and
disabled pages; vehicle public opt-in; public projection; availability; pricing; specifications;
request submission; confirmation page; agency notifications; staff request management; reservation
conversion. Preserve the private schema boundary.

**Form** — use the owner's preferred design screenshots as the visual reference; if unavailable,
identify that limitation and prepare a provisional design rather than claiming exact visual
compliance. The contact form must require only **name, telephone, email**. Do not add mandatory date
of birth, driving licence, passport, residential address, identity-document uploads, account
registration or payment information. Existing rental selection details remain part of the request.
Assess international telephone input, autocomplete, validation, accessible errors, mobile and desktop
layout, submission progress, duplicate submission protection, and a clear distinction between request
and confirmed reservation.

**Confirmation page** — clear request-received confirmation; reference; selected vehicle; requested
pickup and return; relevant estimated pricing; separate security deposit disclosure where applicable;
agency contact where appropriate; clear next steps. Do not imply a reservation is confirmed or that
payment or deposit was collected. Do not expose eligibility, internal notes or matching results.

**Conversion** — coordinate with Agent 1; do not invent a separate identity architecture. The staff
interface must support existing customer selection, potential duplicate review, new customer creation
when permitted, internal eligibility warnings, authorized identity resolution, clear domain-specific
refusal messages and transactional revalidation. A public request must not be silently refused solely
because details match a restricted customer, and restriction information must not reach the anonymous
requester.

**Security deposit disclosure** — coordinate with Agent 5: estimated rental charges; applicable
estimated deposit; clear separation; collection expectations; relevant agency terms. Public booking
must not collect a deposit or create a deposit transaction. Assess how policy changes between
submission and conversion are communicated.

**Verification** — review existing anonymous browser evidence; prepare scenarios for valid slug,
nonexistent slug, disabled booking, opted-in vehicles, unavailable vehicles, public field privacy,
valid and invalid telephone input, mobile and desktop layouts, duplicate submission, existing and new
customer conversion, restricted customer conversion, changed name with matching telephone, shared
telephone, deposit disclosure, confirmation reference and notification behaviour. Do not submit live
requests or trigger real agency emails without authorization; identify controlled test-recipient
requirements.

## 8. Agent 3 — Fleet, vehicle rental history, equipment and CSV

**Rental activity and history** — the vehicle record must show complete historical rental activity.
Verify the certified Fleet remediation and staging evidence. The record must provide access to
current rentals, upcoming reservations, completed rentals, historical activity and cancelled or other
relevant statuses subject to approved display rules, with contract number, customer, dates, status
and direct navigation. Contract numbers must be clickable and open the correct authorized rental
detail. Assess search, status filters, pagination, counts, empty states, chronological ordering,
vehicle replacement and reassignment history, tenant isolation and historical references. Do not
substitute aggregate counts for accessible history, and do not create a competing rental history data
model if existing rental and assignment history suffices. Verify the previously reported Mazda
DEMO009 and Volkswagen EV-DEMO006 scenarios where evidence and authorized access permit. Do not
create new rental records to demonstrate history.

**Vehicle Details integrity** — review Overview, Rentals, Maintenance, Financials, Documents and
photos, History. Verify identity, specifications, compliance dates, document availability, odometer,
fuel or battery readings, current and upcoming rental references, maintenance information and
financial summary semantics. Do not present unrecorded facts as zero, complete or valid. Preserve the
distinction between a compliance date and an uploaded compliance document.

**Expanded equipment catalogue** — assess expanding 17 features to exactly **75**, preserving the
compact checkbox-tile design, using collapsible groups, search and selected counts, without a
separate equipment management page or a new design system. Proposed catalogue: Comfort 14;
Connectivity 10; Driving assistance 11; Safety and security 9; Exterior and practicality 9; Driving
and seasonal 7; EV and plug-in hybrid 7; Pickup and commercial 8 — total 75. (The full itemized list
is reproduced in the Agent 3 prompt.) Assess preservation of existing canonical identifiers;
backward compatibility; a shared authoritative catalogue; labels and aliases; existing database
constraints; additive migration requirements; conditional group visibility; access to features
outside their typical classification; existing selections after classification changes; Vehicle
Details presentation; Fleet filtering; public booking projection; CSV import and export. Do not infer
equipment from make or model. Do not silently add, remove or overwrite selections. GPS tracking and
dash camera should remain internal by default in the public projection, subject to separate privacy
requirements. Do not expose tracking identifiers, location or telemetry.

**Fleet CSV** — review the reported deployed round-trip remediation. Assess native exported files;
provenance headers; standard templates; column inventory; daily pricing; distance allowance and
rates; inspection expiry aliases; doors; body type; drivetrain; luggage capacity; equipment; blank
versus zero semantics; duplicate plates; duplicate equipment; unknown equipment identifiers; customer
and expense export compatibility where affected. Verify whether EV-SPEC import testing remains
outstanding and prepare a collision-free sample plan. **Do not import records into staging during
this assessment.** Distinguish native automated verification from browser or live database
verification.

**Deliverables:** implementation inventory; rental history gap assessment; owner UAT checklist;
equipment expansion architecture; UI proposals; CSV compatibility assessment; migration proposal;
regression and certification plan; implementation package recommendations.

## 9. Agent 4 — core security, Edge Functions, MFA and account closure

**Invoice allocation hardening** — review `2c4def5`: full SHA, certification evidence, migration
contents, function authorization, tenant isolation, invoice and credit note numbering, legitimate
issuance compatibility, effective grants, public wrapper boundaries, regression coverage. Establish
the proposed integration and staging release sequence. Do not modify or deploy.

**Private schema protection** — preserve the private `app` schema, narrow public RPC interfaces,
explicit grants, tenant authorization, verified second-factor requirements and service-role
boundaries. Do not recommend exposing the schema as a convenience fix. Assess owners, SECURITY
DEFINER usage, search paths, effective grants, underlying authorization, direct invocation,
anonymous access, authenticated cross-tenant access and service-role access.

**Historical exposure** — identify confirmed evidence, remaining uncertainty, required owner
audit-log retrieval, retention window, relevant timestamps, potentially affected operations and
appropriate incident documentation. **Do not claim a security incident did not occur merely because
no counter anomaly was found.** Do not perform unauthorized live exploit attempts.

**Billing and billing webhook** — verify remediation and outstanding authenticated UAT. Assess
subscription state, billing write restrictions, Stripe test-mode configuration, webhook signature
verification, idempotency, event processing, retry behaviour, reconciliation, error handling and test
coverage. Do not replay webhooks, change subscriptions or modify Stripe settings.

**MFA recovery** — review the deployed plumbing correction and the two-phase proposal across
authorization; durable pending intent; recovery-code consumption; factor removal; outcome recording;
partial failure; idempotency; concurrency; reconciliation; owner-visible audit history; retention;
authorization of reconciliation operations. Preserve MFA requirements; introduce no bypasses. Do not
report an MFA operation as failed if factors were actually removed, and do not report audit
completion if it did not occur.

**Edge Function certification** — previous findings established that frontend TypeScript and ESLint
gates do not comprehensively validate entrypoints. Verify the current state. Assess native Deno type
checking, linting, formatting, dependency validation, function-level tests, shared module tests,
runtime error handling and CI integration. Propose staged adoption: baseline → advisory → resolve
existing failures through approved packages → mandatory gates. Do not weaken existing frontend or
database certification. **Do not change CI during this assessment.**

**Account closure** — reconcile lineages. Preserve environment-specific notices, trusted environment
configuration, staging-only safeguards, production scheduler isolation, purge controls, operator
notification requirements and existing authorization. Verify that future tenant-scoped tables
introduced by DR-A, deposit policy or other workstreams are included in closure purge governance. Do
not execute closure, deploy closure functions, or modify production scheduler secrets or URLs.

**Deliverables:** verified security candidate inventory; git lineage diagram; proposed integration
sequence; migration and release dependency map; security findings register; audit-log owner action
checklist; MFA recovery architecture; Edge Function certification proposal; account closure
integration proposal; staging release readiness checklist; independent security verification
requirements.

## 10. Agent 5 — security deposit policy and commercial integrity

**Automatic security deposit requirements** — agencies should configure deposits once rather than
decide per booking. Assess a configurable Security Deposit Policy, preserving existing collection,
application and refund mechanisms. **A required deposit is not a collected deposit.**

Configuration: enable/disable; fixed agency default; vehicle category overrides; individual vehicle
overrides; explicit zero overrides; mandatory collection before handover; authorized adjustments;
authorized waivers; mandatory adjustment and waiver reasons; audit history. Proposed precedence:
individual vehicle → vehicle category → agency default. Assess whether a simpler agency-default-only
first release is preferable. Use existing agency and rental currency architecture; introduce no
automatic currency conversion.

Automatic application: staff-created reservations; direct rental creation; public booking conversion;
draft confirmation; vehicle substitution; extensions. Determine the exact contractual point at which
the requirement freezes, and freeze required amount, currency, configuration provenance, applicable
policy and authorized adjustments. Changing an agency setting must not silently change existing
reservations or agreements. Do not fabricate historical deposit requirements.

Collection interface: preserve the existing *Take a deposit* dialog; prepopulate with the outstanding
required deposit; preserve actual amount, payment method, receipt timestamp, transaction reference,
notes, partial collection and history. Assess displaying required, collected, outstanding, waived or
adjusted amounts and collection status. Determine the correct distinction between gross historical
collections and funds currently held. **Do not use a cumulative collection total as proof the
required deposit remains satisfied after a refund or application.**

Checkout enforcement: server-side prevention of handover when a newly established mandatory
requirement is unsatisfied, covering missing, partial, full, refunded, applied, waived, adjusted,
concurrent collection, direct RPC bypass and alternative handover paths. Do not impose a new policy on
historical reservations. Coordinate with Agent 1 but keep deposit enforcement distinct from DNR
enforcement; existing confirmed reservations must not be blocked solely because a customer
restriction was imposed.

**Financial invariants** — a deposit must not automatically become rental revenue, a taxable charge,
an invoice line item, a balance reduction, a payment transaction, a refund, a forfeiture or
recognized income. Preserve approved application and settlement workflows. Introduce no new
accounting policy and no automatic forfeiture.

**Public booking** — coordinate with Agent 2; display estimated deposit separately from estimated
charges; collect nothing at request time; revalidate at conversion; assess changed amounts between
request and reservation.

**DR-D commercial acceptance** — review implementation and certification. Preserve the agency optional
product catalogue, manual fallback, frozen commercial facts, tax-exclusive pricing, configured tax
treatment, per-day/per-rental/per-unit calculations, actual handover commencement semantics,
protection product restrictions, authorized correction workflows and existing invoice and credit
policies. Review R4.3 and outstanding owner acceptance. Distinguish implemented, certified, deployed
and owner accepted. Identify exact remaining closure criteria. Do not reopen accepted commercial
policies without evidence of a defect.

**Document Integrity** — assess the rental agreement and financial document lifecycle against
previously identified gaps: regeneration during viewing; retrieval of original stored documents;
signature inclusion; final executed document preservation; version identity; signature evidence;
historical artifact integrity. Verify the current source. Propose immutable original retrieval; final
executed generation; binding to exact version; signer and signature evidence; execution timestamp;
document hash; storage access control; historical compatibility; invoice and credit note integrity.
Do not fabricate historical signatures or rewrite historical financial records.

**WP8** — preserve the existing gate. Assess rental revenue, cash collections, deposit liabilities,
deposit applications, refunds, credit notes, direct vehicle costs, vehicle contribution, tax
treatment, accrual versus cash reporting and period boundaries. Do not label vehicle contribution as
profit without an approved definition. Do not activate WP8 or introduce accounting assumptions.

**Deliverables:** deposit architecture assessment; proposed policy configuration; requirement
lifecycle; authorization matrix; financial invariant matrix; checkout enforcement design; public
disclosure design; UI proposals; migration and compatibility assessment; DR-D acceptance checklist;
Document Integrity architecture; WP8 decision register; implementation packages and certification
scenarios.

## 11. Agent 6 — Platform Administration and Vehicle Intelligence

**Platform Administration** — PEVVY has no dedicated platform administration portal according to the
owner; verify rather than assume. Compare a separate administration frontend and build; an isolated
route group; shared repository architecture; separate deployment boundaries; authentication and
authorization boundaries; shared versus isolated infrastructure. A future administration domain is
conceptual only; do not create or configure DNS.

Phased architecture: PA-00 architecture and security assessment; PA-01 application shell; PA-02
dedicated operator identity, MFA, permissions and audit; PA-03 Global Vehicle Catalogue
administration; PA-04 dataset imports, validation and publication; PA-05 agency directory and
management; PA-06 subscription and billing visibility; PA-07 system health and operational
monitoring; PA-08 account lifecycle and closure oversight; PA-09 controlled support operations;
PA-10 platform analytics; PA-11 advanced configuration and communications. Propose the smallest
secure first release. Do not authorize unrestricted agency impersonation, cross-tenant data access,
billing overrides or destructive operations. Do not expose service-role credentials to the browser or
the private schema. Platform authorization must be enforced server-side.

**Internal Global Vehicle Catalogue** — the owner prefers an internal catalogue over an external live
automotive API. Assess manufacturers, models, model years, markets, trims, specifications, equipment
suggestions, source provenance, verification status and revision history. Assess legally reusable
downloadable datasets, manufacturer information and licensed bulk data. Do not assume publicly
accessible information is licensed for commercial redistribution. Do not fabricate authoritative
vehicle data or import unverified datasets.

**Dynamic vehicle onboarding** — three pathways: vehicle catalogue; copy existing vehicle; manual
entry. Searchable dependent selections for make, model, year, market, trim. Confirmed catalogue data
should populate an editable unsaved form; missing information must remain unrecorded; equipment
suggestions must be reviewed rather than silently selected. Catalogue changes must not silently
modify existing agency vehicles or historical rentals, and the catalogue must not become a runtime
dependency for checkout, return or existing rental operations.

**Vehicle duplication** — reusable: make, model, year, specifications, equipment, category, and
optional pricing when explicitly selected. **Do not copy by default:** registration plate, VIN,
odometer, current fuel or battery reading, current condition, compliance dates, financing,
acquisition records, photos, tracking identifiers, rental history, public booking opt-in. Preserve
tenant isolation. Assess private agency vehicle templates as a later enhancement.

**Explicitly deferred:** VIN decoding; VIN scanning; external live vehicle APIs; registration plate
lookup; manufacturer build-sheet integration; cross-agency vehicle data contributions; paid
automotive data subscriptions. The existing manual VIN field is unaffected.

**Deliverables:** architecture comparison; security and authorization model; phased roadmap;
first-release recommendation; catalogue data model proposal; dataset sourcing and licensing
assessment; import and publication lifecycle; dynamic onboarding proposal; duplication proposal; UI
mockups; dependency and implementation estimates. These are strategic planning packages, not
implementation authority.

## 12. Cross-workstream design requirements

Follow existing PEVVY design standards; read `DESIGN.md`. Preserve the Depot design language, UI
primitives, typography, spacing, semantic status colours, icon system, compact operational layouts,
progressive disclosure, responsive behaviour, keyboard accessibility, focus management, accessible
validation and 200% zoom usability. Do not introduce a competing design system, unnecessary pages,
oversized dialogs, nested modal chains or complex wizards. Distinguish existing interface, proposed
change, illustrative mockup and verified running application. **Do not present synthetic mockups as
actual implemented screenshots.**

## 13. Commercial and security invariants

Preserve tenant isolation; verified MFA requirements; existing role authorization; private schema
protection; historical commercial facts; existing financial document integrity; existing tax and
currency semantics; one-live-invoice rules; approved invoice replacement workflows; credit note
allocation semantics; existing deposit settlement rules; actual handover and return semantics;
contractual obligations; existing account closure safeguards; public booking privacy.

Do not introduce silent historical changes, infer missing data, weaken server-side authorization to
simplify UI implementation, or create a parallel commercial model where the existing model can be
extended safely. Any proposed departure from an established invariant must be identified as an owner
decision.

## 14. Implementation dependency planning

Prepare a dependency-driven programme rather than independent feature lists. Proposed sequence:

- **Phase 1 — core stabilization:** invoice allocation security hardening; certified lineage
  reconciliation; account closure integration readiness; Edge Function quality baseline; MFA recovery
  design; outstanding authenticated UAT; DR-D formal closure requirements.
- **Phase 2 — operational rental integrity:** customer identity resolution; international telephone
  normalization; duplicate prevention; DR-A customer eligibility; safe booking conversion; public
  booking improvements; automatic security deposit requirements; checkout deposit enforcement;
  vehicle rental history acceptance; Fleet CSV acceptance.
- **Phase 3 — commercial and product completeness:** Document Integrity; expanded equipment
  catalogue; WP8 financial reporting decisions; remaining commercial compliance work.
- **Phase 4 — strategic platform capabilities:** Platform Administration; Global Vehicle Catalogue;
  dataset administration; dynamic vehicle onboarding; vehicle duplication.
- **Phase 5 — Marketing integration:** on hold until explicitly authorized.

The sequence is proposed; the lead must identify dependencies that justify changes. **DR-A and safe
booking conversion must not be released in a combination that leaves a known eligibility bypass.** Do
not delay an independently urgent security correction merely because unrelated product assessments
are incomplete. Identify separately deployable packages.

## 15. Marketing isolation

Marketing remains frozen. Expected historical worktree
`E:\pevvy-car-rental-saas-main\.superpowers\worktrees\marketing-m1-4a-r1-5`; expected branch
`integration/marketing-m1-4a-r1-5`; expected candidate
`7b7527400fa2ffb461432361181062e29aff4544`. Verify without modifying. Do not resume implementation,
clean the worktree, remove untracked files, reset changes, merge into Core, cherry-pick, promote, or
reconcile baselines through source modification. Document the preserved state and future integration
dependencies. Core remains the priority.

## 16. Documentation, reports, prompts and roadmap governance

Mandatory. All significant findings, decisions, directives, plans and evidence must be saved within
the repository; do not rely on chat history or external artifact links.

Before creating files, inspect the existing `Roadmap/` directory, locate naming conventions, existing
reports and prompts, decision registers, handover documentation, evidence directories and
authoritative roadmap files, and reuse established equivalent locations. **Do not create parallel
documentation systems.** Where a proposed directory differs from an established equivalent, use the
established location and document the mapping.

Authoritative roadmap: `Roadmap/RoadMapFiles/MASTER_ROADMAP.md` and
`Roadmap/RoadMapFiles/FEATURE_TRACKER.md`. During assessment: read and reconcile both; identify stale
statuses, missing workstreams and contradictory entries; prepare proposed changes; **do not overwrite
authoritative roadmap content without approval.**

Prompt storage `Roadmap/Prompts/`; this directive saved as
`PEVVY_MASTER_MULTI_AGENT_ASSESSMENT_PROMPT_YYYYMMDD.md`, with each specialist assignment saved
separately, and future implementation prompts marked **DRAFT — NOT AUTHORIZED** and not executed.

Assessment reports in `Roadmap/Reports/`, using the actual execution date, not overwriting historical
reports, and referencing existing findings rather than duplicating them.

Owner decisions in `Roadmap/Decisions/` or the established equivalent, as
`PEVVY_OWNER_DECISION_REGISTER_YYYYMMDD.md`, each record carrying a unique ID, workstream,
description, existing policy, recommendation, alternatives, operational / security / financial
consequences, dependencies, blocking status, required approval stage and decision status (Approved,
Rejected, Deferred, Pending owner decision, Previously settled, Superseded). Do not mark a decision
approved without explicit supporting evidence. Preserve the existing DR-A register and cross-reference
its IDs instead of replacing its history.

Evidence in `Roadmap/Evidence/` or the established equivalent: sanitized screenshots, source
references, git lineage evidence, certification references, migration inventories, test summaries,
architecture and dependency diagrams, UI mockups and read-only verification results. **Never store**
credentials, service-role keys, authentication tokens, recovery codes, customer identity documents,
unnecessary customer information, unredacted sensitive gateway logs or production data exports.
Provide an evidence index with exact paths and provenance.

Handover and execution checkpoint in `Roadmap/Handover/Claude/`, preserving the established
structure, with `PEVVY_CURRENT_EXECUTION_CHECKPOINT_YYYYMMDD.md` recording repository state, full
SHA, integration branches, reported and verified staging state, certified candidates, migration and
certification inventories, completed assessments, pending decisions, blocking dependencies, frozen
workstreams, outstanding UAT, next recommended action, the exact authorization boundary and paths to
all new reports and prompts. A new agent must be able to resume without reconstructing the programme
from chat history. Do not rewrite historical handover facts.

Documentation ownership: specialists own their assigned reports; the lead owns the master assessment,
proposed roadmap amendments, dependency map, owner decision register and execution checkpoint; the
independent reviewer owns the review; the future release controller owns certification and deployment
evidence. Specialists must not independently modify shared roadmap files.

Mandatory report metadata: title; actual execution date; workstream identifier; assigned agent;
execution authority; repository; worktree; branch; full commit SHA; sources inspected; evidence
references; confirmed findings; assumptions; recommendations; outstanding decisions; dependencies;
blockers; verification limitations; exact next action. Use source file paths and line references
where practical, and distinguish verified findings from inherited report claims.

Roadmap status vocabulary: Proposed; Assessment authorized; Assessment in progress; Assessment
complete; Awaiting owner decision; Implementation authorized; Implementation in progress;
Implemented; Certified; Deployed to staging; UAT pending; Owner accepted; Closed; Deferred; Blocked;
Frozen. Do not collapse these into a generic completed status. **Certification is not deployment.
Deployment is not acceptance. Acceptance is not automatically production authorization.**

## 17. Future implementation package requirements

Each package must include: identifier; workstream; objective; confirmed problem; approved
requirements; outstanding decisions; dependencies; proposed source changes; proposed database
changes; proposed RPC changes; UI changes; authorization requirements; migration compatibility;
historical data implications; security implications; financial implications; test strategy; owner UAT
scenarios; estimated complexity; recommended agent ownership; integration order; deployment
prerequisites; failure and recovery considerations; explicit exclusions; stop conditions. Identify
packages that can proceed independently and those that must be delivered together. **Do not implement
these packages.**

## 18. Certification and release planning

Preserve the established certification process. For each future package identify applicable unit
tests; integration tests; native PostgreSQL tests; migration validation; RLS validation; function
grant validation; tenant isolation tests; direct-write bypass tests; concurrency tests; commercial
lifecycle regression; frontend type checking; linting; build verification; guarded build
verification; browser verification; Edge Function checks; accessibility verification; CSV round-trip
verification; owner UAT. The independent reviewer must assess whether existing gates cover the
proposed changes adequately. **Do not claim a test passed unless it was actually executed and its
result is available. Do not invent CI runs, build hashes, migration counts or screenshots.**

Future staging releases follow the established runbook, assessing exact certified source; migration
order; Edge Function dependencies; frontend dependencies; fresh backup requirements; write-quiescence
requirements; existing release barriers; storage protections; webhook and scheduler coordination;
post-deployment verification; recovery procedures; owner authorization. Do not apply these procedures
during this assessment. Do not access production.

## 19. Independent assessment review

After all specialist reports are complete, appoint an independent reviewer to examine the accuracy of
the technical baseline; roadmap completeness; source evidence; commercial invariants; security
boundaries; customer identity bypass risks; DR-A enforcement completeness; public booking privacy;
deposit financial semantics; checkout lifecycle compatibility; historical rental integrity; account
closure compatibility; MFA recovery failure modes; Edge Function quality gaps; cross-workstream
dependencies; documentation completeness; owner decision completeness.

Specifically challenge: (1) whether a DNR customer can obtain a new rental through duplicate identity
creation; (2) whether a caller can bypass eligibility checks through direct writes; (3) whether an
existing confirmed reservation is incorrectly blocked by a newly imposed restriction; (4) whether
deposit requirements are incorrectly recorded as collected funds; (5) whether refunded or applied
deposits can falsely satisfy checkout requirements; (6) whether historical financial facts can be
silently modified; (7) whether platform administration creates an unrestricted cross-tenant access
path; (8) whether account closure can be deployed without environment safeguards; (9) whether
proposed certification misses Edge Function defects; (10) whether any recommendation contradicts an
existing owner-approved decision.

Classify findings Critical / High / Medium / Low / Informational, and identify whether each blocks
implementation approval, certification, staging release or owner acceptance. Save the review
separately. The lead must reconcile every material finding into the consolidated assessment.

## 20. Consolidated owner decision package

Concise and actionable; do not ask the owner to repeat settled decisions. Include unresolved DR-A
items (eligibility state set; behaviour of each state; hirer and driver coverage; role thresholds;
restricted customer approval; DNR reinstatement; existing reservation handling; public request
handling; customer identity resolution; strong telephone match handling; shared telephone exceptions;
reason categories; reason visibility; rental and incident references; expiry and review dates;
history retention; account closure compatibility); unresolved deposit decisions (agency default only
versus hierarchy; mandatory collection policy; policy freeze point; adjustment permissions; waiver
permissions; vehicle substitution behaviour; existing reservation compatibility; public disclosure;
deposit satisfaction calculation); and unresolved decisions concerning MFA recovery, Edge Function
certification, account closure integration, Document Integrity, WP8, Platform Administration and
vehicle catalogue data sourcing.

For each decision provide a recommended default and why. Identify the minimum decisions necessary to
authorize the first implementation package. Do not unnecessarily block unrelated packages on
strategic decisions.

## 21. Final consolidated report

The lead returns one consolidated master assessment containing: **A.** executive summary (what is
complete; implemented but not accepted; certified but not deployed; deployed but not fully verified;
unimplemented; deferred; frozen); **B.** verified technical checkpoint; **C.** specialist findings
with exact saved report paths; **D.** security and commercial blockers; **E.** proposed implementation
programme; **F.** updated roadmap proposal; **G.** owner decision register; **H.** UAT and release
readiness; **I.** documentation manifest (document name, repository-relative path, absolute path
where useful, responsible agent, purpose, status); **J.** independent review outcome; **K.**
authorization confirmation explicitly stating whether application source was modified, migrations
created, database data changed, staging changed, production accessed, deployment occurred, any git
commit or push occurred, Marketing modified, and which documentation files were created or updated.

Disclose all deviations, limitations and unverified assumptions.

## 22. Final stop condition

Once the consolidated assessment and independent review are complete: **STOP.** Do not begin
implementation, execute proposed implementation prompts, integrate certified branches, apply
migrations, deploy, modify production, resume Marketing, or mark proposed commercial decisions
approved. Return the complete assessment, documentation manifest, owner decision register and
recommended first implementation package, and wait for explicit owner approval. The next execution
directive will authorize only the approved implementation packages, with separate certification and
deployment gates.

---

**END OF MASTER DIRECTIVE**
