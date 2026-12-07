# PEVVY — MP-026 CONSOLIDATED INVOICE LIFECYCLE, CREDIT AND VOID ELIGIBILITY REMEDIATION

## 1. Objective

Correct the remaining invoice lifecycle, action eligibility, settlement presentation and error-handling defects identified during owner acceptance testing on staging.

The existing invoice replacement mechanism is functioning correctly.

The owner has confirmed that another invoice is not required after a replacement invoice has been issued and the remaining rental balance has been paid.

Do not redesign the invoicing architecture or weaken the existing duplicate invoice protection.

Complete this remediation under the existing Master Roadmap Completion Program authorization.

Execute implementation, testing, staging deployment, verification and documentation autonomously.

Production deployment remains strictly unauthorized.

## 2. Current accepted implementation baseline

The following work packages and defects must remain protected:

- WP1 — Vehicle Swap Withdrawal.
- WP2 — Incident Management.
- WP3 — Maintenance Management.
- WP4 — Rental Financial Adjustments.
- WP5 — Security Deposits.
- WP5A — Flexible Rental Pricing.
- WP6 — Invoices and Credit Notes.
- WP7 — Payment Allocation.
- WP6A — Invoice UI Improvements: owner-confirmed PASS and closed for the accepted scope.
- WP7A — Money UI Improvements: owner-confirmed PASS and closed for the accepted scope.
- MP-024 — Duplicate assignable funds: all 16 owner acceptance checks PASS.
- MP-025 — Customer-level security deposit reporting: core manual lifecycle PASS and closed.

The latest implementation report dated December 6, 2026, establishes the following technical baseline:

| Validation | Result |
|---|---|
| Full repository regression | 261 files, 5,463 tests PASS |
| Test execution reconciliation | 261/261 files executed |
| MP-025 deposit lifecycle | 8/8 PASS |
| Allocation and Void guards | 12/12 PASS |
| Invoice and Money targeted tests | 45/45 PASS |
| Payments page tests | 30/30 PASS |
| Financing suites | 80/80 PASS |
| Financing engine | 14/14 PASS |
| WP8 focused certification | 4 files, 155 tests PASS |
| TypeScript | PASS |
| ESLint | 0 errors, 14 pre-existing warnings |
| Git diff validation | PASS |

The following migrations are already reported as deployed to staging:

- 20261206100000_mp025_customer_deposit_reporting.sql
- 20261206100100_financial_void_write_boundary.sql
- 20261206100200_financial_write_boundary_closure.sql

Verify actual repository and hosted migration state before proceeding.

Do not reapply these migrations unnecessarily.

Do not reopen or reimplement accepted work packages unless a genuine regression is identified.

## 3. Defect registration

Register the following defect, subject to confirmation that the identifier remains available in the authoritative defect register:

**MP-026 — Invoice Lifecycle Presentation, Credit and Void Eligibility, and Error Handling**

Classification:

- Financial document lifecycle consistency.
- Invoice workflow usability.
- Financial action authorization.
- Potential financial integrity exposure requiring backend verification.

Environment: Staging.

Customer: TEST MARY.

Rental: RNT-2026-00016.

## 4. Owner-reported scenario

The owner performed the following operations:

1. Created a three-day rental for $270.00.
2. Collected the full $270.00 rental payment.
3. Issued invoice INV-00009 for $270.00.
4. Substituted the reserved vehicle with a more expensive vehicle before checkout.
5. Accepted the revised rental pricing of $522.00.
6. Followed the existing invoice replacement workflow.
7. Issued credit note CRN-00004 for $270.00.
8. Issued replacement invoice INV-00010 for $522.00.
9. Collected the remaining $252.00.
10. Attempted to issue another invoice using the Issue invoice button.

The system displayed:

"Could not issue the invoice. Some of the values entered are not valid. Check the highlighted fields."

There were no relevant highlighted input fields.

The owner subsequently confirmed that another invoice is unnecessary because INV-00010 already correctly represents the revised rental charges.

The remaining problems concern:

- Unnecessary Issue invoice action.
- Incorrect or incomplete fully credited invoice presentation.
- Missing or unclear invoice payment settlement status.
- Inappropriate Credit and Void actions.
- Misleading invoice issuance error messages.

## 5. Existing financial reconciliation

### Rental position

| Financial item | Amount |
|---|---:|
| Original rental total | $270.00 |
| Original rental payment | $270.00 |
| Revised rental total | $522.00 |
| Additional payment | $252.00 |
| Total paid | $522.00 |
| Outstanding | $0.00 |
| Customer credit | $0.00 |
| Security deposit held | $0.00 |

Rental status: Reserved.

Payment status: Paid.

### Invoice position

| Document | Amount | Expected effective status |
|---|---:|---|
| INV-00009 | $270.00 | Fully credited |
| CRN-00004 | −$270.00 | Credit note |
| INV-00010 | $522.00 | Issued / Paid |

Net invoiced amount:

$270.00 − $270.00 + $522.00 = $522.00.

The existing financial amounts reconcile correctly.

Do not modify the existing owner records.

If legitimate subsequent owner activity has occurred, reconcile against the latest authoritative state.

## 6. Root cause investigation

Inspect the current implementation before making changes.

Investigate:

- Invoice issuance eligibility.
- Single-live-invoice enforcement.
- Existing invoice replacement mechanism.
- Fully credited invoice detection.
- Invoice settlement calculation.
- Credit note eligibility.
- Void eligibility.
- Existing invoice RPCs and database constraints.
- Rental Documents tab action visibility.
- Agency Invoices page action visibility.
- Query invalidation following payments and invoice replacement.
- Database error mapping.
- Tenant isolation.
- Operator role authorization.
- Existing audit history.

Determine whether the duplicate issuance error represents the expected enforcement of the existing single-live-invoice protection.

Determine whether the inappropriate Credit and Void buttons are presentation defects or whether the backend permits invalid financial operations.

Do not assume that a visible button proves the corresponding backend operation is permitted.

Reuse existing authoritative financial projections and business rules wherever possible.

## 7. Preserve core invoice business rules

### 7.1 Invoice issuance

An invoice represents rental charges.

A payment represents settlement of those charges.

Recording a payment must not automatically generate another invoice.

A rental may have multiple historical invoices, credit notes and replacement documents, but must not have multiple competing live full-rental invoices.

Preserve existing database enforcement of this invariant.

### 7.2 Invoice immutability

Once issued, an invoice's historical document snapshot must remain immutable.

Do not overwrite:

- Invoice number.
- Original issued amount.
- Original tax calculation.
- Original issued line items.
- Issue date.
- Original document snapshot.
- Historical PDF content.

Corrections must use the supported credit note, Void or replacement mechanism.

Payment settlement status may change independently without modifying the issued document snapshot.

### 7.3 Invoice replacement

When a legitimate rental amendment changes invoiceable charges:

- Identify the existing live invoice.
- Explain why it no longer matches the rental.
- Display the existing controlled replacement workflow.
- Preserve the original invoice.
- Issue the appropriate credit note.
- Issue the replacement invoice.
- Preserve legitimate existing customer payments.
- Recalculate outstanding or overpayment positions using the existing financial ledger.

Do not automatically refund customers or collect additional payments merely because an invoice has been replaced.

Preserve atomicity, idempotency and concurrency protection.

## 8. Invoice issuance action eligibility

### Scenario A — No live invoice

Where the rental is eligible for invoice issuance:

- Display Issue invoice.
- Permit issuance through the existing controlled mechanism.

### Scenario B — Existing live invoice matches rental charges

Where an existing live invoice already represents current rental charges:

- Hide or disable the Issue invoice action.
- Provide access to the existing invoice.
- Permit viewing and downloading the existing PDF.
- Display the current settlement status.

Suggested explanatory text:

"An invoice has already been issued for this rental."

Do not expose an actionable duplicate invoice issuance button.

### Scenario C — Existing live invoice no longer matches rental charges

Display the existing controlled invoice replacement workflow.

Clearly communicate:

- Current rental total.
- Existing invoice amount.
- Difference requiring correction.

Do not expose unrestricted duplicate invoice issuance.

### Scenario D — Fully credited or voided historical invoice

Preserve historical document access.

Allow new invoice issuance only when permitted by the authoritative business rules and no competing live invoice exists.

### Scenario E — Payment recorded after invoice issuance

Update payment settlement presentation.

Do not generate another invoice.

Do not reactivate Issue invoice merely because another payment has been recorded.

## 9. Invoice lifecycle and settlement presentation

Clearly distinguish:

1. Document lifecycle.
2. Credit and replacement position.
3. Payment settlement.

Use authoritative derived states rather than manually maintained duplicate status flags.

Support appropriate presentation for:

- Issued / Unpaid.
- Issued / Part paid.
- Issued / Paid.
- Partially credited.
- Fully credited.
- Voided.
- Credit note.

Where appropriate, display document lifecycle and settlement as separate indicators.

A fully credited invoice must not appear to be another collectible invoice.

Do not fabricate historical payment attribution where the existing financial model does not support it.

Where settlement is derived from the rental-level ledger, make that interpretation clear and consistent.

## 10. Approved invoice action eligibility matrix

Implement the following Pevvy business policy, subject to applicable accounting and tax restrictions.

| Effective invoice status | View/PDF | Credit | Void |
|---|---|---|---|
| Issued — Unpaid | Yes | Conditional | Conditional |
| Issued — Part paid | Yes | Conditional | No |
| Issued — Fully paid | Yes | Conditional | No |
| Partially credited | Yes | Remaining eligible amount | No |
| Fully credited | Yes | No | No |
| Voided | Yes | No | No |
| Credit note | Yes | No | No |

All financial actions remain subject to:

- Tenant authorization.
- Billing entitlement.
- Existing financial constraints.
- Operator permissions.
- Authoritative transaction eligibility.

Do not implement these rules exclusively through frontend button visibility.

Enforce them at the authoritative database or service boundary.

## 11. Invoice Void policy

Retain invoice Void functionality, but restrict it to appropriate circumstances.

### 11.1 Eligible invoices

An invoice may be voided only when all applicable conditions are satisfied:

- The document is an issued invoice.
- The invoice has not previously been voided.
- The invoice has no attributable payment settlement.
- No active payment allocations exist against it.
- No credit notes have been issued against it.
- No conflicting financial operation is in progress.
- The operator has the required owner or manager authorization.
- Applicable accounting and tax rules permit voiding.

Where settlement attribution cannot be established reliably, do not assume that the invoice is unpaid or safe to void.

Fail safely and provide an appropriate explanation.

### 11.2 Ineligible invoices

Hide or disable Void for:

- Partially paid invoices.
- Fully paid invoices.
- Partially credited invoices.
- Fully credited invoices.
- Previously voided invoices.
- Credit notes.
- Invoices with active payment allocations.
- Invoices subject to other existing financial restrictions.

### 11.3 Void confirmation

For eligible invoices, require:

- Explicit confirmation.
- Mandatory Void reason.
- Invoice number.
- Invoice amount.
- Explanation that the invoice remains in historical records.

Suggested confirmation:

"Void this invoice? The invoice will remain in your records for audit purposes. This action does not cancel the rental or refund any customer payments."

### 11.4 Void audit history

Preserve:

- Original invoice number.
- Original document snapshot.
- Original issue date.
- Original invoice amount.
- Original PDF.
- Void reason.
- Voided timestamp.
- Authorized operator.
- Existing related financial records.

Never delete the historical invoice.

### 11.5 Void financial effects

Voiding an invoice must not automatically:

- Cancel the rental.
- Remove rental charges.
- Reverse customer payments.
- Refund customer payments.
- Change security deposit balances.
- Create customer account credit.
- Release the vehicle.
- Modify rental lifecycle status.

The rental's underlying financial obligation remains governed by the existing rental financial ledger.

### 11.6 Backend enforcement

Inspect existing backend protections before implementing changes.

If the backend already correctly rejects ineligible invoice voids, limit the remediation to UI presentation and error handling.

If backend restrictions are insufficient, implement the minimum necessary correction using the existing authoritative invoice mechanism.

Do not create a competing Void service or duplicate financial state.

## 12. Credit note eligibility

Credit notes remain the normal correction mechanism for paid invoices.

Permit credit note issuance only when:

- The original invoice is eligible.
- A positive creditable balance remains.
- The requested credit does not exceed the remaining creditable amount.
- Existing tax and document integrity rules are satisfied.
- The operator has the required authorization.

### Partially credited invoice

Display the remaining eligible credit amount.

Permit additional credits only up to that remaining amount.

### Fully credited invoice

Display Fully credited.

Hide Credit and Void actions.

Retain access to the original invoice and associated credit notes.

### Paid invoice

Credit note issuance may remain available subject to existing financial rules.

Issuing a credit note must not automatically refund external customer payments.

Any resulting rental overpayment or customer credit must be handled through the existing financial workflows.

Do not introduce a second customer credit mechanism.

### Credit note document

Retain historical access and PDF download.

Do not expose ordinary invoice Credit or Void actions on a credit note.

Any future credit note correction mechanism must follow an explicitly supported accounting workflow.

## 13. Rental Documents tab improvements

Apply the existing Pevvy design system.

The Documents tab must clearly identify:

- Current live invoice.
- Historical original invoices.
- Fully credited invoices.
- Credit notes.
- Replacement invoices.
- Voided invoices.
- Applicable settlement status.
- Available document actions.

Where authoritative relationships exist, provide clear navigation between original invoices, credit notes and replacement invoices.

Do not infer document relationships from matching amounts alone.

### Expected presentation for RNT-2026-00016

**INV-00010**

- Amount: $522.00.
- Current invoice.
- Issued / Paid.
- PDF available.
- Credit available only when eligible.
- Void unavailable.

**CRN-00004**

- Amount: $270.00.
- Credit note.
- Associated original invoice: INV-00009.
- PDF available.
- Credit unavailable.
- Void unavailable.

**INV-00009**

- Amount: $270.00.
- Fully credited.
- Replaced by INV-00010, where the relationship is authoritative.
- PDF available.
- Credit unavailable.
- Void unavailable.

**Financial summary**

- Net invoiced: $522.00.
- Paid: $522.00.
- Outstanding: $0.00.

Do not display an actionable Issue invoice button for this unchanged, fully invoiced rental.

## 14. Agency Invoices page consistency

Preserve the accepted WP6A Invoice UI improvements.

Apply the same authoritative lifecycle, settlement and action eligibility rules across:

- Agency Invoices page.
- Rental Documents tab.
- Rental Financials tab.
- Payment allocation invoice selection.
- Money Outstanding page.
- Relevant customer financial summaries.
- Invoice CSV exports.

Fully credited and voided invoices must not incorrectly contribute to:

- Live invoiced value.
- Outstanding invoice balances.
- Eligible payment allocation targets.
- Collectible invoice counts.

Historical documents must remain searchable and accessible.

Do not remove historical invoices from audit views.

Do not create another invoice status calculation engine.

## 15. Improve error handling

Replace misleading generic validation messages for invoice lifecycle conflicts.

### Duplicate invoice issuance

"An invoice already exists for this rental. Open the existing invoice, or replace it if the rental charges have changed."

### Paid invoice Void attempt

"This invoice has already been partially or fully paid and cannot be voided. Use a credit note to make an eligible correction."

### Fully credited invoice action attempt

"This invoice has already been fully credited. No further credit or Void action is available."

### Credit amount exceeds eligibility

"The requested credit exceeds the remaining creditable amount."

### Active allocation restriction

"This invoice has an active payment allocation and cannot be voided."

Use domain-specific error codes and existing error mapping conventions.

Preserve appropriate validation errors for genuine invalid inputs.

Do not expose raw database errors or sensitive implementation details.

## 16. Mandatory functional and regression testing

Use isolated test fixtures.

Do not modify owner records.

### Group A — Initial invoice issuance

1. Create a rental for $270.00.
2. Confirm Issue invoice is available.
3. Issue the initial invoice.
4. Confirm the invoice displays Issued / Unpaid.
5. Confirm duplicate issuance is unavailable.
6. Confirm PDF access.
7. Collect the full $270.00 payment.
8. Confirm the invoice displays Issued / Paid.
9. Confirm payment does not generate another invoice.
10. Confirm Void becomes unavailable.

### Group B — Vehicle substitution and invoice replacement

1. Substitute the reserved vehicle before checkout.
2. Reprice the rental to $522.00.
3. Confirm the replacement workflow becomes available.
4. Credit the original $270.00 invoice.
5. Issue the replacement invoice for $522.00.
6. Confirm the original invoice displays Fully credited.
7. Confirm the original invoice has no Credit or Void actions.
8. Confirm the replacement invoice displays Part paid.
9. Confirm the remaining balance is $252.00.
10. Collect the remaining $252.00.
11. Confirm the replacement invoice displays Paid.
12. Confirm outstanding is $0.00.
13. Confirm net invoiced is $522.00.
14. Confirm no additional invoice is required.
15. Confirm all historical documents and PDFs remain accessible.

### Group C — Void eligibility

1. Issue an unpaid invoice with no credits or allocations.
2. Confirm an authorized operator can access Void.
3. Confirm Void requires a reason.
4. Confirm cancelling the confirmation dialog makes no changes.
5. Void the eligible invoice.
6. Confirm the invoice displays Voided.
7. Confirm historical invoice and PDF access remain available.
8. Confirm rental charges remain unchanged.
9. Confirm no customer refund or payment reversal occurs.
10. Confirm partially paid invoices cannot be voided.
11. Confirm fully paid invoices cannot be voided.
12. Confirm partially credited invoices cannot be voided.
13. Confirm fully credited invoices cannot be voided.
14. Confirm credit notes cannot be voided through the ordinary invoice mechanism.
15. Confirm invoices with active allocations cannot be voided.
16. Confirm unauthorized operators cannot void invoices.

### Group D — Credit eligibility

1. Issue an eligible partial credit note.
2. Confirm the remaining creditable amount is correct.
3. Reject credits exceeding the remaining eligible amount.
4. Complete the remaining eligible credit.
5. Confirm the invoice displays Fully credited.
6. Confirm further credit actions are unavailable.
7. Confirm direct backend attempts to over-credit are rejected.
8. Confirm issued credit note history remains immutable.
9. Confirm credit issuance does not automatically trigger external refunds.

### Group E — Concurrency and financial integrity

1. Reject duplicate issuance through the authoritative backend.
2. Return an actionable duplicate issuance error.
3. Test simultaneous invoice issuance requests.
4. Confirm exactly one live invoice is created.
5. Test simultaneous credit requests.
6. Confirm total credits cannot exceed the eligible invoice amount.
7. Test concurrent payment and Void operations.
8. Confirm an invoice cannot be voided in violation of settlement eligibility.
9. Test concurrent allocation and Void operations.
10. Test concurrent credit and Void operations.
11. Confirm failed operations leave no partial financial state.
12. Verify idempotent retries.

Use real PostgreSQL concurrency tests where applicable.

### Group F — Subsequent rental amendments

1. Change rental charges again after the replacement invoice is paid.
2. Confirm the controlled replacement workflow becomes available.
3. Verify another legitimate replacement can be completed.
4. Preserve all historical invoices and credit notes.
5. Confirm only one live full-rental invoice remains.
6. Confirm existing payments reconcile with the revised rental position.

Preserve pre-checkout vehicle substitution.

Do not reactivate the withdrawn post-checkout vehicle swap functionality.

## 17. Preserve MP-025 acceptance

The owner has successfully verified the following security deposit lifecycle on staging:

Customer: TEST MARY.

Rental: RNT-2026-00016.

| Deposit operation | Customer deposit held |
|---|---:|
| Collect $200.00 | $200.00 |
| Refund $50.00 | $150.00 |
| Refund remaining $150.00 | $0.00 |

Both rental-level and customer-level deposit balances reconciled.

Total refunded: $200.00.

Both authorized refund records displayed Paid.

Deposit status displayed Refunded in full.

Security deposits remained separate from rental settlement.

MP-025 is accepted and closed for its verified scope.

The rental was subsequently repriced to $522.00 and fully paid.

Preserve the deposit transactions and subsequent legitimate rental activity.

Do not restore the earlier rental financial position.

Do not repeat the accepted deposit remediation.

## 18. Preserve financial write-boundary protections

The latest financial closure report confirms implementation of:

- 20261206100100_financial_void_write_boundary.sql
- 20261206100200_financial_write_boundary_closure.sql

Preserve these protections.

Verify that MP-026 does not introduce regressions affecting:

- Unauthorized direct payment table updates.
- Allocation-generated payment legs.
- Allocation reversal legs.
- Customer account transfers.
- Security deposit application and reversal legs.
- Controlled financial reversal mechanisms.
- Ordinary payment Void operations.
- Financing payment corrections.
- Existing role and tenant restrictions.

Keep invoice Void eligibility distinct from payment Void eligibility.

Do not unnecessarily modify already corrected financial write boundaries.

Where previous technical evidence is incomplete, complete only the missing verification.

## 19. Full regression certification

The latest established baseline is:

- 261 test files.
- 5,463 passing tests.
- 261/261 test-file execution reconciliation.
- 155 passing WP8 focused tests.

Execute the complete current canonical regression chain after MP-026 implementation.

Mandatory validation:

- Targeted MP-026 tests.
- Invoice and credit note regression tests.
- Payment allocation regression tests.
- Security deposit regression tests.
- Flexible pricing regression tests.
- Rental financial adjustment tests.
- Customer financial summary tests.
- Financing regression tests.
- Role authorization tests.
- Tenant isolation and RLS tests.
- Billing entitlement tests.
- Financial atomicity tests.
- Idempotency tests.
- Real PostgreSQL concurrency tests.
- CSV export reconciliation.
- Full test-file discovery and execution reconciliation.
- TypeScript.
- ESLint.
- Production-compatible staging build.

Do not double-count overlapping test suites.

Do not silently omit failed or undiscovered test files.

Preserve all previously accepted financial invariants.

## 20. Responsive validation

Verify the corrected invoice presentation and action eligibility across:

- Desktop: 1920 × 1080.
- Laptop: 1366 × 768.
- Tablet landscape: 1024 × 768.
- Tablet portrait: 768 × 1024.
- Mobile: 390 × 844.
- Small mobile: 320 × 568.

Ensure:

- Document status remains readable.
- Invoice amounts remain visible.
- Historical documents remain accessible.
- Financial actions are not clipped.
- Confirmation dialogs remain usable.
- Void reasons can be entered comfortably.
- No unintended horizontal page overflow occurs.
- Loading, empty and error states remain clear.

Preserve the existing Pevvy design system.

Do not introduce unrelated UI enhancements.

## 21. Resolve staging build and deployment blocker

The previous implementation report identified the following local build blockers:

- approved-staging-url-required
- browser-publishable-key-required

Resolve these using the established secure staging configuration mechanism and previous successful deployment records.

Do not invent credentials.

Do not expose keys.

Do not use production credentials.

Do not weaken environment guards.

Do not create an alternative deployment architecture.

If an essential configuration value is genuinely unavailable, identify the exact missing value and the approved mechanism required to supply it.

Owner confirmation of previously deployed Invoice and Money interfaces does not establish that the latest MP-026 frontend changes are deployed.

Verify actual deployed artifact provenance.

## 22. Staging environment

Use the existing approved environment.

Worktree:

E:\pevvy-master-integration

Integration branch:

integration/master-roadmap

Staging Supabase project:

yeklucfthspvejlkffln

Staging frontend:

https://quantum-lavenderblush-buffalo-97.hostingersite.com

Established deployment branch:

origin/staging

Before deployment:

- Inspect actual repository and worktree state.
- Preserve unrelated working changes.
- Verify staging configuration.
- Verify currently deployed frontend provenance.
- Verify local and hosted migration ledger parity.
- Read back applicable hosted database definitions.
- Review migration compatibility and recovery requirements.
- Confirm production references are absent from staging artifacts.

Apply only required new migrations.

Do not reapply existing migrations unnecessarily.

Deploy corrected frontend changes through the established staging workflow.

Verify deployment using actual artifact content and runtime evidence.

An HTTP 200 response alone is insufficient.

Do not access production.

Do not merge to main.

Do not force-push branches.

Do not delete existing worktrees.

Do not modify owner credentials, subscriptions, memberships or historical financial records.

Do not trigger real external payments, refunds or customer notifications.

## 23. Owner record preservation

Before and after deployment, reconcile:

- Customer: TEST MARY.
- Rental: RNT-2026-00016.
- Original invoice: INV-00009.
- Credit note: CRN-00004.
- Replacement invoice: INV-00010.

Expected position, subject to legitimate subsequent owner activity:

- Rental total: $522.00.
- Paid: $522.00.
- Outstanding: $0.00.
- Customer credit: $0.00.
- Deposit held: $0.00.
- Net invoiced: $522.00.
- Live full-rental invoices: one.
- Original invoice preserved.
- Credit note preserved.
- Replacement invoice preserved.
- Both deposit refund records preserved.

Use isolated fixtures for state-changing test scenarios.

Do not modify owner records to make tests pass.

## 24. Documentation and governance

Archive this consolidated prompt at:

E:\pevvy-car-rental-saas-main\Roadmap\Prompts\PEVVY_MP026_CONSOLIDATED_INVOICE_LIFECYCLE_CREDIT_VOID_REMEDIATION_PROMPT.md

Save the final remediation report at:

E:\pevvy-car-rental-saas-main\Roadmap\Reports\PEVVY_MP026_CONSOLIDATED_INVOICE_LIFECYCLE_CREDIT_VOID_REMEDIATION_REPORT.md

Update applicable governance documents under:

E:\pevvy-car-rental-saas-main\Roadmap\RoadMapFiles

Update the existing MasterCompletionProgram records:

- PEVVY_MASTER_EXECUTION_STATE.md
- PEVVY_MASTER_EXECUTION_JOURNAL.md
- PEVVY_MASTER_DEFECT_REGISTER.md
- PEVVY_MASTER_VALIDATION_MATRIX.md
- PEVVY_MASTER_DEPENDENCY_GRAPH.md
- PEVVY_MASTER_BROWSER_TEST_REPORT.md
- Production readiness records.
- Feature tracker.
- Acceptance records.

Do not create redundant governance systems.

The final report must include:

- Confirmed MP-026 root cause.
- Existing backend behavior before remediation.
- Invoice issuance eligibility changes.
- Credit eligibility changes.
- Void eligibility changes.
- Error handling changes.
- Database protections.
- Changed files and database objects.
- Migration details.
- Full regression results.
- Real concurrency results.
- Owner record reconciliation.
- Responsive validation.
- Staging deployment provenance.
- Remaining limitations.
- Updated roadmap position.

## 25. Consolidated owner acceptance checklist

Provide one concise owner acceptance checklist covering:

1. INV-00009 displays Fully credited.
2. INV-00009 retains PDF access.
3. INV-00009 has no Credit or Void action.
4. CRN-00004 remains accessible.
5. INV-00010 displays Issued / Paid.
6. INV-00010 retains PDF access.
7. INV-00010 has no Void action.
8. No duplicate Issue invoice action is available.
9. Net invoiced remains $522.00.
10. Outstanding remains $0.00.
11. An eligible unpaid invoice can be voided with a mandatory reason.
12. Voiding an eligible invoice preserves rental charges and historical records.
13. A subsequent legitimate price amendment enables the controlled replacement workflow.
14. Invoice statuses and action eligibility remain consistent across the application.

Use the existing RNT-2026-00016 owner record for non-destructive verification.

Use isolated fixtures for Void and subsequent amendment testing.

Do not require the owner to repeat previously accepted deposit, allocation or unrelated work-package scenarios.

## 26. Completion and roadmap continuation

Execute the complete remediation autonomously.

Where supported, use parallel agents for independent investigation, frontend implementation, database protections, regression testing and documentation.

Maintain a single integration authority for shared financial code, migrations and deployment.

Do not stop after producing an implementation plan.

Do not stop merely to provide another intermediate progress report.

Only stop for a genuine external blocker, missing authorization or material business decision.

Complete:

1. MP-026 investigation.
2. Invoice lifecycle and action eligibility remediation.
3. Financial integrity verification.
4. Full regression certification.
5. Staging deployment and verification.
6. Roadmap and acceptance documentation.
7. Consolidated owner acceptance checklist.

After MP-026 technical closure, continue directly to:

**WP8 — Financial Reporting, Vehicle Revenue, Operating Costs, Utilization and Profitability.**

WP8 already has 155 passing focused tests. Inspect and preserve the existing implementation rather than restarting it.

Continue under the existing Master Roadmap Completion Program authorization.

Do not unnecessarily reopen WP1–WP7.

Retain outstanding production readiness requirements, including final responsive certification, Edge Function parity, backup and recovery verification and staged production release manifests.

Do not declare MP-026 owner acceptance before the owner completes the applicable checks.

Do not declare production readiness solely because automated tests and staging deployment pass.

**Production deployment remains strictly unauthorized.**