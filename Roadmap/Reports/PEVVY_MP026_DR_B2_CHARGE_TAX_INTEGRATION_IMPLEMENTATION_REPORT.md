# PEVVY MP-026 DR-B2 — Charge-Level International Tax Integration

Date: 2026-12-11
Worktree: `E:\pevvy-master-integration`
Branch: `integration/master-roadmap`
Source candidate: `e9ab3adad07fea920e0b16acd07eb78f212ce566`
Approved staging baseline: `22bffd9f0442e710d432e3f114d71da941415266`

## Executive result

**DR-B2 local implementation: PASS.** The existing `rental_line_items` ledger remains authoritative. Tax selection is now an explicit server-validated identity selection per charge, and immutable tax components are recorded in `rental_line_item_tax_snapshots`. No second financial ledger, arbitrary display cap, historical-record mutation, hosted migration, staging deployment, production action, Marketing change, Edge Function deployment or WP8 work was performed.

**Staging release readiness: BLOCKED / NOT AUTHORIZED.** The guarded staging build was invoked but stopped because the executing local process did not contain the approved staging URL and browser publishable key. No values were invented and no hosted action was attempted. Owner staging deployment authorization remains a separate gate.

## Authoritative data path

- `organization_taxes` and the current `organization_tax_versions` row are the authoritative agency tax definitions.
- `app.tax_selection_rows(organization_id, tax_ids)` resolves only selected tax identities to the current server-side rate and version.
- `app.assert_tax_selection` rejects duplicates, archived taxes, stale/unknown identities and cross-agency selections.
- `app.tax_component_minor(bigint, bigint)` is the PostgreSQL numeric rounding primitive. It uses integer minor units and ppm rates; it is independent per tax component and does not compound one tax into another.
- `rental_line_item_tax_snapshots` stores the tax identity, version, rate, taxable base and signed component amount used by each line. Existing snapshots do not change when agency configuration is updated.
- `app.recalculate_rental_totals` continues to aggregate the existing rental line ledger. B2 lines use their immutable snapshot components; legacy lines continue to use the frozen legacy basis-point contract. Mixed historical/B2 rentals remain deterministic.

The PDF/invoice settlement architecture from MP-026 is unchanged. Rental-level receipt totals and document-attributable invoice settlement remain separate; DR-B2 does not infer tax or settlement from invoice presentation data.

## Implemented workflows

The server-authoritative B2 contract covers:

- new rental base charges and extras via `public.rental_create_taxed`;
- ordinary Add Charge via `public.rental_add_charge`;
- cancellation fees via `public.rental_cancel_taxed` and `public.rental_set_cancellation_fee_taxed`;
- no-show fees via `public.rental_record_no_show_taxed`;
- system-generated distance/amendment lines inheriting the rental's selected default tax identities;
- extension/reprice/update paths preserving the line's selected tax identities while rebuilding component amounts from the amended signed base;
- reversal lines copying the original signed tax components exactly;
- zero taxes, one tax, multiple taxes, selective tax choices, and explicit no-tax decisions.

The browser sends tax identities only. It does not send a rate, label, tax amount or tax version. The shared `TaxSelectionControl` is used by new-rental, Add Charge, cancellation and no-show flows. Legacy `rental_create` remains a compatibility path guarded by the DR-B1 stop boundary; it cannot silently choose among multiple active taxes or lose an exact rate.

## Rounding and financial evidence

The focused B2 suite proves the following with migration replay:

- 9.975% is represented as `99750` ppm;
- `$100.00` at 9.975% produces `998` minor units, and `-$100.00` produces `-998`;
- independent VAT/local components of `998` and `500` produce `1498`, not a compound-tax result;
- selected versions remain frozen after a configuration update;
- explicit no-tax lines create no tax snapshots;
- cancellation and no-show settlement paths preserve reversal components and apply only the selected fee taxes;
- direct authenticated snapshot writes and invalid tax selections are rejected.

The representative B2 regression is `supabase/tests/mp026-dr-b2-charge-tax-integration.test.ts` with 4/4 tests passing.

## Validation evidence

| Gate                                                |                                                                        Result |
| --------------------------------------------------- | ----------------------------------------------------------------------------: |
| Canonical Vitest regression                         |                                   **PASS — 265/265 files, 5,500/5,500 tests** |
| Focused B2 suite                                    |                                                                **PASS — 4/4** |
| Existing B1 foundation suite                        |                                                                **PASS — 3/3** |
| Focused compatibility/security/permission/purge set |                                                            **PASS — 211/211** |
| Disposable real PostgreSQL concurrency suite        |                                                  **PASS — 5 files, 26 tests** |
| TypeScript                                          |                                                                      **PASS** |
| ESLint                                              |                                     **PASS — 0 errors, 14 existing warnings** |
| Changed-file Prettier check                         |                                                                      **PASS** |
| Git diff whitespace check                           |                                                                      **PASS** |
| Guarded staging build                               | **BLOCKED — approved staging URL and browser publishable key absent locally** |

The full canonical run was completed before the source commit was frozen; the commit contains no subsequent source change. The test baseline was updated from 264/5,496 to 265/5,500 in the same source commit.

## Candidate and deployment integrity

- Source candidate: `e9ab3adad07fea920e0b16acd07eb78f212ce566` (`feat: integrate MP-026 charge-level taxes`).
- DR-B1 candidate `0c5a7f47b06a094f1209a4da36424bfd302bce2f` is an ancestor.
- Approved staging baseline `22bffd9f0442e710d432e3f114d71da941415266` is an ancestor.
- Live `origin/staging` is `22bffd9f0442e710d432e3f114d71da941415266`.
- Candidate relationship at source certification: 12 commits ahead, 0 behind `origin/staging`.
- Worktree was clean after the source commit.
- No push occurred. No migration was applied to shared staging or production.
- Marketing promotion remains ON HOLD; production remains UNAUTHORIZED; WP8 remains GATED.

## Review and remaining gates

No separate independent reviewer was available in this execution. The implementation was self-reviewed against the DR-B1 snapshot contract, legacy rental arithmetic, lifecycle authorization, billing gates, RLS/permission assertions, account-closure purge contract, reversal integrity and disposable PostgreSQL evidence. This is not an independent-review PASS.

Remaining gates are operational/owner gates, not a request to change financial semantics:

1. Provide the approved staging build inputs in an authorized execution context and rerun the guarded build.
2. Obtain separate owner authorization before applying the migration or deploying the frontend to staging.
3. Obtain owner visual acceptance for any generated document/UI evidence after an authorized deployment. No rasterized visual PASS is claimed here.
4. Keep production, Marketing, Edge Functions and WP8 outside this work package.

## Separate local commits

- Source/tests: `e9ab3adad07fea920e0b16acd07eb78f212ce566` — `feat: integrate MP-026 charge-level taxes`.
- Documentation/checkpoint commit: to be recorded after this report and roadmap-register updates.

## Final disposition

**PASS for DR-B2 local technical implementation and validation. BLOCKED for staging release readiness pending authorized build inputs and separate staging deployment authorization. Stop here and await that authorization.**
