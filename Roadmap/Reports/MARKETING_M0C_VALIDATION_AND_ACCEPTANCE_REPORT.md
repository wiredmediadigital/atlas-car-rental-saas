# Pevvy Marketing M0C Validation and Acceptance Report

Date: 2026-12-06
Branch: `marketing/m0-project2-execution-20261205`

## Validation verdict

Local M0C implementation validation: **PASS**.

Owner acceptance: **PENDING**.

Staging and production: **NOT AUTHORIZED / NOT RUN**.

## Command evidence

| Command | Result | Evidence |
|---|---|---|
| `npm run format:check` | PASS | All matched files use Prettier code style. |
| `npm run lint` | PASS with 12 warnings, 0 errors | Warnings are pre-existing Fast Refresh/React Hook Form warnings in unrelated product files. |
| `npm run typecheck` | PASS | `tsc -b --noEmit` exited 0. |
| `npm run test` via `npm run verify` | PASS | 174 test files, 3,825 tests passed; test-file check confirmed all 174 ran. |
| `npm run build` via `npm run verify` | PASS | Vite production build exited 0; expected `%VITE_APP_NAME%` env warnings and existing large-chunk warning were emitted. |
| Focused M0B tests | PASS | 2 files, 9 tests passed. |
| Existing homepage regression rerun | PASS | `MarketingHomePage.test.tsx`: 1 file, 9 tests passed using a single-thread worker. |
| Focused marketing batch first attempt | PARTIAL then resolved | 4 files/54 tests passed, but one existing homepage worker-start timeout occurred; the homepage test passed on isolated rerun and the full verify subsequently passed. |

## Publication acceptance matrix

The following was validated by pure local registry/publication tests and source-level implementation. HTTP header behavior at a deployed server is not claimed as production evidence.

| Control | Expected result | Actual local result | Status |
|---|---|---|---|
| Exactly 30 countries | Registry length is 30 | 30 source entries | PASS |
| Unique identifiers/slugs | No duplicate country code or slug | Validator and negative test | PASS |
| Valid ISO/reference fields | Known codes, three-letter currency, valid slug | Validator | PASS |
| Actual entry state | All entries DRAFT | Registry test | PASS |
| Indexing eligibility | Actual entries false | Registry test and validator | PASS |
| Draft public access | Does not resolve as published | Resolver test | PASS |
| CONTENT_REVIEW access | Must not be eligible | Lifecycle implementation; synthetic state path | PASS |
| TECHNICAL_VALIDATION access | Must not be eligible | Lifecycle implementation; synthetic state path | PASS |
| COMMERCIAL_REVIEW access | Must not be eligible | Lifecycle implementation; synthetic state path | PASS |
| APPROVED but unpublished access | Must not be eligible | `isPubliclyEligible` state check | PASS |
| Unknown slug | Not-found resolution | Resolver test | PASS |
| Unknown language | Not-found resolution | Resolver test | PASS |
| Language-specific approval | One language cannot approve another | Resolver/eligibility test | PASS |
| Direct DRAFT-to-PUBLISHED transition | Rejected | Transition test | PASS |
| Published synthetic fixture | Renders only with complete approvals/evidence | Synthetic eligibility test | PASS |
| Suspended/archived access | Not eligible and excluded | State check and transition table | PASS |
| Navigation filtering | Only eligible published entries | Helper and test | PASS |
| Sitemap filtering | Only eligible published entries | Helper and test; actual registry yields none | PASS |
| Preview routes | No public draft preview route added | Route/source review | PASS |
| Noindex/private policy | Non-public metadata is noindex/no-follow/noarchive/private | Metadata test | PASS |
| Canonical path | English has no `/en/` alias | Metadata test | PASS |
| hreflang | Only eligible equivalent variants | Metadata helper | PASS |
| Cache strategy | Public eligible max-age; non-public private/no-store | Metadata helper | PASS |
| Cache invalidation | Static build/release required; no cache infrastructure added | Architecture record | DOCUMENTED |
| Approval audit trail | Approver/timestamp/evidence fields exist | Typed approval model | PASS |
| Pricing preservation | Country config has no price; existing pricing tests pass | Full test/build run | PASS |
| Homepage preservation | Existing homepage tests pass | 9/9 isolated and full suite pass | PASS |

## Limitations

- No browser visual screenshot or field-performance measurement was run; local source/build and automated homepage coverage were used. Field metrics remain UNVERIFIED.
- No staging or production credentials, deployment, HTTP server headers, cache, DNS, or live sitemap were inspected.
- M0 does not certify country legal, tax, privacy, data-residency, payment, currency, or commercial readiness.
- The existing lint warnings and build warnings remain outside this change’s scope.

## Acceptance status

The local implementation and validation gates pass. Owner acceptance, language-specific content approval, staging approval, publication approval, and production deployment remain separate pending gates.

