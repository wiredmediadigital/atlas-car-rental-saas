# International taxation final staging release clearance

12 December 2026 • MP026-DR-B1 / DR-B2 / DR-B3

**BLOCKED — OWNER DECISION OR TECHNICAL REMEDIATION REQUIRED**

A replacement after a prior partial credit can balance gross money while leaving the remaining tax unattributed. The restricted UAT exception covers refusal of new partial multi-tax credits only. It does not approve this separate limitation. Hold promotion and hosted work.

## Decision required

Choose whether to commission DR-C allocation separately or authorize a separately scoped product rule for replacements following a partial credit, including how to present the unavailable attribution and handle existing customers. Until approved and tested, do not release. No allocation algorithm, bypass or new restriction was introduced. Final tax acceptance and production remain gated.

## Repository and migration baseline

- Worktree `E:\pevvy-master-integration` on `integration/master-roadmap`. Clean at preflight, 19 ahead and 0 behind. Remote staging and tracking ref both `22bffd9f0442e710d432e3f114d71da941415266`.
- B1 `0c5a7f47b06a094f1209a4da36424bfd302bce2f`, B2 `e9ab3adad07fea920e0b16acd07eb78f212ce566`, B3 `5ca78d43fdbcbe3cc88af5ed577e75012b087123`, R1 `34315f13127aeb75d920af6f229509e626dbc636` are ancestors. Prior documentation HEAD `b13f7a4390cb3b172bdb29564643bd6409daddc3`.
- Local source under review `2b203f9ea8c5964d8e465fb3138f86a1460952c1`. The signed-off release does not yet exist. Resolve this report's own documentation commit with `git log -1 --format=%H -- Roadmap/Reports/PEVVY_INTERNATIONAL_TAXATION_FINAL_STAGING_RELEASE_CLEARANCE_REPORT.md` and match the handoff. The commit cannot contain its own hash.
- Marketing worktrees were excluded. MP-026 remains CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS. Marketing ON HOLD, WP8 GATED, DR-C pending, DR-D Products & Fees Catalogue deferred. No Public Optional Products or Edge deployment. Production UNAUTHORIZED.

### Read-only staging checks

Linked project `yeklucfthspvejlkffln`. Hosted migration list matched through `20261206100400`. The first four files were pending at preflight. The fifth was added locally during clearance. Apply in this order only after authorization.

1. `20261211100000_mp026_dr_b1_international_tax_foundation.sql`
2. `20261211110000_mp026_dr_b2_charge_tax_integration.sql`
3. `20261211120000_mp026_dr_b3_tax_document_integration.sql`
4. `20261212130000_mp026_dr_b3_r1_financial_integrity.sql`
5. `20261212140000_mp026_tax_clearance.sql`

GET https://quantum-lavenderblush-buffalo-97.hostingersite.com/ returned 200, HTML noindex, nofollow, noarchive and /assets/index-BEy_dtAU.js. /robots.txt returned 200 and Disallow /, which can prevent crawlers from seeing noindex. Check the new artifact policy after propagation. No hosted records were created. Hostinger configuration, deployed commit identity, backup recoverability, live schema beyond the ledger and authenticated compatibility remain unverified. Treat a staging push as a deployment trigger.

## Financial corrections and preservation

All database figures are synthetic minor units. Run `node --experimental-strip-types concurrency/tax-clearance.mjs` with disposable Docker PostgreSQL. The harness applies 190 baseline migrations, creates history and applies the next five. It compares complete ordered JSON rows except three newly introduced selection/default fields.

| Historical fact                          |               Before |                After | Difference |
| ---------------------------------------- | -------------------: | -------------------: | ---------: |
| Rental net / tax / gross                 | 10000 / 1000 / 11000 | 10000 / 1000 / 11000 |          0 |
| Rental balance due                       |                 6000 |                 6000 |          0 |
| Invoice settled / credit settled         |             5000 / 0 |             5000 / 0 |          0 |
| Prior credit                             |                 1100 |                 1100 |          0 |
| Receipt / allocated from customer credit |          4000 / 1000 |          4000 / 1000 |          0 |
| Customer credit residual from 3000       |                 2000 |                 2000 |          0 |
| Deposit in / refund / held               |    2000 / 500 / 1500 |    2000 / 500 / 1500 |          0 |

One rental, one line, one agreement, two invoice/credit documents, six payment rows, one allocation and two ledger rows compared equal. Customer residual is derived from preserved postings. The refund was an outbound deposit payment. No separate deposit-release rows, populated historical tax registration or pre-migration reversal were in this fixture. No components were fabricated. Historic stayed at 100000 ppm, with null registration, 10000 base, 1000 tax and legacy_unallocated. The immutable snapshots remained readable as JSON. Post-migration reversal evidence is separate.

**Prior partial credit blocker.** Legacy 11000 gross less 1100 prior credit led to a 9900 remainder credit with zero recorded tax. Replacement gross 12000, tax 1000, settlement 5000. On a versioned single-tax 10998 invoice, the allowed 1000 partial and 9998 remainder each had zero tax and `unavailable_without_line_allocation`. Gross exhaustion cannot recover which taxable lines an earlier amount corrected. Do not infer exempt treatment or reconstruct at current rates.

**Approved restriction.** A 1000 partial on 11498 multi-tax fails with the domain message “A partial multi-tax credit requires an approved tax allocation policy.” No credit row survives. Full credit remains possible for 11498 and preserves tax 1498 split 998 and 500. The existing R1 check compares against remaining creditable value. Exact attribution requires no prior issued credit and a full original amount. Full credit and void are distinct actions.

## Concurrent operations

Independent sessions on disposable PostgreSQL. The retained B3 tests cover ordinary posting and version changes. The clearance script starts concurrent requests with Promise.allSettled and checks committed results. It does not force every possible lock ordering. Retained payment, allocation, numbering, rental and lifecycle tests complement these cases.

| Family                    | Observed evidence                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Ordinary selected charges | Retained B3 test preserved both charges and components.                                                                                    |
| Duplicate identity        | Two successful issue calls with the same key yielded one invoice for 11498. Ordinary add-charge has no equivalent request key.             |
| Cancellation twice        | One success, one state refusal. Gross 1150, tax 150.                                                                                       |
| Cancel versus no-show     | One transition and one state refusal. Gross 1150, tax 150. Separate no-show replacement produced the same amount.                          |
| Tax update during posting | Retained B3 test verified a coherent version.                                                                                              |
| Archive versus charge     | Archive won in the observed run. Rejected selection left gross 11498 and two components. A pre-archive post may instead complete at 12648. |
| Reversal twice            | One reversal, six components across three lines, gross restored to 11498. The loser surfaced the raw uniqueness error, a UX issue.         |
| Invoice issue twice       | One live 11498 invoice and a domain refusal.                                                                                               |
| Replacement twice         | Original and offset 11498 each, one replacement 12648 including tax 1648. Second replacement refused.                                      |
| Competing full credits    | One full offset, no collectible invoice and no over-credit. Second credit refused.                                                         |

Taxed cancellation and no-show offsets preserve original components. Untaxed cancellation instead produced 1000 gross and zero tax. Live invoice assertions use positive remaining amounts, with zero settlement in unpaid cases. No separate customer ledger read was made after every race. Do not infer general retry safety for operations lacking request identities.

## Amendment and security review

Franklin's separate static follow-up examined the incoming R1 state and recommended withholding clearance. The following dispositions include implementer verification of subsequent changes. They are not a second independent sign-off on the amended candidate.

| Finding                    | Disposition and limits                                                                                                                                                                                                                                                                                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Critical helper exposure   | Actual authenticated calls to app.rebuild_line_tax_snapshots and app.line_tax_ids failed with SQLSTATE 42501.                                                                                                                                                                                                                                                              |
| Critical credit enrichment | R1 validates organization and rental before copying source facts. B3 integration attempts a foreign invoice reference. Same-agency different-rental guard inspected in SQL.                                                                                                                                                                                                |
| Tenant scope               | R1 made tax_selection_rows invoker-scoped. The new migration also switches organization_tax_status and assert_tax_selection to invoker. A foreign owner observed zero taxes and failed validation of real foreign IDs.                                                                                                                                                     |
| Credit gating              | Partial multi-tax request rejected atomically. Remaining-credit attribution is blocked as above.                                                                                                                                                                                                                                                                           |
| Ordinary taxed reversal    | Original component amounts negated. Concurrent duplicate refused.                                                                                                                                                                                                                                                                                                          |
| Purge                      | Line FK cascades snapshots. Keep the dependent table out of direct organization_id purge iteration.                                                                                                                                                                                                                                                                        |
| Authoritative totals       | Rental detail falls back to persisted rental.tax_minor while tax facts are unavailable. Agreement summary now uses frozen gross minus tax to include extras and discounts.                                                                                                                                                                                                 |
| Distance preview           | New reconciliation lines use rental defaults. Preview now resolves those same identities and sums per-rate rounding instead of depending on estimate rows. No new effective date rule. Archived-default behavior needs end-to-end confirmation.                                                                                                                            |
| Amendments                 | R1 recalculates updates with stored component rates. After a change from 9.975% to 20%, repricing, checkout and extension left the amended 15000 base at 9.975% and 5%, tax 2246. Fee change reversed 1000 and its original 150 tax, then posted 2000 at revised 20% plus 5% for 500 tax. Additional selected charges create new snapshots. Prior documents remain frozen. |
| Identity                   | Invoice JSON now includes line_item_id with UUID tie-breaker. Ordinal fallback remains for older input. Live invoice checks require source IDs.                                                                                                                                                                                                                            |
| Label length               | Compatibility field limited to 40, preserving full names in tax snapshots.                                                                                                                                                                                                                                                                                                 |
| Legacy callers             | Two-argument lead call adopts a sole active version or rejects multiple. Omitted selection now omits the third parameter. Legacy creation is conditional on representability.                                                                                                                                                                                              |
| Initialization             | New rental blocks missing/error tax data. Charge, fee, no-show and conversion paths guard unresolved selections before taxable submissions. Explicit empty selection remains possible.                                                                                                                                                                                     |
| Evidence quality           | Browser component, adapter, live hosted and independent evidence are recorded separately.                                                                                                                                                                                                                                                                                  |

## Public quotation, exports and transition

The request form now describes estimates as before tax. The public request does not create a taxed rental. Staff conversion resolves selected identities through rental_create_taxed with integer ppm. A missing selection cannot silently pick one of multiple active taxes. The legacy wrapper handles a sole version without rounding to basis points. Confirm the final price with the customer after staff review, particularly for distance charges and price drift. The pre-tax figure is not a tax-inclusive guarantee.

The rental CSV uses stored gross, paid and balance values. The deposit_minor column is now labelled Deposit agreed alongside held funds. The CSV is not a component liability report. No broad reconciliation of every export against hosted data was performed. WP8 stays gated.

Do not promise uninterrupted migration-first compatibility. Before introducing a second tax or a non-basis-point rate, retire old clients. Old forms cannot pass multiple identities, and legacy creation guards can refuse unsupported configurations. Confirm existing configuration eligibility before the window, suspend agency writes and public conversion during transition, verify the old compatible path with a synthetic legacy rental, then the new client with exact and multiple taxes. Stop if legacy behavior, version selection or permissions drift. Never treat a frontend rollback as a database rollback.

## Local interaction and document evidence

Offline Chromium exercised the production Add Charge form with synthetic query data. Loading blocked submission. 10.00 submitted 1000 minor units with both identities, one and none. Full authenticated local browser workflows for settings, rental lifecycle, lead, invoicing and credit were NOT RUN. No live staging fixture or write was used.

Production React PDF adapters generated test bytes. Existing text extraction plus a temporary taxable replacement case passed 37/37. Windows PDF raster inspection covered representative first pages. Synthetic snapshots are separate from the PostgreSQL posting tests.

| Document                    | Observed                                                                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Legacy                      | GBP 285 net, 57 VAT, 342 due.                                                                                                                      |
| Multi-tax                   | GBP 100 plus 5 and 9.98 equals 114.98.                                                                                                             |
| Selective                   | GBP 100 taxable, 50 untaxed, 20 VAT, 170 total.                                                                                                    |
| Taxed replacement example   | GBP 100 fee plus 20 VAT equals 120.                                                                                                                |
| Untaxed replacement example | GBP 100 fee paid, zero VAT and due.                                                                                                                |
| Part paid                   | GBP 342 less 100 paid leaves 242.                                                                                                                  |
| Void                        | Historical 342 retained with VOID and Not payable.                                                                                                 |
| Full credit                 | GBP 114.98 with 5 and 9.98 reversed.                                                                                                               |
| Agreement                   | MAD 2400 net plus 112.50 and 224.44 equals 2736.94. Fixed the multi-tax fixture's stale legacy total and added extracted net and gross assertions. |

## Candidate verification

- Canonical npm run test with VITEST_MAX_THREADS=3 passed 266/266 files, 5520/5520 tests, integrity and baseline check passed. The initial run missed a worker, so it was superseded by a complete rerun. Growth from 5518 is two lead dialog cases covering loading and a quote larger than the daily portion. React act warnings in dialog tests were nonfatal.
- Included B1 3/3, B2 4/4, B3 12/12, booking, financial lifecycle, payments, settlement, invoice/credit, authorization, tenant isolation and account closure. No skipped-file allowance added.
- npm run test:concurrency passed 6/6 files and 28/28 tests including 2/2 B3. The additional disposable script passed separately and is outside the canonical Vitest count. Existing lifecycle races rejected void after credit and after payment.
- TypeScript passed. Full ESLint reported zero errors and 14 warnings. Changed-file format and Git whitespace checks passed. The final lead edit also passed the focused 12/12 tests and guarded build.
- Guarded node --env-file=.env.local scripts/build-staging.mjs passed in staging mode for yeklucfthspvejlkffln. Manifest count 211, SHA-256 `6100fcf1f31242aefbc85fb7c32de898b8a30399a392e7755a0511e9183bf16a`. The build guard checked production-reference exclusion. HTML had noindex, nofollow, noarchive, a resolved Pevvy title and robots Allow / for directive discovery. VITE_APP_NAME interpolation warnings and chunks above 600 kB warrant metadata and performance checks. Earlier hashes are superseded. Only scripts/test-baseline.json changed between this build and the final source commit.
- Final read-only linked ledger showed exactly the five pending tails above. Staging ref was unchanged. Source is 20 ahead / 0 behind. With this documentation commit expect 21 ahead / 0 behind.

## Proposed controlled release, not executed

1. Resolve the prior-partial blocker and incomplete checks. Re-certify any changed source. Obtain written authorization naming exact source, documentation HEAD, expected staging SHA, project, migration list, window, permitted synthetic records and Hostinger deployment.
2. Verify clean branch, ancestor chain, live remote via `git ls-remote origin refs/heads/staging`, linked project and `supabase migration list --linked`. Verify backup and restore authority, last good artifact for 22bffd9f0442e710d432e3f114d71da941415266, maintenance controls, Hostinger branch, build guard and automatic trigger. Abort on any drift or missing recovery target.
3. Quiesce writes, capture financial control totals, check pending list with linked dry run and apply only the five reviewed migrations in order. Check each ledger entry, functions, overloads, grants, RLS, cascade, unauthorized calls and unchanged history before proceeding. Stop on any discrepancy.
4. Under approved synthetic user accounts smoke-test legacy creation, selected charges, issuance, replacement, exact full credit, rejected partial, void eligibility, settlement and cross-tenant denial. Recheck live staging SHA. Confirm release source is its descendant with `git merge-base --is-ancestor 22bffd9f0442e710d432e3f114d71da941415266 2b203f9ea8c5964d8e465fb3138f86a1460952c1`. Only if the same candidate is cleared and expressly authorized, use `git push origin 2b203f9ea8c5964d8e465fb3138f86a1460952c1:refs/heads/staging` without force. Any changed candidate requires a revised plan.
5. Watch Hostinger trigger and logs, confirm exact commit, staging build mode, project and manifest hash. Verify active HTML and hashed assets including cache refresh, noindex and robots. Compare deployed bytes to guarded output. Retest authentication and financial workflows before reopening writes.
6. Stop on data/security drift, duplicate posting, indexing or project mismatch, stale bundle, blocked ordinary operation or failed smoke. Keep writes suspended. Preserve evidence. With separate approval restore a compatible known-good frontend or use a reviewed forward repair. Database restoration requires explicit authorization and reconciliation of intervening writes.
7. Owner records scenario, expected/actual values, document references and PASS/FAIL for each check below, then explicitly accepts or rejects restricted staging only. No implied production approval.

## Owner UAT after separate authorization

Use disposable synthetic agency, customer, driver and vehicle fixtures. Use a two-decimal currency. Keep each correction scenario independent.

- Settings → Taxes. Create 9.975% and 5%, verify names and registrations, edit one after issuance. Historical documents retain prior facts.
- Rentals → New. Two days at 50 with both taxes gives 100 net, 14.98 tax, 114.98 gross. Review Financials and agreement PDF.
- Rental → Add Charge. 10 with both adds 11.50, only 5% adds 10.50, none adds 10. Reconcile balances and deposit separately. Test extension, repricing, distance preview and reversal across a version change.
- Rental → Cancel or No-show. Replace issued invoices. A 10 taxed fee gives 11.50, untaxed gives 10. Amend a fee and verify reversal of old tax before a fresh posting.
- Booking requests → Convert. Compare before-tax estimate, explicit selected taxes, new rental, exact rates and authoritative totals. Verify loading and error handling.
- Rental → Financials → Invoices. Issue, download, add a charge and replace. One collectible invoice remains with payments counted once. Inspect part-paid and voided PDFs and confirm invalid void attempts are refused.
- Invoice → Credit note. Refuse a 10 partial on the multi-tax invoice without posting or balance changes. Full 114.98 credit restores exactly 9.98 and 5. Check historical exports, legacy attribution and repeat requests. Retest a prior single-tax partial only after blocker resolution.

## Mandatory stop

No push, hosted migration, frontend or Edge deployment, production access, Marketing change or WP8 activation. Await separate authorization. This report grants none.

## 2026-12-14 — targeted taxation UAT remediation (local candidate)

Read-only linked staging inspection of `RNT-2026-00025` / `INV-00039` confirms complete frozen tax attribution: the selected rental line records tax selection and contains GST, GST1 and VAT tax identities, frozen version IDs, bases and component amounts. The invoice snapshot reports `charge_level_v2`, `multiple`, and `allocation_available: true`. VAT's migrated definition has the compatibility tax code `legacy`; B1 creates that stable identity when carrying forward the former agency tax setting, while B2 correctly snapshots its selected ID and version. The overview and PDF incorrectly treated the compatibility code alone as proof of missing line allocation. A scoped read-only scan found one selected component using that marker, on this rental. No financial defect or historical correction is indicated; INV-00039 remains unchanged. No migration is required.

The local correction bases staff warnings on frozen document treatment/allocation facts rather than the tax code. Customer documents now show tax name, rate and amount without repeating the taxable base beneath totals; recorded registration details are shown separately. Customer wording for genuinely aggregate-only historical tax remains explicit in ordinary language. Base rental and additional charge selectors now have distinct labels and hints. Tax configuration rows no longer leave a trailing separator without registration metadata.

Focused regressions cover the migrated-code attribution case in the overview and generated invoice PDF, generated invoice/agreement/credit-note presentation, separate registration display, selector copy/independence, and tax configuration separators. Restoration still reactivates the same tax identity and leaves versions/snapshots untouched. Existing credit, replacement, settlement and historical eligibility rules are unchanged. Source, test and release-check results are recorded in the final continuation entry below after verification. No hosted writes, migration, push or deployment are authorized by this local candidate work.

## Local release-candidate verification — 2026-12-14

- Source commit: `1e2961ada62b9ec714753556e12850c3c693fcb1`; source remains a descendant of deployed staging commit `7c1723975c8f19ef2c2d498331d60686db9375e3`. No application database or financial posting logic changed; no migration is required.
- Full repository suite: `npm run test -- --pool=threads --maxWorkers=1` passed **269/269 files and 5,542/5,542 tests**; the inventory/baseline guard passed. An earlier fork-pool run missed one file on worker startup; that file passed 5/5 in isolation, and the complete thread-pool rerun passed.
- TypeScript passed. Full ESLint passed with zero errors and 14 existing warnings. Changed-file Prettier check and Git whitespace check passed.
- Guarded staging build passed for approved staging project `yeklucfthspvejlkffln`: 211 files, content SHA-256 `6ec45bdc73afd327cc5bba7ae72eb526676769189839419d9ee0111601d2d160`. Existing non-blocking warnings: missing `VITE_APP_NAME` interpolation and oversized React PDF / map chunks.
- Generated invoice and rental-agreement PDFs and UI component regressions passed. No authenticated end-to-end local browser session was used. No hosted rows, policies, migrations, settings, branch refs, or deployments changed.

**Readiness:** local candidate ready for separate staging promotion authorization. Before promotion, verify the staging branch still points to `7c1723975c8f19ef2c2d498331d60686db9375e3`, then perform a non-force fast-forward of the exact source commit and allow Hostinger automatic staging deployment. No database migration step is needed. After promotion, owner UAT should use a fresh synthetic rental to confirm migrated VAT name/rate/amount in the rental overview and a newly rendered invoice; confirm invoice/agreement tax rows show names, rates and amounts without repeated taxable bases, and registration details appear separately; verify base-rental selection affects hire only and charge selection affects only a charge after it is added. No need to repeat the already accepted credit/payment/deposit lifecycle scenarios. Preserve existing issued records and stored PDFs; taxation acceptance remains open until owner verification.
## 2026-12-14 — authorized targeted-remediation promotion; hosted deployment pending

The exact authorized source candidate `1e2961ada62b9ec714753556e12850c3c693fcb1` was pushed non-force to `origin/staging` from the expected baseline `7c1723975c8f19ef2c2d498331d60686db9375e3`. A post-push `git ls-remote` confirmed `origin/staging` at the exact candidate. No migration, hosted data change, financial mutation, configuration change, backup action, or Edge Function deployment occurred. The candidate remains a descendant of the previous staging baseline and contains only the authorized scoped remediation and supporting documentation/tests.

Hosted verification is **BLOCKED / INCOMPLETE**. The approved site returned HTTP 200, title `Pevvy · Car Rental Management SaaS`, and `noindex, nofollow, noarchive`. The served HTML still references `/assets/index-C_mEOSFQ.js`, not the candidate build's `/assets/index-BfU6Cx3o.js`; fetching the candidate filename returned a 3,624-byte SPA HTML fallback, not JavaScript. The served old bundle's `env-B5obPimh.js` returns HTTP 200 and contains the approved Supabase project ref `yeklucfthspvejlkffln`, with no production project ref. It does not establish deployment of the candidate's new UI/PDF behavior. Hostinger source identity and completed deployment are therefore not verified; the live frontend is stale relative to the promoted branch.

The candidate's retained local certification remains: 269/269 files and 5,542/5,542 tests, inventory guard, TypeScript, ESLint (zero errors; 14 existing warnings), changed-file formatting/whitespace, targeted UI/PDF regressions, and guarded 211-file staging build (SHA-256 `6ec45bdc73afd327cc5bba7ae72eb526676769189839419d9ee0111601d2d160`). No full rerun was needed and no byte-for-byte hosted artifact equivalence is claimed. INV-00039/RNT-2026-00025 and stored documents remain unchanged; its frozen GST/GST1/VAT attribution was already confirmed complete. No database migration is required.

**Current status: STAGING BRANCH PROMOTED — HOSTINGER DEPLOYMENT NOT VERIFIED; FINAL TARGETED OWNER UAT NOT STARTED.** Do not use `DEPLOYED TO STAGING — FINAL TARGETED OWNER UAT PENDING` until fresh candidate assets and hosted remediation evidence are verified. Required owner action: in Hostinger hPanel, open Websites → Manage for `quantum-lavenderblush-buffalo-97.hostingersite.com` → Git / Deployments (wording may vary), inspect the latest staging deployment log and confirm it checked out `1e2961ada62b9ec714753556e12850c3c693fcb1`; if no completed deployment exists, trigger the existing deployment for the connected `staging` branch, without changing project settings. Then provide the completed deployment/source SHA or grant authorized read-only dashboard verification. After assets refresh, verify the five focused owner UAT items below. Preserve noindex. Taxation is not formally accepted. Terminal 2 and Marketing remain ON HOLD; WP8 remains GATED; production is unauthorized; MP-026-DR-D remains subject to separate owner authorization.

Focused owner UAT after verified deployment: (1) GST, GST1 and VAT names/rates/amounts appear without a false attribution warning; (2) freshly generated synthetic invoice and rental agreement show clean tax summaries; (3) configured tax registration details are separately presented; (4) base-rental taxes affect hire only and charge taxes affect only an added charge; (5) tax configuration rows have no dangling separators. Do not repeat previously accepted credit, replacement, payment, cancellation, no-show or deposit workflows absent evidence of regression.
## 2026-12-14 — final invoice subtotal and tax registration correction (local candidate)

Read-only query of approved staging invoice `INV-00040` / rental `RNT-2026-00026` confirms the frozen financial facts are correct: subtotal 30,000 minor units, extras 10,000, discount zero, tax 14,893, total 54,893; frozen lines are hire 30,000 and Vehicle Protection 10,000. Frozen GST is 3,900 on 30,000, VAT is 8,000 across 40,000, and GST1 is 2,993 on 30,000. The displayed 30,000 subtotal was a PDF summary mapping defect: the renderer used the legacy hire-only `subtotal_minor` and omitted frozen `extras_minor`. No hosted or historical record changed.

Invoice PDFs now show `subtotal_minor + extras_minor` as the pre-discount subtotal, retain discount separately, and present an untaxed amount only as a non-additive “Includes untaxed charges” disclosure. This avoids counting the disclosure twice and does not sum overlapping tax bases. Tax registration identifiers frozen in invoice, credit allocation/document, and agreement tax snapshots now appear under agency contact details as `[Tax name] Registration No.: [value]`; exact duplicates are removed, blank registrations are omitted, and long tokens wrap in the PDF header. Registration rows were removed from financial summaries. Existing issued PDFs and financial records remain unchanged. No migration or financial posting change is required.

Verification: actual generated invoice, credit note, and rental agreement PDFs passed focused text/layout regressions, including INV-00040 amounts, discounts and signed adjustments, untaxed disclosure, one/multiple/no registrations, duplicate suppression, historical frozen identifiers, long values, and one-page invoice/two-page agreement layout. Focused document suite passed 42/42; after the final agreement page-count assertion, the agreement PDF suite passed 10/10. Full suite passed 269/269 files and 5,546/5,546 tests; the initial parallel/default-pool run had two worker-start timeouts, and the complete constrained-pool retry passed. Inventory guard passed after recording the four intentional new tests in `scripts/test-baseline.json` (5,542 → 5,546). TypeScript passed; ESLint had zero errors and 14 existing warnings; changed-file Prettier and Git whitespace checks passed. Guarded staging build passed for project `yeklucfthspvejlkffln`, 212 files, SHA-256 `0f6976c69e045f03e0cc7a27353365731853e9ede25430e0f180e91011588b2f` (existing missing app-name and large-chunk warnings).

Independent read-only public-site verification of the previous candidate still does not match the owner's Hostinger dashboard confirmation. Cache-busted HTML returned HTTP 200, retains `noindex, nofollow, noarchive`, and references `/assets/index-C_mEOSFQ.js`; the current locally built remediation artifact references `/assets/index-CzDjTORQ.js`. The served rental, invoice, agreement, settings, and tax-selector chunks are older hashed assets, and the `Charge taxes`, new registration header, and correction markers were absent. The served environment chunk contains staging ref `yeklucfthspvejlkffln`, with no production project ref found. `origin/staging` remains exactly `1e2961ada62b9ec714753556e12850c3c693fcb1`. This is a public asset/deployment or origin-cache discrepancy; no hosted settings were changed.

**Status: LOCAL DOCUMENT-CORRECTION CANDIDATE — STAGING PROMOTION NOT AUTHORIZED; FINAL TARGETED OWNER UAT PENDING.** Source commit: `ee6653a` (full SHA recorded in the final handoff). Next owner UAT, after separately authorized promotion, is limited to a fresh synthetic rental invoice subtotal of $400.00 with the applicable taxes and $548.93 total; agency-header registration placement on a newly generated invoice, credit note, and agreement; and a long/multiple registration header check. Previously accepted base/charge tax selection workflows need not be repeated absent regression. Production remains unauthorized; Terminal 2 and Marketing ON HOLD; WP8 GATED; DR-D remains subject to separate authorization.

## 2026-12-14 — authorized final document correction staging promotion

Preflight passed on clean `integration/master-roadmap`: documentation HEAD `9d6a45940d21f839651980f351fc46a2fb7084c6`, exact source candidate `ee6653a8175f295a4c236824215049b04b96eb83`, and source ancestry from expected staging baseline `1e2961ada62b9ec714753556e12850c3c693fcb1`. Authenticated `git ls-remote` confirmed the expected baseline before promotion. Linked Supabase project reference was `yeklucfthspvejlkffln`; `supabase migration list --linked` confirmed all local and remote migrations match, with zero pending. Candidate contained no migration, financial posting, credit eligibility, payment, deposit, RLS or Edge Function change.

The exact source SHA was pushed normally, without force. Post-push `git ls-remote` confirms `origin/staging` at `ee6653a8175f295a4c236824215049b04b96eb83`. Fresh cache-busted Hostinger HTML returns HTTP 200 and retains `noindex, nofollow, noarchive`. Its served environment chunk references approved staging project `yeklucfthspvejlkffln`; no production reference was found. The active invoice query bundle references `invoice-document-DcCQHjnI.js`, and the active agreement bundle references `contract-document-VhCnaZhA.js`. Both served document assets match the local certified `dist-staging/assets` files byte-for-byte: invoice SHA-256 `521a36cf7c3c3e984a75f9855c7aa47d82278a6c861db4a700acbd92ceb39681`; agreement SHA-256 `c05f346483a5112d378b1e626cb3c9681b2bf361cd2511acd853dc1d126e82ef`. Their deployed contents include the corrected frozen subtotal/registration rendering and no old `Tax registrations:` summary. No byte-equivalence claim is made for the complete site bundle.

No staging migration or data mutation occurred; no production access occurred. **Status: DEPLOYED TO STAGING — FINAL TARGETED OWNER DOCUMENT ACCEPTANCE PENDING.** Owner checks are limited to a fresh synthetic invoice with subtotal $400.00 and total/amount due $548.93, plus registration placement on freshly generated invoice, credit note and agreement PDFs, including multiple/long registrations. Do not regenerate historical INV-00040/RNT-2026-00026 artifacts. Terminal 2 Marketing remains ON HOLD; WP8 GATED; DR-D Optional Products remains next but is not authorized.
