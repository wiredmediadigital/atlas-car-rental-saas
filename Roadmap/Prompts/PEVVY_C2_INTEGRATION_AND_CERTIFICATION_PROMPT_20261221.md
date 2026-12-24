# PEVVY — C1 Operational Handover and C2 Integration & Certification Directive

## 1. Execution authority

Proceed with the previously approved C2 account-closure environment isolation integration and certification.

C1 has been deployed and operational restoration checks have been completed with documented limitations. Do not repeat the C1 deployment, isolation, restoration or certification procedures without a material discrepancy.

C1 authenticated owner UAT remains outstanding and must not be marked accepted.

The exact Stripe endpoint disablement and restoration timestamps are unavailable. Record this as an evidence limitation unless actual dashboard evidence becomes available. Do not fabricate timestamps or infer an exact isolation interval.

## 2. Repository and environment boundaries

- Repository: `wiredmediadigital/atlas-car-rental-saas`
- Master worktree: `E:\pevvy-master-integration`
- Master branch: `integration/master-roadmap`
- Current deployed staging SHA: `2c4def5666582f2edd61794f0aa58e9091ddb796`
- Approved staging project: `yeklucfthspvejlkffln`
- Production access and deployment: prohibited
- Marketing and Broker workstreams: remain on hold

Use a separate, clearly identified C2 integration candidate. Preserve all existing uncommitted documentation and unrelated worktree changes.

## 3. C2 integration

Locate and verify the existing account-closure isolation lineage, previously identified as `08d0adfb640bc9cd5dea7065b833c6461c695f81`.

Reconcile it against the current C1-certified baseline and authoritative master integration lineage. Re-derive the merge ancestry, changed-file inventory, conflicts and dependency requirements before integration.

Expected combined inventory: 304 test files, 6,230 tests, 216 migrations, zero additional C2 migrations. These are reconciliation expectations, not permission to alter test counts artificially. Investigate and explain any discrepancy.

The lead orchestrator exclusively owns changes to the canonical test baseline, generated database types and migration sequencing. Preserve the C1 authorization hardening and all previously certified Core functionality.

## 4. Mandatory account-closure safeguards

Verify staging execution remains manual-only; production-target refusal fails closed; missing, invalid or mismatched environment configuration fails closed; `CLOSURE_NOTICE_ENVIRONMENT` is explicitly validated; purge remains disabled; no destructive closure operation can be triggered accidentally; staging schedules remain inactive; existing production workflow configuration is not modified or invoked; no private `app` schema exposure is introduced; no service-role credentials are exposed to the frontend, logs or repository; and existing tenant authorization, billing, closure and audit boundaries remain intact.

Do not configure live environment secrets, deploy Edge Functions, invoke closure endpoints or activate workflows.

## 5. Independent review and certification

Use the established multi-agent execution model, with no more than three concurrent specialist agents and a designated lead orchestrator. Assign independent security and regression review of the integrated candidate.

Run the full applicable canonical certification suite, including test inventory reconciliation, static analysis and type checking, relevant Edge Function validation, authorization and environment-isolation regression tests, native PostgreSQL migration replay and concurrency checks, guarded staging build, and full applicable GitHub Verify certification on the exact final candidate.

Do not weaken tests, bypass gates or substitute earlier lineage certification for certification of the integrated candidate. Record actual results, exact candidate SHA, CI run identifiers, migration inventory, artifact hashes and unresolved limitations.

## 6. Separate billing-webhook remediation

Preserve the high-severity staging billing-webhook failure finding as a separate work package. Do not incorporate speculative webhook fixes into C2.

Prepare a bounded remediation plan covering historical HTTP 500 failures, event claim and failure-recording paths, public RPC wrapper runtime compatibility, Stripe customer and subscription mapping, event idempotency and retry behavior, safe diagnostic observability, Stripe-to-Pevvy billing projection reconciliation, and controlled sandbox verification using approved synthetic events.

Do not replay historical events, initiate payments, modify subscriptions or mutate live billing records.

## 7. C1 owner UAT

Provide a concise, executable owner UAT sequence using the actual current staging UI for normal invoice issuance, duplicate live-invoice refusal, standalone credit issuance and allocation, authorized invoice replacement, concession preservation without double counting, invoice and credit-note PDF retrieval, historical document immutability, overpayment and refund workflows, deposit separation, and normal rental and customer operations.

C1 UAT may proceed independently of C2 local integration and certification. Do not deploy C2 over staging during C1 UAT.

## 8. Documentation and evidence

Save this directive at `Roadmap/Prompts/PEVVY_C2_INTEGRATION_AND_CERTIFICATION_PROMPT_20261221.md`.

Save the execution report at `Roadmap/Reports/PEVVY_C2_INTEGRATION_AND_CERTIFICATION_REPORT_20261221.md`, independent review at `Roadmap/Reports/PEVVY_C2_INDEPENDENT_SECURITY_AND_REGRESSION_REVIEW_20261221.md`, billing plan at `Roadmap/Reports/PEVVY_BILLING_WEBHOOK_REMEDIATION_PLAN_20261221.md`, and focused UAT guide at `Roadmap/Reports/PEVVY_C1_OWNER_UAT_GUIDE_20261221.md`.

Update the authoritative Master Roadmap, Feature Tracker, Owner Decision Register and Core Product execution checkpoint. Preserve historical evidence while making current status unambiguous. Distinguish assessed, approved, implemented, integrated, certified, deployed and owner-accepted states.

Keep sensitive operational evidence outside Git in the established restricted evidence directory, with a verified SHA-256 manifest. Do not include secrets or unnecessary personal information.

## 9. Final handback

Return the exact C2 candidate identity and integration result; actual test and migration inventories; independent review findings; certification results; remaining C2 deployment prerequisites; focused C1 owner UAT instructions; separate webhook remediation plan; exact saved documentation and evidence paths; and outstanding owner decisions required for later Core development.

Stop at the certification boundary. C2 staging deployment, account-closure activation, purge execution, billing mutations, production access and Marketing/Broker resumption are not authorized.
