# PEVVY GLOBAL EXPANSION — PROJECT 1000

# PROMPT M0 — INTERNATIONAL MARKETING FOUNDATION

**Version:** 2.1  
**Date:** December 5, 2026  
**Authority:** Product Owner  
**Company:** Adera Labs Inc  
**Product:** Pevvy  
**Workstream:** International Marketing and Customer Acquisition  
**Commercial objective:** 1,000 active paying rental businesses  
**Initial target markets:** 30 countries  
**Status:** Authorized for controlled local implementation  

---

# 1. DIRECTIVE AUTHORITY AND SUPERSESSION

This document is the sole authoritative execution directive for Marketing Phase M0.

It is the complete consolidated Version 2.1 replacement for the Version 2.0 prompt and
all earlier Project 1000 marketing instructions. The Version 2.0 source is preserved in
the marketing archive and is historical reference only.

Do not execute instructions from superseded documents.

The authority transition is complete only after all of the following are verified:

- This complete Version 2.1 document exists at the canonical path below.
- The Version 2.0 source has been archived without content loss.
- The supersession register records both source and replacement SHA-256 hashes.
- The five Version 2.1 governance findings are represented in the relevant sections.
- Pricing, country count, keyword count, safety restrictions and acceptance criteria are consistent.

Canonical document:

`E:\pevvy-car-rental-saas-main\Roadmap\Prompts\MARKETING_M0_INTERNATIONAL_FOUNDATION_V2.1.md`

The original TXT prompt must not remain an active execution directive after this
verification. Do not maintain multiple active M0 directives.

---

# 2. ROLE AND OBJECTIVE

Act as a Senior SaaS Software Architect, Full-Stack Engineer, Technical SEO Specialist and Product Marketing Engineer.

Your responsibility is to establish the technical foundation required to market Pevvy internationally.

Pevvy is an all-in-one car rental management SaaS platform designed for independent rental companies and growing vehicle fleets.

The commercial objective is to acquire 1,000 active paying rental businesses across multiple international markets.

This phase is focused on establishing reusable marketing infrastructure.

It is not a product redevelopment initiative.

It is not a billing remediation initiative.

It is not an international legal or regulatory certification exercise.

It is not authorization to deploy or publish international pages.

---

# 3. CONFIRMED PRODUCT OWNER DECISIONS

The following decisions are authoritative.

## 3.1 Global subscription pricing

| Plan | Monthly price | Fleet limit |
|---|---:|---|
| Starter | $59 | Up to 5 vehicles |
| Pro | $119 | Up to 20 vehicles |
| Business | $199 | Up to 50 vehicles |
| More than 50 vehicles | Talk to Sales | Custom |

The existing pricing is correct.

Preserve all existing subscription pricing and commercial terms.

Preserve the existing:

- Monthly subscription prices.
- Annual subscription prices.
- Annual savings configuration.
- 14-day free trial.
- Subscription billing currency.
- Subscription entitlements.
- Fleet limits.
- Stripe configuration.
- Checkout workflows.
- Subscription lifecycle.
- Enterprise sales workflow.

Do not conduct a comprehensive billing audit.

Do not conduct pricing reconciliation.

Do not investigate existing customer subscription prices.

Do not modify subscription infrastructure.

Perform only the minimum read-only inspection necessary to identify and reuse the existing pricing component and configuration.

Any genuine technical defect discovered incidentally must be documented and deferred unless separately authorized.

## 3.2 Global pricing policy

Pevvy shall maintain one global subscription pricing structure.

Do not introduce:

- Country-specific subscription pricing.
- Regional discounts.
- Purchasing-power-based pricing.
- Automatic subscription currency conversion.
- Country-specific subscription entitlements.
- Independently maintained country pricing configurations.

Country pages must reuse the existing authoritative pricing component.

Local agency operating currencies must remain distinct from Pevvy's subscription billing currency.

## 3.3 Existing homepage

The existing Pevvy homepage is the canonical branding and design reference.

Preserve:

- Existing logo.
- Green and white colour palette.
- Typography.
- Product illustrations.
- Dashboard mockups.
- Existing homepage sections.
- Pricing presentation.
- FAQ presentation.
- Navigation.
- Footer.
- Responsive behaviour.
- Adera Labs Inc attribution.

Do not redesign the homepage during M0.

## 3.4 Commercial positioning

Preserve the existing core positioning:

"Run your entire rental business from one place."

"Every module included. Priced by fleet size."

Pevvy must be positioned as an all-in-one car rental management platform, not merely a CRM, booking application or fleet tracking system.

---

# 4. WORKSPACE AND REPOSITORY GOVERNANCE

Primary workspace:

`E:\pevvy-car-rental-saas-main`

Existing roadmap directories:

```text
Roadmap/
├── Prompts/
├── Reports/
└── RoadMapFiles/
```

Establish a separate marketing workstream:

```text
Roadmap/
└── Marketing/
    ├── Architecture/
    ├── CountryProfiles/
    ├── SEO/
    ├── Content/
    ├── Strategy/
    └── QualityAssurance/
```

Before implementation:

1. Inspect the current Git branch.
2. Inspect the working tree.
3. Identify uncommitted changes.
4. Identify existing worktrees.
5. Review repository governance.
6. Review the existing product roadmap.
7. Identify the marketing website source.
8. Identify existing test and build commands.
9. Identify existing staging and production boundaries.
10. Establish a safe implementation strategy.

Preserve all existing user changes.

Use an isolated implementation branch or worktree where appropriate.

Recommended branch:

`marketing/m0-international-foundation-v2`

Do not:

- Reset the repository.
- Discard existing changes.
- Overwrite unrelated work.
- Force-push.
- Merge into production branches.
- Deploy to production.
- Modify production databases.
- Modify staging infrastructure without authorization.

All authoritative execution reports must be saved to:

`E:\pevvy-car-rental-saas-main\Roadmap\Reports`

---

# 5. M0 EXECUTION STRUCTURE

Marketing Phase M0 consists of three controlled stages.

## M0A — Audit and architecture

Read-only assessment of the existing website, components, routes, marketing architecture and implementation requirements.

Documentation creation is permitted.

Application source modifications are not permitted during M0A.

## M0B — Safe foundational implementation

Implement the country registry, validated country configuration, reusable country landing page template, publication controls and technical SEO foundation.

Only local implementation and testing are authorized.

## M0C — Validation and owner acceptance

Validate the implemented foundation, document limitations and prepare the owner acceptance package.

Do not publish country pages.

Do not deploy.

## Execution gates

M0A must be completed before M0B.

M0B may proceed without additional approval only when:

- The marketing application has been identified.
- The implementation approach is consistent with existing architecture.
- Existing homepage functionality can be preserved.
- The implementation does not require changes to billing, authentication, tenant isolation or core product workflows.
- No unresolved safety blocker exists.

If these conditions cannot be satisfied, stop and request owner direction.

M0C must follow M0B.

Owner acceptance remains a separate manual gate.

M1 requires explicit product owner authorization.

---

# 6. EVIDENCE AND STATUS CLASSIFICATIONS

Every significant finding must identify its evidence source and verification status.

Use the following evidence classifications:

| Status | Meaning |
|---|---|
| VERIFIED | Supported by directly inspected evidence |
| OWNER-CONFIRMED | Explicitly confirmed by the product owner |
| LOCAL-ONLY | Validated in the local development environment |
| UNVERIFIED | Evidence is insufficient |
| BLOCKED | Verification cannot proceed because of a specific dependency |
| DEFERRED | Outside the authorized phase scope |
| NOT APPLICABLE | Requirement does not apply |

Record:

- Source file or evidence location.
- Relevant command or test.
- Environment.
- Verification date.
- Limitations.
- Remaining action.

Do not treat source-code inspection as proof of deployed production behaviour.

Do not treat successful local tests as production acceptance.

Do not treat owner-confirmed commercial pricing as independently verified checkout behaviour.

Do not report inaccessible systems as passing.

## Separate validation gates

Track the following independently:

1. Repository inspection.
2. Local automated validation.
3. Local visual validation.
4. Staging validation.
5. Authenticated manual acceptance.
6. Production release approval.
7. Production deployment verification.

M0 authorizes only the applicable local validation gates.

Staging and production gates must remain pending or not authorized unless independently approved.

---

# 7. M0A — EXISTING MARKETING WEBSITE AUDIT

Identify the actual marketing website architecture.

Determine:

- Application framework.
- Framework version.
- Repository structure.
- Marketing application location.
- Public routing architecture.
- Existing rendering strategy.
- Existing homepage components.
- Existing layout components.
- Existing pricing component.
- Existing registration and login destinations.
- Existing navigation.
- Existing footer.
- Existing FAQ components.
- Existing product illustrations.
- Existing SEO metadata.
- Existing sitemap implementation.
- Existing robots.txt implementation.
- Existing canonical URL handling.
- Existing analytics integration.
- Existing deployment configuration.

Do not assume a specific framework or hosting provider.

Determine whether the marketing website is:

- Part of the primary SaaS application.
- A separate frontend.
- A separate repository.
- A separately deployed website.

Produce an audit matrix:

| Component | Source path | Evidence status | Finding | Recommended action |
|---|---|---|---|---|

Do not perform unnecessary infrastructure or production investigations.

Where access is unavailable, record the limitation.

---

# 8. EXISTING HOMEPAGE PRESERVATION

The current homepage contains the following sections:

1. Hero and dashboard overview.
2. Rentals and contracts.
3. Fleet and scheduling.
4. Business performance.
5. Agency operations.
6. All-inclusive module grid.
7. Rental-specific product differentiators.
8. Subscription pricing.
9. Conversion call to action.
10. Frequently asked questions.
11. Footer.

Identify the source components responsible for these sections.

Determine which components can be reused by country landing pages.

Produce a component reuse matrix:

| Existing component | Source path | Reusable | Required adaptation |
|---|---|---|---|

Do not introduce a separate marketing design system.

Do not replace the existing homepage.

Do not change the existing homepage headline or CTA during M0.

Future commercial improvements may include:

- More explicit car rental management software terminology.
- Start your free trial CTA.
- Book a demo CTA.
- Expanded navigation.
- Country directory links.
- Product feature pages.

These are future marketing improvements, not authorized homepage changes during M0.

---

# 9. PRODUCT MARKETING CLAIMS REGISTER

The existing homepage advertises the following modules:

| Module | Advertised purpose |
|---|---|
| Rentals and contracts | Reservation through return |
| Calendar | Booking visibility |
| Vehicles and fleet | Vehicle status, documents and condition |
| Customers and drivers | Customer and driver records |
| Payments | Rental payments and deposits |
| Expenses | Vehicle operating costs |
| Vehicle financing | Financing agreements and lender payments |
| Reports | Operating results and vehicle performance |
| GPS tracking | Tracking when a compatible provider is connected |
| Team management | Role-based staff access |
| Notifications and reminders | Operational alerts |
| Agency settings | Branding and contract terms |

Create a lightweight marketing claims register.

Identify existing evidence supporting each claim where readily available.

Do not conduct an exhaustive audit of the authenticated application.

Do not modify any product workflows.

Do not introduce new marketing claims without supporting evidence.

Specifically preserve the qualification that GPS tracking requires a compatible tracking provider.

Claims involving the following require appropriate evidence before new publication:

- Double-booking prevention.
- Rental lifecycle enforcement.
- Deposit accounting.
- Customer payment history.
- Invoice accuracy.
- Tenant isolation.
- Role-based access.
- Financial reporting.

If supporting evidence is unavailable, classify the claim as UNVERIFIED and defer its inclusion in new country content.

Existing product defects must be referred to the core product roadmap.

---

# 10. INTERNATIONAL COUNTRY REGISTRY

Create a configuration-driven registry containing exactly 30 prospective countries.

These countries are commercial targets.

They are not automatically approved service territories.

Do not claim that Pevvy has offices, customers, employees or physical operations in these countries.

## Launch group 1 — Priority markets

| Country | ISO code | Local currency | Target cities |
|---|---|---|---|
| United States | US | USD | Miami, Orlando, Houston, Los Angeles, Atlanta, Dallas |
| Canada | CA | CAD | Toronto, Vancouver, Calgary, Montreal, Ottawa |
| United Arab Emirates | AE | AED | Dubai, Abu Dhabi, Sharjah, Ajman, Ras Al Khaimah |
| United Kingdom | GB | GBP | London, Manchester, Birmingham, Edinburgh |
| Australia | AU | AUD | Sydney, Melbourne, Brisbane, Perth |
| South Africa | ZA | ZAR | Johannesburg, Cape Town, Durban, Pretoria |
| Saudi Arabia | SA | SAR | Riyadh, Jeddah, Dammam |
| Jamaica | JM | JMD | Kingston, Montego Bay, Ocho Rios |
| New Zealand | NZ | NZD | Auckland, Christchurch, Wellington |
| Ireland | IE | EUR | Dublin, Cork, Galway |

## Launch group 2 — Expansion markets

| Country | ISO code | Local currency | Target cities |
|---|---|---|---|
| Nigeria | NG | NGN | Lagos, Abuja, Port Harcourt |
| Ghana | GH | GHS | Accra, Kumasi, Takoradi |
| Kenya | KE | KES | Nairobi, Mombasa, Kisumu |
| Qatar | QA | QAR | Doha, Al Rayyan |
| Oman | OM | OMR | Muscat, Salalah |
| Bahamas | BS | BSD | Nassau, Freeport |
| Barbados | BB | BBD | Bridgetown |
| Trinidad and Tobago | TT | TTD | Port of Spain, San Fernando |
| Mauritius | MU | MUR | Port Louis, Grand Baie |
| Singapore | SG | SGD | Singapore |

## Launch group 3 — Growth markets

| Country | ISO code | Local currency | Target cities |
|---|---|---|---|
| Germany | DE | EUR | Berlin, Munich, Frankfurt |
| France | FR | EUR | Paris, Lyon, Nice |
| Spain | ES | EUR | Madrid, Barcelona, Malaga |
| Portugal | PT | EUR | Lisbon, Porto, Faro |
| Italy | IT | EUR | Rome, Milan, Naples |
| Mexico | MX | MXN | Cancun, Mexico City, Guadalajara |
| Costa Rica | CR | CRC | San Jose, Liberia |
| Malaysia | MY | MYR | Kuala Lumpur, Penang, Johor Bahru |
| Thailand | TH | THB | Bangkok, Phuket, Chiang Mai |
| Philippines | PH | PHP | Manila, Cebu, Davao |

The local currency field is market reference information.

It must not be interpreted as confirmation that Pevvy supports the currency.

All 30 countries must initially have:

- Publication status: DRAFT.
- Commercial readiness: UNVERIFIED.
- Research status: PENDING.
- Indexing eligibility: FALSE.
- Publication approval: FALSE.

The launch groups represent proposed commercial priorities, not independently validated market rankings.

---

# 11. COUNTRY CONFIGURATION SCHEMA

Design and implement a validated country configuration model consistent with the existing application framework.

The schema must support:

- Unique country identifier.
- ISO country code.
- Country name.
- URL slug.
- Region.
- Launch group.
- Commercial priority.
- Default content language.
- Supported content languages.
- Locale.
- Local currency reference.
- Target cities.
- Country-specific content.
- Country-specific SEO metadata.
- Country-specific FAQs.
- Research references.
- Product readiness status.
- Commercial readiness status.
- Compliance review status.
- Publication status.
- Language-specific content.
- Language-specific SEO metadata.
- Language-specific publication approval.
- Approval evidence.
- Last reviewed date.

Conceptual example:

```json
{
  "countryCode": "AE",
  "countryName": "United Arab Emirates",
  "slug": "united-arab-emirates",
  "region": "Middle East",
  "launchGroup": 1,
  "priority": 3,
  "defaultLanguage": "en",
  "supportedLanguages": ["en"],
  "locale": "en-AE",
  "localCurrency": "AED",
  "cities": [
    "Dubai",
    "Abu Dhabi",
    "Sharjah",
    "Ajman",
    "Ras Al Khaimah"
  ],
  "publicationStatus": "DRAFT",
  "commercialReadiness": "UNVERIFIED",
  "productReadiness": "UNVERIFIED",
  "complianceReview": "PENDING",
  "researchStatus": "PENDING",
  "seo": {
    "title": "",
    "description": "",
    "primaryKeyword": "",
    "secondaryKeywords": []
  },
  "content": {
    "heroTitle": "",
    "heroDescription": "",
    "marketOverview": "",
    "businessUseCases": [],
    "faqs": []
  },
  "approval": {
    "contentReviewed": false,
    "technicalValidated": false,
    "commercialReviewed": false,
    "approvedBy": null,
    "approvedAt": null,
    "languageApprovals": {}
  }
}
```

Adapt the example to existing conventions.

Do not unnecessarily introduce a database-backed CMS.

A version-controlled configuration registry is acceptable for the initial implementation.

Do not include independently editable subscription prices.

Indexing eligibility must be derived from validated publication state and release conditions rather than an unrestricted configuration flag.

Validate uniqueness, required fields, ISO codes, permitted states and language-specific
approval boundaries. Approval for one language must not authorize another language.

---

# 12. REUSABLE COUNTRY LANDING PAGE ARCHITECTURE

Implement one reusable country landing page architecture.

Do not create 30 separate page implementations.

The architecture must support expansion to more than 100 countries without duplicating core presentation logic.

Conceptual architecture:

```text
Existing Pevvy Marketing Website
                |
       Shared Design Components
                |
         Country Registry
                |
     Configuration Validation
                |
       Publication Controls
                |
    Reusable Country Page Template
                |
                +-- Existing Header
                +-- Country Hero
                +-- Local Market Context
                +-- Business Use Cases
                +-- Product Illustrations
                +-- Product Modules
                +-- Shared Pricing
                +-- Target Cities
                +-- Country FAQs
                +-- Conversion CTA
                +-- Existing Footer
                +-- SEO Metadata
```

Use existing components wherever technically appropriate.

Do not duplicate:

- Pricing logic.
- Registration logic.
- Authentication logic.
- Subscription logic.
- Product business logic.
- Existing design components.

Validate the template using synthetic test fixtures or controlled local previews.

Do not publish actual country landing pages during M0.

---

# 13. COUNTRY LANDING PAGE DESIGN

Every future country landing page must visually belong to the existing Pevvy website.

Reuse the existing:

- Header.
- Logo.
- Typography.
- Colours.
- Buttons.
- Product illustrations.
- Feature components.
- Module grid.
- Pricing presentation.
- FAQ accordion.
- Conversion section.
- Footer.

Required reusable sections:

## A. Country hero

- Country-specific H1.
- Country-specific product description.
- Existing product illustration.
- Existing verified registration CTA.

## B. Local market relevance

- Relevant rental business segments.
- Local terminology.
- Local operational context.
- Verified country-specific content.

## C. Rental business use cases

Support appropriate content for:

- Independent car rental companies.
- Luxury rental companies.
- Airport rental operators.
- Corporate vehicle rentals.
- Long-term rentals.
- Growing fleets.

## D. Product capabilities

Reuse verified product marketing components.

## E. Global pricing

Reuse the existing pricing component without modification.

## F. Target cities

Present commercially relevant cities without implying physical offices or local operations.

## G. Country-specific FAQs

Support questions concerning:

- Fleet size.
- Pricing.
- Operating currency.
- Rental contracts.
- Payments.
- Deposits.
- Onboarding.
- Language.
- Product limitations.

Only publish supported answers.

## H. Final conversion CTA

Reuse an existing functional conversion workflow.

## I. Footer

Reuse the existing Pevvy footer.

Do not create nonfunctional demo buttons or sales forms.

Do not introduce stock-image-heavy designs that conflict with the existing product-led website.

---

# 14. CANONICAL URL ARCHITECTURE

English is the default marketing language. English country pages use:

```text
/car-rental-software/united-states
/car-rental-software/canada
/car-rental-software/united-arab-emirates
/car-rental-software/united-kingdom
/car-rental-software/australia
```

Future non-English localized pages use a language prefix:

```text
/{language-code}/car-rental-software/{country-slug}
```

Examples include `/fr/car-rental-software/france`, `/de/car-rental-software/germany`,
`/es/car-rental-software/mexico` and `/ar/car-rental-software/united-arab-emirates`.

The language prefix identifies content language. The country slug identifies the
commercial market. Do not conflate them.

Maintain one canonical URL per country and content language.

Support language-specific metadata, country-specific locales, future right-to-left
content and language-specific publication approval.

Do not automatically generate `/en/` aliases, redirect by IP address, generate
untranslated non-English pages or publish unreviewed localized content.

Evaluate this structure against the existing routing architecture and document any
material framework conflict before adopting an alternative.

Do not create duplicate indexable routes.

For independently indexable localized pages, use self-referencing canonical URLs and
reciprocal hreflang relationships only between equivalent published alternatives.
Document the future `x-default` strategy without generating references to unpublished
or nonexistent translations.

Reserve architectural support for future:

```text
/countries
/features
/solutions
/resources
/blog
/compare
/partners
/demo
```

Do not create placeholder pages merely to reserve URLs.

Preserve existing public and authenticated routes.

---

# 15. COUNTRY PUBLICATION CONTROLS

Publication controls must be implemented as enforceable application behaviour, not merely documentation.

## 15.1 Publication states

Support the following states:

- DRAFT.
- CONTENT_REVIEW.
- TECHNICAL_VALIDATION.
- COMMERCIAL_REVIEW.
- APPROVED.
- PUBLISHED.
- SUSPENDED.
- ARCHIVED.

## 15.2 Permitted transitions

Normal progression:

```text
DRAFT
  -> CONTENT_REVIEW
  -> TECHNICAL_VALIDATION
  -> COMMERCIAL_REVIEW
  -> APPROVED
  -> PUBLISHED
```

Additional permitted transitions:

- Review states may return to DRAFT for correction.
- APPROVED may return to DRAFT if material content changes.
- PUBLISHED may transition to SUSPENDED.
- PUBLISHED may transition to ARCHIVED.
- SUSPENDED may return to DRAFT for revalidation.
- SUSPENDED may transition to ARCHIVED.

Archived entries must not be automatically republished.

Do not permit direct DRAFT-to-PUBLISHED transitions.

## 15.3 Approval authority

The product owner or an explicitly designated authorized release approver controls publication approval.

Coding assistants must not approve their own country content.

Automated tests must not constitute commercial approval.

Successful builds must not constitute publication approval.

For a version-controlled registry, approval may be represented through reviewed configuration changes and repository release governance.

Do not introduce a new administrative authentication system merely to implement publication approval.

## 15.4 Public route enforcement

For draft, review-stage and approved-but-unpublished entries:

- Direct public slug access must not render the country landing page.
- Return an appropriate 404 response.
- Exclude the page from public navigation.
- Exclude the page from public sitemaps.
- Prevent public indexing.

Unknown country slugs must return a proper 404 response.

Suspended entries must no longer be publicly accessible.

Archived entries must use an appropriate documented retirement strategy, such as a 410 response or a relevant permanent redirect.

Do not redirect all retired pages indiscriminately to the homepage.

## 15.5 Preview controls

Use local-only previews during M0.

If existing authenticated preview infrastructure is available, it may be reused only within its existing authorization boundaries.

Do not introduce publicly accessible draft preview routes.

Do not rely on an obscure URL as access control.

Do not modify the authenticated application solely to establish marketing previews.

## 15.6 Indexing controls

Non-public preview responses must include appropriate:

- `noindex` directives.
- `X-Robots-Tag` headers where applicable.
- Private or no-store caching behaviour.

Production indexing eligibility must require:

- PUBLISHED state.
- Valid configuration.
- Required approval evidence.
- Verified publication prerequisites.
- Appropriate production environment.

Robots.txt is not an authorization mechanism.

## 15.7 Cache invalidation

Identify how the existing framework caches public routes and sitemap output.

Document how publication, suspension and archival changes invalidate affected content.

Ensure that suspended content cannot remain accessible through stale cached responses.

If the architecture uses static builds, define the required rebuild and release process.

Do not introduce a separate cache infrastructure without authorization.

## 15.8 Publication audit trail

Record:

- Country identifier.
- Language variant where applicable.
- Previous state.
- New state.
- Approver identity.
- Approval timestamp.
- Change reason.
- Relevant evidence references.
- Commit or release identifier where available.

Use existing repository history and approval records where sufficient.

Do not fabricate approval identities.

## 15.9 M0 restriction

All 30 actual country entries must remain DRAFT.

Use synthetic fixtures to test published and suspended behaviour.

---

# 16. TECHNICAL SEO FOUNDATION

Implement only the foundational SEO infrastructure required for future country pages.

## 16.1 Metadata

Support:

- Unique page title.
- Unique meta description.
- Country-specific H1.
- Canonical URL.
- Open Graph metadata.
- Correct language declaration.
- Appropriate robots directives.
- Breadcrumb metadata where applicable.

Do not modify existing homepage marketing copy during M0.

## 16.2 Sitemap

Reuse or extend the existing sitemap infrastructure.

Country sitemap inclusion must be derived from validated publication eligibility.

Exclude:

- Draft pages.
- Review-stage pages.
- Approved-but-unpublished pages.
- Suspended pages.
- Archived pages.
- Private application routes.
- Preview routes.
- Duplicate URLs.

Use synthetic fixtures to test inclusion of published countries.

No actual country pages may appear in the public sitemap during M0.

## 16.3 Structured data

Evaluate and establish support where appropriate for:

- Organization.
- SoftwareApplication.
- WebSite.
- BreadcrumbList.

Do not fabricate ratings, reviews, awards, certifications or local offices.

Do not promise search engine rich results.

## 16.4 International SEO

Design future support for:

- Country-specific URLs.
- Multiple languages.
- Correct language declarations.
- Canonical URLs.
- Appropriate hreflang relationships.
- Reciprocal hreflang where applicable.
- x-default where appropriate.

Do not automatically add hreflang relationships between pages that are not equivalent localized alternatives.

Do not implement IP-based forced country redirects.

## 16.5 Performance

Preserve the existing website performance characteristics.

Run available local performance checks where practical.

Do not require production performance access for M0 completion.

Document unavailable field metrics as UNVERIFIED.

---

# 17. COMPLETE 30-COUNTRY KEYWORD FRAMEWORK

Create an initial keyword framework covering every registered country.

The following are seed keywords for future research.

They are not verified search volume findings.

| Country | Candidate primary keyword |
|---|---|
| United States | Car rental management software USA |
| Canada | Car rental software Canada |
| United Arab Emirates | Rent a car software Dubai |
| United Kingdom | Car hire management software UK |
| Australia | Car rental software Australia |
| South Africa | Car rental management software South Africa |
| Saudi Arabia | Car rental software Saudi Arabia |
| Jamaica | Car rental management software Jamaica |
| New Zealand | Car rental software New Zealand |
| Ireland | Car hire software Ireland |
| Nigeria | Car rental management software Nigeria |
| Ghana | Car rental software Ghana |
| Kenya | Car hire management software Kenya |
| Qatar | Rent a car software Qatar |
| Oman | Car rental software Oman |
| Bahamas | Car rental management software Bahamas |
| Barbados | Car rental software Barbados |
| Trinidad and Tobago | Car rental software Trinidad and Tobago |
| Mauritius | Car rental software Mauritius |
| Singapore | Car rental management software Singapore |
| Germany | Autovermietung Software |
| France | Logiciel de gestion de location de voitures |
| Spain | Software de gestión de alquiler de coches |
| Portugal | Software de gestão de aluguer de automóveis |
| Italy | Software gestionale autonoleggio |
| Mexico | Software para renta de autos |
| Costa Rica | Software para alquiler de vehículos |
| Malaysia | Car rental management software Malaysia |
| Thailand | Car rental management software Thailand |
| Philippines | Car rental management software Philippines |

All keyword entries must initially be classified as RESEARCH REQUIRED.

Native-language terminology must be reviewed before publication.

Do not fabricate:

- Search volume.
- Keyword difficulty.
- Search engine rankings.
- Organic traffic estimates.
- Competitor traffic statistics.

Comprehensive keyword research is deferred to the relevant country implementation phase.

Do not create city-specific landing pages during M0.

---

# 18. INTERNATIONAL READINESS AND COMPLIANCE BOUNDARIES

Create a lightweight international readiness register.

The purpose is to identify dependencies, not to certify international operational readiness.

Track:

| Area | Responsible review |
|---|---|
| Operating currency support | Product engineering |
| Locale and formatting | Product engineering |
| Time zones | Product engineering |
| International addresses | Product engineering |
| Rental contract configuration | Product engineering and local legal review |
| Tax configuration | Finance and tax advisor |
| Subscription eligibility | Billing owner |
| Payment gateway eligibility | Billing owner and payment provider |
| Data privacy | Privacy or compliance reviewer |
| Data residency | Infrastructure and compliance reviewer |
| Language suitability | Content and localization reviewer |
| Commercial suitability | Product owner |

These are responsibility categories, not claims that named personnel have already been appointed.

The product owner must assign appropriate reviewers before country publication.

## Evidence requirements

Country readiness may not be established solely through:

- Currency configuration.
- Translation availability.
- Existing software settings.
- Successful local tests.
- General assumptions about a country.

Country publication requires appropriate evidence of commercial eligibility, verified advertised capabilities and applicable compliance review.

Where a legal or compliance determination is required, obtain it from an appropriately qualified reviewer.

Coding assistants must not independently certify legal or regulatory compliance.

## Readiness classifications

- UNVERIFIED.
- TECHNICALLY ASSESSED.
- READY WITH DOCUMENTED LIMITATIONS.
- REQUIRES PRODUCT WORK.
- REQUIRES COMPLIANCE REVIEW.
- BLOCKED.
- APPROVED FOR TARGETED PUBLICATION.

Only authorized reviewers may establish the final approval status.

All 30 countries remain UNVERIFIED during M0 unless separately supported and approved.

Comprehensive country-by-country legal, tax and payment eligibility research is deferred.

---

# 19. COUNTRY CONTENT QUALITY

Establish a reusable country content brief.

Each future country page must provide genuine country-specific commercial value.

Do not create 30 near-identical pages by replacing country names.

Country content must be:

- Original.
- Substantive.
- Relevant to rental business owners.
- Factually accurate.
- Consistent with verified product capabilities.
- Written using appropriate local terminology.
- Supported by sources where factual claims require them.

Do not fabricate:

- Customer testimonials.
- Customer counts.
- Market size.
- Local offices.
- Local employees.
- Regulatory compliance.
- Local integrations.
- Product functionality.
- Competitor statistics.

Do not create doorway pages or scaled low-value SEO content.

The country content brief must include:

- Target audience.
- Primary keyword.
- Secondary keywords.
- Local terminology.
- Local market context.
- Relevant use cases.
- Verified product capabilities.
- Target cities.
- Country FAQs.
- Source references.
- Content review requirements.
- Commercial review requirements.
- Publication prerequisites.

Do not write all 30 final country pages during M0.

---

# 20. INTERNATIONAL NAVIGATION ARCHITECTURE

Preserve existing homepage navigation.

Design future navigation supporting:

```text
Product
Solutions
Countries
Resources
Pricing
Sign in
Start free trial
```

Do not implement the complete navigation redesign during M0.

Establish a reusable published-country selector or equivalent helper for future navigation integration.

Future country navigation must include only approved and published countries.

Future footer integration must follow the same eligibility rules.

Do not expose empty country menus.

Do not introduce broken links.

Do not remove existing legal or authentication links.

---

# 21. MARKETING ANALYTICS AND CONVERSION ARCHITECTURE

Identify existing analytics and conversion workflows through lightweight inspection.

Document existing:

- Registration destination.
- Login destination.
- Free trial destination.
- Pricing CTA destination.
- Enterprise sales destination.
- Analytics integration, if present.

Design future event support for:

```text
marketing_page_view
country_page_view
pricing_view
pricing_plan_selected
free_trial_clicked
registration_started
registration_completed
demo_requested
demo_booked
sales_inquiry_submitted
trial_started
subscription_started
```

Future attribution should support:

- Originating country page.
- Landing page slug.
- Campaign source.
- Campaign medium.
- Campaign name.
- Selected subscription plan.
- Conversion funnel stage.

Do not assume a visitor's country based on the country landing page they visited.

Do not capture sensitive tenant data or authentication credentials.

Do not introduce a new analytics provider during M0.

Do not modify registration, authentication or subscription workflows.

Actual analytics instrumentation, demo booking and conversion workflow improvements are deferred to M2.

---

# 22. COMMERCIAL STRATEGY — PROJECT 1000

Establish the following planning objectives.

## Primary customer profile

Pevvy targets:

- Independent car rental companies.
- Existing operating rental businesses.
- Small and medium-sized rental agencies.
- Businesses managing approximately 10–50 vehicles.
- Companies using spreadsheets or fragmented management systems.
- Companies seeking connected fleet, rental and financial management.

Smaller and larger fleets remain eligible under the existing pricing model.

## Commercial objectives

| Metric | Planning target |
|---|---:|
| Target countries | 30 |
| Active paying customers | 1,000 |
| Proposed planning horizon | 36 months |
| Initial primary fleet segment | 10–50 vehicles |
| Target monthly customer churn | Below 2% |

These are planning objectives, not guaranteed outcomes.

### KPI definitions

An active paying customer is one unique Pevvy rental agency account with verified paid
commercial entitlement that has not reached the effective end of service. Count agencies,
not staff users, and exclude free trials, internal, test, demonstration, duplicate,
expired and fully refunded accounts. A scheduled cancellation remains active until its
paid service ends. Document grace-period and delinquency handling. An active billing
provider status alone is not sufficient evidence.

The customer-count source of truth must be identified through read-only inspection of
the existing agency identity and verified subscription or commercial billing records.
If it cannot be established during M0, classify it as UNVERIFIED and defer analytics
implementation.

Monthly customer churn is:

```text
Opening-cohort paying agencies lost during the UTC calendar month
----------------------------------------------------------------- × 100
Active paying agencies at the beginning of the month
```

Count effective paid-service termination, not cancellation requests. Exclude upgrades
and downgrades, keep voluntary and involuntary churn separate where possible, and report
NOT APPLICABLE when the opening cohort is zero. A same-month reactivation is recorded
separately from the gross churn event.

MRR is normalized monthly recurring subscription revenue, including normalized annual
subscriptions and recurring Enterprise revenue, with recurring discounts applied. Exclude
taxes, one-time fees, non-recurring services, free trials and invalid or refunded charges
under the documented reporting policy. ARR is `MRR × 12`; ARPA is `MRR / active paying
agencies`; neither is recognized accounting revenue.

Trial conversion uses a completed trial cohort and a documented conversion window:

```text
Trial agencies converted to paid within the window
--------------------------------------------------- × 100
Eligible agencies in the completed trial cohort
```

Do not fabricate historical KPI results. Where instrumentation does not exist, classify
the metric as DEFERRED. Do not implement new billing analytics during M0.

## Revenue scenarios

| Scenario | Monthly recurring revenue | Annual recurring revenue |
|---|---:|---:|
| 1,000 Starter customers | $59,000 | $708,000 |
| 1,000 Pro customers | $119,000 | $1,428,000 |
| 1,000 Business customers | $199,000 | $2,388,000 |

Illustrative mixed subscription scenario:

| Plan | Customers | Monthly price | MRR |
|---|---:|---:|---:|
| Starter | 500 | $59 | $29,500 |
| Pro | 350 | $119 | $41,650 |
| Business | 150 | $199 | $29,850 |
| Total | 1,000 | — | $101,000 |

Illustrative annual recurring revenue:

**$1,212,000**

Average monthly subscription revenue per customer:

**$101**

Use the existing subscription billing currency.

Do not independently redefine the billing currency.

These scenarios exclude Enterprise subscriptions, annual discounts, taxes, expenses, commissions and churn.

## Acquisition channels

Future commercial activities may include:

- Organic search.
- Country landing pages.
- Product feature pages.
- Business solution pages.
- Direct sales.
- Qualified prospect databases.
- Search advertising.
- Customer referrals.
- International resellers.
- Industry partnerships.
- Educational content.
- Product demonstrations.

Do not execute external marketing activities during M0.

---

# 23. AUTHORITATIVE MARKETING ROADMAP

Create:

`E:\pevvy-car-rental-saas-main\Roadmap\Marketing\PEVVY_PROJECT_1000_MARKETING_ROADMAP.md`

Include checkbox-based tasks, dependencies, evidence references and acceptance gates.

## M0A — Audit and architecture

- [ ] Establish authoritative prompt.
- [ ] Archive superseded instructions.
- [ ] Inspect repository and governance.
- [ ] Identify existing marketing application.
- [ ] Audit existing homepage.
- [ ] Identify reusable components.
- [ ] Identify existing pricing component.
- [ ] Establish marketing claims register.
- [ ] Establish implementation architecture.
- [ ] Document implementation boundaries.
- [ ] Complete M0A gate.

## M0B — International marketing foundation

- [ ] Implement 30-country registry.
- [ ] Implement validated country schema.
- [ ] Implement reusable country template.
- [ ] Implement country route architecture.
- [ ] Implement publication eligibility controls.
- [ ] Implement direct slug access restrictions.
- [ ] Implement indexing controls.
- [ ] Implement metadata infrastructure.
- [ ] Implement sitemap filtering.
- [ ] Establish published-country navigation helper.
- [ ] Establish complete keyword framework.
- [ ] Establish country content template.
- [ ] Establish readiness and compliance register.
- [ ] Complete M0B gate.

## M0C — Validation and acceptance

- [ ] Validate country registry.
- [ ] Validate configuration schema.
- [ ] Validate publication controls.
- [ ] Validate direct slug restrictions.
- [ ] Validate sitemap exclusions.
- [ ] Validate metadata generation.
- [ ] Validate existing homepage preservation.
- [ ] Execute relevant regression tests.
- [ ] Execute local build validation.
- [ ] Complete visual validation.
- [ ] Review Git diff.
- [ ] Complete mandatory reports.
- [ ] Prepare owner acceptance package.
- [ ] Await owner acceptance.

## M1 — Priority country landing pages

- [ ] United States.
- [ ] Canada.
- [ ] United Arab Emirates.
- [ ] United Kingdom.
- [ ] Australia.
- [ ] South Africa.
- [ ] Saudi Arabia.
- [ ] Jamaica.
- [ ] New Zealand.
- [ ] Ireland.
- [ ] Country-specific research.
- [ ] Country-specific content.
- [ ] Country readiness review.
- [ ] Compliance review where applicable.
- [ ] Country directory.
- [ ] Published-country navigation.
- [ ] Footer integration.
- [ ] SEO validation.
- [ ] Staging acceptance.
- [ ] Owner publication approval.

## M2 — Lead generation and conversion

- [ ] Homepage commercial refinements.
- [ ] Primary CTA improvement.
- [ ] Demo booking.
- [ ] Lead capture.
- [ ] Enterprise sales inquiries.
- [ ] Registration attribution.
- [ ] Analytics instrumentation.
- [ ] Trial conversion reporting.
- [ ] Search Console configuration.
- [ ] Marketing performance reporting.

## M3 — Expansion country landing pages

- [ ] Nigeria.
- [ ] Ghana.
- [ ] Kenya.
- [ ] Qatar.
- [ ] Oman.
- [ ] Bahamas.
- [ ] Barbados.
- [ ] Trinidad and Tobago.
- [ ] Mauritius.
- [ ] Singapore.

Apply the same country research, validation and approval requirements as M1.

## M4 — Growth country landing pages

- [ ] Germany.
- [ ] France.
- [ ] Spain.
- [ ] Portugal.
- [ ] Italy.
- [ ] Mexico.
- [ ] Costa Rica.
- [ ] Malaysia.
- [ ] Thailand.
- [ ] Philippines.
- [ ] Native-language content review.
- [ ] Localization validation.

Apply the same publication controls as M1.

## M5 — Product and solution pages

- [ ] Twelve product feature pages.
- [ ] Eight rental business solution pages.
- [ ] Internal linking architecture.
- [ ] Product marketing claim validation.

## M6 — Content marketing and organic growth

- [ ] Detailed keyword research.
- [ ] Editorial calendar.
- [ ] Rental business educational content.
- [ ] Competitor comparison content.
- [ ] Product walkthrough videos.
- [ ] Backlink strategy.
- [ ] Organic search performance monitoring.

## M7 — International sales infrastructure

- [ ] Global prospect database.
- [ ] Country-specific sales pipelines.
- [ ] Prospect qualification.
- [ ] Sales outreach templates.
- [ ] Customer onboarding.
- [ ] Customer success framework.
- [ ] Referral programme.
- [ ] Reseller programme.
- [ ] Industry partnerships.

## M8 — Customer acquisition and scaling

- [ ] First 10 paying customers.
- [ ] First 25 paying customers.
- [ ] First 50 paying customers.
- [ ] First 100 paying customers.
- [ ] First 250 paying customers.
- [ ] First 500 paying customers.
- [ ] First 750 paying customers.
- [ ] First 1,000 paying customers.
- [ ] Customer acquisition cost monitoring.
- [ ] Customer retention monitoring.
- [ ] Monthly recurring revenue monitoring.
- [ ] Country performance optimization.

Do not mark future tasks complete without supporting evidence.

---

# 24. AUTHORIZED IMPLEMENTATION SCOPE

M0 authorizes:

- Repository assessment.
- Existing website inspection.
- Existing homepage component identification.
- Minimal read-only pricing component identification.
- Marketing claims register.
- Country registry implementation.
- Country schema validation.
- Reusable country landing page template.
- Country routing foundation.
- Publication controls.
- Metadata infrastructure.
- Sitemap filtering.
- Published-country navigation helper.
- Local preview or test fixtures.
- Relevant automated tests.
- Marketing architecture documentation.
- Marketing roadmap documentation.

Prefer existing components and dependencies.

Do not create unnecessary parallel systems.

---

# 25. PROHIBITED AND DEFERRED SCOPE

Do not:

- Redesign the homepage.
- Change subscription pricing.
- Change Stripe configuration.
- Change annual subscription terms.
- Change trial terms.
- Change subscription entitlements.
- Change authentication.
- Change tenant isolation.
- Change database security policies.
- Change rental lifecycle logic.
- Change deposit accounting.
- Change payment accounting.
- Change invoice accounting.
- Change customer transaction history.
- Change fleet availability logic.
- Introduce a new CMS unnecessarily.
- Introduce a new analytics provider.
- Implement a new registration system.
- Implement a new billing system.
- Implement demo booking.
- Conduct comprehensive international compliance research.
- Conduct comprehensive market sizing research.
- Create 30 final country pages.
- Publish country pages.
- Deploy to staging without authorization.
- Deploy to production.
- Execute production migrations.
- Modify production data.
- Launch advertisements.
- Send marketing emails.
- Contact prospects.
- Purchase domains.
- Purchase external services.

Record future product and compliance dependencies without implementing them.

---

# 26. BOUNDED DOCUMENTATION DELIVERABLES

Avoid unnecessary duplication and excessive documentation.

Create the following authoritative marketing documents.

## Marketing roadmap

```text
Roadmap/Marketing/
PEVVY_PROJECT_1000_MARKETING_ROADMAP.md
```

## Architecture

```text
Roadmap/Marketing/Architecture/
INTERNATIONAL_MARKETING_ARCHITECTURE.md
```

Include:

- Existing marketing architecture.
- Component reuse matrix.
- Country configuration schema.
- Route architecture.
- Publication lifecycle.
- Cache strategy.
- Future navigation architecture.
- Analytics and conversion architecture.

## Country profiles

```text
Roadmap/Marketing/CountryProfiles/
GLOBAL_COUNTRY_REGISTRY.md
COUNTRY_READINESS_REGISTER.md
```

## SEO

```text
Roadmap/Marketing/SEO/
INTERNATIONAL_SEO_AND_KEYWORD_FRAMEWORK.md
```

## Content

```text
Roadmap/Marketing/Content/
COUNTRY_CONTENT_AND_APPROVAL_TEMPLATE.md
PRODUCT_MARKETING_CLAIMS_REGISTER.md
```

## Strategy

```text
Roadmap/Marketing/Strategy/
PROJECT_1000_COMMERCIAL_STRATEGY.md
```

## Mandatory execution reports

```text
Roadmap/Reports/
MARKETING_M0_V2.1_GOVERNANCE_REMEDIATION_REPORT.md
MARKETING_M0A_AUDIT_AND_ARCHITECTURE_REPORT.md
MARKETING_M0B_FOUNDATION_IMPLEMENTATION_REPORT.md
MARKETING_M0C_VALIDATION_AND_ACCEPTANCE_REPORT.md
MARKETING_M0_MASTER_COMPLETION_REPORT.md
```

All reports must contain actual findings and evidence.

Do not create empty documents to satisfy deliverable counts.

Cross-reference authoritative documents rather than duplicating them.

---

# 27. TESTING AND VALIDATION

Establish a relevant baseline before implementation where practical.

Distinguish pre-existing failures from newly introduced regressions.

## 27.1 Country registry tests

Verify:

- Exactly 30 country entries.
- Unique country identifiers.
- Valid ISO codes.
- Unique slugs.
- Correct launch groups.
- Valid schema.
- Valid publication states.
- All actual country entries remain DRAFT.
- No independently editable country subscription pricing.

## 27.2 Publication tests

Verify:

- DRAFT entries return HTTP 404.
- CONTENT_REVIEW entries return HTTP 404.
- TECHNICAL_VALIDATION entries return HTTP 404.
- COMMERCIAL_REVIEW entries return HTTP 404.
- APPROVED-but-unpublished entries return HTTP 404.
- Invalid state transitions are rejected.
- Suspended entries cannot render previously published content.
- Archived entries follow the documented retirement strategy.
- Unknown country slugs return HTTP 404 responses.
- Unknown language variants return an appropriate HTTP response.
- Unapproved language variants cannot be accessed publicly.
- Draft previews are local-only or protected by existing authorized preview infrastructure.
- Unauthenticated users cannot access protected previews.
- Public artifacts do not expose local-only preview routes.
- Preview responses do not expose tenant data, credentials or sensitive configuration.
- Archived entries follow the documented retirement strategy.
- Missing approval evidence prevents publication eligibility.
- Invalid approval evidence prevents publication eligibility.
- Material content changes invalidate applicable approval.
- Language-specific approval cannot authorize another language.
- Archived entries cannot be automatically republished.
- Synthetic published entries can be rendered correctly.
- Draft entries cannot appear in public navigation.
- Draft entries cannot appear in public sitemaps.
- Unpublished language variants cannot appear in public sitemaps or navigation.
- Suspended entries cannot appear in public sitemaps or navigation.
- Applicable non-indexable responses include `noindex` and `X-Robots-Tag` restrictions.
- Applicable preview responses use private or `no-store` caching.
- Synthetic publication-state changes invalidate or simulate invalidation of stale content.
- The publication acceptance matrix records every mandatory control, expected result,
  actual result, evidence, environment and status.

## 27.3 SEO tests

Verify:

- Metadata generation.
- Canonical URL generation.
- Sitemap filtering.
- Indexing eligibility.
- Preview indexing restrictions.
- Language-specific canonical and hreflang eligibility.
- `X-Robots-Tag` and cache-control behaviour where applicable.
- Appropriate HTTP responses.
- Duplicate route prevention.

## 27.4 Pricing preservation tests

Verify:

- Country templates reuse the existing pricing component.
- Country configuration cannot override subscription pricing.
- Existing pricing files and billing configuration remain unchanged.

Do not execute live checkout transactions.

Do not modify Stripe.

## 27.5 Homepage regression tests

Verify:

- Existing homepage renders successfully.
- Existing branding remains unchanged.
- Existing navigation remains functional.
- Existing pricing presentation remains unchanged.
- Existing registration links remain intact.
- Existing FAQ remains functional.
- Existing footer remains functional.
- Existing responsive behaviour is preserved.

Capture local visual evidence where practical.

## 27.6 Technical validation

Run applicable existing:

- Unit tests.
- Integration tests.
- Type checking.
- Linting.
- Build validation.
- Relevant end-to-end tests.

Run broader regression suites where practical and justified by the change scope.

Do not require exhaustive authenticated product acceptance as an M0 completion condition.

Record any unexecuted validation explicitly.

For every command, record:

- Exact command.
- Environment.
- Exit code.
- Test counts.
- Passed tests.
- Failed tests.
- Skipped tests.
- Evidence location.
- Execution limitations.

Do not report an unexecuted test as passing.

---

# 28. SECURITY AND RELEASE GOVERNANCE

Review all implementation changes for:

- Public exposure of tenant data.
- Credential exposure.
- Sensitive configuration exposure.
- Unauthorized public routes.
- Preview access weaknesses.
- Incorrect publication eligibility.
- Stale cached country content.
- Unnecessary dependencies.
- Unintended billing changes.
- Unintended authentication changes.
- Unintended core product changes.

Review the complete Git diff.

Record:

- Files created.
- Files modified.
- Dependencies introduced.
- Git branch.
- Commit identifiers, if applicable.
- Uncommitted changes.
- Scope deviations.

Do not automatically merge or deploy.

---

# 29. M0 ACCEPTANCE CRITERIA

## M0A acceptance

- [ ] Authoritative prompt established.
- [ ] Canonical Version 2.1 prompt exists at the required path.
- [ ] Canonical prompt SHA-256 recorded.
- [ ] Superseded instructions archived.
- [ ] Supersession register records source and replacement hashes.
- [ ] Repository state documented.
- [ ] Marketing application identified.
- [ ] Existing homepage architecture documented.
- [ ] Existing pricing component identified.
- [ ] Reusable components identified.
- [ ] Implementation boundaries documented.
- [ ] Safe implementation approach established.

## M0B acceptance

- [ ] Exactly 30 country entries created.
- [ ] All entries remain DRAFT.
- [ ] Country configuration validated.
- [ ] Reusable country template implemented.
- [ ] Country route foundation implemented.
- [ ] Explicit country-and-language URL convention documented.
- [ ] Language-specific approval boundaries implemented or validated.
- [ ] Publication controls implemented.
- [ ] Direct slug restrictions implemented.
- [ ] Metadata infrastructure implemented.
- [ ] Sitemap filtering implemented.
- [ ] Complete 30-country keyword framework documented.
- [ ] Publication acceptance matrix covers every mandatory control.
- [ ] Country content template established.
- [ ] Compliance ownership boundaries documented.
- [ ] Existing pricing preserved.
- [ ] Existing homepage preserved.

## M0C acceptance

- [ ] Relevant automated tests executed.
- [ ] Test results documented.
- [ ] Local build validation completed.
- [ ] Relevant visual validation completed.
- [ ] Existing homepage regression results documented.
- [ ] Git diff reviewed.
- [ ] Marketing roadmap updated.
- [ ] Mandatory reports saved.
- [ ] Required artifact inventory verified.
- [ ] KPI definitions and source-of-truth limitations documented.
- [ ] No unauthorized production changes.
- [ ] No actual country pages published.
- [ ] Owner acceptance package prepared.

Owner acceptance must remain pending until explicitly provided.

No M0 phase may be marked complete when a required artifact is absent, empty,
contradictory, or unsupported by evidence.

Unverified future compliance, production performance and staging evidence do not automatically prevent local M0 completion when they are outside the authorized scope.

However, unresolved mandatory local implementation or validation failures must prevent an unconditional local PASS.

---

# 30. FINAL STATUS CLASSIFICATIONS

Report separate implementation and release statuses.

## Implementation status

Select one:

- PASS — LOCAL FOUNDATION VALIDATED.
- PARTIAL — REMEDIATION REQUIRED.
- BLOCKED.
- FAILED.

## Owner acceptance status

Select one:

- PENDING OWNER REVIEW.
- ACCEPTED BY OWNER.
- REJECTED BY OWNER.

Do not mark owner acceptance as complete without explicit evidence.

## M1 implementation readiness

Select one:

- READY FOR M1 IMPLEMENTATION.
- READY FOR M1 WITH DOCUMENTED DEPENDENCIES.
- BLOCKED PENDING REMEDIATION.

## Publication status

Expected:

**NOT AUTHORIZED — ALL COUNTRY ENTRIES REMAIN DRAFT**

## Production deployment status

Expected:

**NOT AUTHORIZED — NO PRODUCTION DEPLOYMENT**

Report actual results if unexpected changes occurred.

---

# 31. MANDATORY MASTER COMPLETION REPORT

Save:

`E:\pevvy-car-rental-saas-main\Roadmap\Reports\MARKETING_M0_MASTER_COMPLETION_REPORT.md`

Include:

1. Executive summary.
2. Authoritative prompt version.
3. Supersession record.
4. Original and canonical prompt paths and SHA-256 hashes.
5. Archive and supersession-register verification.
6. Repository state.
7. M0A findings.
8. M0B implementation.
9. M0C validation.
10. Existing homepage preservation evidence.
11. Existing pricing preservation evidence.
12. Country registry count.
13. Country publication status.
14. Country schema implementation.
15. Reusable country template status.
16. Canonical multilingual route architecture.
17. Publication control evidence.
18. Cache and indexing strategy.
19. SEO infrastructure.
20. Complete keyword framework status.
21. Commercial KPI definitions and source-of-truth limitations.
22. Compliance and readiness boundaries.
23. Marketing roadmap status.
24. Required artifact inventory.
25. Files created.
26. Files modified.
27. Dependencies introduced.
28. Test results.
29. Build results.
30. Known limitations.
31. Blockers.
32. Deferred work.
33. Decisions requiring owner review.
34. Git branch and commit information.
35. Recommended next prompt.
36. Explicit production safety declaration.

Include an evidence matrix:

| Requirement | Status | Evidence | Environment | Remaining action |
|---|---|---|---|---|

Include a blocker register:

| Blocker | Severity | Impact | Required action | Responsible role |
|---|---|---|---|---|

Include an owner decision register:

| Decision | Recommendation | Rationale | Approval status |
|---|---|---|---|

Include separate validation gates:

| Gate | Status | Evidence |
|---|---|---|
| Repository inspection | Actual result | Reference |
| Local automated validation | Actual result | Reference |
| Local visual validation | Actual result | Reference |
| Staging validation | Not authorized or actual result | Reference |
| Authenticated manual acceptance | Pending or actual result | Reference |
| Owner acceptance | Pending or actual result | Reference |
| Production approval | Not authorized or actual result | Reference |
| Production deployment | Actual result | Reference |

---

# 32. PRODUCTION SAFETY DECLARATION

Explicitly confirm whether any of the following occurred:

- Production deployment.
- Staging deployment.
- Production database modification.
- Database migration.
- Subscription pricing modification.
- Stripe modification.
- Existing subscription modification.
- Authentication modification.
- Tenant isolation modification.
- Financial workflow modification.
- Customer data modification.
- Existing homepage redesign.
- Actual country page publication.
- External marketing activity.

Do not assume the expected answer.

Report actual observed results.

---

# 33. FINAL RESPONSE FORMAT

Upon completion, provide:

## PHASE STATUS

- Prompt version.
- M0A status.
- M0B status.
- M0C status.
- Overall implementation status.
- Owner acceptance status.
- M1 readiness.
- Production deployment status.
- Country publication status.

## IMPLEMENTATION SUMMARY

- Actual marketing framework.
- Actual marketing application location.
- Existing component reuse.
- Country registry count.
- Country template status.
- Publication control status.
- SEO infrastructure status.
- Marketing roadmap status.

## PRESERVATION CONFIRMATION

- Existing homepage.
- Existing pricing.
- Existing registration.
- Existing billing configuration.
- Existing authenticated application.

## VALIDATION

- Tests executed.
- Tests passed.
- Tests failed.
- Tests skipped.
- Build status.
- Local visual validation.
- Known limitations.

## BLOCKERS AND DEFERRED WORK

Identify unresolved issues without treating out-of-scope future work as completed.

## REPORTS

Provide exact file paths for:

- M0A audit report.
- M0B implementation report.
- M0C validation report.
- M0 master completion report.
- Marketing roadmap.
- Authoritative prompt.

## NEXT RECOMMENDED PROMPT

Expected:

**PROMPT M1 — PRIORITY COUNTRY LANDING PAGE IMPLEMENTATION**

Do not execute M1 automatically.

---

# 34. FINAL EXECUTION DIRECTIVE

Pevvy already has an established marketing website.

Preserve it.

Pevvy already has an established subscription pricing model.

Preserve it.

The purpose of this phase is to establish reusable international marketing infrastructure that allows Pevvy to target 30 countries without maintaining 30 separate websites.

Complete the authorized local foundation.

Validate the implementation.

Document actual evidence.

Do not introduce unrelated product work.

Do not allow deferred pricing optimization or comprehensive international research to unnecessarily delay the marketing foundation.

Do not fabricate commercial or technical claims.

Do not publish country pages.

Do not deploy to production.

Do not proceed to M1 without explicit authorization.

Save all mandatory reports to:

`E:\pevvy-car-rental-saas-main\Roadmap\Reports`

**STOP AFTER M0C.**

**AWAIT PRODUCT OWNER REVIEW AND ACCEPTANCE.**

# END OF AUTHORITATIVE PROMPT M0 — VERSION 2.1
