# Product Vision and Architecture

This document describes the existing architecture Claude should extend. It is a map, not authorization to redesign or expand the product.

## Product and engineering principles

PEVVY is a simple, clean, international vehicle-rental operations SaaS. It should solve real agency workflow and financial problems without growing a second operating system around the existing one. Owner preferences are consistent: short, compact workflows; progressive disclosure; explicit lifecycle and financial meaning; reuse of components, RPCs, ledgers, document adapters, and policies; no automatic repricing or speculative financial behavior; no duplicate engines. Automated tests, staging deployment, authenticated owner acceptance, and formal closure are separate states.

`DESIGN.md` is authoritative for surface tokens, typography, layout, component reuse, Lucide icon use, accessibility, responsive behavior, and financial presentation. Current theme support is light only. Do not claim dark-mode support. Use existing Lucide icons semantically, with text for important meaning and accessible names for icon-only controls.

## Frontend structure

- **Runtime:** Vite, React 19, TypeScript, Tailwind CSS 4. The package scripts and dependencies are in `package.json`.
- **App composition:** `src/main.tsx`, `src/App.tsx`, `src/app/providers/AppProviders.tsx`. The app checks guarded environment configuration before creating the Supabase client and mounts providers/error boundary.
- **Routing:** React Router 7, routes defined lazily in `src/app/routes/AppRouter.tsx`; guards in `src/app/routes/guards.tsx`; route names in `paths.ts`. Protected routes require the appropriate auth, organization, permission, and second-factor state.
- **Domain organization:** `src/features/<domain>/` holds API functions, query hooks, schemas, types, domain helpers, components, and tests. `src/pages/` composes screens. `src/components/ui/` and `src/components/layout/` are reusable UI and shell primitives.
- **Server state:** TanStack React Query. Feature `queries.ts` files own cache keys, invalidation, and async operations. APIs use the shared typed client in `src/lib/supabase/client.ts`; do not place independent financial calculations in React components.
- **Forms:** React Hook Form/Zod where established, with local state for compact controls in some dialogs. Shared field, input, select, dialog, button, alert and empty-state components live under `src/components/ui/`.
- **Documents:** React PDF adapters/renderers are in the relevant feature, e.g. `src/features/invoices/invoice-document.tsx` and `src/features/rentals/contract-document.tsx`; API/data adapters build immutable snapshot input. Renderer tests are not equivalent to actual rendered-PDF visual acceptance.

## Supabase, auth, tenancy and authorization

Supabase PostgreSQL is the business source of truth. Ordered forward-only migration files are in `supabase/migrations/`; integration tests are in `supabase/tests/`; true multi-session concurrency tests use independent PostgreSQL connections from `concurrency/`. PGlite-backed migration tests are useful but do not prove real independent transaction concurrency.

The PostgREST exposure boundary is `public` and `graphql_public`; `app` is private. `public` contains exposed business tables/RPC wrappers/views. `app` holds authorization helpers, private ledgers/provenance, quote tables, and internal functions. RLS, grants, explicit function grants, tenant-scoped references, and SECURITY DEFINER RPC authorization work together. SECURITY DEFINER functions must use fixed `search_path` and explicit actor/tenant/role/billing checks. Never rely on a hidden button as authorization. Never grant service-role authority to browser code.

Authentication uses Supabase Auth, persisted PKCE sessions, required second-factor checks and terms acceptance. Active organization membership and role are enforced by database helpers, notably `app.is_org_member`, `app.has_min_role`, `app.billing_may_write`, and `app.billing_require_write`. Roles are owner, admin, manager and staff; exact action boundaries are in `src/lib/authz/permissions.ts` and the corresponding RLS/RPC migrations. Billing restriction can block writes independent of UI permission.

Tenant ownership is explicit on business rows (`organization_id`) with compound foreign keys where appropriate. Treat client-supplied org IDs as untrusted. Data reads and mutations must use current organization context and the backend must independently verify membership and role. Account closure is an explicit, ordered purge contract in `app.organization_purge_tables()`; new tenant tables must be considered there and covered by purge tests or a clear cascade.

## Rental and fleet operations

`rentals`, `rental_line_items`, vehicle availability/assignment records, drivers and lifecycle RPCs form the operating model. Rental creation, confirmation, checkout/handover, check-in/return, completion, cancellation/no-show, extension, rescheduling, repricing and vehicle substitution are existing server operations. Prefer these operations over direct table writes. Lifecycle status, actual return time, assigned vehicle, maintenance and driver conflict facts are authoritative database facts.

Vehicle availability is computed against scheduled/committed rental periods, actual custody/overdue state and maintenance restrictions. Avoid client-side availability truth. Existing vehicle assignment lifecycle and maintenance integration must remain intact. Standard rental agreement supports one vehicle; do not reintroduce withdrawn active swapping or multi-vehicle rentals.

Rental duration uses `public.rental_billable_days` and existing exact started-24-hour billing semantics, time zone conversion, and lifecycle boundaries. Do not clamp dates or invent a period calculation. Negotiated base hire is preserved unless staff explicitly select repricing. In early handover, “keep agreed hire” preserves the agreed total; “reprice” uses an explicitly accepted daily rate. Vehicle catalogue rate is reference-only in that dialogue.

## Pricing, optional products and tax

`rental_line_items` is the single rental charge ledger. Its amount and reversal relationships are authoritative; exact whole-line reversal invariants prevent duplicate or partial unauthorized reversals. Optional Products extend this line ledger rather than creating a second product invoice or pricing engine.

Optional product catalog tables are `public.optional_products` and `public.optional_product_taxes`; each selected product is frozen in `public.rental_line_item_optional_products` with product identity/description, lifecycle class, pricing basis, quantity, service period, unit price, currency and tax facts. `rental_line_item_tax_snapshots` preserves tax version, taxable bases, components, order, rates and amounts. New selections use current eligible catalog/tax configuration; existing lines retain frozen facts even after archival or configuration changes.

Supported pricing bases are per-day, per-rental and per-unit. Per-rental and per-unit amounts do not grow merely because duration changes. Full-duration protection is a separate explicit lifecycle class, not a new charge category. The existing `insurance` charge category is a safety boundary for manual charges too. Protection must be accepted before commencement and covers the full rental, or is declined; no active-rental activation/removal. Ordinary optional products become committed when service starts; no ordinary removal or unused-day refund after commencement/early return. New product selection during an eligible active rental is prospective only.

International tax uses agency-owned tax identities and immutable tax versions (`organization_taxes`, `organization_tax_versions`), exact rate precision in parts per million, server-side selection validation, and independent component snapshots. The browser selects tax identities, not rates or computed tax. The existing calculation path is `app.tax_component_minor` plus the rental charge RPCs; tax components are independent/non-compounding as documented in DR-B. No current-rate reconstruction of historical facts. Unsupported historical tax attribution fails closed.

## Invoices, credits, payments and deposits

Issued invoices/credit notes/contracts are immutable versioned documents built from frozen snapshots. Invoice lifecycle includes draft/issue, one-live-invoice enforcement, credit-note allocation to original lines, void constraints, and a supported replacement process. `public.invoice_ledger` is the source of document-attributable settlement; rental receipts and invoice settlement are different dimensions. Do not “fix” one by capping or recomputing the other in the UI.

DR-D adds explicit `app.rental_credit_provenance` intents: standalone obligation-reducing customer concession, replacement closure credit, charge-correction credit, and historical unknown. Only a genuine standalone concession reduces rental obligation; replacement/charge-correction credits do not create a second reduction. Payment surplus after effective obligation and existing allocations is the only refund/keep-on-account source. Original payments, invoices and tax facts remain immutable. Existing customer account credits and transfers are not new cash. Do not use a credit note to bypass a committed optional-product lifecycle rule.

Payment records and `payment_allocations` preserve payment, allocation and reversal facts. Customer cash refund is a distinct negative refund transaction; keep-on-account and transfer/application are explicit internal account movements with provenance. Security deposits are a separate liability/authorization architecture, not rental revenue or ordinary payments. Deposit-transfer rows are excluded from cash aggregates using `deposit_transfer_id`; never count a deposit deduction as a cash receipt or customer rental payment.

## External functions, billing and storage

Supabase Edge Functions under `supabase/functions/` handle subscription billing and Stripe webhooks, account closure/notices, customer messages, team invitations, pricing/billing helpers, public booking, MFA reset and GPS integrations. Database access typically uses REST/RPC with service credentials held in function secrets; deployment of function code/config is separately gated. External side effects should follow database claim/authorization checks and must not be invoked as release probes.

Pevvy SaaS subscription billing (Stripe products/subscriptions, billing entitlement and webhook event ledger) is independent of rental payments/refunds/deposits. `public.billing_webhook_events` records processing attempts/status; webhook dashboard delivery failures before database ingestion are not visible in that ledger. Do not use Stripe event replay for verification.

Storage object metadata/policies and private buckets have their own RLS boundaries. Account closure deletes in explicit order and must respect storage-object cleanup semantics. Database physical backups do not include Storage objects.

## Reporting and future work

Current Reports pages and feature queries are established operational/financial/fleet views. WP8 — Financial Reporting and Vehicle Profitability is GATED. No DR-D task authorizes report redesign or new reporting contracts. Metrics must later consume authoritative ledgers and settled tax/product snapshots, with owner-approved definitions; never create a client-side alternate settlement model.

## Deployment architecture

Local guarded staging build is `npm run build:staging` (also `npm run build`) and outputs `dist-staging`; the guard checks staging identity/indexing and disallows privileged keys. Hostinger auto-deploys branch `staging` using Vite/Node 22/npm and `npm run build`, output `dist-staging`. The served app must be checked through its actual HTML asset graph; this host can return SPA HTML for missing paths, so HTTP 200 alone is not proof a JS chunk exists. Compare named assets and content types. Staging remains `noindex`, `nofollow`, `noarchive`, and production is a separate unauthorized environment.

The approved staging project ref is `yeklucfthspvejlkffln`. Credentials must remain in approved local environment sources and must never be printed, copied to handover docs, or substituted with production values. Database migrations are forward-only; migration-first deployment can be temporarily incompatible with the prior frontend. Frontend rollback is not database rollback. Recovery, if separately approved, is to a separately named staging project from the owner-approved physical backup process; do not rewrite migration history or restore production.
