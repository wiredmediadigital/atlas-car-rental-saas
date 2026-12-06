# PEVVY — CONSOLIDATED WP6A, WP7A AND MP-025 IMPLEMENTATION DIRECTIVE

## 1. Objective

Implement and deploy a consolidated staging improvement package covering:

- **WP6A:** Invoice management UI and usability improvements.
- **WP7A:** Money management UI and usability improvements.
- **MP-025:** Incorrect customer-level security deposit reporting.
- **Financial integrity verification:** Allocation-related payment Void actions and internal financial transaction protections.

This is a targeted usability, reporting accuracy and financial integrity package. It is not a redesign of Pevvy's financial architecture.

Preserve all previously accepted functionality and continue under the existing Master Roadmap Completion Program authorization.

Do not deploy to production.

## 2. Execution and governance

Before implementation:

- Read the current master execution state, roadmap, defect register, validation matrix and execution journal.
- Verify the current staging branch, deployed frontend and database migration ledger.
- Preserve all existing owner UAT records.
- Review the implementation and remediation reports for MP-022, MP-023 and MP-024.
- Record MP-025 in the defect register.
- Archive this directive in the Roadmap Prompts directory.

Use the established integration worktree and staging deployment workflow.

Do not introduce another financial ledger, duplicate financial calculation engine or unnecessary architectural layer.

Execute the complete package autonomously, including implementation, regression testing, applicable staging migrations, staging deployment and deployment verification.

Do not stop after investigation or implementation to request another approval unless a genuine blocker or material business decision is encountered.

## 3. MP-025 — Customer-level security deposit reporting defect

### 3.1 Observed defect

The customer profile Money section displays incorrect Deposits Held amounts.

Rental-level security deposit balances are correctly displayed, and the underlying deposit collection and refund transactions appear in customer payment history.

However, the customer-level financial summary does not consistently reflect the actual security deposits currently held across the customer's rentals.

Two independent owner UAT scenarios demonstrate this defect.

### 3.2 Evidence A — JOHN DOE

Rental: RNT-2026-00009

Financial position:

| Item | Amount |
|---|---:|
| Rental total | $252.00 |
| Rental payments | $252.00 |
| Rental outstanding | $0.00 |
| Required security deposit | $200.00 |
| Security deposit collected | $200.00 |
| Security deposit refunded | $50.00 |
| Actual deposit still held | $150.00 |
| Customer profile Deposits Held | $200.00 |
| Separate money on account | $50.00 |

The rental correctly displays $150.00 held.

The customer profile incorrectly displays $200.00 held.

The separate $50.00 money-on-account balance must not be combined with the security deposit balance.

### 3.3 Evidence B — TEST MARY

Rental: RNT-2026-00015

A new customer and rental were created specifically to investigate this defect.

Initial financial position:

| Item | Amount |
|---|---:|
| Rental total | $378.00 |
| Rental payment | $378.00 |
| Outstanding | $0.00 |
| Security deposit collected | $200.00 |
| Actual deposit held | $200.00 |
| Customer profile Deposits Held | $0.00 |

The rental correctly displayed $200.00 held, but the customer profile displayed $0.00.

The owner subsequently refunded the entire $200.00 deposit.

The customer payment history now correctly displays:

- $378.00 rental payment by card at 2:02 PM.
- $200.00 deposit collection by bank transfer at 2:03 PM.
- −$200.00 deposit refund by cash at 2:08 PM.

The customer profile currently displays $0.00 held.

Although this is now numerically correct, it does not demonstrate that the calculation works, because the same $0.00 was displayed before the refund.

### 3.4 Current owner-record reconciliation expectations

| Customer | Correct deposit held |
|---|---:|
| JOHN DOE | $150.00 |
| TEST MARY | $0.00 |
| Combined balance for these two customers | $150.00 |

Preserve the original TEST MARY evidence demonstrating that the customer profile failed to display the $200.00 collected deposit.

Do not recreate, delete, reverse or otherwise modify these owner transactions to make the tests pass.

### 3.5 Root cause investigation

Trace the complete customer-level deposit reporting path:

- Customer profile component.
- Financial summary hooks and queries.
- Customer financial summary RPCs or database views.
- Deposit collection and refund transactions.
- Authoritative rental-level deposit balance.
- Currency grouping.
- Query caching and invalidation.
- Voided and reversed transaction handling.
- Internal deposit transfer handling.
- Customer-to-rental association.
- Tenant and role restrictions.

Determine whether the defect results from stale data, incorrect aggregation, legacy deposit fields, transaction filtering, missing query invalidation or another cause.

Do not assume the root cause before inspecting the implementation.

### 3.6 Required correction

Customer-level Deposits Held must represent the authoritative remaining security deposit balance across all relevant rentals belonging to that customer, grouped by currency.

Reuse the existing WP5 authoritative deposit accounting mechanism.

The customer-level summary must correctly account for:

- Initial deposit collection.
- Additional deposit collection.
- Partial refunds.
- Full refunds.
- Deposit applications against rental charges.
- Reversed deposit applications.
- Authorized but unpaid deposit returns.
- Cancelled refund authorizations.
- Valid voids and corrections.
- Multiple rentals belonging to the same customer.
- Completed and cancelled rentals where deposits remain held.
- Multiple currencies.

An authorized but unpaid refund must not reduce the actual held balance until the refund is recorded.

Required deposit amounts, historical gross collections and available-to-apply amounts must not be substituted for the actual held balance.

Keep these financial concepts separate:

- Rental payments.
- Outstanding rental balances.
- Security deposits held.
- Customer money on account.
- Customer rental overpayments.
- Agency revenue.

### 3.7 Cross-screen consistency

Verify that the following surfaces reconcile against the same authoritative financial state:

- Customer profile Money summary.
- Rental overview.
- Rental Financials tab.
- Rental security deposit panel.
- Rentals list deposit indicators and filters.
- Agency-level deposit summaries.
- Relevant reports and exports.

After any deposit-changing operation, the affected UI must refresh correctly without requiring the user to sign out or manually clear browser data.

## 4. WP6A — Invoice management UI improvements

### 4.1 Objective

Improve the existing Invoices page so agency owners and staff can understand the financial and document status of invoices without opening every individual rental.

Retain Pevvy's existing visual language, typography, colors and design system.

Do not introduce a separate accounting application.

### 4.2 Invoice summary cards

Introduce a compact summary section displaying meaningful invoice information, including:

- Total live invoiced value.
- Outstanding invoiced balance.
- Paid invoices.
- Outstanding invoices.
- Credit notes issued.

Use authoritative document and settlement calculations.

Where amounts span multiple currencies, display separate currency totals. Do not add different currencies together.

Summary calculations must clearly identify their scope and respect the applicable reporting filters.

### 4.3 Improve the invoice list

Replace the current minimal document list with a more informative, responsive management view.

Include, where applicable:

| Column | Information |
|---|---|
| Document | Invoice or credit note number |
| Customer | Customer name |
| Rental | Rental contract reference |
| Issued | Issue date |
| Due | Due date, where applicable |
| Document total | Original immutable document amount |
| Paid | Amount attributable to settlement |
| Outstanding | Remaining document balance |
| Document status | Issued, voided, credited or other supported state |
| Payment status | Paid, part paid, unpaid or other supported state |
| Actions | View rental, view document, download PDF |

Do not invent settlement amounts for historical documents where the existing ledger does not support that interpretation.

Use clear empty states and compact responsive layouts.

### 4.4 Separate document status from payment status

An invoice being Issued does not mean it is unpaid.

Clearly distinguish:

- Document lifecycle.
- Financial settlement.
- Credit note and replacement relationships.

Examples:

- Issued / Paid.
- Issued / Part paid.
- Issued / Unpaid.
- Fully credited.
- Voided.

Use existing authoritative financial and document states rather than introducing manually maintained status flags.

### 4.5 Invoice replacement and credit notes

The existing replacement scenario must remain intact:

- INV-00001: $270.00 original invoice.
- CRN-00001: $270.00 credit note.
- INV-00002: $954.00 replacement invoice.

The original invoice must remain accessible for audit purposes.

The UI must clearly communicate that the original invoice has been fully credited and must not present it as another collectible $270.00.

Net invoiced value for this document chain must remain $954.00.

Verify that fully credited or voided invoices do not incorrectly contribute to live invoice totals, outstanding balances or eligible payment allocation targets.

Where applicable, provide navigation between the original invoice, credit note and replacement invoice.

### 4.6 Search and filters

Improve invoice search to support:

- Invoice number.
- Credit note number.
- Customer name.
- Rental contract reference.

Provide useful filters for:

- Document type.
- Document status.
- Payment status.
- Issue date range.
- Currency, where applicable.

Preserve existing search and filter functionality.

Provide a clear reset mechanism and meaningful empty states.

### 4.7 Invoice protections

Do not change the following accepted financial behavior:

- Sequential document numbering.
- Immutable issued invoice snapshots.
- Tax calculations.
- Credit note issuance.
- Invoice replacement rules.
- Single live full-rental invoice protections.
- PDF generation.
- Existing tenant and role restrictions.

Do not automatically regenerate an issued invoice because a rental has changed.

Security deposits must remain separate from invoice revenue and settlement.

## 5. WP7A — Money management UI improvements

### 5.1 Objective

Improve the existing Money page into a practical financial operations workspace while retaining its three existing sections:

1. Payments.
2. Allocations.
3. Outstanding.

Do not replace these workflows or create a competing payment system.

### 5.2 Financial summary

Add a compact financial overview using authoritative data, including:

- Payments received.
- Actual refunds paid.
- Customer money available to assign.
- Outstanding rental balances.

Where useful, separately identify internal transfers and reversals.

Do not treat the following as new external cash receipts or refunds:

- Moving rental overpayments to a customer account.
- Applying customer account funds to a rental.
- Reversing a payment allocation.
- Applying a security deposit to rental charges.
- Reversing a deposit application.

Do not combine security deposits with earned rental revenue.

Financial summaries must use consistent currency grouping, date scope and transaction definitions.

### 5.3 Payments tab

Improve the payment list to make financial activity easier to understand.

Display appropriate information for:

- Customer.
- Rental reference.
- Payment date.
- Payment method.
- Payment reference.
- Original transaction amount.
- Transaction purpose.
- Transaction status.
- Available amount to assign.
- Relevant actions.

Clearly distinguish:

- Rental payments.
- Security deposit collections.
- Security deposit refunds.
- Actual customer refunds.
- Customer account receipts.
- Internal transfers.
- Allocation applications.
- Allocation reversals.
- Voided transactions.

Do not label internal accounting movements as ordinary external cash refunds without explanatory context.

Retain all historical transaction records.

### 5.4 Still to assign

Preserve the MP-022 and MP-024 corrections.

The Still to assign view must display only genuinely available funds.

For each customer and currency:

- The sum of displayed assignable amounts must reconcile with the authoritative eligible customer account balance.
- Multiple historical receipt rows must not each claim the same pooled funds.
- Allocation reversals must not multiply available balances.
- Fully consumed receipts must not remain actionable.
- Partial availability must be displayed accurately.
- Existing deterministic receipt ordering must be preserved.

Where a receipt's funds are counted elsewhere, retain the historical receipt without presenting it as additional assignable money.

Do not replace the accepted MP-024 allocation mechanism with a new implementation merely to improve presentation.

### 5.5 Allocation tab

Improve the allocation history display with:

- Customer name.
- Allocation amount.
- Invoice reference.
- Rental reference.
- Allocation date.
- Current allocation status.
- Reversal date and reason, where applicable.
- Appropriate reversal action.

Clearly distinguish:

- Active allocations.
- Reversed original allocations.
- Compensating reversal entries.

Preserve the existing filters:

- Every decision, reversals included.
- Only what still stands.

The active allocation view must exclude reversed decisions.

The complete history must retain both the original decision and its reversal.

### 5.6 Outstanding tab

Improve the outstanding balances view to provide a useful collections workspace.

Display:

- Customer.
- Rental reference.
- Invoice reference, where issued.
- Vehicle.
- Rental status.
- Rental total.
- Amount paid.
- Outstanding balance.
- Due date or relevant aging information.
- Invoice availability.
- Open booking action.

Retain the existing distinction between current hires and completed rentals with outstanding balances.

A completed rental must remain visible when money is owed.

A fully paid rental must not appear as outstanding merely because it has a historical invoice or security deposit.

Preserve the existing page-total behavior or clearly distinguish page totals from totals across all filtered records.

### 5.7 Search, filtering and exports

Improve and verify search and filtering across all three Money tabs.

Support relevant combinations of:

- Customer.
- Rental reference.
- Invoice reference.
- Payment reference.
- Payment method.
- Transaction purpose.
- Date range.
- Allocation status.
- Rental status.
- Currency.

Retain existing CSV exports.

Exports must reconcile with the applicable filtered dataset and must not introduce duplicate financial amounts.

Maintain existing export compatibility where practical. Document any intentional column additions.

## 6. Financial integrity — allocation-related Void actions

During owner UAT, rental RNT-2026-00014 displayed both the $84.00 allocation payment and the −$84.00 allocation reversal in its Financials Money section.

Both entries displayed individual Void actions.

This creates a potential financial integrity concern.

Investigate whether allocation-generated and reversal-generated payment legs can be independently voided.

Do not assume that the visible button proves the backend permits the operation.

### Required behavior

Financial transactions belonging to an atomic allocation, reversal or internal transfer must not be independently voidable where doing so would break the paired financial operation.

Verify protection for:

- Customer account allocation legs.
- Allocation reversal legs.
- Rental-to-customer-account transfers.
- Customer-account-to-rental transfers.
- Deposit application transfers.
- Deposit application reversals.

Where an operation requires a dedicated reversal workflow:

- Hide or disable inappropriate individual Void actions.
- Provide appropriate explanatory context.
- Preserve the supported reversal mechanism.
- Enforce protection at the database or authoritative service layer, not only in the UI.

Retain legitimate Void functionality for ordinary independently voidable payments, subject to existing permissions and financial integrity rules.

Do not delete historical transactions.

If the backend already correctly prevents these actions, limit the correction to the misleading UI.

## 7. Mandatory regression protection

### MP-022 — Allocation availability

Preserve the distinction between historical unallocated receipt amounts and actual customer funds available to spend.

Verify that:

- Unavailable funds cannot be allocated.
- Valid customer funds can be allocated.
- Allocation limits reflect actual available funds and outstanding balances.
- Errors remain actionable and correctly mapped.
- Failed allocations create no partial records.

### MP-023 — Distance pricing display

Preserve the corrected distance rate presentation.

For RNT-2026-00011:

- Actual excess distance: 300 km.
- Rate: $1.90 per km.
- Distance charge: $570.00.
- Final rental total: $954.00.

The presentation must display:

300 km at $1.90 per km

It must not display:

300 km at 190 per km

Do not rewrite the historical charge description or financial records merely to change the displayed formatting.

### MP-024 — Duplicate assignable funds

The owner has confirmed all 16 MP-024 manual acceptance checks PASS.

Preserve this accepted behavior.

Test:

- Multiple genuine customer receipts.
- Partial allocation.
- Full allocation.
- Allocation reversal.
- Repeated allocation and reversal cycles.
- Customer account refunds.
- Concurrent allocation attempts.
- Multiple customers and currencies.
- Historical receipt retention.
- Exact reconciliation of assignable funds.

Do not reopen previously accepted functionality unless a regression is identified.

## 8. Mandatory MP-025 acceptance tests

Use isolated test fixtures rather than modifying owner records.

| Test | Expected result |
|---|---|
| Customer without deposits | $0.00 held |
| Collect $200 deposit | $200.00 held |
| Collect additional $50 | $250.00 held |
| Refund $50 | $200.00 held |
| Refund remaining $200 | $0.00 held |
| Collect $200 and refund $50 | $150.00 held |
| Apply $50 deposit against a valid charge from $200 held | $150.00 held |
| Reverse the $50 deposit application | $200.00 held |
| Authorize unpaid $50 refund from $200 held | $200.00 held |
| Cancel unpaid refund authorization | Held balance unchanged |
| Record authorized $50 refund | $150.00 held |
| Two rentals holding $150 and $200 | $350.00 held |
| Completed rental with $150 held | $150.00 included |
| Cancelled rental with deposit remaining | Remaining deposit included |
| Multiple currencies | Separate correct currency totals |
| Customer with money on account | Separate from deposits held |
| Customer with rental overpayment | Separate from deposits held |
| Valid void or correction | Authoritative balance reconciles |
| Page navigation and refresh | Correct persisted balance |
| Cross-tenant access attempt | Denied |

Verify the full lifecycle from actual transaction creation through the customer-facing UI.

Do not rely exclusively on mocked frontend data or direct database calculations.

Where authenticated browser automation is unavailable, complete all feasible technical verification and provide a concise manual acceptance scenario.

## 9. Financial and security validation

Execute relevant regression coverage for:

- WP4 financial adjustments.
- WP5 security deposits.
- WP5A flexible pricing.
- WP6 invoices and credit notes.
- WP7 payment allocation.
- WP8 reporting compatibility.
- Customer financial summaries.
- Tenant isolation and RLS.
- Owner, manager and staff permissions.
- Billing entitlement restrictions.
- Financial transaction atomicity.
- Idempotency.
- Real PostgreSQL concurrency.
- Currency and minor-unit handling.
- Historical transaction immutability.
- CSV export reconciliation.

No internal financial movement may create fictitious revenue, duplicate cash receipts, duplicate refunds or additional customer funds.

Preserve existing production-compatible contracts and financial invariants.

## 10. Responsive UI requirements

Apply the existing Pevvy design system to the improved Invoices and Money pages.

Validate:

- Desktop: 1920 × 1080.
- Laptop: 1366 × 768.
- Tablet landscape: 1024 × 768.
- Tablet portrait: 768 × 1024.
- Mobile: 390 × 844.
- Small mobile: 320 × 568.

Ensure:

- No unintended horizontal page overflow.
- Readable monetary values.
- Accessible action controls.
- Responsive filters.
- Usable invoice and payment records.
- Clear loading, empty and error states.
- No clipped dialogs or inaccessible confirmation actions.

Avoid unnecessary dashboard clutter, excessive cards or decorative components.

The goal is a professional, practical financial operations interface.

## 11. Staging deployment

After implementation:

1. Run targeted tests.
2. Run surrounding financial regression tests.
3. Run the complete canonical regression chain.
4. Reconcile discovered and executed test files.
5. Execute applicable real PostgreSQL concurrency tests.
6. Complete lint, type checking and production-compatible build validation.
7. Review migration compatibility and recovery requirements.
8. Apply required migrations to staging only.
9. Verify migration ledger parity.
10. Deploy through the established staging workflow.
11. Verify deployed frontend functionality by content and runtime evidence.
12. Verify hosted database function bodies where applicable.
13. Reconcile owner records before and after deployment.
14. Update the master execution state and validation records.

An HTTP 200 response alone is not deployment verification.

Do not access or modify production.

Do not merge to main.

Do not force-push branches.

Do not delete existing worktrees.

Do not modify owner credentials, subscriptions, memberships or historical financial records.

Do not trigger real external payments, refunds or customer notifications.

Previously identified undeployed Edge Functions remain outside this package unless a direct dependency is established. Retain them in the master readiness register.

## 12. Owner record verification

Following deployment, verify these existing owner records without modifying them:

### JOHN DOE — RNT-2026-00009

- Rental total: $252.00.
- Paid: $252.00.
- Outstanding: $0.00.
- Security deposit collected: $200.00.
- Security deposit refunded: $50.00.
- Rental deposit held: $150.00.
- Customer profile deposit held: $150.00.
- Separate customer money on account: $50.00, subject to any legitimate subsequent owner activity.

### TEST MARY — RNT-2026-00015

- Rental total: $378.00.
- Paid: $378.00.
- Outstanding: $0.00.
- Deposit collected: $200.00.
- Deposit refunded: $200.00.
- Rental deposit held: $0.00.
- Customer profile deposit held: $0.00.
- Original collection and refund history preserved.

### TEST JOHN — RNT-2026-00013 and RNT-2026-00014

Preserve the accepted allocation and reversal history.

Reconcile against the latest actual owner activity rather than assuming the earlier $84.00 account balance remains unchanged.

### MARK JOHN — RNT-2026-00011

- Rental total: $954.00.
- Paid: $954.00.
- Outstanding: $0.00.
- Excess distance charge: $570.00.
- Correct distance rate formatting.
- Original invoice, credit note and replacement invoice preserved.

If the owner has legitimately performed additional transactions since the evidence was captured, document the difference and reconcile the latest authoritative state.

Do not restore historical balances over legitimate subsequent activity.

## 13. Documentation and reporting

Archive this prompt at:

`E:\pevvy-car-rental-saas-main\Roadmap\Prompts\PEVVY_WP6A_WP7A_MP025_CONSOLIDATED_IMPLEMENTATION_PROMPT.md`

Save the final implementation report at:

`E:\pevvy-car-rental-saas-main\Roadmap\Reports\PEVVY_WP6A_WP7A_MP025_CONSOLIDATED_IMPLEMENTATION_REPORT.md`

Update the applicable roadmap documents under:

`E:\pevvy-car-rental-saas-main\Roadmap\RoadMapFiles`

Update the existing MasterCompletionProgram records:

- PEVVY_MASTER_EXECUTION_STATE.md
- PEVVY_MASTER_EXECUTION_JOURNAL.md
- PEVVY_MASTER_DEFECT_REGISTER.md
- PEVVY_MASTER_VALIDATION_MATRIX.md
- PEVVY_MASTER_DEPENDENCY_GRAPH.md
- PEVVY_MASTER_BROWSER_TEST_REPORT.md
- Relevant acceptance and production readiness records.

Store supporting evidence in the established evidence directory.

The final report must include:

- Confirmed MP-025 root cause.
- Before-and-after financial reconciliation.
- Invoice UI improvements implemented.
- Money UI improvements implemented.
- Allocation-related Void investigation and resolution.
- Changed files and database objects.
- Migration details.
- Test counts and results.
- Responsive validation evidence.
- Before-and-after screenshots where available.
- Owner record preservation evidence.
- Staging deployment provenance.
- Known limitations and unresolved defects.
- Updated roadmap position.
- Remaining production readiness requirements.

## 14. Consolidated owner acceptance

Provide one concise manual acceptance checklist covering:

### A. Customer security deposit reporting

- JOHN DOE displays $150.00 held.
- TEST MARY displays $0.00 held after the full refund.
- A fresh deposit collection appears immediately in the customer profile.
- A partial refund reduces the customer deposit balance correctly.
- A full refund reduces it to zero.
- Rental-level and customer-level balances reconcile.
- Money on account remains separate.

### B. Invoice management

- Summary amounts reconcile.
- Customer and rental information is visible.
- Search and filters work.
- Payment and document statuses are distinguishable.
- Fully credited invoices are clearly identified.
- Replacement invoice relationships are understandable.
- PDF and rental navigation work.

### C. Money management

- Payment summaries reconcile.
- Internal movements are distinguishable from external cash activity.
- Still to assign shows only genuine available funds.
- Allocation and reversal history remains correct.
- Outstanding balances reconcile with rental records.
- Search, filters and exports work.

### D. Financial integrity

- Inappropriate individual Void actions are unavailable.
- Supported reversal workflows remain functional.
- MP-022, MP-023 and MP-024 remain protected.
- No historical financial records are lost or altered.

### E. Responsive usability

- Invoices and Money pages are usable on desktop, tablet and mobile.

Do not require the owner to repeat the entire previously accepted WP1–WP7 test program.

## 15. Completion directive

Complete WP6A, WP7A and MP-025 as one consolidated implementation package.

The priority order is:

1. Correct financial reporting.
2. Protect financial transaction integrity.
3. Improve invoice and Money usability.
4. Validate regression protection.
5. Deploy and verify staging.
6. Update roadmap governance.
7. Deliver one consolidated owner acceptance checklist.

Do not introduce unrelated features or expand the architecture.

Do not stop after producing a plan.

Do not declare owner acceptance before the owner completes the applicable manual checks.

Do not declare production readiness solely because staging deployment and automated tests pass.

Continue under the existing Master Roadmap Completion Program authorization and preserve all previously accepted functionality.

**Production deployment remains explicitly unauthorized.**