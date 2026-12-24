# Wave 2 Commercial Implementation and Certification Report — 2026-12-21

## Current disposition

Owner policy approval is recorded for W2-D automatic deposits, W2-E customer eligibility/DNR, W2-I identity/telephone, W2-P public booking/conversion and W2-G data governance. Local implementation/certification is authorized; deployment is not. The exact binding policy is in `Roadmap/Prompts/PEVVY_WAVE_2_COMMERCIAL_POLICY_APPROVAL_AND_IMPLEMENTATION_20261221.md`.

Implementation is not yet complete. Do not infer implementation from approval, assessment or a planned workstream. This report records exact current candidates and gates as execution proceeds.

## Candidate and package matrix

| Package | Candidate/worktree | Implementation | Certification | Deployment / acceptance |
|---|---|---|---|---|
| W2-D deposits | Pending assignment from corrected Wave 1 lineage | Not started/verified in this report | Not started | Not deployed; not accepted |
| W2-E / W2-G eligibility and governance | Pending assignment from corrected Wave 1 lineage | Not started/verified in this report | Not started | Not deployed; not accepted |
| W2-I telephone/identity | Depends on W2-E schema and decision boundaries | Not started | Not started | Not deployed; not accepted |
| W2-P public booking/conversion | Depends on W2-D, W2-E and W2-I integration; one lead-owned conversion contract | Not started | Not started | Not deployed; not accepted |

Wave 1 corrected candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` is the minimum dependency baseline, subject to exact-SHA remote certification. The separately releasable Expenses candidate is not a base for these packages. Lead owns migration sequence, generated DB types and the canonical test baseline.

## Approved policy scope

See the prompt linked above. Key technical boundaries are: rental-commitment eligibility is enforced server-side across entry points; confirmed obligations remain fulfillable; deposit availability is derived from held funds less pending/applied/refunded amounts; deposit liability remains separate; public request submission creates only a lead; confidential eligibility evidence is management-scoped and excluded from ordinary exports; no automated DNR or debt-only decision; no closure retention policy is assumed.

## Certification evidence

Populate with exact candidate SHA, ordered migration files/checksums, native PostgreSQL replay and concurrency results, canonical file/test count and inventory guard, typecheck/lint/format, guarded artifact count/hash, screenshots, independent review findings and unresolved limitations after each integration candidate is fixed. Never reuse source certification after material runtime or migration changes.

## Independent review

Record reviewer identity/role, exact reviewed SHA, source scope, test evidence, findings and disposition. A policy approval or self-review is not independent technical review.

## Dependencies and release boundaries

1. Deposit and eligibility foundations may proceed on isolated branches, but all migration numbering and shared rental/checkout integration are coordinated by the lead.
2. Phone/identity matching follows the eligibility model and persists explicit resolution decisions.
3. Public booking conversion integrates one authoritative RPC contract with existing tax variants and the approved deposit/eligibility rules.
4. Integrated certification proves existing C1 invoice, customer credit, payment, deposit and tax regressions in addition to the new matrix.

Wave 2 staging promotion, migrations, Stripe events, Edge Function deployment and production operations remain unauthorized. C2 remains separate. Marketing/Broker remain on hold.

## 2026-12-21 — implementation continuation checkpoint

This addendum supersedes the initial “not started” rows above where the package matrix below records active work. Policy approval remains distinct from implementation and certification.

| Package | Current candidate and evidence | Current blocker / disposition |
|---|---|---|
| W2-D deposits | `E:\pevvy-wave2-deposits`, branch `codex/wave2-deposit-policy`, commit `d3c551629d7ca3a23faa95b22dc53c36cf7a2b67`, based on corrected Wave 1 `476f6e1ab2cd1bfd436d03b000722ce2993398fa`. Migration `20270103100000_wave2_deposit_policy.sql`, SHA-256 `F724AD7C80CC92BB4C195B2E8635795E7B2A3CD0BCF98252BBA2283E3EE19C6B`. Focused frontend: 3 files/64 tests pass. Targeted ESLint/Prettier pass; TypeScript passed before the final SQL/native-test-only change. Independent static review found no material current authorization/atomicity bypass and its composite tenant-FK recommendation was implemented. | Native PostgreSQL and concurrency not verified (Docker engine unavailable; `PEVVY_PG_TEST_URL` absent). Guarded build did not compile because approved browser-facing staging values were absent from that process. Not deployed or owner accepted. |
| W2-E / W2-G eligibility | Local worktree `E:\pevvy-wave2-eligibility`, branch `codex/wave2-eligibility`, same corrected Wave 1 base. Migration `20270104100000_wave2_customer_eligibility.sql`; current SHA-256 `18DF593C4CD519C19A2CFAB85C006E7FE6AA13FD345923DD3E4615B7F300966F`. Implements four statuses, management audit transitions, actor/tenant/role checks, single-use Restricted approvals, primary/additional driver and commitment guards, restricted approval UI, cross-tenant incident rejection and audited-customer hard-delete protection. Focused database/UI run: 3 files/29 tests pass. Formatting passes; ESLint has 0 errors and one existing component-export warning. | Existing `account-closure-purge.test.ts` currently fails at the closure preflight because the two new organization-scoped tables are deliberately unclassified (`customer_eligibility_events`, `customer_eligibility_commitment_approvals`). Owner explicitly deferred closure retention/deletion policy. They are not added to purge or retained inventories; existing purge code fails closed. This blocks full canonical certification until a specific governance decision or an approved compatible fail-closed inventory design is supplied. Native PostgreSQL unavailable. Not deployed or owner accepted. |
| W2-I phone/identity | Separate worktree `E:\pevvy-wave2-identity`, branch `codex/wave2-identity`, based on corrected Wave 1. Implementation is in progress. | Not yet integrated or certified. |
| W2-P public booking/conversion | Lead-owned contract; implementation follows W2-I and reconciliation of W2-D/W2-E. Existing two- and three-argument `convert_booking_lead` tax variants must remain coherent. | Not yet implemented or certified. |
| Expenses dashboard | Separate corrected-lineage candidate `E:\pevvy-wave2-expenses-corrected`, branch `codex/wave2-expenses-corrected`, commit `523d18d2afa43b4c6805f9106a4902cc918251f1`. Category/Allocation/Supplier breakdown, per-currency totals/ranks/percentages, filtering/reset, empty and populated states, keyboard operation. Full tests 305/305 files and 6,242/6,242 passed; guard correctly reports the lead-owned baseline still at 304/6,238. Seven synthetic responsive/200% screenshots are in `E:\pevvy-wave2-expenses-corrected\e2e-artifacts\expenses-breakdown\`. | Guarded final-source build not verified: it stopped before compilation for missing approved public Vite values. Independent review pending. No migration; not deployed or accepted. |


## 2026-12-22 — candidate correction and current implementation checkpoint

This addendum supersedes stale candidate hashes and test counts in the preceding checkpoint; it does not alter the historical record.

| Package | Exact current state | Verified evidence | Remaining gate |
|---|---|---|---|
| W2-D | `codex/wave2-deposit-policy`, `E:\pevvy-wave2-deposits`, commit `d3c551629d7ca3a23faa95b22dc53c36cf7a2b67`; migration `20270103100000_wave2_deposit_policy.sql`, SHA-256 `F724AD7C80CC92BB4C195B2E8635795E7B2A3CD0BCF98252BBA2283E3EE19C6B`. | 3 files / 64 focused tests pass; TypeScript passed before final SQL/native-test-only edits; lint, formatting pass; static review recommendation implemented. | Native PostgreSQL/concurrency not run (no configured `PEVVY_PG_TEST_URL`, Docker unavailable); guarded build stopped before compile because approved public Vite configuration was not present in the build process. No deployment/owner acceptance. |
| W2-E/W2-G | `codex/wave2-eligibility`, `E:\pevvy-wave2-eligibility`, commit `9aa99b97c02fa20de6bd7a2d67e2fb1a8114a340`; migration `20270104100000_wave2_customer_eligibility.sql`, SHA-256 `CD5A6C999169DA3CE5D09E5CF8DDB61228124A18517FF8793E3F7F5AEF077BDB`. | 3 files / 32 tests pass, including focused eligibility DB and UI; TypeScript and changed-source lint/format pass. Independent source review found no remaining material issue in direct initial-status insertion, ordinary reserved-to-active checkout, or approval-status refresh paths. | Native PostgreSQL not run. Full closure/canonical certification is blocked because `customer_eligibility_events` and `customer_eligibility_commitment_approvals` are intentionally absent from purge and retention inventories under the owner-deferred agency-closure policy; current closure preflight fails closed. No purge classification is inferred. A multi-candidate partial-success UI case is not explicitly covered. |
| W2-I | Separate local branch/worktree `codex/wave2-identity`, `E:\pevvy-wave2-identity`, based on corrected Wave 1. | Implementation active: strict new-capture E.164 path is separated from historical edits/imports; persisted different-person resolution is being developed. | Candidate, exact migration hash, full tests, and independent review pending. Any new organization-scoped decision table remains unclassified for closure until the deferred policy is resolved. |
| W2-P | Lead-owned integrated conversion contract. | Not implemented. | Starts after W2-D/E/I contracts are reconciled; must preserve existing tax conversion variants and apply eligibility, identity, availability, and frozen deposit requirement atomically. |
| Expenses | `codex/wave2-expenses-corrected`, `E:\pevvy-wave2-expenses-corrected`, latest candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7`. | Focused 28/28; TypeScript, lint, formatting, whitespace pass. Independent-review findings (ranking completeness, tab semantics, URL filter behavior, and synthetic total reconciliation) were addressed. Seven responsive/single-state screenshots are recorded in the delivery handback. | Exact-candidate canonical run is in progress. Guarded build remains unverified because approved public Vite values were unavailable. Reviewer final pass pending. No migration or deployment. |

The prior account-closure failure remains a fail-closed governance gate, not a reason to add the tables to purge or retained inventories. Product policy is approved except agency-closure retention/deletion, which remains deferred. All candidates are local, not staging deployed, and not owner accepted.

### Expenses exact-candidate verification result

The final Expenses candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7` completed its exact-candidate canonical run: **306/306 files and 6,247/6,247 tests passed**. The inventory guard is the only nonzero gate because the lead-owned committed baseline remains 304 files / 6,238 tests; this is a legitimate +2 files / +9 tests and must be reconciled once at integrated-candidate inventory freeze. No baseline was changed in the Expenses worktree. TypeScript, scoped ESLint, changed formatting and whitespace passed. The seven synthetic screenshot states are in `E:\pevvy-wave2-expenses-corrected\e2e-artifacts\expenses-breakdown\`; the populated fixture reconciles at $2,480 and the single-expense state at $1,285. Guarded build is still NOT VERIFIED because the executing build process lacked the approved public staging URL and publishable key; no artifact hash is claimed. Fresh independent review is pending.

Independent review of Expenses candidate `c09b4291a6bced9e205c48e49d4ba7f31a766cb7` completed against the exact candidate. No material issue was found in all-group ranking, tabs/tabpanel accessibility, URL query filtering or the inspected populated desktop/mobile/200%-zoom screenshots. The reviewer specifically confirmed USD totals `$2,480.00 = $1,285.00 + $784.00 + $411.00`; mixed-currency visual behavior was not inspected. The independent review did not certify the guarded build or the 5 additional screenshot states not opened in that pass.

### Combined W2-D / W2-E integration checkpoint

A separate integration worktree `E:\pevvy-wave2-commercial-integrated` was created from corrected Wave 1 `476f6e1ab2cd1bfd436d03b000722ce2993398fa`. W2-D was cherry-picked first, producing `1252fc9`; W2-E/G was then cherry-picked, producing current integrated checkpoint `345b46e9896dcd6bf5ff636b779bfc33ca392ce0`. Migration order is therefore W1 baseline (218 migrations), `20270103100000_wave2_deposit_policy.sql`, then `20270104100000_wave2_customer_eligibility.sql` (220 expected in this local candidate before W2-I/P). Combined TypeScript passed. Focused deposit and eligibility suites passed 34/34 tests. This is not full canonical certification, migration replay or native PostgreSQL evidence. The current separate W2-I candidate is not yet integrated; W2-P is not implemented.

### W2-I initial integration checkpoint and regression found

After the first W2-I commit `18dc416fa10b9caa2a0e936fb003b7e9822e857c` was cherry-picked, the combined D/E/I local checkpoint reached `27e0861` on `codex/wave2-commercial-integrated`. Combined TypeScript passed. Focused run was 7/8 files and 149/150 tests passing. The one failure is the W2-E cross-tenant test fixture directly inserting a customer without the now-required phone identity; no product assertion failed. The fixture must be updated under the trusted write boundary and rerun. Independent review also found a material direct-write/forged normalized-phone bypass in the initial W2-I implementation, so `18dc416` is superseded for certification and is not ready to integrate as final. A narrow server-authoritative correction is in progress; current deployed state is unchanged.

## 2026-12-22 — Integrated commercial candidate and certification disposition

This entry supersedes earlier “W2-I in progress” and “W2-P not implemented” statements. It does not supersede the deployment boundary: no Wave 2 staging migration, promotion, deployment or owner acceptance has occurred.

### Exact candidate and ordered migration inventory

Integrated branch `codex/wave2-commercial-integrated`, worktree `E:\pevvy-wave2-commercial-integrated`, commit `c47e81e4d20e19110690926fe414c5ef25eee398`, descends from corrected Wave 1 `476f6e1ab2cd1bfd436d03b000722ce2993398fa`. The candidate tree is clean after commit. It contains 228 ordered migrations.

| Migration | SHA-256 |
|---|---|
| `20270103100000_wave2_deposit_policy.sql` | `F724AD7C80CC92BB4C195B2E8635795E7B2A3CD0BCF98252BBA2283E3EE19C6B` |
| `20270104100000_wave2_customer_eligibility.sql` | `CD5A6C999169DA3CE5D09E5CF8DDB61228124A18517FF8793E3F7F5AEF077BDB` |
| `20270105100000_wave2_phone_identity.sql` | `8AFA439446F5063D3771BC0B574E440B83EA0411D6EA29E4C71607D6363A8AB3` |
| `20270106100000_wave2_customer_phone_server_boundary.sql` | `1F5D1B6C83D1F2673101C63885C004A07FBB1C39E9982647AA9A44A7A9E50B4A` |
| `20270106150000_wave2_booking_lead_phone_boundary.sql` | `61D7E4E52113A1E0332AFBF59B702DC2A7D05274D3B93E56024E2CAA1868686C` |
| `20270107100000_wave2_booking_conversion.sql` | `79DC50E912263DA84B3D61CA93584B5398BF38C2C9D836D07F8278FA58726287` |
| `20270108100000_wave2_deposit_draft_guard_compatibility.sql` | `10C9613E2FB4B5642D316215653D5AEEC3D9F58F061CA045723FDDC4B984E714` |
| `20270109100000_wave2_public_booking_wrapper_contract.sql` | `92861FBDA7290B3E48EBDDF6C016C4A2D2F4FAA3D75C14558C30762B191BB04E` |
| `20270110100000_wave2_legacy_customer_import_policy.sql` | `17EDD5251D00112D834F76754FAC3A853694A1D9005FF81340113398528A54A4` |
| `20270111100000_wave2_eligibility_billing_gate.sql` | `F18D7FDE6C7149F9712C557D53688CE1B5DE97CCF1BBDF94929049131978CB8D` |

### Implemented and verified

W2-D, W2-E/G, W2-I and W2-P are integrated locally. The lead conversion RPC has one server-authoritative contract with compatibility wrappers for existing two/three-argument callers. Staff can search/reuse an agency customer; identity matches are tenant-scoped and ambiguous matches require persisted different-person reasons; Restricted commitments require a manager reason; DNR conversion is refused. New customers require a validated phone identity. Legacy imports preserve raw phone input without fabricating country codes or E.164 values. Eligibility transitions, reinstatement and restricted-commitment approval now include the existing billing write gate. Deposit freezing and checkout satisfaction continue to use authoritative transaction/deposit facts.

- Canonical inventory: 309 files / 6,277 tests. All 309 files executed: 6,246 passed and 31 failed in four inherited account-closure test files. The failures arise because account-closure preflight refuses three new tables absent an approved closure retention/purge classification: `customer_eligibility_commitment_approvals`, `customer_eligibility_events` and `customer_identity_decisions`.
- Inventory guard reports the failing run and does not claim PASS. Baseline is 309/6,277, no skipped files.
- TypeScript: PASS.
- Full ESLint: 0 errors, 17 warnings.
- Changed-file Prettier and Git whitespace checks: PASS.
- Guarded staging build: PASS, 225 files, approved browser-facing staging project `yeklucfthspvejlkffln`, artifact SHA-256 `d3de72ea295ed6920fc9b13e941ecd1a435ddf7ba12ff33fde16c6e7d743f95c`. Existing app-name substitution and large-chunk warnings remain.
- Native Docker PostgreSQL/concurrency: NOT VERIFIED. Docker engine was unavailable; the attempted concurrency suite skipped all 11 files / 86 tests. Do not describe PGlite as native PostgreSQL.
- The canonical PGlite-backed tests exercised the 228-migration setup, but native PostgreSQL migration replay remains NOT VERIFIED.
- Synthetic responsive authenticated browser evidence for commercial workflows: NOT VERIFIED. Component interaction tests pass, but local integrated auth/browser infrastructure was unavailable.

Independent targeted source review covered the conversion UI and migration contracts through `20270111100000`, including role/tenant/billing boundaries, service-only public wrapper, legacy import and protected reason handling. Review occurred on the integrated worktree based at `e11c87310abf3e80c80feec61ffb865871536667` before the local source commit. The lead then committed the integrated worktree as `c47e81e4d20e19110690926fe414c5ef25eee398`; independent reviewers did not issue a separate post-commit exact-SHA report. The targeted review found no material issue in its inspected scope. This does not turn the non-green canonical suite into a certification pass.

### Exact remaining blocker

The owner explicitly deferred agency-closure retention/deletion policy. No table has been assigned to purge, retention or anonymization by assumption, and no historical data was changed. Existing closure preflight fails closed until the treatment of the three tables above is decided or an authorized compatible fail-closed inventory design is supplied. This is the material blocker to complete canonical certification. No deployment, staging migration, hosted mutation, Stripe replay, Edge Function deployment, C2 activation or owner acceptance occurred. Wave 2 policy is approved; implementation is integrated locally; full technical certification is BLOCKED; staging and production deployment remain unauthorized.

### Parallel workstream reconciliation

- Corrected Wave 1 source `476f6e1ab2cd1bfd436d03b000722ce2993398fa` passed exact-SHA GitHub Verify run `50955877998` (304 files/6,237 tests, native PostgreSQL 9 files/75 tests, static analysis and guarded build). It remains a separate candidate; no staging promotion is recorded here.
- Expenses remains separately releasable at `c09b4291a6bced9e205c48e49d4ba7f31a766cb7`, with 306/306 files and 6,247/6,247 tests free of test failures (inventory baseline reconciliation remains lead-owned), TypeScript/scoped lint/format and independent review. All seven synthetic screenshots in `E:\\pevvy-wave2-expenses-corrected\\e2e-artifacts\\expenses-breakdown\\` were visually inspected in this handoff: populated desktop/tablet/mobile/200% and single-expense desktop/tablet/mobile show the expected responsive layout and totals ($2,480 populated; $1,285 single). Its guarded build passed using approved project `yeklucfthspvejlkffln`: 223 files, artifact content SHA-256 `1521f7450bd6b9422fbce1a789fe3b1a3111335eee7ac1798d6b9d8b8d21a6c5`; manifest file SHA-256 `0FE5865FE94F8B81E8DAFE95E7F1F24C460E675244B218406478FD76FC77162E`. Existing missing app-name substitution and large-chunk warnings remain. Build was local only and not deployed.
- Billing webhook is a separate local candidate `e991a52e42087e41b0051731d1da61f8705f0779` on `codex/wave1-webhook-c1`; 11 test files/346 tests, TypeScript, targeted lint and formatting passed. Historical staging HTTP 500 root cause remains unverified; Deno tooling was unavailable. No historical event replay, hosted billing mutation or Edge Function deployment occurred.

## 2026-12-22 — Superseding integration disposition

This report preserves historical interim evidence. Its earlier 31 account-closure failures are superseded by owner E5 approval and the forward-only `20270112100000_wave2_eligibility_closure_guard.sql` implementation. The three E5 tables are now explicitly classified for authorized final agency purge, subject to applicable legal retention and holds. No purge was executed. The implementation fails closed when E5 rows exist because current architecture does not resolve those holds/retention obligations.

The final integrated candidate is `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` on `integration/wave2-final-certification`; exact candidate certification is in `PEVVY_WAVE_2_FINAL_INTEGRATION_AND_CERTIFICATION_REPORT_20261222.md`. Prior native Verify `51086452783` exposed three test fixture errors (authenticated direct customer INSERTs and future scheduled starts paired with `now()` checkout). The runtime guard correctly refused those unsupported attempts. The corrected test candidate is being certified by the exact-SHA run listed in the final report. Do not use older green partial gates as certification of a materially changed exact candidate.

Wave 2 remains local/candidate only: no staging migrations, promotion, account-closure activation, purge or owner UAT occurred. E5 is approved and implemented; deployment and owner acceptance remain separate.

## 2026-12-22 — final candidate certification result

The pending certification noted above is superseded. Exact integrated candidate `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` passed Verify `51091730008`: canonical 311/311 files, 6,291/6,291 tests; inventory reconciliation; full 229-migration disposable PostgreSQL replay; native PostgreSQL 11/11 concurrency files and 86/86 tests; static analysis; formatting/whitespace; and guarded 226-file staging build with artifact content SHA-256 `efd7eef33cbee2a64ba8304497dafadb477143dcf25feb9943dcad44626f9ea4`. Authenticated integrated browser acceptance remains not verified because local Docker Desktop was unavailable. No staging migration, promotion or owner UAT was performed. See the final integration report for migration checksums, screenshot hashes, independent reviews and release boundaries.
