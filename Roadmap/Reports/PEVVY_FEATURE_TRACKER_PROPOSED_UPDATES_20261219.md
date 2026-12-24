# PEVVY — Proposed Updates to FEATURE_TRACKER.md

**Execution date:** 2026-12-19
**Workstream:** Roadmap governance
**Assigned agent:** Lead orchestrator
**Execution authority:** ASSESSMENT ONLY — these are **proposals**. `FEATURE_TRACKER.md` has not been
modified.
**Repository:** `wiredmediadigital/atlas-car-rental-saas`
**Worktree:** `E:\pevvy-master-integration`
**Branch:** `integration/master-roadmap`
**Full commit SHA:** `213008b88c8447845655f89550d2a56c3f2c7d5f`

---

## Why this file exists

The directive requires proposed roadmap changes to be prepared without overwriting the authoritative
file. Each change below carries the evidence that justifies it, so the owner can approve or reject
individually rather than accepting a block edit.

**Status vocabulary** is the directive's: Proposed · Assessment authorized · Assessment in progress ·
Assessment complete · Awaiting owner decision · Implementation authorized · Implementation in
progress · Implemented · Certified · Deployed to staging · UAT pending · Owner accepted · Closed ·
Deferred · Blocked · Frozen. Certification is not deployment; deployment is not acceptance.

---

## Change 1 — DR-D concurrency gate: INVALIDATED is wrong and should be corrected

**Current entry** (`FEATURE_TRACKER.md`, DR-D row): *"Native PostgreSQL concurrency — PASS 7/7, 52/52
— INVALIDATED … must be re-run."* No re-run is recorded anywhere, and the lineage was promoted
regardless, which has been carried as a programme risk.

**Proposed:** `Certified: Yes`, with the evidence recorded inline.

**Evidence — read directly from the certification runs, not inferred.** `verify.yml` runs
`npm run test:concurrency` with a full migration replay as a required input to the `certified` gate.

| | staging `6f9299d` (run 50569166220) | candidate `2c4def5` (run 50575306232) |
| --- | --- | --- |
| Concurrency job | success | success |
| Migrations replayed | 215 | 216 |
| Concurrency result | 8 files / 69 tests passed | **8 files / 69 tests passed** |

The arithmetic closes exactly: the invalidated inventory was 7 files / 52 tests; R4.3 added a
17-test lifecycle walk recorded at the time as living *"in `concurrency/`, outside this
inventory"*; 52 + 17 = 69 and 7 + 1 = 8. The file that had failed to start under memory exhaustion —
the one exercising the guards `20261225100000` rewrote — is among the eight and passes.

**The re-run happened, repeatedly, as a required gate. It was simply never written down.** The
promoted package does not carry an invalidated gate. DR-D's genuine remaining gap is **owner
acceptance**, which this change does not touch.

---

## Change 2 — Rows that should move from "deployed" to a status that names what is missing

These are not downgrades. They replace a status that reads as finished with one that states the
actual outstanding step.

| Workstream | Current reading | Proposed status | Why |
| --- | --- | --- | --- |
| Fleet UAT remediation | Deployed | **Deployed to staging · UAT pending** | Certified and served, with zero authenticated owner verification. Browser checks of the tab strip, header geometry, zoom and keyboard behaviour have not been performed by anyone |
| DR-D R4.3 | Deployed | **Deployed to staging · UAT pending** | No DR-D scenario has formal acceptance; A1 waits on owner confirmation of sign-in and TOTP |
| WP9 rental exceptions | Deployed | **Deployed to staging · UAT pending** | The roadmap's own entry says it was "not re-verified against live staging" |
| WP10 communications | Deployed | **Deployed to staging · Blocked (inert)** | The function rejects every caller until `CUSTOMER_MESSAGE_RUNNER_SECRET` is set. Acceptance can only ever be a message-log exercise until then |
| Public booking | Deployed | **Deployed to staging · UAT pending** | Anonymous browsing is verified; submission end to end is not, pending an approved test recipient |

---

## Change 3 — Workstreams missing from the tracker entirely

| Workstream | Proposed status | Note |
| --- | --- | --- |
| Invoice number allocation hardening | **Certified · Awaiting owner decision** | `2c4def5`, run 50575306232, 11/11, 303 files / 6,219 tests. Not deployed, and deliberately outside the `6f9299d` authorization |
| Edge Function quality gate | **Assessment complete · Awaiting owner decision** | Entrypoints are covered by Prettier only — in no tsconfig include and explicitly ESLint-ignored |
| Two-phase MFA recovery | **Assessment complete · Awaiting owner decision** | The shipped correction stops the misreporting; the ordering defect persists |
| Account closure lineage integration | **Assessment complete · Blocked** | Blocked on the merge, and additionally on `CLOSURE_NOTICE_ENVIRONMENT` being set in staging |
| Security deposit policy | **Assessment complete · Awaiting owner decision** | |
| Platform Administration | **Proposed** | |
| Vehicle Intelligence | **Proposed** | |
| DR-A Customer Eligibility and DNR | **Awaiting owner decision** | Zero implementation exists. 11 Tier-1 decisions, not the 8 the register's header states |

---

## Change 4 — Defects that should be recorded against the relevant rows

Each is **static preconditions verified, not executed**. None should be reported as an observed
defect until a read-only probe or a PGlite test confirms it.

| ID | Severity | Finding | Affects |
| --- | --- | --- | --- |
| **S-1** | Critical | `app.assign_invoice_number` — definer, granted `authenticated`, zero authorization in body. Fix certified at `2c4def5`, **not deployed** | Core security |
| **F1** | High | `rentals.deposit_held_minor` lost its write guard when DR-D R3 rewrote `app.guard_rental_derived_amounts`. The restoring line exists in the original and is absent from the rewrite | WP5 deposits, DR-D |
| **E7** | High | `rentals.customer_id` is directly writable and ungated — re-granted on UPDATE, not frozen, no column trigger | DR-A, rental lifecycle |
| **F2** | High | `convert_booking_lead` never writes `deposit_minor`, so public-booking rentals carry a zero deposit that cannot later be set | Public booking, deposits |
| **S-4** | High | MFA ordering defect persists; staging holds **zero** `factor_removed` rows, so no reset has ever been recorded there | MFA |

**A pattern worth recording as its own row:** the two integrity-bearing columns in this product —
`deposit_held_minor` and `pdf_sha256` — are **both unguarded while the prose around them asserts
protection**. That is a class of defect, not two incidents, and argues for a systematic
guard-coverage test rather than two patches.

---

## Change 5 — Corrections to statements the tracker and its sources carry

| Claim | Correction | Evidence |
| --- | --- | --- |
| DR-A register header: "Eight of the fifteen questions are marked BLOCKING" | **18 distinct questions; 7 marked blocking**, 11 non-blocking — at least one of those explicitly conditional on its own recommendation being accepted | Counted directly |
| DR-A register Q3.2: the matcher matches on "email/phone/**name**" | **There is no name branch.** Three branches only: documents, email, phone. `display_name` is returned, never matched on | `20260814120100:278-322` |
| Earlier programme claim: `rental_confirm` is SECURITY DEFINER | **It is INVOKER** and performs no role or billing check of its own | `20261118110000:46-47` |
| Earlier programme claim: a backlog of retried Stripe events will arrive | **No backlog exists.** `trial_end` 2026-12-08 15:48:49; last webhook the first real charge at 16:49:26; `current_period_end` 2027-01-08. No event has been due since | Staging data |
| Closure merge baseline 303 / 6,209 | **304 / 6,230** against `2c4def5`. The old figure was correct against `6f9299d` and is now stale; using it would fail the inventory reconciliation gate | Recounted from both trees |

---

## Change 6 — Housekeeping the tracker needs regardless

- **Internal line-number cross-references are stale throughout.** Both authoritative files are
  newest-entry-first, so every prepended entry invalidates every prior citation. Proposal: cite by
  **heading and string**, never by line number.
- **Retro-edited rows.** "Rental Financial Adjustments — FUNCTIONALLY ACCEPTED — CLOSED" is stamped
  into sections dated before the package was commissioned. Those sections are no longer usable as a
  dated record and should be marked as amended rather than silently left.
- **The `Roadmap/Handoff/` directory is roughly three weeks stale** and contradicts the roadmap on
  Maintenance status and the next work package. Proposal: mark it superseded, naming the documents
  that supersede it.

---

## Verification limitations

Changes 1 and 5 are read directly from CI logs, migration source and staging data. Change 4's
severities are **reasoned from source, not demonstrated** — F1, E7 and F2 were each verified as
static preconditions only. Change 2 reflects acceptance status, which is the owner's to assert, not
mine. Nothing in this file has been applied to `FEATURE_TRACKER.md`.

## Exact next action

Approve or reject Change 1 first — it is pure correction, it closes a carried programme risk, and it
depends on nothing else.
