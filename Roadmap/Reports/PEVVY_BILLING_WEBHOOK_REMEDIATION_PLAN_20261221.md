# Staging Billing Webhook Remediation Plan

**Disposition:** Separate high-severity package. It is not part of C1 or C2 and has no implementation or replay authorization.

## Confirmed evidence and limits

Owner Stripe Dashboard inspection reported PevvyStaging sandbox deliveries for `invoice.paid` and `customer.subscription.updated` returning HTTP 500 with `{"ok":false}`. One historical event showed all delivery attempts failed; another owner screenshot showed a recovered delivery. These observations do not establish current retry status or overall webhook health. The exact disable/restore timestamps are unavailable. A later read-only staging ledger snapshot had 9 rows, 0 open and 0 failure-marked, with one `invoice.paid` classified `ignored_unknown_customer`; it cannot be correlated to the owner-reported delivery failures or isolation interval. A billing projection snapshot is also not proof of agreement with current Stripe state. Do not infer an all-clear.

## Root-cause hypotheses to test

1. The event fails before durable claim/persistence because `billing_claim_webhook_event` or its public wrapper errors.
2. A processing error occurs after claim, and failure recording itself fails or rolls back.
3. A Stripe customer/subscription mapping is missing, cross-environment, or inconsistent.
4. Legacy `price.nickname` / `lookup_key` or metadata precedence maps a subscription to the wrong internal plan.
5. Event payload/API-version differences, item-level billing-period extraction, or flexible billing mode are incompatible with the deployed parser.
6. A shared sandbox event for another environment is not rejected/ignored safely.
7. Events are delivered but the subscription/invoice projection is stale or later overwritten.

These are hypotheses, not findings. Existing code routes the service client through public RPC wrappers; wrapper presence and grants do not prove successful runtime execution.

## Bounded investigation

1. Preserve available redacted Stripe Dashboard evidence and identify event IDs/timestamps only if already available; do not request more historical screenshots or payloads from the owner.
2. Reconcile known event IDs to the staging webhook ledger, claim, completion, failure, and subscription projection rows using read-only queries.
3. Inspect deployed function/version and source provenance, public wrapper and private function definitions, runtime API version, permissions, and exception paths.
4. Verify organization/customer/subscription mapping, legacy price mapping, metadata precedence, item period extraction, and flexible-billing handling on redacted/synthetic fixtures.
5. Confirm behavior for a sandbox event belonging to another environment: it must be safely rejected or ignored without cross-tenant or cross-environment mutation.
6. Add safe diagnostic categories and correlation IDs that reveal neither secrets nor customer payloads. Preserve idempotency and retry semantics.
7. Reconcile Stripe and Pevvy projections only through read-only comparisons. Do not update subscription or invoice state as part of diagnosis.

## Implementation and certification proposal

After a specific root cause is established and separately authorized, implement the smallest RPC/handler correction. Add tests for pre-claim failures, post-claim processing failures, failure-record persistence, duplicate delivery/idempotency, retry behavior, missing and legacy mappings, metadata precedence, API-version payload shape, item-level billing periods, flexible mode, cross-environment events, tenant isolation, and exact projection reconciliation. Run disposable PostgreSQL concurrency and migration tests where database behavior changes, function tests, static checks, and full GitHub Verify on the exact candidate. Use only approved synthetic sandbox events after separate authorization.

## Release gates

- Explicit authorization for code, migrations, deployment, and any synthetic event delivery.
- Verified Stripe endpoint and destination; no production endpoint or keys.
- Backups and controlled isolation appropriate to the changed write paths.
- No automatic replay of historical failures. Any replay requires a per-event reconciliation plan and separate approval.
- Post-deployment read-only ledger and projection reconciliation, followed by owner review.

No event was replayed and no payment, subscription, billing projection, webhook configuration, function, or staging migration was changed for this plan.

## 2026-12-22 — Wave 2 separation and current status

Billing webhook work remains isolated from Wave 2 commercial/Expenses integration. Candidate `e991a52e42087e41b0051731d1da61f8705f0779` has existing focused evidence of 11 files and 346 passing tests. Those tests cover local contracts and defensive failure paths; they do not establish the historical staging HTTP 500 root cause or prove staging projection consistency. Claim, apply, completion and failure-ledger persistence paths can produce failed HTTP responses. No staging event replay, billing mutation, Stripe configuration change or function deployment occurred. Continue under a separate release candidate and separate authorization; do not include speculative webhook changes in Wave 2.
