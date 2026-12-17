# Source and evidence reference index

Paths are relative to the repository root. This index points to current authorities and the key implementation surfaces; use `rg` for the current exact symbol location because line numbers shift.

## Governance and current state

| Path | Why it matters |
|---|---|
| `AGENTS.md` | Requires reading DESIGN.md and owning reusable components before user-facing changes; certify design compliance. |
| `DESIGN.md` | PEVVY tokens, typography, primitives, responsive behavior, Lucide semantics, accessibility and visual review checklist. |
| `Roadmap/RoadMapFiles/MASTER_ROADMAP.md` | Current work-package gates, sequencing and accepted/deferred decisions. |
| `Roadmap/RoadMapFiles/FEATURE_TRACKER.md` | Feature disposition and status cross-check. |
| `Roadmap/Reports/PEVVY_CORE_PRODUCT_EXECUTION_CHECKPOINT_20261209_MP026.md` | Latest Core Product execution state and historical checkpoints. |
| `Roadmap/Reports/PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md` | DR-D implementation, migrations, tests, post-restoration release checks and 17-finding register. |
| `Roadmap/Handover/Claude/` | This dated handover package; it does not replace roadmap authority. |

## Architecture entry points

| Area | Source/references | Invariants to preserve |
|---|---|---|
| Frontend framework and commands | `package.json`, `src/main.tsx`, `src/App.tsx`, `src/routes/`, `src/components/` | React/TypeScript, React Router, TanStack Query, Tailwind 4, shared UI components; guarded staging build. |
| Supabase client/API | `src/lib/supabase/`, `src/features/**/api.ts`, `src/features/**/queries.ts` | Browser uses approved public config, never service-role secrets; server/RPC is authoritative. |
| Shared form and errors | `src/lib/validation/`, `src/lib/supabase/errors.ts`, feature schemas | Zod/form parsing and domain errors should map to clear actionable feedback. SQLSTATE 23514 currently has a generic fallback; confirm actual code before changing it. |
| Rental handover and early-handover quote | `src/features/rentals/components/HandoverDialog.tsx`, `src/features/rentals/api.ts`, `src/features/rentals/queries.ts`, `supabase/migrations/20261223100000_mp026_dr_d_r4_1_early_handover_rate_quote.sql` | Explicit keep/reprice; accepted rate stored in quote; actor/tenant/expiry/fingerprint/single-use; availability and lifecycle revalidation; atomic operation; latest owner failure is unresolved. |
| Booking move / vehicle repricing / docs | `src/features/calendar/components/RescheduleDialog.tsx`, `src/features/rentals/components/SubstituteVehicleDialog.tsx`, agreement/document APIs | Negotiated price retained unless explicitly repriced; issue agreement only after intended successful facts; old versions immutable. |
| Optional Products | `src/features/optional-products/`, `src/features/rentals/`, migration `20261221100000_mp026_dr_d_r4_1_reserved_product_eligibility.sql` | Per-day/rental/unit; frozen new-selection facts; historical Reserved eligibility; prospective active service; protection/committed product locks; exact whole-line reversals. |
| Return date | `20261222100000_mp026_dr_d_r4_1_customer_actual_returned.sql`, customer activity components/RPC callers | Actual `returned_at`, tenant/role checks; never substitute scheduled end for actual evidence. |
| International tax | `supabase/migrations/20261214100000_mp026_dr_d_optional_products.sql`, `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`, MP-026 tax reports | Independent taxes, frozen tax IDs/rates/amounts and minor-unit rounding; original tax facts immutable; no fabricated historical attribution. |
| Rental financial summary | Search `FinancialOverview`, `customer_rental_obligation`, rental financial queries | Original charges, independent concessions, adjusted obligation, paid, due, customer credit and deposit must remain distinct and server-derived. |
| Credits/replacement | Search `credit note`, `replacement`, `customer_rental_obligation`; migrations `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql`, `20261218100000_mp026_dr_d_r4_invoice_concession_carry.sql` | Standalone concession reduces obligation once; replacement closure credit not customer concession; historical unknown stays unknown; unsupported attribution fails closed. |
| Payments/account credit/deposits | Search payment allocation, `keep on account`, `refund`, deposit RPCs and tests | Refund/retained credit consume only eligible surplus; internal transfers are not cash; deposit is a separate liability. |
| Agreement and PDF documents | Search `rental agreements`, `invoice`, `credit note`, React PDF/document adapters | Immutable versioned snapshots, accurate frozen taxes/lines, natural pagination accepted; visual acceptance requires rendered PDF inspection. |
| Auth/RLS/private schema | `supabase/migrations/`, especially `20261223100000...`; `app.rental_early_handover_quotes` | Tenant/actor/role/billing, restricted grants, fixed SECURITY DEFINER search paths. Private quote table RLS-off is intentional and protected by schema/ACL/RPC boundary as verified. |
| Stripe and Edge Functions | `supabase/functions/` (billing, billing-webhook, customer-messages, pricing, public-booking, team-invitations), webhook ledger migrations/tests | Do not infer invocation logs from ledger; avoid test events unless separately authorized. External effects and database authorization ordering matter. |
| Storage and account closure | `storage.objects` policies, `app.organization_purge_tables()`, account-closure RPCs | RLS and narrow policies; temporary release barriers are not permanent policy. Quote rows cascade through rental/actor FKs. |
| Build/deploy | `scripts/build-staging.mjs`, `scripts/`, `dist-staging`, staging release reports | Build requires approved public staging URL/key; no service-role config, no prod substitution, no weakened guard. Hostinger build settings are controlled externally. |
| Tests | `src/**/*.test.*`, `tests/`, `supabase/tests/`, concurrency suite, inventory guard scripts | Canonical 276/5,616 and native PG 7/52 are final recorded baseline; new behavior needs direct regression, real PG for transactional claims. |

## Key migrations

- R2 pricing and agreement sequence: `20261216100000_mp026_dr_d_r2_pricing_sequence.sql`.
- R3 customer credit intent: `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql`.
- R4 invoice concession carry: `20261218100000_mp026_dr_d_r4_invoice_concession_carry.sql`.
- R4.1 Reserved product eligibility: `20261221100000_mp026_dr_d_r4_1_reserved_product_eligibility.sql`.
- R4.1 actual return: `20261222100000_mp026_dr_d_r4_1_customer_actual_returned.sql`.
- R4.1 early-handover rate quote: `20261223100000_mp026_dr_d_r4_1_early_handover_rate_quote.sql`.

The complete current migration directory has 208 entries and observed staging parity is 208 through the final item. Use the implementation report for all earlier MP-026 migration lineage and the exact current hashes for the final three.

## Prior architectural records

Read current roadmap/checkpoint first, then consult `Roadmap/Reports/` for DR-B1/B2/B3 tax (`PEVVY_MP026_DR_B1_INTERNATIONAL_TAX_FOUNDATION_IMPLEMENTATION_REPORT.md`, `...DR_B2_CHARGE_TAX_INTEGRATION_IMPLEMENTATION_REPORT.md`, `...DR_B3_INTERNATIONAL_TAX_DOCUMENT_INTEGRATION_AND_CERTIFICATION_REPORT.md`), DR-C1 (`PEVVY_MP026_DR_C1_CREDIT_ALLOCATION_AND_REPLACEMENT_INTEGRITY_REPORT.md`, final owner policy/staging clearance), `PEVVY_INTERNATIONAL_TAX_PRODUCTS_AND_FINANCIAL_ARCHITECTURE_ASSESSMENT.md`, and `PEVVY_POST_MP026_ROADMAP_AND_ARCHITECTURE_ASSESSMENT.md`. The checked roadmap report set did not expose a standalone DR-A implementation/assessment report; the deferred state is established by the current roadmap/tracker and owner directives. Earlier reports contain historical states that later dated records supersede. Do not treat stale reports as current permission or status.
