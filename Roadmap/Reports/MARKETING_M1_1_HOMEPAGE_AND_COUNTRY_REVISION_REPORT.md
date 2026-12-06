# M1.1 homepage and country revision report

## Homepage

The existing homepage layout, green/white visual language, typography, product illustrations, pricing component, CTA destinations, legal links, and responsive structure were retained. Copy was broadened in `Hero`, `StorySections`, `FeatureGrid`, `MarketingFooter`, and `index.html` to cover vehicle rental and fleet management.

Required positioning is present:

- Eyebrow: `Vehicle rental & fleet management software`
- H1: `Run your entire vehicle rental business from one place.`
- Tagline basis: `Any vehicle. One connected platform.`

## Ten country previews

All M1 priority-country configurations were revised through the shared `priority-country-content.ts` category map and `CountryPreviewPage` template. Each now exposes vehicle categories, business categories, country-specific operating copy, FAQs, and unique SEO data while retaining the existing M0 publication and noindex controls.

| Country | Preview path | Status |
|---|---|---|
| United States | `/__preview/countries/united-states` | DRAFT / local preview |
| Canada | `/__preview/countries/canada` | DRAFT / local preview |
| United Arab Emirates | `/__preview/countries/united-arab-emirates` | DRAFT / local preview |
| United Kingdom | `/__preview/countries/united-kingdom` | DRAFT / local preview |
| Australia | `/__preview/countries/australia` | DRAFT / local preview |
| South Africa | `/__preview/countries/south-africa` | DRAFT / local preview |
| Saudi Arabia | `/__preview/countries/saudi-arabia` | DRAFT / local preview |
| Jamaica | `/__preview/countries/jamaica` | DRAFT / local preview |
| New Zealand | `/__preview/countries/new-zealand` | DRAFT / local preview |
| Ireland | `/__preview/countries/ireland` | DRAFT / local preview |

The existing public canonical country structure remains `/car-rental-software/{country-slug}`. A migration to `/vehicle-rental-software/{country-slug}` is not silently introduced.
