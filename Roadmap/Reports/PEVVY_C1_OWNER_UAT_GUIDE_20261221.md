# C1 Staging Owner UAT Guide

**Status:** C1 is deployed and operationally restored. Authenticated owner acceptance remains pending. This guide does not authorize C2 deployment, historical webhook replay, or production activity.

## Preconditions

- Sign in to the current staging UI at the approved staging site using an authorized agency staff account.
- Use a newly created synthetic rental and test customer. Record the rental, customer, invoice, credit-note, and payment identifiers as they are created.
- Confirm the page is connected to staging project `yeklucfthspvejlkffln` and that no production account or payment credential is in use.
- Capture screenshots or a short screen recording of each changed financial result. Download the generated PDFs and retain the originals for review.
- Do not use the historical RNT-2026-00032 fixture or alter earlier owner UAT records.

## Recommended sequence

1. **Issue a normal invoice.** From the synthetic rental, issue an invoice. Confirm one live invoice is created with the expected rental lines, frozen tax components, currency, and gross amount. Capture the invoice reference and the rental financial summary.
2. **Confirm duplicate live-invoice refusal.** Attempt to issue another invoice without changing the rental charges. The application should refuse without creating a second live invoice or changing the first invoice.
3. **Issue and allocate a standalone credit.** Select an eligible original invoice line and issue a partial credit with a meaningful reason. Verify the net, each tax component, and gross credit. Confirm the adjusted rental obligation changes once and that the original invoice snapshot remains unchanged.
4. **Check settlement and credit eligibility.** Compare original charges, the applied standalone concession, adjusted obligation, payments, outstanding amount, and available customer credit. A credit document alone must not create a cash refund; only eligible payment surplus is refundable or retainable on account.
5. **Replace an invoice only for a genuine charge change.** Add a supported new charge, then follow the replacement workflow. The preview should show the original invoice, existing credit documents, remaining closure credit, new invoice total, carried-forward concession, payments, and resulting due amount. Confirm the existing concession is carried forward exactly once and the one-live-invoice invariant holds.
6. **Retrieve documents.** Download the original invoice, standalone credit note, replacement credit note, and replacement invoice where applicable. Compare identifiers, references, tax facts, amounts, and settlement figures with the UI. The original issued invoice and credit note must remain immutable.
7. **Exercise standard overpayment and refund.** On a separate synthetic rental, record payments above the adjusted obligation, then use the existing refund workflow for only the available surplus. Confirm the original payments remain recorded and the refund is a separate transaction. Do not replay Stripe webhooks.
8. **Check deposit separation.** If the synthetic rental has a deposit, confirm the deposit liability remains separate from rental payments, credits, outstanding balance, and refund eligibility.
9. **Confirm ordinary operations.** Open the customer and rental views and verify the customer money summary, rental summary, invoice list, and document download links reconcile without changing existing records.

## Acceptance evidence

For each step, record the operator role, rental and document IDs, before/after amounts, visible success or refusal, and timestamp with timezone. Retain screenshots and downloaded PDFs. Acceptance requires matching authoritative UI figures, no duplicate invoice or refund entitlement, no mutation on refused actions, and no change to historical document facts. Report any mismatch before continuing with later steps.

## Separate open item

Historical Stripe sandbox webhook HTTP 500 failures remain a separate high-severity billing-integrity investigation. C1 UAT must not resend historical events or use the webhook to manufacture financial results.

## 2026-12-21 — completed owner financial UAT evidence

The owner completed the C1 invoice, standalone credit, replacement, overpayment/refund and separate deposit collection/refund path on `RNT-2026-00043`. Backend amounts and provenance are reconciled in `PEVVY_C1_OWNER_UAT_AND_BACKEND_VERIFICATION_REPORT_20261221.md`. The tested path ended at $456 adjusted obligation, $456 net rental payments, $0 due, and $0 deposit held.

The earlier actor-role qualification is superseded: a corrected read-only join found the exact persisted actor as an active owner in the rental organization, with membership timestamps predating authorization. This strongly supports historical authorization but is not a complete event-sourced audit. Owner-reported identical extracted PDF text and differing binary checksums do not prove binary immutability; actual owner PDF files were unavailable for independent comparison. The mixed-basis replacement warning remains a presentation defect. Deposit-security findings F1 and F3/INS remain confirmed and open; F2 remains policy-dependent. Stripe webhook failures remain a separate high-severity issue. C1 formal owner acceptance/closure remains pending.

The completed financial sequence on RNT-2026-00043 is PASS for that demonstrated scenario. Do not ask the owner to repeat it absent a specific regression. See PEVVY_C1_FINAL_ACCEPTANCE_RECONCILIATION_REPORT_20261221.md for the corrected actor conclusion, deposit findings and evidence limitations.
