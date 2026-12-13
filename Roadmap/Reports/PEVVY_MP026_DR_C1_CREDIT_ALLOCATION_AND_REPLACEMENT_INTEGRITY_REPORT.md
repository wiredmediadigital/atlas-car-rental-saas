# MP026-DR-C1 credit allocation and invoice replacement integrity

## Executive decision

**BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED**

The local correction path now supports explicit positive lines, successive credits and exact residual replacement. Issued amount-only credits with missing original attribution still cannot be reconciled automatically. The staged release remains on hold. The owner authorized local C1 engineering, verification, review, read-only preflight and commits. No authorization for a hosted change or a new historical accounting policy was inferred.

## Repository and preflight

- Worktree `E:\pevvy-master-integration`, branch `integration/master-roadmap`. Clean at start on documentation commit `96e5d32e22ca94d0ae0b901f9104aa7b7b172904`, 21 ahead / 0 behind. Remote staging and tracking reference `22bffd9f0442e710d432e3f114d71da941415266` matched.
- Confirmed B1 `0c5a7f47b06a094f1209a4da36424bfd302bce2f`, B2 `e9ab3adad07fea920e0b16acd07eb78f212ce566`, B3 R1 `34315f13127aeb75d920af6f229509e626dbc636` and clearance `2b203f9ea8c5964d8e465fb3138f86a1460952c1` in ancestry.
- Source candidate `b464391448b91ac77fdb64ee7519801af2627109`. Resolve the report commit with `git log -1 --format=%H -- Roadmap/Reports/PEVVY_MP026_DR_C1_CREDIT_ALLOCATION_AND_REPLACEMENT_INTEGRITY_REPORT.md`. The final handoff records that hash.
- Reviewed the roadmap and feature registers, checkpoint, architecture assessments, B1–B3 and clearance evidence, invoice lifecycle requirements, authoritative settlement report and current functions. Existing rental, payment, settlement, customer-credit and invoice ledgers remain authoritative.

## Blocker reproduction and historical boundary

Before modifying SQL, ran the existing clearance harness on disposable PostgreSQL. The 11000 invoice carried 1000 tax. After the 1100 credit, replacement posted 9900 with zero recorded tax. The 10998 versioned single-tax case posted 1000 and 9998, both flagged unavailable with zero recorded tax. Neither result implies zero tax liability.

| Source state                                         | C1 behavior                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Positive, fully attributed, no credits               | Select lines or credit all.                                                                                                                                                                                                                                                       |
| Positive, prior allocated credits                    | Reconstruct remaining net and tax only from original immutable facts and issued allocations.                                                                                                                                                                                      |
| Legacy aggregate with no earlier credit              | Whole-document correction preserves recorded aggregate tax. No invented line components.                                                                                                                                                                                          |
| Historical taxed invoice with an amount-only partial | Stop the affected posting before replacement. Require original evidence. No automatic historical backfill.                                                                                                                                                                        |
| Signed, zero-net, incomplete or mixed lines          | No standalone signed allocation rule. Preserve exact whole-document offsets where supported. Review partial treatment separately.                                                                                                                                                 |
| Legacy gross-only caller                             | Preserve existing bounded compatibility where the document supports it. A one-line, one-component positive document can invert an amount only when the computed gross matches exactly. Never reinterpret gross as net. Multiple taxes require explicit lines for partial credits. |

The protective refusals are interim integrity checks, not owner acceptance of permanent restrictions. The historical 1100 and 1000 credits remain intact. Their prior tax cannot be recovered from the monetary totals.

## Allocation contract

The forward migration stores allocation records under `credit_tax_document.allocations` in the immutable issued credit. The invoker view `invoice_credit_allocations` projects source, rental, organization, credit, actor, timestamp and line identity under invoice RLS. A composite FK checks new credit relationships. NOT VALID avoids retroactive enforcement against unknown legacy records. The existing before-insert boundary validates matching source kind, organization and rental. Existing invoice purge handles the nested facts. No separate writeable allocation ledger or tax-rate lookup is required.

`rental_credit_allocate` accepts a JSON object of original line UUID to positive integer net minor units. Null selects every residual. Preview omits the reason and key. Posting supplies reason, observed previous gross and request UUID. The server rejects stale previews, invalid lines, over-credit and incompatible retries, then independently calculates the plan again at insertion. The browser never submits a tax calculation. One immutable allocation includes source position, description, original amount, net credited, remaining net, component identities and versions, exact rate, display name, registration, original and credited base and tax, component residual and gross. The source invoice remains available within the credit snapshot.

For each component, let N be original positive net, T the frozen tax, U prior credited net, C prior credited component and X requested net. The supported component basis must equal N. The credit is `round(T × (U + X) / N) − C` in PostgreSQL numeric arithmetic, nearest minor unit, halves away from zero. At exhaustion use `T − C` exactly. No allocation across unrelated charges. Example 10000 net plus 500 and 998 credited as 1, 3333, 3333, 3333 exhausted to 11498. Historical rate and registration survived a subsequent change to 20%.

## Workflow and settlement evidence

- Selective example A produced 66490 from 40000 base, 2000 GST, 3990 QST, 10000 delivery with 500 GST and 10000 untaxed. Delivery credit 10500 included GST only. Untaxed credit 10000 included no components. Remaining gross 45990.
- Examples B and C exhausted original tax exactly, preserving 50000 and 99750 ppm even after a rate change. Versioned single-tax 10998 now splits gross 1000 into net 909 and tax 91. Replacement offsets the remaining 9998 as net 9091 plus tax 907. Tax sums to 998.
- Example D credited only the residual through the existing replacement transaction, with a current replacement of 12648 after an additional 1000 charge. Two simultaneous replacements yielded one replacement. A fully credited invoice has no remaining collectible position.
- Example E preserved the old 11000 / 1100 history. Attempting to issue the 9900 residual now refuses the unsupported correction rather than fabricating a tax split.
- Taxed cancellation and no-show after allocated partial each replaced at 1150. Untaxed variants were 1000. Amended fee was 2300. With an original receipt of 4000, each settlement capped at the new invoice total. The payment count stayed one, with no new refund. Excess positions are 2850, 3000 and 1700 respectively. Original charge reversals retained original rates and new fee postings used the authorized versions.
- Credits are corrections to an invoice, not cash movements. Prior settlement regression, including overpayment and allocation protection, remains separate from credit exhaustion.

## Security, history and concurrency

The invoker RPC checks manager and billing access. Anonymous preview and allocation reads, staff issuance, foreign tenant requests, foreign line UUIDs, writes to the invoker view and credit status manipulation were tested negatively. Issued snapshot update attempts preserve the original allocation. R1 helper denials and foreign-source checks remain in force. Ledger and account-closure tests exercise the existing purge path.

`node --experimental-strip-types concurrency/tax-clearance.mjs` uses separate PostgreSQL sessions. It replayed 190 baseline migrations plus the five earlier pending migrations and C1. Full ordered JSON equality was checked for the initial legacy data through B3 and again across C1 with a second, versioned pre-C1 history including REG-OLD. No issued records were rewritten. The first comparison excludes only newly introduced selection metadata. This is representative sampling.

| Original financial evidence             | Before                             | After                       |
| --------------------------------------- | ---------------------------------- | --------------------------- |
| Legacy net / tax / gross / balance      | 10000 / 1000 / 11000 / 6000        | unchanged                   |
| Historic rate / components              | 100000 ppm / none                  | unchanged                   |
| Payment, allocation, invoice settlement | 4000 / 1000 / 5000                 | unchanged                   |
| Customer funds less allocation          | 3000 − 1000 = 2000                 | unchanged                   |
| Deposit in, outbound refund, held       | 2000 / 500 / 1500                  | unchanged                   |
| Legacy agreement, invoice and partial   | 1 agreement, 11000 and 1100        | snapshots equal             |
| Pre-C1 versioned gross / partial        | 10998 / 1000 at original 99750 ppm | unchanged, residual refused |

| C1 independent-session family   | Result                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Same line                       | One competing over-cap request refused. Final 10000 / 1498 / 11498.                                    |
| Different lines                 | First write invalidates the other preview. Refresh required. Residual exhaustion 11000 / 1548 / 12548. |
| Partial versus full             | One accepted at the original balance. No duplicated components.                                        |
| Partial versus replacement      | Rental-first locking removed observed contention failure. Replacement closes original exactly once.    |
| Double replacement              | One new live invoice.                                                                                  |
| Duplicate key                   | Same note ID returned twice, one posting.                                                              |
| Void versus credit              | One eligible action, no credit against a voided document.                                              |
| After tax update                | Original rate preserved. Tested as ordered cross-session update then posting.                          |
| Final residual                  | A one-unit remainder exhausted once.                                                                   |
| Failed allocation               | Invalid extra identity, negative and excessive amounts left zero credit rows.                          |
| Settlement versus credit / void | Both valid allocation and credit committed. A competing void refused an active payment allocation.     |

The retained ten B3 clearance families ran alongside the additions. Concurrent starts exercise real contention without guaranteeing every scheduling permutation. Ordinary add-charge still has no retry identity. Duplicate reversal errors now have a specific UI explanation.

## Desk workflow and financial documents

CreditLines reads the server preview, displays original and remaining amounts and allows staff to select whole lines or enter partial net amounts. The preview presents each applicable tax and the resulting gross. The existing reason and submission flow remains in the panel. A stale balance requires review. For ambiguous network responses the client retries once using the original identity. Session storage retains the key and observed previous amount per invoice for retry after reload, without storing the reason. This protection depends on browser storage and the same session. It does not establish cross-device retry safety for separately initiated requests.

The synthetic Chromium exercise at 375 × 812 used the actual controls with simulated server responses. It covered loading, selection of multiple lines, full and partial amounts, exhausted balances, over-credit prevention, error and historical warning states, payload and width. Independent SQL tests establish actual successive balances, frozen tax versions and replacement behavior. Live authenticated conversion, end-to-end replacement after a partial, reload after connection loss and full role-based responsive UAT remain open.

The production PDF adapter renders the correction from the credit snapshot. The allocated delivery example CRN-C1 refers to INV-C1 and RNT-00318. Extracted text and the first-page raster showed the original 664.90 invoice and the 100.00 delivery credit with 5.00 GST at 5%, REG-ORIGINAL once and 105.00 gross. The PDF suite passed 27 tests. The amended aggregate fallback and recovery dialog have automated evidence only. Review the fallback visually alongside long and multi-page cases at UAT. No blanket visual certification.

## Independent review

Raman's first review withheld approval. High findings concerned direct void of a paid invoice, inverted payment allocation locking, ambiguous response retries and reuse of a legacy key against an unrelated invoice. Changes added a paid-void check, aligned allocation lock order, preserved retry identity and scoped replay validation. Secondary findings concerned incomplete signed evidence, historical controls, partial signed policy and document completeness. The local implementation adds targeted guards and document handling. Signed policy still requires owner direction.

The subsequent static review of 2e0d329 identified missing reconciliation after an exhausted line, cross-RPC identity confusion, editable void metadata, initial signed legacy partial eligibility and aggregate-only PDF omissions. A further review flagged a direct insert misrepresenting operation identity. The final changes validate the amount and operation at insertion, tag both RPCs, reject ambiguous historical retries, reconcile an issued request against the authorized document list even after full exhaustion, close the recovered form, freeze void details, match partial eligibility to historical restrictions and show recorded net alongside aggregate tax.

The reviewer found no remaining P1 within the amended findings in the supplied source and diffs. This is targeted static review. It does not establish release approval or independent runtime certification. A P2 caveat remains. The nested trigger exception for clearing the actor reference uses trigger depth, which does not prove the cause of a nested update. The regression exercises an authenticated direct attempt to clear that field (denied), a direct void-reason edit (denied) and deletion of a disposable auth actor (FK cleared, reason preserved). No guarantee is made about future privileged trigger code. For historical keys lacking request metadata a prior partial can no longer be replayed as an unspecified remaining amount. Review the issued note before any new correction.

## Regression and build

- Canonical baseline grew from 266 files / 5520 tests to 267 / 5526. Added three database cases, one PDF case, one historical panel case and one retry test in a new file. The existing versioned partial assertion now requires an exact split. Four raw ledger fixtures needed a correction reason to reach their original assertions.
- Canonical npm run test with VITEST_MAX_THREADS=3 passed all 267 files and 5526 tests. The runner verified actual execution, report consistency and baseline coverage. The separate npm run test:concurrency passed all 6 files and 28 tests against PostgreSQL. An earlier worker startup timeout omitted help-a11y. The final isolated run included all 118 of its tests.
- The final four-file correction run passed 50 tests, including direct operation misrepresentation, cross-RPC reuse, void history and recovery. Earlier focused C1 runs passed 62 tests across four files and 71 ledger, settlement and purge tests across three files. These overlap the canonical suite. An intermediate run caught a changed refusal message. The existing stays-voided contract was restored and all 62 tests in the two affected suites passed. The separate 196-migration PostgreSQL harness passed again on the final SQL as described above. The six-file concurrency run began before the wording-only adjustment, with the same transaction and lock behavior.
- TypeScript passed. ESLint passed with zero errors and 14 existing warnings. Prettier passed the changed supported sources and baseline. Git whitespace checks passed, including the staged migration.
- Guarded local build with `node --env-file=.env.local scripts/build-staging.mjs` passed on the final application code. The final guarded build followed the recovery UI edits. Staging project `yeklucfthspvejlkffln`, 211 files, artifact SHA-256 `ef52942fd2b53fc67bbca6c5d8eafa6fadf5bf23f0acd44bb8d4fa898fec2aaa`. Generated title Pevvy · Car Rental Management SaaS, noindex, nofollow and noarchive verified. Robots allows crawling to discover noindex. Build warnings included VITE_APP_NAME interpolation, chunk size and plugin timing. No hosted artifact verification.

## Pending migration order

1. `20261211100000_mp026_dr_b1_international_tax_foundation.sql`
2. `20261211110000_mp026_dr_b2_charge_tax_integration.sql`
3. `20261211120000_mp026_dr_b3_tax_document_integration.sql`
4. `20261212130000_mp026_dr_b3_r1_financial_integrity.sql`
5. `20261212140000_mp026_tax_clearance.sql`
6. `20261212150000_mp026_dr_c1_credit_allocation.sql`

Read-only linked preflight found the original five pending before C1. The final linked read-only comparison confirmed exactly these six pending versions and remote staging remained unchanged. No edits to the earlier five. The entire sequence ran against the disposable PostgreSQL fixture. The settlement function change depends on the expected prior definition. Check for hosted drift before migration.

Legacy callers can encounter a refusal for ambiguous amounts and unsupported history. The new client depends on the new RPC and cannot precede the schema. Old cached clients may lack the line selector and retry behavior. Use a maintenance window with writes suspended through frontend verification. Uninterrupted mixed-version operation is unproven.

## Targeted release decision

| Question                                            | Decision                                                                                              |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Prior blocker on fully attributed positive invoices | Resolved in covered cases.                                                                            |
| Successive allocation and exact remaining tax       | Yes for the supported component bases and positive lines.                                             |
| Historical safety                                   | Posting fails closed where evidence is missing. Ordinary replacement for that cohort remains blocked. |
| Ordinary corrections                                | Preserved for the tested supported documents. No universal compatibility claim.                       |
| Mandatory financial gates                           | Open pending historical and signed decisions and review disposition.                                  |
| Security                                            | Targeted local checks passed. Final end-to-end role and hosted evidence outstanding.                  |
| Guarded build and chain                             | Passed locally. Hosted application pending.                                                           |
| Owner decision and staging readiness                | Owner decision required. No staging authorization recommended.                                        |

### Owner choices

1. For the legacy 9900 residual, hold correction until original evidence supports a reconciled allocation (recommended), or explicitly authorize a separately designed gross-only correction disclosing unavailable tax attribution. Do not infer zero tax. The latter requires an approved audit trail and reporting treatment before implementation.
2. For signed and zero-net documents, authorize exact whole-document residual offsets only where fully evidenced, or hold these documents for a separately specified rule covering negative components and partial reversals. No arbitrary distribution across positive lines.

### Remaining clearance and controlled release sequence

Carry forward the prior clearance evidence for public quotation and staff conversion. Recheck that untrusted quotation data cannot dictate tax, and compare aggregate exports to posted credits before acceptance. Broader export coverage, archived default tax behavior and ordinary add-charge retries remain qualifications. A duplicate reversal now has an actionable message. These items do not resolve the historical blocker.

1. Resolve owner decisions, obtain independent review of any amendments and rerun affected checks. Require separate controlled staging authorization.
2. Reconfirm remote history, project, migration ledger and artifact identity. Secure approved backup and tested restoration controls, name a recovery operator and suspend writes. Stop on drift.
3. Apply the six migrations in order only with that authorization. Check grants, tenant isolation, definitions, ledger and historical totals before opening the application.
4. Promote the approved candidate without force under the authorized process. Verify Hostinger files, cache refresh, project identity, title and indexing protection before reopening writes.
5. Run authenticated roles, public quote and conversion, selective and successive credits, residual replacement, cancellations, no-shows, payment and allocation races, export totals and document checks. Compare historical snapshots. On failure keep writes closed and use the approved recovery plan. A frontend rollback alone cannot undo financial postings.
6. Obtain manual owner acceptance separately. No staging acceptance claimed.

## 2026-12-12 · MP026-DR-C1 credit allocation and replacement

MP-026 remains CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS. DR-B1, DR-B2 and DR-B3 are locally implemented. C1 source `b464391448b91ac77fdb64ee7519801af2627109` supports positive line allocation, successive partial credits and exact residual replacement. Canonical 267 files / 5526 tests and separate PostgreSQL concurrency 6 files / 28 tests passed. Guarded local staging build passed. Six migrations remain pending.

**BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED**. Historical partial credits without original tax attribution still prevent ordinary replacement. Signed and zero-net handling requires owner direction. Final review and authenticated UAT remain release gates. See `Roadmap/Reports/PEVVY_MP026_DR_C1_CREDIT_ALLOCATION_AND_REPLACEMENT_INTEGRITY_REPORT.md`.

DR-C2 financial document compliance deferred. DR-D Products & Fees Catalogue deferred until the taxation release checkpoint. Terminal 2 and Marketing ON HOLD. WP8 GATED. Production UNAUTHORIZED. No push, hosted migration, deployment or staging acceptance. Await separate controlled staging authorization.
