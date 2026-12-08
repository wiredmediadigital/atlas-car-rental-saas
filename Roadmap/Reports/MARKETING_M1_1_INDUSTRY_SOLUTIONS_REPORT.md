# M1.1 industry solutions report

## Architecture

`src/features/marketing/solutions/registry.ts` is the single configuration source for solution names, slugs, proposed paths, vehicle/business categories, challenges, capabilities, workflows, FAQs, SEO fields, related links, and publication controls. `SolutionPreviewPage.tsx` renders all entries through one reusable template; `SolutionDirectoryPage.tsx` renders the directory from the same registry.

## Implemented solution previews

Twelve entries are implemented locally and remain `publicationStatus: DRAFT`, `indexingEligible: false`:

1. vehicle-rental-software
2. car-rental-software
3. truck-rental-software
4. van-rental-software
5. luxury-car-rental-software
6. exotic-car-rental-software
7. commercial-vehicle-rental-software
8. corporate-vehicle-rental-software
9. airport-car-rental-software
10. fleet-rental-management-software
11. long-term-vehicle-rental-software
12. pickup-truck-rental-software

Local directory: `/solutions`. Controlled route aliases are `/__preview/solutions` and `/__preview/solutions/{solution-slug}`; these are development-only. Homepage solution navigation is also development-only and absent from production public navigation.

Leasing entries are explicitly future opportunities and do not resolve to customer-facing solution pages.

## Internal linking and preservation

Solution pages link to related solutions and M1 country previews. Header and footer accept optional preview links, so public production pages do not receive unpublished navigation. Shared pricing and CTA components are reused; pricing values and billing code were not changed.
