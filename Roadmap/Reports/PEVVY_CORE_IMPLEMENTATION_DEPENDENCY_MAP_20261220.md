# PEVVY Core Implementation Dependency Map — 2026-12-20

This is a planning aid derived from existing specialist reports and independent-review corrections. Arrows mean “must precede or be coordinated with”; they do not grant implementation authority.

## Dependency graph

```text
Fresh owner release clearance + recovery/isolation ─► C1 invoice authorization

C2 account-closure lineage integration is a separate release track.
It neither depends on C1 nor is a prerequisite to C1.

Owner decisions DRA A1-A11 ─┐
Deposit decisions B1-B4 ────┼─► one canonical convert_booking_lead owner
Public Booking decisions ───┘               │
                                            ▼
                          composed identity/deposit/booking implementation
                                            │
                                            ├─► DR-A lifecycle enforcement
                                            └─► public lead conversion UAT

75-feature IDs + privacy decisions ─► frontend preserves unknown values ─►
                                      enum + SQL projection privacy filter ─► UI/CSV UAT

Authoritative rental/deposit/document facts + guided owner decisions ─►
                               four-stage derived workflow (advisory first if approved)

DR-D owner acceptance ─► WP8 metric definitions ─► reporting implementation
Security-key custody + audit retention ─► two-phase MFA design/implementation
Edge threat findings + typecheck contract ─► quality-gate rollout
Service-key custody + operator model ─► Platform Administration design
Catalogue licensing/scope ─► global vehicle catalogue ─► vehicle intelligence/duplication
```

## Package-level dependencies and gates

| Package | Depends on | Shared contracts / collision risks | Owner decision and evidence gate |
|---|---|---|---|
| C1 invoice hardening | Current staging identity, recovery, isolation, exact candidate. | Private `app.assign_invoice_number` grant remains needed by three invoker callers; revoke authenticated is not viable. C1 is standalone one-function migration. | Fresh release request; after application read-only verify predicate, owner/search_path/grants, one-live invoice and caller modes; non-force promotion exact candidate. |
| C2 account closure | Preserve closure isolation lineage; environment/project-ref purge guard; test baseline. | Shared baseline and notice function; separate from C1. Two closure functions held out. `CLOSURE_NOTICE_ENVIRONMENT` denotes email environment but is not an adequate project-ref purge guard (IR-10). | A separate C2 report snapshot describes candidate `08d0adf` as 210 migrations / 277 files / 5,687 tests. A later integration checkpoint records 304 files / 6,230 tests as the closure merge baseline against C1. These are different snapshots and have not been reconciled into a current C2 certification. Recheck candidate, migration inventory, baseline and tests before any C2 integration or release. |
| P0 deposit integrity | Current effective trigger/function definitions; native PG tests. | Protect `deposit_held_minor` on INSERT/UPDATE; ensure derived amount checks; no direct write bypass. Conversion policy still separate. | Owner implementation authorization; verify DB catalog + behavior, not migration text alone. |
| DR-A identity | Owner A1–A11; effective trigger/RPC matrix; customer privacy/exports. | Does not work if lead conversion creates a new customer each time. Avoid restricted reason in exported customer_directory Notes. Customer + driver + reassignment gate. | 11 Tier-1, 6 schema-shaped; explicit answer on matching, telephone, authorization and conversion API; cross-tenant/concurrency tests. |
| Deposits/Commercial P1/P2 | B1–B4 policy; P0 integrity; customer resolver. | `convert_booking_lead` has legacy and taxed branches; both need coherent deposit facts. Deposit provenance/freeze point and satisfaction cannot be inferred from `deposit_minor` alone. | Agency default vs hierarchy, freeze, collection/waiver, settlement arithmetic. Do not add checkout gate from report recommendation. |
| Public Booking | existing public projection/lead form; approved recipient and privacy. | Preserve lead-not-reservation. Conversion helper collides with DR-A and deposit. Public equipment projection must filter tracking/dash camera in SQL. | Owner-approved test recipient, form/confirmation policy and conversion sequencing; public request never reveals restricted status. |
| Fleet history | Assignment provenance, current `rentals.vehicle_id`, pickup/return facts. | Prior assignment records only reliable from activation/backfill date; exclude `superseded_before_pickup`; do not claim complete pre-lineage history. | Owner confirms DEMO-003/RNT-00002 case and draft-contract visibility (OD-2)/history scope (OD-3). |
| Equipment expansion | IDs and public exposure reviewed; frontend compatibility before enum migration. | Enum ADD VALUE one-way; UI normalization currently risks dropping unknown values. CSV aliases need canonical precedence guard. One migration contains 75 IDs plus restricted public projection. | D1 canonical IDs, privacy set; tests cover round-trip/CSV/sort/filter/public projection; deployment sequence protects existing values. |
| Guided workflow | authoritative rental, driver, deposit, invoice/agreement and return facts; owner decision on mandatory criteria. | Derive; no separate workflow status/table. `confirmed_at` differs across conversion branches. No money gate on physical return; WP9 correction records are not checklist state. | D2/OD-1/OD-3 and IR-3; advisory vs mandatory; actual owner acceptance. |
| Document Integrity | Existing invoice/agreement snapshot/render/credit contracts; C1/C2 financial contracts. | `pdf_sha256` write-protection question and immutable snapshot boundaries; historical doc behavior. Avoid second document model. | Define exact integrity claims; tests against issue/void/replace/history; rendered PDF inspection; no destructive historical rewrite. |
| WP8 | DR-D accepted financial metrics and owner-approved definitions; MP-026 ledgers. | Use server-authoritative ledgers and tax facts, not UI recalculation. Deposits separate. | Resolve accounting decisions; no implementation while GATED. |
| MFA two-phase recovery | Auth and audit contract, security event retention. | Account closure currently purges `security_events`; operation/audit continuity requires explicit retention answer. Service key custody docs conflict. | Owner chooses custody, operation phases, failure semantics and purge/retain; implement separate release with recovery tests. |
| Edge quality gate | Identify exact runtime dependencies and current deployed function versions. | Deno functions are not covered by current TS/lint includes; shared checked helper is preferable to a false-good gate. R-23 `gps-provider` URL/token risk precedes deployment. | Decide advisory Deno checks first; fix actual discarded-error/security defects; no deployment until certified. |
| Platform Administration | Security-key custody and isolated operator identity/authorization. | No platform route today; browser service-role prohibited; cross-tenant read must be explicit and audited. C1 private schema invariant remains. | PA-00/PA-02/PA-09 decisions, two-operator approval, Deno gate; separate owner authorization. |
| Global Vehicle Catalogue | Licensing/source research and make/model/year data agreement. | No global catalogue exists; only makes/models/year may have permissive sources; trim/spec data not found under open licensing. | Approve jurisdiction, data provenance/freshness and permitted fields. |
| Vehicle duplication / intelligence | Catalogue decisions and immutable financial/customer boundaries. | Copy durable vehicle features only as approved; do not duplicate assignments, documents, payments, deposits or lifecycle history. | Agree scope/field-copy semantics; independent tests and owner UAT. |

## Shared-file ownership and release serialization

- Lead owns migration timestamps/order, `scripts/test-baseline.json`, generated database types, canonical inventory, Master Roadmap/Feature Tracker, shared release manifests and staging slot.
- One code owner must integrate every change to `public.convert_booking_lead` (DR-A, Commercial P1, Public Booking). Never land independent `CREATE OR REPLACE` bodies sequentially without composing all branches.
- Equipment enum expansion and customer conversion share risk with application normalization/projections; protect write compatibility in deployment order.
- Account closure and C1 are separate release candidates. Do not co-promote merely because both are on Core Security roadmap.
- Independent review and QA must verify each integration candidate; assessment-agent reports are not test evidence.


## 2026-12-21 reconciliation additions

Add a deposit-integrity package for confirmed F1 (protect derived deposit-held balance on direct writes) and F3/INS (prevent direct INSERT of active/checked-out rental state). This is a narrow forward-only database change with native PostgreSQL role, atomicity and concurrency coverage; it does not depend on the unresolved commercial F2 deposit policy. Audit existing authorized insert/payment-sync callers before implementation.

Add a separate UI-only Core Rental UX item for the mixed-basis replacement notice and Optional Products catalogue layout direction. It depends on existing authoritative invoice, product and tax contracts and must not introduce another pricing/settlement engine. Both UX sub-items remain proposed, not authorized or implemented.

## 2026-12-21 — Accelerated release and parallel development dependency update

### Corrected Wave 1 release

The original Wave 1 candidate `0583840d3fa539ea22942ee8b1b92e547571e876` cannot be promoted independently after the service-role GUC spoof finding. The corrected standalone release candidate is `476f6e1ab2cd1bfd436d03b000722ce2993398fa`, with ordered migrations `20270101100000_wave1_deposit_integrity.sql` then `20270102100000_wave1_nested_derived_guard.sql`. Both require exact checksums, 218-migration replay, exact-SHA remote CI and new release manifest. This candidate may be promoted only after fresh recovery, writer, isolation, migration and deployment gates; this directive does not authorize staging promotion or hosted migration.

### Expenses dashboard

Expenses is a separate candidate. Existing branch `codex/wave2-expenses` at `62bfa429c346a92e3ea614e60357a7e7995dabb8` is based on the uncorrected Wave 1 ancestor. The accelerated completion branch must begin at the corrected guard source, bring forward only the Expenses change and its justified test-inventory update, and recertify the resulting exact source. It must not be added to the Wave 1 release candidate. Data contracts must remain authoritative and currency-separated; no new aggregate accounting model or write path.

### Billing webhook

Webhook remediation is a third independently releasable candidate based on deployed staging source, not on Wave 1 or Expenses. Reproduce wrapper and ledger failure paths with disposable data, then include only evidence-supported handler/RPC fixes. Maintain `app` as private and public wrapper boundaries; preserve signature, event idempotency, environment and tenant isolation. No replay, hosted billing mutation or Edge Function deployment is authorized.

### Serialization and policy boundaries

The three branches may develop in parallel, but one release owner must serialize any eventual staging slot. Wave 1 database promotion and frontend compatibility form one release sequence; Wave 2 and webhook changes require separate candidate certification and separate deployment authorization. Commercial decisions for automatic deposits, eligibility/DNR, international telephone capture and booking conversion remain unresolved and block only behavior that depends on them. C2 remains separate; Marketing and Broker remain on hold; production is unauthorized.

## 2026-12-21 — commercial policy dependency update

W2-D, W2-E, W2-I/W2-P and W2-G policies are now approved; this supersedes prior pending-policy language. Deposit and eligibility foundations may proceed in parallel on corrected Wave 1 lineage; phone/identity follows the eligibility/customer-resolution contract; public conversion depends on W2-D, W2-E and W2-I and must use one composed RPC contract. W2-G reason, audit, access and export protections accompany W2-E. Agency closure retention/deletion remains explicitly deferred, not an implied policy. No deployment authority is implied.

## 2026-12-22 UTC — Wave 1 remote certification checkpoint

Corrected Wave 1 candidate `476f6e1ab2cd1bfd436d03b000722ce2993398fa` has exact-SHA remote Verify `50955877998` PASS (304 files/6,237 tests; native PG 9/75; static; guarded build 222 files, hash `f07561b532093da07d2804fb7d945031d45dff012ebe34af4ffdfa1b12a9e935`). It remains on its candidate branch. The remote staging source remains `2c4def...`; read-only site check is positive, but migration parity and current operational recovery/writer gates are unverified. This is not staging release authorization.
