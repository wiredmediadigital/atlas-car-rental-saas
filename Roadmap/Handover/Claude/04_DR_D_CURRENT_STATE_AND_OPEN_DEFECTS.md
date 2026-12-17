# DR-D current state, owner UAT register and open defect

**As of 2026-12-17.** This handover supplements the detailed historical record in the [implementation and certification report](../../Reports/PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md). Current status is DR-D R4.1 deployed and operationally verified, targeted owner UAT pending, formal closure pending. The latest owner UAT reopens R4.1-01 and the domain-error part of R4.1-12.

## Highest-priority issue: R4.1-01 reopened

The owner tested an authenticated staging handover for a future Reserved rental, scheduled for **2027-01-25 09:00**. Inputs included odometer `15,875`, fuel `60`, blank condition, an earlier handover time, “Keep the agreed hire price,” and agreement issuance unchecked. The interface detected early handover and showed its amendment warning, but the authoritative preview was unavailable. It displayed the generic message “Some of the values entered are not valid. Check the highlighted fields. Review the handover time and pricing choice, then retry the preview.” Retry was available; Hand over remained disabled.

This is an **owner-observed failure**, not a diagnosed implementation root cause. The rental ID was not supplied and must not be guessed from date or odometer. The latest owner message does not show that the explicit editable-rate branch was tested. No staging preview or confirmation was invoked during this handover.

### Verified source and contract observations

- `HandoverDialog.tsx` validates the odometer through the shared schema; formatted commas/spaces are accepted and normalized to a number. Fuel `60` is valid; blank optional condition/notes normalize to `null`.
- The early-handover preview query is enabled only with valid parsed odometer, a selected keep/reprice choice, and—when repricing—a supplied accepted rate. The query key includes the rental, time, rate choice/rate and handover inputs. Confirmation remains disabled without a current quote and accepted quote state.
- `fetchEarlyHandoverPreview` sends `p_base_daily_rate_minor`; the current live function signature matches the local client contract: `(uuid, timestamptz, boolean, integer, smallint, text, boolean, bigint)`.
- The live preview is a `SECURITY DEFINER` function with a fixed search path. It simulates the atomic change and rolls the transaction back. The deployed migration can refuse unsupported invoice/tax attribution and can reject lifecycle, authorization, availability, maintenance or stale-state cases.
- `src/lib/supabase/errors.ts` maps SQLSTATE `23514` to the generic highlighted-field message. This establishes a generic fallback if that SQLSTATE is returned; **it does not establish that this owner request returned 23514**.

### Confirmed versus unconfirmed

**Confirmed:** the UI is deployed and enters the early-handover flow; it fails to deliver an accepted preview in this observed case; the UI’s generic error may mask a domain refusal; local request construction and deployed RPC signature align by static/read-only inspection.

**Not established:** rental identity; actual parsed timestamp or RPC payload; whether an RPC was issued; raw response/SQLSTATE; whether a frontend validation, permissions, billing, quote, availability, maintenance, existing invoice/tax attribution, optional-product fact or server operation caused refusal; whether the editable-rate route fails too. The historical invoice attribution guard is a hypothesis only.

### Safest diagnostic sequence for Claude

1. Ask the owner for the rental ID or another unambiguous fixture identifier. Do not infer it.
2. With the authorized authenticated browser, reproduce once without submitting handover. Capture browser network request method/path, sanitized RPC args, status, SQLSTATE, server message, client validation state and quote key. Exclude tokens and personal data.
3. Compare the exact row’s status, times, invoice/document tax attribution, frozen optional product facts, assignment/maintenance and billing/role eligibility using authorized read-only evidence.
4. Test keep-price and explicit-rate paths separately only after identifying the fixture. The owner must approve any staging change/confirmation under a separate directive.
5. Map the actual refusal to the source branch and improve domain feedback only after confirming the cause. Do not weaken the authoritative guard to make the button enable.

## Consolidated 17-finding register

Statuses distinguish local implementation/test evidence from owner acceptance. “Deployed” means source is present in certified staging source; it does not mean this particular behavior has passed fresh authenticated UAT.

| ID | Owner observation / disposition | Root cause and implementation evidence | Owner/UAT status and remaining acceptance |
|---|---|---|---|
| R4.1-01 | Early handover preview unavailable; **REOPENED, release-critical** | R4.1 implementation supports explicit keep/reprice, editable rate, authoritative settlement preview and atomic confirmation. Prior local cause (formatted odometer gating plus missing explicit-rate contract) was fixed in migration 20261223100000. Latest staging failure has no request/error evidence; see diagnostic sequence above. | Latest authenticated UAT FAIL. Verify fixture and raw response; both pricing choices, stale quote, commit/extension, availability and agreement sequencing remain to be accepted. |
| R4.1-02 | Move/date/vehicle change could issue stale-price agreement; **already resolved** | Reschedule/vehicle flows preserve negotiated pricing unless explicit repricing; agreement issuance follows successful operation. `RescheduleDialog` regression. | Earlier defect accepted as corrected in implementation record; targeted fresh confirmation can be included after R4.1-01 recovery. |
| R4.1-03 | Financial overview labels clipped; costs isolated at desktop | `FinancialOverview` wraps labels/descriptions, tabular amounts and balances responsive columns. | Automated UI coverage; owner visual/responsive acceptance pending. |
| R4.1-04 | Customer Contracts showed original gross while Money showed adjusted obligation | Contracts uses server-side `customer_rental_obligation`; labels original charges separately; rental summary shows credits/adjusted obligation. | Automated evidence; confirm in authenticated owner walkthrough. |
| R4.1-05 | Tax breakdown still showed original taxes after credits | This is preserved original charge tax, not proof of wrong tax. UI labels original tax; does not invent consolidated net tax when attribution is unsafe. | Requires owner verification that original charge tax and credit-note tax are distinguishable. |
| R4.1-06 | Customer account transfers shown as payment method “Other” | Existing transaction provenance now distinguishes internal customer-account transfer from external payment/refund; historical rows lacking provenance remain unclassified. | Automated component evidence; verify current transfers without representing them as cash. |
| R4.1-07 | Keep-on-account confirmation button appeared destructive/red | Existing primary confirmation style used; accounting unchanged. | Automated/implementation evidence; no need to redesign workflow. |
| R4.1-08 | Credit dialog too tall/repeated long labels | Compact charge rows and accessible concise amount labels; credit scope/tax allocation/preview retained. | Automated UI evidence; verify responsive use in focused UAT. |
| R4.1-09 | Replacement presentation could confuse original gross, closure credit and carried concession | R4 replacement preview/document semantics preserve standalone concession exactly once. Owner scenario: original INV-00049 $642.73, existing standalone credit $13.30, closure credit $629.43, replacement INV-00050 $662.73, adjusted obligation $649.43, payment $642.73, due $6.70. | Principal owner UAT passed. Preserve; do not count closure credit as a new concession. |
| R4.1-10 | Per-rental/per-unit products mislabeled per day; icon consistency | Picker labels each configured basis; `describeOptionalProductPricing` supplies timeline descriptions; existing semantic category icons reused. | Automated evidence; actual agreement/invoice display and visual UAT pending. |
| R4.1-11 | Committed optional products exposed ordinary reversal | R4 UI hides ordinary reversal for committed product/protection; supported authorized correction remains a distinct operation. Server lifecycle gates unchanged. | Earlier owner observed backend refusal; current correction has canonical lifecycle coverage. Confirm affordances in targeted UAT. |
| R4.1-12 | Generic/missing errors on prohibited product actions; **partly reopened** | R4 maps many product restrictions to domain messages and historical invoice refusal is actionable. Generic SQLSTATE 23514 fallback remains. Latest early-handover failure shows a generic message; actual server error unknown. | Owner latest UAT FAIL for early preview feedback. Capture exact response and confirm actionable mapping; product lifecycle messages still need focused UAT. |
| R4.1-13 | Returned rental still presented as “Out” | Rental detail distinguishes “Vehicle returned · rental completion pending” using recorded `returned_at`; no new lifecycle state. | Automated evidence; owner visual confirmation pending. |
| R4.1-14 | Last returned used scheduled date | `customer_last_returned_at` uses actual return timestamp via tenant/role-checked RPC; missing actual return reports not recorded. Migration 20261222100000. | Database/component tests; owner UI confirmation pending. |
| R4.1-15 | PDF quality concerns, including a reported isolated/orphan signature block | Existing renderer preserves immutable snapshots and natural multi-page output. Six synthetic snapshot PDFs exist; no current visual claim. The specific orphan-signature staging evidence is not in the available record. | **Not visually verified.** Fresh DB-backed invoice/credit/agreement rendering and page inspection required. Natural multi-page output is accepted. |
| R4.1-16 | Advisory handover readiness checklist requested | Deferred roadmap enhancement. No new payment, invoice, agreement, signature or deposit gate. | **Deferred by policy.** Do not implement as part of the early-handover repair. |
| R4.1-17 | Historical Reserved rental could not add optional products; generic error on every product | Migration 20261221100000 changes commencement eligibility from scheduled-start comparison to lifecycle status and prospective selection facts; supported invoices may proceed; insufficient historical line-tax attribution fails closed; UI consolidates rental-wide warning. | Locally tested and deployed; owner UAT pending for no invoice, supported invoice, unsupported historical invoice, all bases and restrictions. |

## Accepted UAT history to preserve

Detailed figures and implications are in [06](06_OWNER_UAT_AND_ACCEPTANCE_PLAN.md). Key retained records: RNT-2026-00030 (booking date and stale agreement issue); RNT-2026-00031 (early handover, prospective product period and no mandatory invoice/payment/agreement gate); RNT-2026-00032 / INV-00047 / CRN-00029 / CRN-00030 / INV-00048 (credit settlement and replacement); RNT-2026-00033 / INV-00049 / INV-00050 (concession carry and successive settlement); RNT-2026-00034 (customer-account credit transfer); historical INV-00019 (fail-closed due unsupported tax attribution). MP-026 taxation UAT RNT-2026-00027/28 and associated documents is accepted 8/8.
