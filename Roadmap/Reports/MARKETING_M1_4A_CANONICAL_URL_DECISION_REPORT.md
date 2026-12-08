# Marketing M1.4A Canonical URL Decision Report

Date: 2026-12-07

## Decision status

**RECOMMENDATION ONLY — NOT APPROVED OR ACTIVATED.**

## Recommended authoritative country structure

- Default language: `/vehicle-rental-software/{country-slug}`.
- Approved language variant: `/{language-code}/vehicle-rental-software/{country-slug}`.
- Industry solution routes remain standalone and registry-driven.

## Compatibility strategy for approval

1. Use one publication-gated country URL builder for navigation, internal links, sitemap, prerender metadata, canonical, and `hreflang`.
2. For an eligible published country, return an HTTP 301 from `/car-rental-software/{country-slug}` to `/vehicle-rental-software/{country-slug}`.
3. Apply the same language-prefix mapping only where the language variant is approved.
4. Return 404/noindex behavior for draft, suspended, archived, or unapproved country variants; never redirect an unpublished route to expose content.
5. Keep the current development preview paths isolated and non-indexable.
6. Validate exact HTTP status, canonical, sitemap, cache, and language behavior on authorized staging before activation.

## Current limitation

The existing implementation supports both country route families and can generate family-specific canonical metadata. Product-owner approval is required before changing the authoritative structure or activating redirects. No production redirects were changed.

