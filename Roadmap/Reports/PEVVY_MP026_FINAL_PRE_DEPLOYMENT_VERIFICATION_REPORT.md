# PEVVY MP-026 Final Pre-Deployment Verification

**Date:** 2026-12-09
**Worktree:** `E:\\pevvy-master-integration`
**Branch:** `integration/master-roadmap`
**Validated application candidate:** `4ccf9e21b0131e51e018311ee0b1361d74396842`
**Staging baseline:** `6c38af14e5789bb57b8fcbe0c4dae0950397048b`
**Staging project:** `yeklucfthspvejlkffln`

## Required outcome

**BLOCKED — overpaid replacement-invoice PDF attribution is not correct under
the stated expected semantics.**

## Exact result

For the reference shape:

| Value | Expected | Current path |
|---|---:|---:|
| Replacement invoice total | $100.00 | $100.00 |
| Rental payment | $240.00 | $240.00 |
| Document settlement shown in PDF | $100.00 | $240.00 paid |
| Outstanding | $0.00 | $0.00 |
| Customer credit | $140.00 | Not represented by the PDF paid figure |
| Status | Paid | Paid |

## Authoritative source trace

- The `invoice_ledger` view in
  `supabase/migrations/20261205140000_one_row_per_document_one_total_per_currency.sql`
  sums non-voided rental-charge payments as `rental_paid_minor`.
- A fully credited predecessor is not counted as competing, so the replacement
  is attributed using `settlement_basis = 'rental_payments'`.
- That basis sets `settled_minor = rental_paid_minor` without a document-total
  boundary.
- `outstanding_minor` is clamped at zero and settlement is `paid`.
- `src/features/invoices/download.ts` passes `ledger.settled_minor` directly to
  `renderInvoicePdf` as `paidMinor`.

The existing implementation therefore explains the previously observed $240.00
PDF value. A PDF-only cap would conceal, rather than resolve, the unresolved
ledger/customer-credit semantics and was not implemented.

## Regression and evidence

- Existing focused regression: 4 files, 58/58 tests passed.
- Existing canonical evidence remains preserved at 263/263 files and
  5,487/5,487 tests; it was not repeated because no source change was made.
- Synthetic overpaid reproduction:
  `E:\\pevvy-master-integration\\.qa-scratch\\MP026-overpaid-replacement-invoice.pdf`
- Existing synthetic header evidence:
  `E:\\pevvy-master-integration\\.qa-scratch\\MP026-invoice-header.pdf`
  and
  `E:\\pevvy-master-integration\\.qa-scratch\\MP026-credit-note-header.pdf`
- No real customer or financial record was modified.
- Rasterized visual inspection remains open; no visual-pass claim is made.

## Candidate integrity and gates

Candidate `4ccf9e2` remains an ancestor of the current local reporting head;
the worktree was clean before this report-only update. The existing guarded
build evidence remains 208 files with artifact SHA-256
`1ffeabe9ce678c4d5028fb981737ca6db3a099ffd820b08309f471cdb2904f84`.

No push, staging deployment, migration, Edge Function deployment, Hostinger
configuration change, production access, marketing change or WP8 action was
performed. Separate owner authorization is required before changing ledger or
allocation semantics; staging deployment remains unauthorized pending that
decision and the remaining visual/owner gates.

## 2026-12-09 — authoritative remediation execution

Product-owner authorization was subsequently supplied for a narrowly scoped
authoritative projection correction. The local implementation candidate is
`40083aed8dd1c7371dc8a293ec3ea238678d0d1b`.

The new forward-only migration
`supabase/migrations/20261206100400_mp026_authoritative_invoice_settlement.sql`
preserves the rental receipt total while capping rental-payment document
settlement at the net collectible obligation. The reference scenario now
produces $240 rental payment, $100 document settlement, $0 outstanding, Paid,
and $140 in the existing rental-level excess/refund summary.

Local validation passed: 263/263 files and 5,489/5,489 tests; TypeScript;
ESLint with 0 errors and 14 existing warnings; formatting; whitespace; staging
guard 2/2; and guarded staging build 208 files with artifact SHA-256
`1ffeabe9ce678c4d5028fb981737ca6db3a099ffd820b08309f471cdb2904f84`.

The previous BLOCKED result is resolved for local authoritative attribution.
Hosted migration history, real-PostgreSQL concurrency, rasterized visual review,
manual owner acceptance and staging deployment authorization remain open.
