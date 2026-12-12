# PEVVY MP026-DR-B3 — International Tax Document Integration and Certification

Date: 2026-12-12<br>
Worktree: `E:\pevvy-master-integration`<br>
Branch: `integration/master-roadmap`

## 1. Executive result

DR-B3 local implementation and exercised-scope certification: **PASS WITH R1 REVIEW REMEDIATIONS**.

Coordinated DR-B1/DR-B2/DR-B3 staging release readiness: **BLOCKED pending hosted migration, authenticated staging verification, browser/manual acceptance, and owner release authorization**.

The interrupted execution was recovered without reset, cleanup, stash, migration reversion, push, hosted migration, deployment, production access, Marketing changes, Edge Function deployment, WP8 activation, or Products & Fees work.

## 2. Owner authorization and boundary

This recovery continued the owner-authorized `Roadmap/Prompts/PEVVY — MP026-DR-B3` directive. The authorized scope was local source implementation, forward-only migration development, disposable PostgreSQL validation, automated regression, local document generation, guarded local staging build, documentation, local commits, and preparation of a coordinated release candidate. The directive required stopping at coordinated staging release readiness.

## 3. Interruption recovery

- Starting recovery HEAD: `31a3671b3377ab6760b0a45f1939cf434881d6d6` (`docs: record MP-026 DR-B2 certification`).
- Recovered branch: `integration/master-roadmap`.
- Recovered dirty set: the DR-B3 migration, document snapshot/render integration, rental tax presentation, booking conversion tax selection, tests, and the new concurrency fixture.
- No unrelated source divergence was found in the recovered candidate. Marketing worktrees remained separate and were not modified.
- The original DR-B3 directive was recovered from `E:\pevvy-car-rental-saas-main\Roadmap\Prompts\PEVVY — MP026-DR-B3` and reconciled before implementation resumed.
- The interrupted test expectation was corrected from `2,846/19,846` to the authoritative `2,546/19,546`; the implementation then passed the final rerun.

## 4. Repository preflight and lineage

- Certified DR-B2 source candidate: `e9ab3adad07fea920e0b16acd07eb78f212ce566`.
- Accepted staging baseline: `22bffd9f0442e710d432e3f114d71da941415266`.
- Approved staging project: `yeklucfthspvejlkffln`.
- Initial source commit: `5ca78d4` (`feat: implement MP026 DR-B3 tax document integration`).
- Review-remediation source commit: `34315f1` (`fix: remediate MP026 DR-B3 review findings`).
- Before documentation, local `HEAD` was 15 commits ahead and 0 behind `origin/staging`; no remote reference was changed.
- The final source candidate was 0 commits behind the accepted staging baseline and retained the prior local lineage.
- The current local worktree was clean after the implementation commit and before documentation reconciliation; the final documentation commit is reported below after it is created.

## 5. Evidence matrix summary

| Area | Result | Evidence |
|---|---|---|
| Exact tax identity/rate/version storage | IMPLEMENTED AND VERIFIED | Existing DR-B1/DR-B2 contract plus DR-B3/R1 migrations and 12-test integration suite |
| Multiple, selective, untaxed and legacy tax presentation | IMPLEMENTED AND VERIFIED locally | `rental_tax_document_facts`, snapshot assertions, invoice/contract PDF tests |
| Rental Financials presentation | IMPLEMENTED AND VERIFIED by component tests | `FinancialOverview` tax breakdown test; live browser interaction not run |
| Booking-lead conversion | IMPLEMENTED AND VERIFIED | 15 booking conversion tests and 27 public-booking pricing tests in canonical suite |
| Invoice and contract snapshots | IMPLEMENTED AND VERIFIED | DR-B3 integration suite 12/12; PDF text assertions |
| Full credit-note historical attribution | IMPLEMENTED AND VERIFIED | Exact full-credit test |
| Partial multi-tax credit allocation | BLOCKED BY OWNER DECISION / FAIL-CLOSED | Requires an approved DR-C allocation policy |
| Security and tenant boundary | IMPLEMENTED AND VERIFIED locally | Canonical security suite; private mutation helpers, invoker-scoped tax resolution, source-bound credit validation |
| Ten required concurrency families | PARTIALLY VERIFIED | Two new real-PostgreSQL DR-B3 scenarios plus existing retained concurrency evidence; broader 10-family DR-B3 expansion remains open |
| Browser interaction and visual PDF inspection | NOT RUN | No browser session/raster inspection was available in this execution |
| Hosted staging migration/runtime | NOT RUN / UNAUTHORIZED | No hosted migration or deployment was authorized |

## 6. Implemented corrections

Migration `supabase/migrations/20261211120000_mp026_dr_b3_tax_document_integration.sql` adds:

- Tenant-scoped authoritative tax document facts for rentals and line items.
- Immutable enrichment of new invoice and contract snapshots.
- Historical legacy-tax labeling without fabricating line allocation.
- Exact full-credit tax snapshot preservation.
- Fail-closed partial multi-tax credit behavior.
- Explicit multi-tax booking conversion selection with the legacy wrapper preserved.
- The existing vehicle pricing model, distance terms and recorded estimate preserved during conversion; this repaired a regression found by the canonical suite.

Source integration adds reusable tax document types, Rental Financials presentation, invoice and contract PDF breakdowns, tax-facts querying, booking conversion tax selection, and exact RPC array typing.

R1 review remediation adds private access for mutation-oriented tax helpers, an
invoker-scoped read resolver protected by tenant RLS, same-agency and same-rental
credit-note source validation, correct single-tax partial-credit handling,
ordinary taxed reversal support, frozen-rate amendment recalculation, stable
invoice line identity, forty-character compatibility-label protection,
multi-tax distance-preview arithmetic, single-tax legacy-wrapper adoption of the
versioned definition, and declarative tax-snapshot deletion with rental lines.

## 7. Final authoritative taxation contract

The existing `organization_taxes`, `organization_tax_versions`, `rental_line_items`, `rental_line_item_tax_snapshots`, `app.tax_selection_rows`, `app.assert_tax_selection`, and PostgreSQL calculation paths remain authoritative. DR-B3 introduces no second financial ledger and no browser-authoritative calculation. Rates remain exact `rate_ppm`; components remain independent and non-compounding; posted facts remain immutable.

Legacy records are represented as `legacy_unallocated` when historical line attribution was never recorded. New charge-level records preserve tax identity, version, registration identifier, taxable basis and signed tax amount.

## 8. Tax version selection and amendments

New selected identities resolve server-side to the active version at the authoritative financial operation. Existing recorded components remain the reversal source. The local evidence confirms version preservation across issued documents and exact full credits. The implementation does not create a new amendment policy; any policy ambiguity for future amendment allocation remains outside this directive and must be owner-decided before expansion.

## 9. Rental financial presentation

`FinancialOverview` consumes `rental_tax_document_facts` and displays individual historical names, exact rates, taxable bases and amounts. It does not recompute from the rental total or current agency configuration. Security deposits, payments, credits and outstanding positions remain separate.

## 10. Cancellation and no-show

The existing shared taxed cancellation/no-show RPC contract remains in use. Original lines continue to reverse from their recorded components. The final canonical suite includes cancellation, no-show, payment, credit and deposit regression coverage; DR-B3 did not alter settlement semantics.

## 11. Agreements, invoices and PDFs

New contract snapshots and invoice snapshots receive authoritative tax document facts. Invoice PDFs and contract PDFs display independent names, exact rates, bases, registration identifiers where available, tax amounts and totals. Legacy unallocated attribution is labeled rather than invented. Automated PDF tests validate extracted text and arithmetic; raster visual inspection was **NOT RUN**.

## 12. Settlement regression

The accepted MP-026 invoice-ledger settlement remains authoritative. DR-B3 does not replace `public.invoice_ledger.settled_minor` with rental receipts and adds no frontend/PDF cap. Existing settlement regression passed within the canonical suite.

## 13. Credit-note safety and DR-C boundary

An exact full credit can repeat the original document tax facts after agency tax settings change. A partial multi-tax credit fails closed with an actionable policy error. No proportional or current-rate allocation was invented. Approving a partial allocation policy, including rounding and successive partial-credit behavior, is a DR-C/owner decision and remains a coordinated release qualification.

## 14. Booking and public quote compatibility

The final migration preserves the WP5A vehicle pricing model, base charge, distance rate, included distance and daily-distance estimate in lead conversion. The explicit tax overload refuses ambiguous multi-tax conversion without selected identities; the two-argument legacy wrapper remains compatible for legacy/single-tax agencies. Final public-booking pricing coverage passed 27/27.

## 15. Exports, history and security

No export ledger or WP8 report was introduced. Existing exports remain outside the new document snapshot contract and require future WP8 review for component-level tax liability reporting. The DR-B3 fixtures preserve historical rate/name/registration facts and legacy readability. The canonical tenant-isolation, permission, billing-gate, account-closure and security suites passed.

## 16. Real PostgreSQL concurrency

Final committed evidence: `concurrency/mp026-dr-b3-tax-document.concurrency.test.ts`, 1 file / 2 tests PASS against independent PostgreSQL sessions:

1. Concurrent selected-tax ordinary charges serialize without losing either component set.
2. Concurrent tax-version update and charge posting record one coherent historical version.

The existing DR-B1/DR-B2 concurrency evidence remains preserved. The remaining cancellation/no-show race, archival race, reversal race, invoice issuance/replacement race and credit race require additional owner-approved certification if they are mandatory for release.

## 17. Frontend and document evidence

Affected renderer/UI/component tests passed in the canonical suite. The final canonical run passed `266/266` test files and `5,518/5,518` tests with the repository test-file integrity check. No authenticated browser interaction, responsive visual acceptance, accessibility session, or rasterized PDF inspection was claimed.

## 18. Canonical regression and technical certification

- Canonical suite: **PASS**, 266/266 files and 5,518/5,518 tests.
- Test-file reconciliation: **PASS**, baseline updated from 5,509 to 5,518 tests for intentional R1 regression coverage; all 266 files ran.
- DR-B3 database integration: **PASS**, 12/12.
- DR-B3 PostgreSQL concurrency: **PASS**, 2/2 final post-commit.
- Affected renderer/UI/booking/security focused run: **PASS**, 50/50 on the three previously failing files; earlier affected renderer/UI run was 68/68.
- TypeScript: **PASS**, `npx tsc -b --noEmit`.
- ESLint: **PASS**, 0 errors and 14 pre-existing warnings.
- DR-B3-touched Prettier check: **PASS**.
- Git whitespace check: **PASS** after migration EOF correction.

## 19. Guarded staging build

Read-only setup checks confirmed the ignored `.env.local` names the approved staging project and publishable browser key without exposing values. The direct command initially failed closed because the guard reads only process environment variables. The approved local values were loaded into a child process without logging them, and the guarded build then passed:

- Build mode: staging.
- Artifact: 211 files.
- SHA-256: `1c030265b106a05f8e0d1c41a8a9d5cc82707d86a32c55b46d4bce039852d27d`.
- Project reference: `yeklucfthspvejlkffln`.
- Staging noindex guard: applied and artifact verified.
- Warnings: missing optional `VITE_APP_NAME` substitution and large chunks; no guard failure.

This is a local artifact only. It is not hosted deployment evidence.

## 20. Independent review and R1 remediation

An independent whole-branch review identified two critical and ten important
findings. The critical findings were direct authenticated access to mutation
helpers and cross-tenant credit-note source enrichment. Important findings
covered partial-credit gating, taxed reversals, purge dependency handling,
authoritative UI totals, distance-preview arithmetic, frozen amendment rates,
stable invoice line identity, compatibility-label length, legacy-wrapper drift,
tax-selector initialization, and certification overstatement.

The R1 migration and regression additions address the critical findings and the
exercised important findings. `tax_selection_rows` is explicitly invoker-scoped
and remains tenant-filtered by RLS; mutation helpers remain service-only. Tax
snapshots are deleted declaratively with their line because the snapshot table
does not itself carry `organization_id`, so it is not placed in the catalogue
purge list. The final focused DR-B3 suite is 12/12 and the affected security,
booking, closure and pricing suites are green.

The selector-error path and the legacy wrapper are covered by the current
application/database behavior, but browser interaction was not run. The ten
family concurrency requirement remains only partially exercised: this package
adds 2/10 DR-B3-specific concurrency scenarios, not a claim of 10/10.

## 21. Coordinated release readiness

Readiness is **BLOCKED** for coordinated staging release until all of the following are separately authorized and evidenced:

- Apply the forward migration sequence to approved staging and verify the exact migration identity.
- Verify hosted runtime/schema parity and rollback/recovery targets.
- Run authenticated tenant-isolation, financial lifecycle and concurrency acceptance against staging.
- Perform owner manual acceptance for multi-tax rental, charge, cancellation/no-show, invoice, full credit, legacy display and partial-credit fail-closed behavior.
- Perform browser responsive/accessibility acceptance and rasterized document inspection.
- Resolve or explicitly accept the DR-C partial multi-tax credit limitation.

No production, Hostinger, Edge Function, Marketing or WP8 action is authorized by this report.

## 22. Proposed later deployment sequence

1. Owner reviews this report and resolves the DR-C partial-credit decision.
2. Freeze and review the final source/document commits.
3. Apply the forward migration to the approved staging project with migration ledger evidence.
4. Verify schema, grants, RLS, function identities and noindex protections.
5. Publish the guarded frontend artifact through the separately authorized staging path.
6. Run authenticated lifecycle, tenant, document, concurrency and browser acceptance.
7. Record owner acceptance or blocker disposition.
8. Only after a separate authorization, consider coordinated promotion; do not treat frontend rollback as database rollback.

## 23. Proposed manual owner acceptance scenarios

- Two independent taxes with different rates and bases on one invoice.
- Selective tax application and explicit no-tax choice.
- Tax version change after issuance, followed by document and full-credit inspection.
- Legacy invoice with unavailable line allocation clearly labeled.
- Taxable and untaxed cancellation/no-show replacement flows.
- Booking-lead conversion with multiple tax selection and a public distance-priced vehicle.
- Rental Financials, invoice PDF, contract PDF and credit-note PDF at narrow and wide viewport sizes.
- Partial multi-tax credit refusal and owner-approved follow-up policy.

## 24. Final Git state and handoff

- Final source candidate: `34315f1` (initial implementation `5ca78d4`).
- Final documentation HEAD: the documentation commit that records this report and the dated roadmap reconciliation; its exact SHA is returned in the final handoff.
- Branch: `integration/master-roadmap`.
- Remote: no push occurred; no hosted migration or deployment occurred.
- Marketing worktrees were not modified.
- Production was not accessed.
- WP8 was not activated.
- New migrations: `supabase/migrations/20261211120000_mp026_dr_b3_tax_document_integration.sql` and `supabase/migrations/20261212130000_mp026_dr_b3_r1_financial_integrity.sql`.
- New/expanded DB integration test: `supabase/tests/mp026-dr-b3-tax-document-integration.test.ts`.
- New concurrency test: `concurrency/mp026-dr-b3-tax-document.concurrency.test.ts`.

## 25. Final verdict

**Local DR-B3 implementation: PASS WITH R1 REVIEW REMEDIATIONS FOR EXERCISED SCOPE.**<br>
**Full DR-B3 certification: PARTIAL / BLOCKED pending the unexecuted browser, raster, hosted and broader concurrency gates.**<br>
**Coordinated staging release readiness: BLOCKED pending hosted/runtime/manual gates and owner decisions.**

Recommended next directive: owner review of this report, then a staging-only migration/runtime/UAT directive that explicitly resolves the partial multi-tax credit policy and authorizes hosted actions.

END OF REPORT.
