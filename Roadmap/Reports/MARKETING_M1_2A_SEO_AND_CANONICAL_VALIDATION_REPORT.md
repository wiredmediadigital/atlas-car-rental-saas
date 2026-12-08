# Marketing M1.2A SEO and Canonical Validation Report

Date: 2026-12-06

## Local result

Status: **PASS LOCAL-ONLY; publication gate remains closed**.

- Synthetic SEO validation: 3 files / 8 tests passed.
- The prerendered root artifact contains title, description, canonical, robots, Open Graph metadata, internal links, a meaningful H1, and JSON-LD.
- The SPA fallback is noindex/nofollow/noarchive and does not contain prerendered main content or JSON-LD.
- Sitemap contains the homepage, Help Centre, and 19 help articles; draft country and solution entries are excluded.
- Robots points to `https://pevvy.io/sitemap.xml`.
- All 30 countries and all 12 solutions remain DRAFT with indexing disabled.

## Canonical limitation

Both compatibility route families `/car-rental-software/:country` and `/vehicle-rental-software/:country` exist in the local routing model. A single redirect-enforcing canonical route has not been approved or published. Country publication and canonical redirect planning remain separate gates.
