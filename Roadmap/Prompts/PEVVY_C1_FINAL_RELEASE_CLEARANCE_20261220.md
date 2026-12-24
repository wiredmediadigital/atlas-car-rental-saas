# PEVVY — C1 FINAL RELEASE CLEARANCE AND CONTROLLED EXECUTION DIRECTIVE

## 1. Handover disposition

Accept the completed Claude-to-Codex reconciliation and consolidated programme planning documents as the current working baseline.

Do not repeat the assessment programme.

Proceed toward completing C1 as the immediate priority.

## 2. Owner release decisions

The following decisions are approved, subject to the remaining recovery and live preflight requirements:

- C1-specific Storage write-freeze non-applicability.
- Fresh controlled staging isolation.
- A new runtime drain exceeding 400 seconds, with interval database activity checks.
- Exact certified C1 migration application.
- Exact non-force staging promotion following successful applicable post-migration gates.
- Restoration of the existing public-only Data API configuration.
- Retention of disabled signup and anonymous sign-in.

The unavailable Edge Function invocation logs are acknowledged as an observability limitation, not evidence of verified runtime inactivity.

No general release-control waiver is granted.

## 3. Resolve recovery readiness before isolation

Keep the staging Data API enabled while resolving this section.

Establish:

- Named recovery operator and their actual responsibilities.
- Latest completed physical backup availability.
- Backup suitability for this exact release.
- Available separate-project recovery mechanism.
- Whether recovery requires a new project, subscription change or additional expenditure.
- Expected recovery procedure and limitations.
- Forward-only remediation position for C1.

Provide the owner with exact dashboard instructions for any confirmation that cannot be obtained through existing authorized read-only tooling.

Do not claim recovery readiness without supporting evidence.

Do not create a recovery project, perform a restore, upgrade a subscription or incur additional expenditure.

Do not disable the Data API until recovery readiness is established and the release window is ready.

## 4. Exact authorized candidate

Staging project:

`yeklucfthspvejlkffln`

Expected staging baseline:

`6f9299d7c17cfe020484fac6dd0e5f514544fd7e`

Certified candidate:

`2c4def5666582f2edd61794f0aa58e9091ddb796`

Release worktree:

`E:\pevvy-followon`

Branch:

`integration/invoice-hardening`

Authorized migration:

`20261231100000_invoice_number_authorization.sql`

Migration file SHA-256:

`65903658f412dbec1b5657e5a0fb46f7deffa479456c60549180f97dd0556782`

Certification run:

`50575306232`

Expected certification:

- 11/11 gates passed.
- 303 test files.
- 6,219 tests.
- 216 candidate migrations.
- Three changed source paths.
- No frontend changes.
- No Edge Function changes.

The ordered migration-path inventory checksum and migration-file checksum have been reconciled.

Do not modify the candidate.

Do not repeat full certification unless a material discrepancy requires it.

## 5. Fresh release preflight

Revalidate all applicable controls immediately before isolation:

- Staging project identity.
- Exact candidate and migration checksums.
- Migration inventory: 215 applied, exactly one pending.
- Recovery readiness.
- No competing release.
- No external or direct service-role writer.
- Stripe test mode and current delivery/retry status.
- No active payment test.
- No competing staging scheduler.
- Current function and grant baseline.
- Current public-only exposed-schema configuration.

Do not infer Stripe delivery status solely from the database webhook ledger.

Once ready, request the owner to disable the staging Data API and confirm the setting has saved.

Independently verify disablement.

Perform a new drain exceeding 400 seconds with interval database activity checks.

Do not reuse the historical 431-second drain.

Stop if an applicable control fails.

## 6. Execute C1

Once recovery readiness and all applicable fresh release gates are satisfied, apply only the authorized migration through the established canonical migration procedure.

Verify:

- Migration history advances from 215 to 216.
- Deployed invoice-number authorization predicates are present.
- Tenant, role, MFA and billing authorization behavior remains consistent with the certified candidate.
- Function owner, SECURITY DEFINER mode and pinned search path are preserved.
- No privilege widening.
- Legitimate invoice and credit-note callers remain compatible.
- No unrelated function, schema, table, policy or financial-record changes.
- No Edge Function deployment.

Perform independent post-migration verification.

Only after the applicable database and compatibility gates pass, promote the exact certified candidate to staging using a non-force fast-forward.

Verify Hostinger deployment and served application assets.

Do not attempt HTTP availability checks while the Data API is intentionally disabled. Perform those checks after controlled restoration.

## 7. Restore staging

Have the owner restore:

- Data API enabled.
- Exposed schemas: public only.
- Private app schema unexposed.
- graphql_public unexposed.
- Signup disabled.
- Anonymous sign-in disabled.

Independently verify restoration.

Do not reconcile the local config.toml schema discrepancy as part of C1.

Verify normal application availability, public booking availability, indexing protection and the expected anonymous privilege boundaries.

If the release cannot proceed after isolation, provide an immediate safe restoration disposition rather than leaving staging disabled indefinitely.

Never restore the vulnerable invoice-number function as an automatic rollback.

## 8. Owner UAT

Prepare a concise authenticated owner acceptance checklist covering:

- Normal invoice issuance.
- Duplicate live-invoice refusal.
- Credit-note issuance.
- Credit allocation.
- Authorized invoice replacement.
- Invoice PDF retrieval.
- Existing financial document integrity.
- Normal rental and customer workflows.

Distinguish technical certification, staging deployment and owner acceptance.

Do not mark C1 owner-accepted until actual UAT evidence exists.

## 9. Documentation reconciliation

Save this directive:

`Roadmap/Prompts/PEVVY_C1_FINAL_RELEASE_CLEARANCE_20261220.md`

Update:

- Existing C1 staging release report.
- Codex handover reconciliation report.
- Consolidated owner decision register.
- Core execution checkpoint.
- Master Roadmap.
- Feature Tracker.
- Current handover documentation.

Correct the superseded restoration instruction in section 6 of the C1 release report. The restoration target is public only, not public plus graphql_public.

Clarify that earlier C1, C2 and C3 programme approvals are distinct from current release-window authorization.

Preserve the C2 integration and certification approval separately from any future deployment or activation approval.

Update the C3 evidence report with the owner-supplied supplementary log exports and actual current private-schema verification. Preserve historical coverage limitations. Do not issue a forensic all-clear.

Save independent verification, release evidence and owner UAT records in the established Roadmap directories.

Keep raw restricted evidence outside Git.

## 10. Subsequent programme boundary

After C1, return the consolidated checkpoint and prepare C2 integration and certification as a separate candidate.

Do not automatically deploy or activate account closure.

Do not begin broader Core feature implementation under this directive.

Preserve all existing dirty and untracked work.

No destructive Git operations.

No Marketing changes.

No Broker or OTA work.

No production access.

No unauthorized expenditure.

The immediate objective is to complete C1 without further unnecessary assessment cycles, repeated certification or fragmented release requests.
