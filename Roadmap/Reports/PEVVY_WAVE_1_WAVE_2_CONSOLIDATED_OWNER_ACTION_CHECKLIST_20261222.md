# Wave 1 / Wave 2 Consolidated Owner Action Checklist

## ⚠ CURRENT STATE - 2026-12-25. Everything below this block is historical.

**Wave 1 is CLOSED and ACCEPTED** (D-1) at `8fcc1aca481f5c697229f3020550224a174f1434`. The Wave 1
UAT sections further down are **complete** - do not re-run them, and do not ask the owner to repeat
any scenario recorded there.

**Wave 2 is RELEASED TO STAGING as of 2026-12-26.** Steps 1-15 of the execution directive are
complete. Actions 1-5 below are **DONE** and are kept only as the record of what was asked; do not
act on them again. **Action 7 - the owner UAT - is now live and is the blocking item.** See
`PEVVY_WAVE_2_STAGING_RELEASE_HANDBACK_20261226.md`. Acceptance has **not** been given.

|        | Application                                    | Maintenance gate                               | Financial remediation                      |
| ------ | ---------------------------------------------- | ---------------------------------------------- | ------------------------------------------ |
| Commit | **`a8335dec726c4915335d4735a4967beea394fe7b`** | **`533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`** | `36d523de5044af2524d96acd9c5fb2b07829cc1c` |
| Role   | **promotion target**                           | **Edge Function only - NEVER promote**         | **EXCLUDED from Wave 2**                   |

### What is still needed from the owner

| #     | Action                                                                                                                                                                                                                                                                                    | Blocking?                  |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| **1** | **Choose the maintenance window.** Recommended **2026-12-25 14:00-15:30 UTC = 09:00-10:30 EST**. The night-time alternative (08:00 UTC = 03:00 EST) buys six hours less recovery exposure but asks you to make every stop-condition judgement at 03:00, and you are the recovery operator | **YES**                    |
| **2** | **Confirm a COMPLETED physical backup dated the day of the window**, in the dashboard, **before** the window opens. The daily backup lands about 07:29 UTC. **Do not assume it ran because the time has passed**                                                                          | **YES**                    |
| **3** | **Choose the restoration order: Option 1 or Option 2** of the execution directive section 7. Recommended **Option 2** - keep the gate up until the frontend is verified                                                                                                                   | **YES**                    |
| **4** | **Give the exact-SHA authorization**, using the statement in the execution directive section 9. It must name **both** Wave 2 SHAs in full                                                                                                                                                 | **YES - this is the gate** |
| **5** | **Dashboard check: Stripe.** Confirm the sandbox webhook endpoint state and the current delivery and retry queue. Not reachable from the engineering workspace                                                                                                                            | Advisory                   |
| **6** | **Agree migration timestamps for D-8 and D-9** before either is implemented, so they do not collide. Recommended order: D-7 (done), D-9, D-8                                                                                                                                              | Later                      |
| **7** | **After an authorized release:** run the Wave 2 owner UAT - 14 scenarios plus 4 regression checks, on 3 rentals, 4 customers and 2 disposable drafts. **Configure an agency default deposit first**, or scenario W2-01 will pass by doing nothing                                         | Later                      |
| **8** | **Delete `E:\q_tmp.mjs`** - a harmless five-line scratch file a safety control refused to let me remove                                                                                                                                                                                   | Housekeeping               |

### Already supplied - not asked for again

Deposit compatibility **PASS** (0 of 12 blocked). `BYPASSRLS` **PASS**. Recovery operator: **the
owner personally**. The four remediation dispositions **approved** (D-7 to D-10).

### What has NOT happened

No migration applied. No Edge Function deployed. No branch promoted. No Data API change. No Stripe
change. No network restriction change. No production access. No purge. **No Wave 2 owner
acceptance, and a green CI run is not acceptance.**

---

## ⚠ CURRENT STATE - 2026-12-24 (night). Everything below this block is historical.

**Wave 1 is CLOSED and ACCEPTED.** Decision D-1, at
`8fcc1aca481f5c697229f3020550224a174f1434`, deployed to staging, 220 migrations applied. The Wave 1
UAT sections further down are **complete** - do not re-run them, and do not ask the owner to repeat
any scenario recorded there.

**Wave 2 is certified, independently reviewed, and NOT deployed.**

|                  | Application successor                          | Maintenance-gate successor                     |
| ---------------- | ---------------------------------------------- | ---------------------------------------------- |
| Commit           | **`a8335dec726c4915335d4735a4967beea394fe7b`** | **`533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`** |
| CI               | 11/11, run 51676375340                         | 11/11, run 51676486929                         |
| Inventory        | 323 files / 6,512 tests, 0 failed/pending/todo | 324 / 6,514                                    |
| Promotion target | **YES**                                        | **NEVER**                                      |

### What the owner is being asked for, in order

| #     | Action                                                                                                                                                                                                                                 | Blocking?                                     |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| **1** | **State the maintenance window** (decision D-5, still open). Public booking is unavailable from gate deployment until the real function replaces it                                                                                    | **YES** - nothing can be scheduled without it |
| **2** | **Name the recovery operator** for the release window                                                                                                                                                                                  | **YES**                                       |
| **3** | **Decide the frozen `rental_line_item_deposits` view** (HIGH, pre-existing): separate remediation, or a fourteenth migration in this candidate. **Recommendation: separate**                                                           | **NO** - totals are correct either way        |
| **4** | **Decide `plan_allows_public_booking`** (MEDIUM, pre-existing): add a `public` wrapper, or accept that the plan entitlement gate is dead code and fails open                                                                           | **NO**                                        |
| **5** | **Decide the seven remaining register items** - staff-run imports, import audit attribution, demoted-opener window, purge clearance, billing-restricted flagging, the unreachable identity RPC, and the `booking_leads` pricing freeze | **NO**                                        |
| **6** | **Authorize the Wave 2 staging release**, using the exact wording in section 9 of `PEVVY_WAVE_2_FINAL_RELEASE_AUTHORIZATION_PACKAGE_20261224.md`. It must name **both** full SHAs                                                      | **YES** - this is the release gate            |
| **7** | **After** an authorized release: run the Wave 2 owner UAT from `PEVVY_WAVE_2_OWNER_UAT_GUIDE_20261222.md` - 14 scenarios plus 4 regression checks, on 3 rentals, 4 customers and 2 disposable drafts                                   | later                                         |

### Two read-only staging checks an engineer should run before step 6 is acted on

Both are `select`-only and neither has been run:

1. **Deposit availability for existing reservations.** Run the statement in
   `PEVVY_WAVE_2_STAGING_PREFLIGHT_20261224.md` §1, which uses the authoritative
   `app.rental_deposit_position`. **Do not substitute a count of reserved rentals with
   `deposit_minor > 0`** - that was an earlier, weaker query, and it does not establish an
   uncollected deposit because it ignores funds already collected, funds committed to an authorized
   return, and waived requirements. A non-zero `would_be_blocked` means those reservations cannot
   be handed over after the migrations until a manager waives or adjusts the requirement.
2. `select rolbypassrls from pg_roles where rolname = 'postgres';` - the two `FORCE RLS` tables are
   written only by `SECURITY DEFINER` functions. If this were false, import-session opening would
   fail. Fail-closed, but it would fail visibly during UAT.

### What has NOT happened

No migration applied to hosted staging. No Edge Function deployed. No branch promoted. No
production access. No Stripe replay. No account purge. **No Wave 2 owner acceptance, and a green CI
run is not acceptance.**

---

## Wave 1 deployment execution CLOSED | 2026-12-23 03:10 UTC | Owner UAT pending

Implemented, certified, deployed and operationally restored on staging at 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 (Verify 51225313310, 218/218). Owner confirmed PevvyStaging Active at the approved sandbox destination. No replay. Exact Stripe toggle times and current provider retry queue unavailable. Historical billing failures and the staging-only provider security deferral remain open. No authenticated acceptance inferred.

## Wave 1 authenticated owner UAT | Current checkpoint

Use [staging](https://quantum-lavenderblush-buffalo-97.hostingersite.com/) only. Earlier isolation and deployment instructions below are historical. No dashboard changes are needed. Leave Wave 2 untouched.

### Setup and evidence

Use an existing synthetic USD agency with exclusive 20% VAT, manager and staff test logins, available demo cars and an enabled public booking link. Use synthetic contacts only. Use the agency clock, equal collection and return times and non-overlapping slots except for the conflict test. Use only simulated manual Cash entries in the QA agency. No real funds, external messages, payment integrations or live customer edits. If any prerequisite is missing, mark that row BLOCKED and record the missing fact. Do not change global settings to fit the example.

For each numbered case capture PASS, FAIL or BLOCKED, role, agency-local time with zone, rental or request reference, expected and actual result, and a redacted screenshot after refresh. For documents retain synthetic PDFs privately. For refusals show the reason and unchanged state. Stop the affected flow on a duplicate, incorrect financial posting, unauthorized access or missing history. Record the last successful step before any retry. Do not share cookies, tokens or customer data.

1. **Session and navigation.** Sign in as manager. Open Rentals, a rental, Financials and Documents. Copy the detail URL, hard-refresh and use Back and Forward. Open it signed out in a private window and then sign in. Confirm protected content requires authentication, valid deep links render without a host 404 and history follows the browser entries. As staff check a manager-only operation is unavailable or refused, including via a saved restricted URL. Check an invalid rental URL fails safely. Repeat navigation at desktop, tablet and phone widths and 200% zoom. Tab through controls and check visible focus, readable amounts and no page-wide overflow.

2. **Customer, Fleet and reservation.** Customers → Add customer → create QA Wave1 with a unique test suffix. Search, open and reuse that customer in Rentals → New rental. Select an available Fleet vehicle, create a draft, then reserve it. Refresh Overview. Confirm the same customer, driver, vehicle and schedule survive and the four stages Reservation, Preparation, Checkout and Return appear. Open the preparation actions, inspect missing information and return to Overview. Guidance must follow saved facts. Dates alone must never check the car out or return it. Try a second overlapping reservation on the same car. Expect a conflict and no second commitment. Check Fleet → vehicle → rental history against the rental reference. Check the existing Fleet CSV export on synthetic data for matching identifiers, rows and quoting.

3. **Catalogue and frozen facts.** In a separate future three-day reservation A use $110/day. Rentals → A → Financials → Browse products. Search, choose Category, reset All categories, collapse and reopen. Check 3/2/1 columns where space permits, keyboard access, empty search and custom charge availability. Open Price and tax details. Check dates, basis, quantity, net, each tax and gross. Add individually using Add product. Confirm one line per selection and Already added on refresh. No quantity input for a fixed daily or per-rental basis.

| A, amounts in USD               | Net | VAT | Gross |
| ------------------------------- | --: | --: | ----: |
| Hire 3 × 110                    | 330 |  66 |   396 |
| Per-rental 30                   |  30 |   6 |    36 |
| Per-unit 2 × 15                 |  30 |   6 |    36 |
| Daily 3 × 10                    |  30 |   6 |    36 |
| Full-duration protection 3 × 25 |  75 |  15 |    90 |
| Total                           | 495 |  99 |   594 |

Use equivalent configured products. If rates or tax components differ, record their actual frozen facts and reconcile line by line before judging totals. Confirm an existing historical Reserved test rental can preview an eligible product before actual commencement. Unsupported historical invoice attribution must give a clear refusal without fabricated tax or changed documents.

4. **Early handover and extension.** For A choose collection a few hours ahead, so Check out now adds one billable day. Enter a valid increasing formatted odometer such as 54,375 and fuel 60%. Select Keep the agreed hire price. Verify the return stays fixed and the authoritative quote shows four days, hire $330, net $530, VAT $106 and gross $636. Verify the agreement choice before Hand over. Refresh and compare the persisted figures. Extend by one full day and verify one incremental daily product and protection day at frozen rates ($35 net + $7 VAT), no repeat fixed or quantity fee and the separately quoted hire increment. Ordinary mid-service protection changes and committed line removals must be refused. Check a conflicting extension is refused without partial changes.

5. **Reprice and document sequencing.** On another future three-day hire at $110/day with no extras and protection declined, move dates or change vehicle. Retain the negotiated amount until explicitly amended. Defer agreement issuance while changing price. Check out early for four billable days. Explicitly accept $100/day, expect $400 + $80 = $480. Edit to $105. Old acceptance must become unusable. Accept a fresh quote for $420 + $84 = $504. Request an updated agreement and confirm once. Check exactly one new version with the final vehicle, dates and price. Prior versions must stay unchanged. Protection must remain declined. Compare with an unchecked agreement choice on A.

6. **Invoice warning and PDFs.** Leave RNT-2026-00043 unchanged. On a fresh four-day $110/day hire B, Documents → invoice panel → issue one invoice. If a matching synthetic fixture exists, reuse it. For the mixed-basis case issue a standalone $100 net concession plus $20 VAT before adding Vehicle Collection ($40 + $8) in Financials. Return to Documents. The warning must compare gross $528 to $576, increase $48. Adjusted amounts are $408 to $456. Fail if $408 is compared to $576 with a $48 delta. Open Replace this invoice, inspect the preview and cancel. No replacement, payment or refund cycle needed. Open the actual agreement, invoice and credit-note PDFs from Documents. Check reference, customer, vehicle where applicable, line items, tax, totals, page breaks and no orphaned signature block. Reopen earlier versions and compare content, not binary hashes.

7. **Deposit and normal lifecycle.** Use a separate due-now reservation C with a $100 taxable hire, $120 gross due and $300 agreed deposit. Financials → deposit panel → Collect $300 or Collect deposit → Cash. Use a unique QA reference. Verify $300 held and rental due still $120. Use Check out at or after collection. Record odometer and fuel, then Record return with a higher odometer. Return must succeed with unpaid rent. Check actual return time in Fleet and Customers, status and inspection history. A physical return must not imply payment or completion. Verify completion restrictions while obligations remain. Do not infer Wave 2 mandatory deposit policy from this case.

   As manager use Apply to a charge → hire → $40 with reason. Expect $260 held, $80 rental due and gross/VAT still $120/$20. Authorize return of $260. Expect $260 still held, $260 pending, $0 available and no cash refund yet. Confirm staff cannot authorize and the reserved amount cannot be applied twice. Record refund against that authorization for exactly $260 in simulated Cash. Refresh. Expect Paid authorization, $300 collected − $40 applied − $260 refunded = $0 held, rental due $80. Check no duplicate refund or void of the dependent collection. Settle the $80 by simulated rental Cash if testing completion. Expect $0 due and no reopened deposit. Check completed-record editing locks and no automatic early-return refund. Capture the four balance transitions.

8. **Customer and operational views.** On B reconcile Customers → customer → Contracts and Money with adjusted obligation $456 for B, accounting for other rentals separately. Confirm gross invoice $528 remains historical and credits remain visible. Check full labels, separate deposits and customer credit, actual last return for C and no scheduled-date substitution. Inspect an existing log-only communication entry without sending anything externally.

9. **Public route.** Settings → booking page → Copy link for the staging QA agency. Open signed out, refresh, select a listed vehicle and dates and review rates. Only where the test agency is isolated from external delivery, submit one synthetic Send request. Expect “Your request has been sent”, one matching staff-side request and no confirmed reservation or payment. Check no internal customer details are visible. Do not convert or replay the request.

**C1 evidence carried forward.** RNT-2026-00043 PASS for the demonstrated scenario. INV-00054 $528 less CRN-00036 $120 and corrective CRN-00037 $408 closed the original. INV-00055 $576 less the single $120 concession = $456. Cash $500 less refund $44 = $456. Deposit $300 in and $300 out, held $0. No repetition or formal sign-off inferred.

**Handback.** Return the nine numbered outcomes with evidence and explicit accept or hold for Wave 1. Separate fixture gaps from defects. No Wave 2 authorization is implied.

## Historical release instructions below

This checklist batches owner-controlled evidence and the two separate yes/no release decisions. Dashboard actions are not authorized by this preflight document. Do not take Wave 2 actions until the Wave 1 stop checkpoint is completed and a separate Wave 2 authorization is given.

## Hardened successors — both releases blocked

Prior authority applied only to 476f6e1. The hardened lock cleared the recorded npm findings but retains the affected Undici dependency. [Current evidence and exact migration hashes](PEVVY_OUTSTANDING_FEATURE_DEPLOYMENT_AND_ACCEPTANCE_PLAN.md) supersede the original pair. Do not isolate now. Supply one evidence packet below.

## A. Current-release-window evidence required before Wave 1

### Supabase recovery operator and backup

In Supabase Dashboard, select project `yeklucfthspvejlkffln` (verify the project ref in the project URL/header), then open **Database → Backups**. Confirm the most recent completed physical backup timestamp/status, whether it precedes the release window, and whether the owner-selected separate-project recovery path remains available under the current subscription. Confirm who will act as recovery operator and that no restore or new project is being initiated. A database restore does not restore the full application environment; storage objects/settings, Edge Functions, Auth/API keys, extensions and replicas need separate treatment. Keep any screenshots/exports in the restricted evidence location, not Git.

### Writer and scheduler controls

Confirm no other staging release is in progress. Identify any scheduled jobs and direct PostgreSQL, service-role or external writers targeting the project. During the release window, the technical operator must also inspect current database activity; owner attestations do not replace that check. If a writer cannot be identified or contained, do not isolate or migrate.

### Stripe sandbox

In Stripe Dashboard, switch/confirm **Test mode**, open **Workbench/Developers → Webhooks**, select `PevvyStaging`, and confirm its destination is the approved staging `billing-webhook` URL. Inspect the endpoint’s recent delivery/retry status in Stripe itself. Confirm no active payment test. Do not replay or resend events. The historical HTTP 500 billing-webhook finding remains separate and is not waived by a quiet current delivery panel.

### Hostinger staging

In Hostinger hPanel, open the Git deployment for repository `atlas-car-rental-saas`. Confirm branch `staging`, automatic deployment setting, the current revision, latest deployment status and available recovery/rollback controls. The hPanel evidence must identify the deployed revision and deployment completion; HTTP 200 alone is insufficient.

### Fresh Wave 1-only authorization required

The 37 items have been supplied. Obtain only the Hostinger scan path and revision, exact Node build/runtime and bundled Undici version or backport statement from the build log or support. Confirm the workload is the relevant staging application. No configuration change.

Historical request for dependency approval completed. See current owner actions below. Once cleared, replace both application targets and artifact identities with the new certified versions before any separate release decision. Authorize Wave 1 only by exact SHA, two migration hashes, temporary controls and restoration scope.

## B. Mandatory hard stop after Wave 1

Do not proceed to Wave 2 migrations or functions solely because Wave 1 deployment completes. Record exact Wave 1 full remote SHA, 218/218 migration parity, deployment/served asset evidence, restored Data API/Auth state, writer restoration and remaining limits. Complete the Wave 1 owner UAT gate. Then request a **separate** Wave 2 authorization and fresh release-window checks.

## C. Wave 2-only evidence and authorization

For a new window, reconfirm current backup/recovery suitability, competing writers/schedulers, Stripe state (without replay), Hostinger controls, source and the installed Wave 1 pair and 11 pending Wave 2 hashes. Review the maintenance barrier and the exact function deployment manifest. Before the database contract changes, authorize and deploy the temporary public-booking maintenance gate 5bcc100630191ee428cccfd135ba8c630f707bbb; confirm the public endpoint is returning its documented maintenance result. Then authorize Data API isolation, drain and application of the 11 Wave 2 migrations after Wave 1’s two, to 229 total. Keep the gate and API isolation until Wave 2 functions and frontend are verified compatible.

After recertification replace the following historical reference in the separate YES/NO decision for Wave 2, originally targeting `b1065fcdd82c9ba0884eb5e725c869e4b19a4b57`, the 11 exact migrations, `customer-phone-identity`, updated `public-booking`, the order of promotion/restoration, and an explicit acknowledgment that Wave 2 is not authorized unless this separate answer is YES. No broad change to exposed schemas, Auth restrictions, billing functions or other Edge Functions is included.

## D. Owner UAT batch after the corresponding deployment

### Wave 1

1. Optional Products responsive layout, search/filter/details/quantity and single Add product behavior.
2. Invoice replacement warning compares gross charges to gross charges.
3. Four-stage rental indicator is advisory and reflects recorded facts.
4. Deposit collection, authorized application/return workflows and direct-write protections.
5. Normal reservation, rental preparation, checkout and physical return.
6. Customer, public booking and existing rental regressions.

### Wave 2 (only after separate Wave 2 deployment)

1. Agency deposit default, reservation freeze, zero requirement, collection and authorization/waiver.
2. All four eligibility states; staff/manager/owner boundaries; additional driver and reassignment rules.
3. International telephone capture, E.164 normalization and ambiguous identity resolution.
4. Public booking request privacy/reference and staff conversion to existing/new customer.
5. Duplicate/concurrent conversion refusal, availability revalidation and deposit/eligibility checks.
6. Protected eligibility evidence, export boundaries and E5 fail-closed purge treatment (no purge execution).
7. Expenses breakdown views, period synchronization and register filtering.

Include role boundaries, direct URLs, refresh, back/forward, responsive navigation, Fleet history and CSV, DR-D completion locks, actual PDFs and log-only communications. Preserve the demonstrated C1 financial PASS without repetition. Record authenticated UI evidence, test IDs/rental IDs as synthetic staging fixtures, financial/document results and observed failures. No historic Stripe replay, purge, production operation or unapproved data mutation is part of UAT.

## 22 December 2026 | Itemized security decision superseding earlier release instructions

**Both waves blocked before isolation.** The [37-row review](PEVVY_HOSTINGER_37_FINDINGS_RECONCILIATION_20261222.md) supersedes requests for the itemized list and any inference of security clearance from npm. The owner supplied every item. Both certified locks retain jsdom → undici 7.30.1 with 19 affected rows including eight high. Seventeen rows are fixed and one Go advisory is inapplicable to the npm JavaScript path. The prior release targets remain preserved for evidence. No successor is approved yet.

Request owner approval for the compatible Undici lock correction on separate successors and full recertification before requesting release authority. Confirm Hostinger build and bundled runtime versions, patch status, scan paths and revision. Refresh recovery, external schedules, writer containment and Stripe state during the actual window. No general release clearance, automatic patch or isolation now. Wave 1 acceptance must precede separate Wave 2 authorization. Payments and new product work stay deferred.

## Batched acceptance evidence after the relevant authorized restoration

Prepare one synthetic agency, staff, manager and owner roles, a vehicle with and without public availability, a future reservation and a second rental for completion. Record revision, viewport, role, synthetic reference and redacted result per step. Stop on unauthorized access, partial writes, wrong balances or tenant exposure. Preserve failures separately from acceptance.

**Wave 1** — verify sign-out redirect, forbidden role, rental deep link, refresh and SPA fallback, malformed identifiers, native back/forward, desktop/tablet/mobile navigation and zoom. Use catalogue filters and quantity, expand taxes, add individually and verify already-added states. Check the gross comparison 528 to 576 gives 48 without repeating C1. Follow the four advisory stages. Collect, authorize, apply and return separate eligible deposit portions and check liability, actor and unchanged rental balances. Exercise normal and early handover, explicit pricing, stale quote, conflict and extension, committed locks through completion and return independent of settlement. Check customer reuse, Fleet readings/history/CSV, no-show, communications log only and public booking pricing/opt-in. Inspect actual agreement, invoice, credit and replacement PDFs for references, preserved concession, tax and signature pagination. Compare rendered facts without requiring identical binaries. Record separate C1, Fleet, DR-D and Wave 1 decisions.

**Wave 2** — after separate clearance, use the [commercial guide](PEVVY_WAVE_2_OWNER_UAT_GUIDE_20261222.md) on the approved successor. Exercise zero and positive deposit freeze, overrides, available balance and pending releases. Cover restricted approvals, DNR and reinstatement for hirer and drivers, existing commitments, confidential history and exports. Test E.164, ambiguous matches, distinct-person decisions, legacy records, public lead privacy, existing customer reuse, conversion price, availability, duplicate refusal and deposit application. Check all three Expenses views, reporting period, currency isolation, filtering/reset and unchanged cost form. Verify stale clients reload and no confidential data leaks. No purge or live messaging. Record formal acceptance independently.

### Temporary gate certification record

[Original Verify 51217507576](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51217507576) failed inventory reconciliation despite all tests passing. [Verify 51218020311](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51218020311) passed all 11 jobs on ea9f59219f0a4189d24d9c4f4ce91fea845ab266. Only scripts/test-baseline.json changed to include the gate file and two cases. Both function trees are identical. Limit any separately approved use to the two temporary gate files in the [coordinated plan](PEVVY_WAVE_2_COORDINATED_DEPLOYMENT_PLAN_20261222.md). The application snapshot on the gate branch predates hardening and must never be promoted. Hosted gateway validation remains pending.

## 22 December 2026 | Current successor decision

Supersedes earlier requests for remediation approval and old application release targets. Owner approved the bounded fix and certification only. [Final certification and release packet](PEVVY_FINAL_SECURITY_REMEDIATION_AND_RELEASE_READINESS_REPORT_20261222.md) records both published successors. Wave 1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 passed Verify 51225313310. Wave 2 6bc89ad54ee7317aa237e51e628a4142f1f90adb passed Verify 51225313423. No inventory or migration changes. Undici 7.30.4 clears the 19 remaining npm rows. Neither successor is deployed or owner accepted. Wave 1 remains blocked before isolation on provider and operational evidence. Fresh exact-source authorization required. Wave 2 requires Wave 1 acceptance and separate clearance. Payments and new scope remain deferred.

### Current owner actions

1. Send this request to Hostinger support if build logs do not establish the details. “For atlas-car-rental-saas staging, please identify the 21 December 15:43 scan's revision, paths and workload. Supply the exact build Node version and process.versions.undici, the same data for any persistent Node serving runtime or confirmation of static hosting, and evidence of relevant Undici security backports. Confirm the platform and current deployment revision. Please make no configuration or deployment change.”
2. In the release window verify Hostinger staging auto-deployment and recovery controls, the approved project's latest completed physical backup, separate recovery option, scheduler and writer freeze, and Stripe sandbox PevvyStaging destination, retry status and no active payment test. Keep controls enabled for now.
3. Only after readiness is established, use the exact Wave 1 decision in the linked packet. No repeat of the original vulnerability list or approval for the completed dependency work is required.

## 22 December 2026 EST | Controlled staging decision and pre-isolation checkpoint

The owner explicitly authorized Wave 1 only, codex/undici-wave1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, project yeklucfthspvejlkffln. Authority covers the certified pair from 216 to 218, temporary staging Data API and if needed PevvyStaging sandbox isolation, non-force promotion and restoration. Supersedes earlier requests for fresh Wave 1 approval. **Authorized, held before isolation on current operational checks. Neither wave has been deployed or accepted.**

Temporary owner risk acceptance applies only to this staging programme. Hostinger Node and embedded Undici version and backport verification, provider rescan, scanner revision, paths, workload and residual infrastructure uncertainty remain OPEN and deferred. Do not wait for support or reintroduce this gate solely for Wave 2. No exception for new material application vulnerabilities or production. All recovery and operational controls remain mandatory. No Payments, C2, purge, billing deployment, replay, Marketing or Broker activity.

Read-only evidence on 23 December UTC. Remote staging 2c4def5666582f2edd61794f0aa58e9091ddb796, both Verify conclusions successful, candidate branch tips and ancestry matched. All 49 saved evidence digests verified. Live 02:30:17 UTC inventory 216 through 20261231100000 with ordered ID digest c6cf3b46348e9e9e8ca7aed11c2362db matching C1. All predecessor Git migration blobs preserved. Sole Wave 1 delta in order, SHA-256 over Git bytes:

1. 20270101100000_wave1_deposit_integrity.sql — 2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996
2. 20270102100000_wave1_nested_derived_guard.sql — B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1

Seven completed backups, latest inserted 22 December 07:29:11.866 UTC. Owner is the recovery operator. No tested environment restore or expenditure authority. Samples at 02:30:17 and 02:31:23 UTC showed zero other transactions and zero prepared transactions. Second sample showed no other postgres/service_role clients, no local cron/net extensions or namespaces and two platform workers. Seven active Edge versions and JWT flags unchanged. No full invocation logs. REST protected read 401/42501, app and graphql_public 406/PGRST106, Auth signup disabled and anonymous disabled. Staging shell HTTP 200 with index-C4VXcpFA.js and noindex/nofollow/noarchive. This does not establish current hPanel controls.

No isolation or drain started. No migrations, promotion or restoration performed. Confirm current recovery point, freeze, external and scheduled callers, sandbox delivery status and deployment controls. Check each writer path for effective denial or pause. Data API isolation alone cannot control direct database, Auth administration or external effects. Only after checks pass, coordinate dashboard isolation, independently verify and start a fresh drain exceeding 400 seconds with interval transaction checks. Immediately recheck exact source and pending payloads. Verify each migration and 218 parity, guards, grants and record preservation before promotion. Verify Hostinger completion and served revision before public-only restoration. Check access boundaries and restore Stripe last if paused. Record actual timestamps. On pre-migration abort restore temporary controls when safe. For partial application or incompatibility retain containment pending separate forward recovery. No automatic rollback.

### Current owner checklist replacing earlier support and approval requests

1. Supabase staging → Database → Backups. Check release-window recovery point suitability and separate-project option. Review Integrations/Cron and any external automation, team and direct writers. Establish an exclusive window through restoration. Report any writer that cannot be held.
2. Stripe sandbox → Workbench → Webhooks → PevvyStaging. Confirm the staging destination, active status, pending or scheduled retries and no tests. No replay.
3. Hostinger → staging website → Deployments. Confirm atlas-car-rental-saas staging branch at 2c4def56, current completed deployment, auto-deploy and recovery controls, no competing deployment. No vulnerability or Node support request required.

Leave controls enabled until the technical operator confirms isolation readiness. Then coordinate only necessary endpoint disablement and Data API OFF, saving and recording UTC times. After restoration use section D and the batched acceptance evidence above. Include Optional Products, gross comparison 528 → 576 (+48), advisory stages, separate deposit authorization, ordinary and early handover, physical return, role navigation and refresh, customer, public booking, Fleet, DR-D, PDFs and log-only operational regressions. Preserve the C1 financial PASS without repeating it. Stop for explicit owner acceptance.

Wave 2 6bc89ad54ee7317aa237e51e628a4142f1f90adb on codex/undici-wave2, Verify 51225313423, remains certified only. Exact successor ancestry and 11 additional migrations to 229 confirmed. After Wave 1 owner acceptance request separate authority. Refresh operational safeguards. Use only the reviewed public-booking entrypoint and maintenance helper from ea9f59219f0a4189d24d9c4f4ce91fea845ab266, verify the 503 barrier, isolate and drain, then apply rows 3–13 of the coordinated plan. Verify database and authenticated customer-phone-identity. Keep booking paused through compatible frontend verification. Restore the matching public-booking implementation under containment, public-only access and stale-session checks before separate UAT. No Wave 2 operations now.

### Wave 1 migration and promotion | 23 December 2026 UTC

Owner confirmed sandbox PevvyStaging disabled, Data API saved OFF and exclusive window maintained. Exact operator toggle times unavailable. Independently observed REST 503/PGRST002 at 02:49:25 UTC and again 02:55:22 with Auth restrictions preserved. Eleven quiet linked database samples spanned 02:49:49.091979–02:56:39.244661 UTC (410.152682 seconds). Applied only 20270101100000 and 20270102100000 from the certified Git bytes. Verified 218/218 at 02:57:16. Non-force staging push started 02:57:55 from 2c4def5666582f2edd61794f0aa58e9091ddb796 to 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2. Full remote SHA confirmed. At promotion time the previous assets still served. Keep controls in place until hosting verification. UAT and formal acceptance pending. No Wave 2 authority.

**Restoration checkpoint, 02:59 UTC.** Wave 1 served assets verified. New index-B5ab4tKN.js and index-BuaUd2P9.css, RentalDetailPage-sN5X8RLL.js containing lifecycle, catalogue and gross comparison markers, and env-B5obPimh.js with the approved project. Checked 19 asset responses and MIME types. Ordinary root, /rentals and /book/uat-preflight shell requests served the same entry with noindex. Entry, rental and environment asset hashes matched fresh requests. HTML retains nofollow/noarchive and robots rules were preserved. Scoped checks only. No whole-build equivalence claim. GitHub did not supply the Hostinger deployment record. Owner to confirm staging revision 6e202a1b Completed/Current and restore public-only Data API first. Keep Stripe paused until live API verification. Operational reopening, authenticated UAT and acceptance pending.

## Wave 1 | 2026-12-23 03:02 UTC | Data API restored

Owner confirmed Hostinger 6e202a1b Completed and Current. Independent checks passed for staging 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, 218/218 migrations, public-only REST, anonymous rental denial, signup and anonymous sign-in disabled, and 19 scoped hosted assets. PevvyStaging is owner-confirmed disabled and ready for sandbox reactivation only. Record Active status and restoration time, then reconcile the ledger read-only. No replay. Historical billing failures remain open. Authenticated UAT and formal acceptance pending. Wave 2 remains on hold.
