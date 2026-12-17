# Roadmap and Workstream Reconciliation

This status is captured from the current roadmap/checkpoint and DR-D reports, with live staging identities rechecked on 2026-12-17. Historical reports remain in place; a later dated status supersedes, rather than erases, an earlier blocked or local-only entry.

| Workstream | Current disposition | Evidence and boundary |
|---|---|---|
| MP-026 core financial lifecycle | **CLOSED / OWNER ACCEPTED WITH QUALIFICATIONS** | `PEVVY_MP026_FINAL_CLOSURE_REPORT.md`; the $240 rental receipt / $100 invoice settlement / $140 customer credit case distinguishes rental receipt from document settlement. Do not reopen accepted behavior without a demonstrated regression. |
| MP-026 International Taxation (DR-B1/B2/B3 plus closure) | **COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED** | Owner accepted 8/8 taxation/document UAT on candidate `ee6653a8175f295a4c236824215049b04b96eb83`; `PEVVY_MP026_INTERNATIONAL_TAXATION_FINAL_OWNER_UAT_ACCEPTANCE_REPORT.md`. Earlier B1/B2/B3 local-only or blocked release statements are historical and superseded. |
| DR-C1 credit allocation/replacement | **IMPLEMENTED WITH MP-026; owner UAT accepted within the documented original scope** | Retain original-line credit allocation, tax attribution and fail-closed historic invoice behavior. DR-D later adds customer obligation credit intent and concession carry; it does not replace DR-C's credit allocation engine. See both DR-C1 reports and DR-D R4 evidence. |
| DR-D R4.1 Optional Products/financial lifecycle | **DEPLOYED AND OPERATIONALLY VERIFIED; TARGETED OWNER UAT PENDING; FORMAL ACCEPTANCE OPEN** | Certified/deployed source `61258b3349fbeff4c4f87fcf85f9b7bffe83695e`, staging project `yeklucfthspvejlkffln`, 208 migrations. Latest owner UAT reopens R4.1-01 early handover and R4.1-12 error feedback. Do not describe the overall feature as accepted/closed. |
| DR-A Customer Rental Eligibility / Do Not Rent | **DEFERRED; NOT AUTHORIZED** | Revisit only after DR-D formal closure and a separate owner-approved scope. No new flags, blocks or screening flow now. |
| Advisory handover/completion readiness | **DEFERRED PROPOSAL ONLY** | R4.1-16; no mandatory payment, invoice, signature, agreement or deposit gates. |
| WP8 Financial Reporting and Vehicle Profitability | **GATED** | Do not activate, redesign reports or write a competing aggregation. Requires separate authorization and agreed metric definitions. |
| Marketing Terminal 2 | **ON HOLD** | Separate worktrees remain protected; see [08](08_MARKETING_AND_INTEGRATION_BOUNDARIES.md). No integration/promotion in this handover. |
| Production | **UNAUTHORIZED** | No production access, mutation, migration or deployment. |

## DR-D status distinctions

- **Implementation:** R4.1 code and three additive migrations are in the certified source line.
- **Automated certification:** reported pass for canonical suite, native PostgreSQL concurrency, migration replay and static/build gates; see [05](05_CERTIFICATION_AND_DEPLOYMENT_EVIDENCE.md).
- **Staging:** the three approved migrations are applied, the exact source is on `origin/staging`, and limited operational checks passed.
- **Owner UAT:** broad R1–R4 UAT preserved, but latest early-handover preview attempt failed. This is a current functional UAT blocker.
- **Formal closure:** pending successful focused owner retest, authenticated workflows, and actual database-backed rendered-PDF visual acceptance.

Do not convert `DEPLOYED AND OPERATIONALLY VERIFIED` into `OWNER ACCEPTED` or `CLOSED`.

## Recommended sequence after DR-D closure

1. Resolve and retest the reopened DR-D failure; finish the targeted UAT and document acceptance.
2. After formal DR-D closure, request separate owner direction on whether to assess/activate DR-A. Begin with a read-only architecture/policy review; no implementation authority is implied.
3. Keep WP8 gated until product, tax, invoice and settlement facts are owner-accepted and the owner separately authorizes metric definitions and scope.
4. Keep Marketing isolated/on hold unless Terminal 2 receives a separate explicit promotion authorization.

This is sequencing guidance, not activation authorization.
