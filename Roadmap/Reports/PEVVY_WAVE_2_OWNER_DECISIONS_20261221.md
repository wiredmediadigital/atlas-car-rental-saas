# Wave 2 Owner Decisions — 2026-12-21

This package consolidates unresolved commercial choices already surfaced in the Owner Decision Register. Recommendations below are not approvals. No associated behavior is implemented in the Expenses candidate.

## 1. Customer eligibility and Do Not Rent (DR-A)

Confirm the bounded policy before implementation:

1. **States and effects:** select the state set and explicitly define the effect of each. Existing settled principles remain: no cross-agency blacklist; financial debt alone is not an eligibility rule; restrictions cannot block an existing rental's return/payment/settlement; the feature is agency-scoped and audited; public requests stay leads until conversion; DR-A precedes any new rental-creating public entry point; status is distinct from licence/archive/financial state.
2. **Authority and reinstatement:** confirm who can flag/restrict/declare DNR and reinstate, whether reinstatement is a separate audited operation, and required reason/evidence.
3. **People and reassignment:** confirm hirer plus all drivers are covered and whether reassignment to an existing rental is checked. Preserve existing obligations; do not retroactively cancel confirmed rentals.
4. **Public leads and conversion:** decide what a matching restricted person sees/does, whether staff can convert only after explicit manager approval, whether conversion can select an existing customer, and what matching/review path applies. Never expose private restriction details to public requesters.
5. **Identity capture:** decide whether country-qualified phone capture is mandatory and how ambiguous email/phone matches are resolved. No automatic merge based on weak matching.
6. **Data governance:** approve whether a separate protected explanation and action history are retained, retention/expiry/review behavior, export visibility, and account-closure purge treatment. Existing public customer exports must not leak restricted notes.

The settled DR-A commercial principles above are not reopened. Where these choices overlap them, the settled rule controls.

## 2. Automatic deposit policy (F2, separate from Wave 1 security restoration)

Confirm only if a new commercial deposit policy is wanted:

1. Scope: agency default only initially, or another explicitly modeled hierarchy. Vehicle category is free text today and must not silently drive money policy.
2. Freeze point: when the required amount becomes contractual and how later setting changes affect existing reservations.
3. Collection: whether collection before handover is required where a deposit is required; who may waive/change it and what audit reason is recorded.
4. Satisfaction: whether the requirement is met by zero required or sufficient currently available/held funds, and how an application, pending release, refund or transfer changes satisfaction.

F1/F3 are security and lifecycle invariants, not commercial policy. They can be repaired without adopting F2 or adding a mandatory checkout gate. This package requests no such implementation.

## 3. Booking conversion

Confirm the acceptable conversion behavior for a lead that matches a restricted/known customer: reuse existing customer by staff choice versus create a new record; identity-match evidence required; approval visibility; public privacy response; and duplicate prevention. Keep matching tenant-scoped and preserve lead history. This is grouped with DR-A, not a separate feature decision.

## Current implementation boundary

The Expenses dashboard redesign is implemented locally and does not depend on any of these decisions. No eligibility, DNR, automatic deposit or conversion-policy behavior has been changed. Marketing and Broker remain ON HOLD; WP8 remains GATED; production is unauthorized.

## 2026-12-22 — E5 owner decision (supersedes prior deferred closure treatment)

The owner approved permanent deletion during authorized final agency purge of exactly:

- `customer_eligibility_commitment_approvals`
- `customer_eligibility_events`
- `customer_identity_decisions`

This is subject to applicable legal retention obligations and holds. Preserve records during ordinary operation, suspension, subscription cancellation, customer archiving, closure initiation and the existing recovery period. It is not authorization to execute purge, activate closure, alter retention periods, introduce cross-agency retention or deploy C2. The integrated implementation fails closed when these rows exist until applicable hold/retention can be resolved through an authorized process.

## Current integrated candidate status

The approved W2-D/E/I/P/G packages, E5 implementation and Expenses dashboard are integrated on `a1279822a1aa8a7330ccb4cee05a528431f0cbaa`. Exact-SHA Verify run `51091730008` results are recorded in the final integration report. Policy approval, implementation, certification, deployment and owner acceptance are separate statuses; no Wave 2 deployment or hosted mutation is authorized.

## 2026-12-21 — Owner approval (supersedes open-decision status above)

The owner approved the complete W2-D, W2-E, W2-I/W2-P and W2-G policy packages without changes. The detailed binding implementation requirements are recorded in `Roadmap/Prompts/PEVVY_WAVE_2_COMMERCIAL_POLICY_APPROVAL_AND_IMPLEMENTATION_20261221.md`.

Approved: agency-level deposit default frozen at reservation confirmation, zero valid, no retroactive change, conversion applies default, positive requirements satisfied before checkout using available held funds, manager+ reasoned adjustment/waiver; four agency-scoped eligibility states, specified role authorities, commitment-bound enforcement for hirer and drivers, existing obligations protected; country-qualified E.164 capture and tenant-scoped identity resolution with explicit ambiguous-match review; public submission remains a privacy-safe lead, and staff conversion revalidates identity, eligibility, availability, pricing and deposit without duplicate commitment; eligibility reasons/audit/evidence access and export protections. Closure retention/deletion remains explicitly deferred. No policy uses debt-only restriction, cross-agency lists, automated DNR, category deposit hierarchy or automatic preauthorization.

Status: **policy approved; implementation/certification in progress; not deployed or owner-accepted.** Do not reopen these policies. Preserve the independent release boundary for Wave 1, Expenses and billing webhook work.

## 2026-12-22 — policy approval versus implementation status

The owner-approved policies remain binding and are not reopened. Their current implementation record is `PEVVY_WAVE_2_COMMERCIAL_IMPLEMENTATION_AND_CERTIFICATION_REPORT_20261221.md`: integrated candidate `c47e81e4d20e19110690926fe414c5ef25eee398`, 228 migrations, W2-D/E/G/I/P integrated locally. TypeScript, ESLint (0 errors, 17 warnings), changed formatting, whitespace and guarded 225-file build pass. The 309-file/6,277-test canonical run has 31 failures in four account-closure test files because three new eligibility/identity tables lack an approved agency-closure retention/deletion classification. That policy remains deferred; no classification is inferred. Native PostgreSQL, responsive authenticated browser evidence and final green canonical certification remain outstanding. Deployment and owner acceptance are not authorized or claimed.

## 2026-12-22 — final exact-SHA certification result (supersedes pending-run wording)

Exact candidate `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` passed GitHub Verify run `51091730008`: 311/311 canonical files and 6,291/6,291 tests, inventory reconciliation PASS, full 229-migration disposable native PostgreSQL replay PASS, 11/11 native concurrency files and 86/86 tests PASS, static analysis and formatting/whitespace PASS, guarded staging build PASS (226 files; content SHA-256 `efd7eef33cbee2a64ba8304497dafadb477143dcf25feb9943dcad44626f9ea4`). CI manifest identifies project `yeklucfthspvejlkffln`. Wave 2 remains undeployed and owner UAT pending. Authenticated integrated browser verification is NOT VERIFIED because local Docker Desktop is unavailable; the synthetic screenshot set covers Expenses only. The full commercial authenticated UI scenarios remain in the consolidated owner UAT guide for a separately authorized staging release.
