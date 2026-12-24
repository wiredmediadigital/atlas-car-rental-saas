# PEVVY Wave 1 Accelerated Implementation Directive — 2026-12-21

Implement three isolated workstreams from exact deployed C1 source 2c4def5666582f2edd61794f0aa58e9091ddb796:

1. **Financial/lifecycle:** forward-only F1/F3 guards and permanent authorization, tenant, atomicity and concurrency tests. Preserve trusted payment synchronization, reservation and authorized checkout. Do not implement F2 deposit policy.
2. **Core Rental UX:** responsive Optional Products card catalogue; authoritative like-for-like invoice replacement notice; compact advisory four-stage rental lifecycle indicator derived from existing records only.
3. **Billing webhook:** evidence-based local remediation and tests for confirmed claim, processing and persistence defects. Preserve signature, tenant/environment, retry and idempotency semantics. Do not replay historical Stripe events, mutate hosted billing, change Stripe configuration or deploy an Edge Function.

The lead owns migration order, generated types, canonical test baseline, shared files, roadmap and integration. Workstream candidates must remain isolated and based on C1 until their exact dependencies are reviewed. Preserve the divergent integration/master-roadmap and certified C2 candidate; do not merge unrelated lineage or activate/deploy C2.

Follow AGENTS.md and DESIGN.md. Use test-first changes, targeted suites during implementation, then full canonical certification, real PostgreSQL migration/concurrency verification, static analysis and guarded staging build for integrated candidates. Produce responsive screenshots only from actual synthetic browser fixtures. Keep app, database and Edge Function release units distinct where required.

No staging migrations/promotion, Stripe event replay/configuration change, Edge deployment, account-closure activation, production access, Marketing/Broker work or unrelated implementation is authorized.
