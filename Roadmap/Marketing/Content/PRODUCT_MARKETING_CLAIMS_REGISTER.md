# Product Marketing Claims Register

Scope: lightweight M0 register of existing homepage claims. This is not an exhaustive authenticated-product audit.

| Claim/module | Existing evidence | New country-content status |
|---|---|---|
| Rentals and contracts | `StorySections.tsx`, rental routes/tests, contract PDF tests | VERIFIED with existing wording |
| Calendar and booking visibility | `StorySections.tsx`, calendar and booking tests | VERIFIED with existing wording |
| Vehicles and fleet | `FeatureGrid.tsx`, vehicle feature/tests | VERIFIED with existing wording |
| Customers and drivers | customer/rental source and tests | VERIFIED with existing wording |
| Payments and deposits | payment/rental/billing source and tests | QUALIFIED; no accounting or settlement promise |
| Expenses | expenses feature/tests | QUALIFIED |
| Vehicle financing | financing feature/tests | QUALIFIED; no lender/compliance promise |
| Reports | reports feature/tests | QUALIFIED; no financial-accuracy certification |
| GPS tracking | GPS source/tests | QUALIFIED; compatible tracking provider required |
| Team management | permission source/tests | QUALIFIED; no employment/compliance promise |
| Notifications/reminders | notification source/tests | QUALIFIED |
| Agency settings | settings source/tests | QUALIFIED |
| Tenant isolation | `Faq.tsx`, authorization/RLS tests | QUALIFIED; preserve database-enforcement wording |
| Double-booking prevention | `Faq.tsx`, rental/calendar/schema tests | QUALIFIED; no stronger absolute claim |
| Pricing/trial | `PricingSection.tsx`, public pricing contract/tests | VERIFIED for existing page; preserve `$59/$119/$199` |

Unsupported claims about offices, customers, local operations, service territories, legal/tax compliance, payment eligibility, rankings, traffic, or local performance are prohibited in M0 content.

