# Pevvy Marketing M0A Audit and Architecture Report

Date: 2026-12-05
Execution branch: `marketing/m0-project2-execution-20261205`
Scope: local, read-only application audit and documentation. No application source was modified during M0A.

## Verdict

M0A implementation gate: **PASS WITH VALIDATION LIMITATION**.

The marketing website is part of the primary Vite/React SaaS application. Its source, route boundary, homepage components, pricing integration, public navigation, and existing SEO files are identified. The safe M0B approach is to add a small, data-driven country-marketing layer beside the existing homepage and to leave the homepage, pricing, auth, billing, tenant isolation, and authenticated workflows unchanged.

The local baseline verification run produced 3,795 passing tests and two Vitest worker-start errors for `src/features/help/help-search.test.tsx` and `src/pages/auth/SignUpPage.test.tsx`. Because the command exited with code 1, this is recorded as a validation limitation and must not be represented as a clean full-suite pass. No production or staging validation was attempted.

## Evidence boundary

| Evidence | Status | Notes |
|---|---|---|
| Canonical M0 Version 2.1 prompt | VERIFIED | `Roadmap/Prompts/MARKETING_M0_INTERNATIONAL_FOUNDATION_V2.1.md`; SHA-256 recorded in the governance report and supersession register. |
| Superseded prompt archive | VERIFIED | `Roadmap/Prompts/Archive/Marketing/MARKETING_M0_V2.0_SUPERSEDED.txt`; hash matches the original source prompt. |
| Repository and branch state | VERIFIED | Isolated branch from `main` at `fbbfe38`; protected primary checkout was not changed. |
| Application source | VERIFIED | Vite + React + TypeScript application in `src/`. |
| Local tests/build | PARTIAL | Full verify reached tests; test worker errors prevented an unconditional pass. Build was not reached by the chained command. |
| Staging/production parity | UNVERIFIED | Outside this execution scope; no deployment, remote inspection, or publication occurred. |

## Audit matrix

| Component | Source path | Evidence status | Finding | Recommended action |
|---|---|---|---|---|
| Application framework | `package.json`, `vite.config.ts` | VERIFIED | Vite, React 19, TypeScript, React Router 7, Tailwind 4, TanStack Query, and Supabase are used. | Reuse the existing stack. |
| Application structure | `src/`, `supabase/`, `public/` | VERIFIED | Marketing and authenticated product code share one application and build. | Keep the country layer inside this application. |
| Marketing homepage | `src/pages/marketing/MarketingHomePage.tsx` | VERIFIED | Signed-out `/` renders the existing marketing page through the auth boundary. | Preserve the homepage and its headline/CTA during M0. |
| Public routing | `src/app/routes/AppRouter.tsx`, `src/app/routes/paths.ts` | VERIFIED | Public help, booking, legal, auth entry points, and `/` are defined; authenticated routes remain behind guards. | Add country routes without weakening existing guards. |
| Rendering strategy | `src/app/routes/AppRouter.tsx` | VERIFIED | Marketing homepage is lazy-loaded; the app is built as a static Vite bundle. | Use route-level rendering in the current client router. |
| Header/navigation | `src/pages/marketing/components/MarketingHeader.tsx` | VERIFIED | Existing section anchors, sign-in link, and primary CTA are shared between desktop/mobile menus. | Reuse only where country pages require it; do not redesign the homepage. |
| Footer | `src/pages/marketing/components/MarketingFooter.tsx` | VERIFIED | Help, auth, legal, and product attribution links are present. | Reuse with an optional country-directory extension later. |
| Hero and product overview | `Hero.tsx`, `ProductMocks.tsx` | VERIFIED | Existing hero and dashboard/rental illustrations are componentized. | Reuse approved visuals; do not create a parallel design system. |
| Product sections | `StorySections.tsx`, `FeatureGrid.tsx`, `Differentiation.tsx` | VERIFIED | Existing homepage covers rental lifecycle, scheduling, performance, agency operations, modules, and differentiators. | Compose country content around reusable section primitives. |
| Pricing | `src/features/marketing/api.ts`, `queries.ts`, `renderable-pricing.ts`, `PricingSection.tsx` | VERIFIED | Public pricing is fetched from the `pricing` function, fails closed, and renders only complete plans. Local tests assert `$59`, `$119`, `$199` tier values. | Reuse the existing pricing section/data path; no pricing or Stripe changes. |
| FAQ | `src/pages/marketing/components/Faq.tsx` | VERIFIED | Existing FAQ is data-driven and includes tenant isolation, double-booking, import/export, and contract claims. | Reuse only claims that pass the claims register. |
| Registration/login destinations | `PrimaryCta.tsx`, `MarketingHeader.tsx`, `MarketingFooter.tsx` | VERIFIED | Public CTAs target `/sign-up`; sign-in targets `/sign-in`; authenticated users can open `/`. | Keep these destinations stable. |
| SEO metadata | `index.html` | PARTIAL | Static English metadata, robots `index, follow`, title and description exist; no canonical or locale-specific metadata is present. | Add route-aware metadata in M0B. |
| Sitemap | `public/sitemap.xml` | PARTIAL | Static sitemap currently lists help URLs only; it omits `/` and all future country URLs. | Add a filtered, deterministic marketing sitemap source in M0B. |
| Robots | `public/robots.txt` | VERIFIED/PARTIAL | Allows crawling and points at `https://pevvy.io/sitemap.xml`; no country-state rules exist yet. | Keep public draft/noindex controls explicit and testable. |
| Canonical/hreflang | Repository search and `index.html` | MISSING | No canonical, hreflang, or x-default implementation was found. | Implement only for approved, public country-language variants. |
| Analytics | Repository search | UNVERIFIED/MISSING | No marketing analytics provider integration was found in the inspected source. | Define KPI sources and instrumentation ownership before adding analytics. |
| Deployment configuration | `vite.config.ts`, `CLAUDE.md` | PARTIAL | Vite outputs static `dist/`; comments identify Hostinger as the serving target, but live deployment parity was not verified. | Keep deployment and cache changes outside local M0. |

## Homepage preservation and component reuse

| Existing component | Source path | Reusable | Required adaptation |
|---|---|---|---|
| Homepage shell | `src/pages/marketing/MarketingHomePage.tsx` | No, preserve | Do not replace or route the existing homepage through country data. |
| Header and CTA | `src/pages/marketing/components/MarketingHeader.tsx`, `PrimaryCta.tsx` | Yes | Accept optional directory/current-country context only if it does not change homepage output. |
| Hero/product mock | `Hero.tsx`, `ProductMocks.tsx` | Yes | Country page supplies validated copy and approved visual selection. |
| Rental lifecycle stories | `StorySections.tsx` | Yes | Map country content to the same section shape; no unsupported claims. |
| Module grid | `FeatureGrid.tsx` | Yes | Use existing module labels and evidence-backed descriptions. |
| Differentiators | `Differentiation.tsx` | Conditional | Include only claims marked VERIFIED or explicitly qualified. |
| Pricing section | `PricingSection.tsx` | Yes | Use the existing public pricing payload; do not hard-code or alter prices. |
| FAQ | `Faq.tsx` | Conditional | Reuse existing supported questions; country-specific FAQ requires claim evidence. |
| Footer | `MarketingFooter.tsx` | Yes | Add country-directory links only in the country template/navigation helper, not as a homepage redesign. |

## Claims register

Evidence below is intentionally lightweight; it is not an exhaustive authenticated-product audit.

| Claim area | Existing source/evidence | Status for new country content | Boundary |
|---|---|---|---|
| Rentals and contracts | `StorySections.tsx`, rental routes/tests, contract PDF tests | VERIFIED | Preserve wording tied to the tested rental/contract flow. |
| Calendar and availability | `StorySections.tsx`, calendar tests, booking tests | VERIFIED | Do not add stronger guarantees than existing behavior supports. |
| Vehicles/fleet | `FeatureGrid.tsx`, vehicle routes/tests | VERIFIED | Use existing fleet terminology. |
| Customers/drivers | `FeatureGrid.tsx`, customer/rental source and tests | VERIFIED | Avoid legal or identity-verification claims. |
| Payments/deposits | `FeatureGrid.tsx`, billing/rental tests | QUALIFIED | Do not claim accounting, settlement, or invoice accuracy without dedicated evidence. |
| Expenses/financing/reports | `FeatureGrid.tsx`, feature tests | QUALIFIED | Existing modules are advertised; financial accuracy remains a separate evidence gate. |
| GPS tracking | `FeatureGrid.tsx`, GPS source/tests | QUALIFIED | Must retain the requirement for a compatible tracking provider. |
| Tenant isolation | `Faq.tsx`, authorization/RLS tests | QUALIFIED | Keep the existing database-enforcement wording; no new jurisdictional privacy claims. |
| Role-based team access | `FeatureGrid.tsx`, permissions tests | QUALIFIED | Do not expand into compliance or workforce claims. |
| Double-booking prevention | `Faq.tsx`, rental/calendar/database tests | QUALIFIED | Requires the existing qualified evidence; no absolute marketing expansion. |
| Pricing and trial | `PricingSection.tsx`, pricing tests, public pricing contract | VERIFIED for existing page | Preserve `$59/$119/$199` policy and runtime source; no pricing audit or Stripe modifications. |

## Safe M0B architecture

1. Add a typed country registry with exactly 30 entries, each initially `DRAFT` and with no publishable content implied by its existence.
2. Validate country configuration at build/test time; reject duplicate slugs, invalid ISO identifiers, missing language/default metadata, and unsupported publication states.
3. Add a reusable country landing template that composes existing marketing primitives and receives validated content rather than arbitrary JSX.
4. Add English routes at `/car-rental-software/{country-slug}`. Reserve `/{language-code}/car-rental-software/{country-slug}` for an explicitly approved language variant; language and country are separate fields.
5. Add route-aware metadata, canonical, hreflang, and x-default generation. Draft, preview, disabled, and non-approved language variants must remain non-public and noindex with `X-Robots-Tag` support where the serving layer permits it.
6. Generate sitemap entries and directory/navigation links only for approved published variants. The registry is not a publication mechanism.
7. Keep pricing, auth, billing, tenant isolation, customer data, and authenticated routes outside the country-template data path.

## Boundaries and open gates

- Local implementation is authorized after this M0A report and the roadmap/architecture documents are present.
- No country page may be published during M0.
- No staging or production deployment, DNS, cache purge, analytics account, or Stripe change is authorized by this execution.
- Owner acceptance, language-specific approval, compliance review, and production publication remain pending.
- The baseline worker-start errors must be rechecked during M0C; a clean local build and relevant focused tests are required before claiming unconditional local completion.

