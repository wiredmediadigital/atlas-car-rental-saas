# M1.1 SEO rendering report

## Current architecture

The repository uses React client-side rendering, Vite build output, and static asset hosting compatible with the existing Hostinger `.htaccess` fallback. No server-side rendering, persistent Node.js application server, or existing build-time prerender pipeline was found. Country and solution metadata are currently applied by client effects after route JavaScript loads.

## Risks and controls

- `index.html` contains meaningful homepage title, description, and Open Graph fields but starts with conservative `noindex, nofollow, noarchive` metadata because static deep links share the same shell. The homepage opts into `index, follow` and a canonical URL after its route-aware client metadata mounts.
- Country metadata uses the existing publication-aware `buildCountryMetadata` helper, including canonical, language, alternates, Open Graph, cache, and noindex behavior.
- Solution previews set noindex/no-follow/no-archive, no-store, and canonical proposed paths.
- Draft country direct routes resolve as not found and the registry remains 30/30 DRAFT; solution drafts are also noindex and excluded from any generated manifest.
- The existing static sitemap is Help Centre-only; no unpublished country or solution URL was added.
- Structured data was not added because no validated public publication set or production renderer exists yet.

## Compatible implementation

`src/features/marketing/seo/prerender.ts` adds a pure publication-aware manifest builder for a future Vite-compatible renderer. It emits the homepage and only independently eligible published country/solution entries. Synthetic approved country and solution fixtures prove the filtering, canonical construction, and preview-route exclusion. The current M1.1 package does not write production `dist/` HTML or claim deployed SEO readiness. A production build scan after the final correction found no preview or leasing-opportunity markers in `dist/`.

## Deployment compatibility gate

Before production use, the owner must approve a static HTML/prerender integration for Hostinger, verify rewrite behavior and cache headers, and run a production artifact audit. Until then, the prerender layer is local/build integration only.
