# PEVVY — WP5 OWNER ACCEPTANCE UI REMEDIATION

*Archived verbatim. Received 2026-11-28.*

---

Scenario 1 passed all six checks without observations.

Scenario 2 identified a deposit collection workflow defect during actual browser acceptance.

## Observed behavior

A rental requires a $200 security deposit.

An initial $100 deposit was successfully collected.

The Financials tab correctly displays:

- Required: $200
- Collected: $100
- Held: $100
- Still to collect: $100
- Applied: $0
- Refunded: $0
- Rental outstanding: $522

However, the Security Deposit panel provides no collection action.

The Money section's Record payment button opens the ordinary rental payment dialog, suggests $522 and provides no payment purpose selector.

The owner cannot identify a route to collect the remaining deposit.

## Required remediation

1. Inspect the existing action visibility conditions and PaymentDialog intent routing to determine why subsequent deposit collection is unavailable.
2. Add a dedicated Collect deposit action to the existing Security Deposit panel.
3. Reuse the existing PaymentDialog with the deposit intent. Do not introduce a duplicate payment dialog or payment subsystem.
4. The suggested collection amount must come from the authoritative outstanding deposit collection requirement, which is $100 in this acceptance case.
5. Preserve support for partial and multiple collections.
6. Preserve staff collection permissions and existing billing and tenant authorization.
7. Preserve the ordinary Record payment action exclusively for rental payments.
8. After a fully collected deposit is refunded or applied, do not incorrectly suggest recollection.
9. Preserve legitimate additional deposit collection where permitted by the existing business rules.
10. Inspect the visibility of the other WP5 actions, including deduction, refund authorization, cancellation, actual refund recording and deduction reversal. Ensure they are accessible to authorized users when applicable.

Do not redesign the Financials tab.

Do not change the deposit database architecture.

## Verification

Add render-level regression tests proving that the actual Collect deposit action is available after a partial collection, opens PaymentDialog with the correct intent and suggests the remaining amount.

Verify the workflow through a real browser where possible.

Complete focused tests, the canonical regression suite and a fresh guarded staging build.

Coordinate this remediation with the outstanding WP5 targeted security closure to avoid competing branches or unnecessary deployment cycles.

Do not apply any additional database migration without owner authorization.

## Documentation

Archive this instruction to:

E:\pevvy-car-rental-saas-main\Roadmap\Prompts\PEVVY_WP5_DEPOSIT_COLLECTION_UI_REMEDIATION.md

Create the remediation report at:

E:\pevvy-car-rental-saas-main\Roadmap\Reports\PEVVY_WP5_DEPOSIT_COLLECTION_UI_REMEDIATION.md

Update the acceptance register.

Scenario 2 remains blocked pending remediation and owner retest.

Do not begin WP6 or access production.
