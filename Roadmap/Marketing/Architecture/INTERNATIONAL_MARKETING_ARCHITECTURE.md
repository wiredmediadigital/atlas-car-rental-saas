# International Marketing Architecture

Status: M0A architecture; implementation begins in M0B only.

## Architectural decision

International marketing pages remain in the primary Vite/React application. They use the existing React Router, Tailwind, marketing components, and static Vite build. A country page is a validated data projection of the existing marketing design, not a second frontend or a separate design system.

The existing `/` homepage remains unchanged during M0. Authenticated routing, billing, pricing retrieval, tenant isolation, customer data, and product workflows remain outside the country-marketing boundary.

## Route model

Canonical English route:

```text
/car-rental-software/{country-slug}
```

Reserved localized route:

```text
/{language-code}/car-rental-software/{country-slug}
```

The country slug identifies the market; the language code identifies the content language. They must not be conflated. An English country page is not automatically approved for a translated route.

Each route resolves through a single registry lookup:

```text
request path
  -> language/country parser
  -> validated registry entry
  -> publication-state and language-approval check
  -> country landing template
  -> route metadata/canonical/hreflang
```

Unknown slugs, invalid language-country combinations, `DRAFT`, review-stage, approved-but-unpublished, `SUSPENDED`, `ARCHIVED`, and unapproved language variants must not render as public indexable pages. Direct requests must resolve to the application’s not-found behavior or an explicitly non-public preview behavior; they must never silently fall back to another country.

## Registry contract

M0B should create a typed registry with exactly 30 country entries. The shape should include:

```ts
type CountryPublicationState = 'DRAFT' | 'CONTENT_REVIEW' | 'TECHNICAL_VALIDATION' | 'COMMERCIAL_REVIEW' | 'APPROVED' | 'PUBLISHED' | 'SUSPENDED' | 'ARCHIVED'

interface CountryMarketingConfig {
  countryCode: string
  countrySlug: string
  countryName: string
  defaultLanguage: string
  supportedLanguages: string[]
  languageVariants: Record<string, { seo: CountrySeo; content: CountryContent }>
  publicationState: CountryPublicationState
  approvedLanguages: string[]
  title: string
  description: string
  keywords: string[]
  sections: CountryMarketingSections
  complianceOwner: string
  contentOwner: string
  lastReviewedAt: string
}
```

The registry must be data-only and validated. No entry is public merely because it is present. `approvedLanguages` is separate from `supportedLanguages`; translation support does not equal publication approval. Language-specific content and SEO live in `languageVariants`; the default language may use the base content and SEO fields. The M0 implementation uses the eight-state lifecycle `DRAFT`, `CONTENT_REVIEW`, `TECHNICAL_VALIDATION`, `COMMERCIAL_REVIEW`, `APPROVED`, `PUBLISHED`, `SUSPENDED`, and `ARCHIVED`; it rejects direct `DRAFT` to `PUBLISHED` transitions.

## Template composition

The country template should reuse:

- existing brand/wordmark and CTA components;
- existing product mock/illustration components where the claim and alt text remain accurate;
- the existing feature, story, differentiator, pricing, FAQ, and footer primitives;
- existing public pricing retrieval and renderable-plan logic.

Country content supplies validated title, description, section copy, keyword metadata, and approved links. It does not supply prices, Stripe identifiers, tenant data, authenticated navigation, or arbitrary executable components.

## SEO and publication controls

Metadata must be generated from the resolved route and include:

- title and description;
- one canonical URL for the exact approved language-country variant;
- `hreflang` links only for approved variants;
- `x-default` pointing to the approved English route when one exists;
- `robots` and equivalent `X-Robots-Tag` policy for non-public states;
- deterministic social metadata derived from the same route data.

Sitemap and country-directory helpers must filter on `publicationState === 'PUBLISHED'` and language approval. They must exclude drafts, review-stage entries, approved-but-unpublished entries, suspended entries, archived entries, unapproved translations, and unknown routes. Cache invalidation must be explicit in the local acceptance matrix; no new cache infrastructure is authorized.

## Content and claims boundaries

Country copy may reuse evidence-backed existing claims. It must retain the qualified GPS-provider requirement and must not introduce unsupported promises about compliance, tax, legal requirements, payment accuracy, settlement, or local market performance. Pricing remains the existing runtime source and policy: `$59`, `$119`, and `$199`; no pricing or Stripe modifications are part of M0.

## Ownership and approval

Content owner: product/marketing owner.

Language approval: language-specific reviewer or product owner; it is required separately for each translated variant.

Compliance owner: product owner coordinates local legal/compliance review; engineering does not infer country legal compliance from a registry entry.

Engineering owner: validates schema, routing, publication controls, metadata, sitemap filtering, tests, and build output.

No owner acceptance, staging approval, production approval, or publication is implied by local implementation.

