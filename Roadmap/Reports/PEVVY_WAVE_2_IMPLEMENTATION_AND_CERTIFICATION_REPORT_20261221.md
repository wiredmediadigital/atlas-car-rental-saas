# Wave 2 Implementation and Certification Report — 2026-12-21

## Status

Wave 2 is authorized for local development and certification only. No Wave 2 staging promotion, migration, Edge Function deployment, billing mutation, or production operation occurred.

## Expenses dashboard candidate

- Worktree: `E:\pevvy-wave2-expenses`.
- Branch: `codex/wave2-expenses`.
- Commit: `c5b7593e33b3e0a49bee86c38a9d464d63c4e9a2`.
- Base: exact Wave 1 candidate `0583840d3fa539ea22942ee8b1b92e547571e876`.
- Changes: compacted summary strip spacing and amount text, made labels wrap rather than truncate, changed summary grid to one column on mobile, two on small/tablet widths and four at `xl`, and reduced page vertical gap. Existing queries, data, filters, actions and currency behavior are unchanged. One responsive-layout assertion was added.
- Focused verification: Expenses UI 19/19 pass; TypeScript pass; changed-file ESLint pass; Prettier and `git diff --check` pass.
- Canonical full suite: PASS, 304/304 files and 6,238/6,238 tests; inventory guard PASS (final result below).
- Responsive screenshots: unavailable in this isolated candidate; visual certification remains outstanding. No screenshots are claimed.
- Independent review: requested; final review evidence pending.

This candidate is not merged into the Wave 1 correction candidate and is not deployed. The Expense presentation change does not depend on the database correction.

## Other explicitly approved work

The authorized Wave 1 Optional Products catalogue, gross-to-gross replacement notice and advisory four-stage rental indicator are already present on the separate Wave 1 integrated candidate and have synthetic responsive screenshots recorded there. No further dependency-ready, explicitly approved Core feature was found in the canonical records. Other proposed packages remain outside this implementation pass.

## Billing webhook investigation (separate workstream)

The historical HTTP 500 root cause is still not established. Read-only inspection of the active staging `billing-webhook` function bundle downloaded through the approved project-scoped CLI shows `index.ts` SHA-256 `3C3527DB88A855375C4408B26F620F182BC8604523E198180358F73429441919`, byte-identical to local source in the Wave 1 tree. The handler calls public wrappers for claim/apply/finish and keeps `app` private. This resolves the prior source-lineage discrepancy for the inspected file but does not link a particular old Stripe event to a specific exception.

Source has at least two paths yielding the observed bare HTTP 500: claim RPC failure before durable event persistence, and failure/finish ledger RPC errors escaping the processing catch. Existing ledger rows do not identify the historical events; invocation logs are unavailable. Local contract tests are coverage, not a runtime fix. No source/runtime change, replay, payment, billing mutation, configuration change or deployment was made.

Bounded next package: reproduce wrapper claim and finish/failure failures locally with a synthetic database/functions setup; add safe categorized persistence/diagnostics that preserve signature and idempotency contracts; verify unknown customer and retry/idempotency handling; reconcile subscription/customer mapping and API-version/period parsing; then separately certify and obtain deployment authorization. Historical root cause remains unverified without event-to-invocation evidence.

## Certification and disposition

At the time of this initial report entry, the focused Expenses results applied to the then-current commit and the canonical run was still running. This historical entry is superseded by the final local certification section below. The Wave 1 staging release remains blocked pending corrected-lineage integration and fresh authorization.

## 2026-12-21 — Wave 2 Expenses final certification

Final candidate `codex/wave2-expenses` HEAD `62bfa429c346a92e3ea614e60357a7e7995dabb8`, based on Wave 1 `0583840d3fa539ea22942ee8b1b92e547571e876`; commit `c5b7593e33b3e0a49bee86c38a9d464d63c4e9a2` contains the interface change and `62bfa42` records its intentional added assertion in the baseline. Canonical run: 304/304 files and 6,238/6,238 tests passed; the test inventory guard passed after the baseline update. TypeScript passed. Full ESLint had 0 errors and 17 existing warnings. Changed-file format/whitespace passed. Guarded staging build passed with 222 files and SHA-256 `533fe5ba2c692903bfe4276a0b09b267084dbeb79255acdc89862bee2d4c9c0c`. Independent reviewer found no query, calculation or financial-semantic changes. Rendered screenshots and 200% zoom remain unverified. The candidate is local and undeployed.

## Current release dependency and visual status

Wave 2 Expenses remains certified locally at `62bfa429c346a92e3ea614e60357a7e7995dabb8`, but its ancestry contains Wave 1 source `0583840d3fa539ea22942ee8b1b92e547571e876`, whose derived-value guard was found vulnerable to service-role GUC spoofing. Wave 2 must not be promoted or treated as a secure standalone release until it is integrated onto the corrected Wave 1 guard lineage and the resulting exact candidate is recertified. Its current certification is valid for the presentation change on the current branch only.

Synthetic responsive screenshots for the Optional Products catalogue and four-stage rental lifecycle are present in `E:\pevvy-wave1-integrated\e2e-artifacts\wave1-ux\` (desktop, tablet and mobile for both). Those assets document the Wave 1 candidate, not a rendered verification of the Expenses dashboard. Expenses responsive screenshots and 200% zoom remain outstanding; no visual acceptance is claimed. The independent review confirmed presentation-only code changes but did not inspect rendered responsive output.

Track C remains separate. Read-only staging function source and local source matched at SHA-256 `3C3527DB88A855375C4408B26F620F182BC8604523E198180358F73429441919`. The source history and wrapper contract support a plausible failure mechanism: before public invoker wrappers existed, private `app` RPC calls from the deployed handler could be rejected because only public was exposed, and current claim/apply/finish wrapper failures can still return HTTP 500. This is not event-specific proof: historical event-to-invocation logs are unavailable. No webhook runtime fix, event replay, billing mutation, configuration change or Edge Function deployment occurred. Keep the finding high severity and require separately authorized local reproduction/remediation and controlled synthetic sandbox verification.
