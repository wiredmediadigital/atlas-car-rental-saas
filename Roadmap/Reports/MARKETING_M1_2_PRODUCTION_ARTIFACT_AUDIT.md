# M1.2 Production Artifact Audit

## Result

**LOCAL PASS WITH HOSTING CAVEAT.**

The successful `npm run build` produced the expected static artifacts. The generated root HTML contains the homepage H1, canonical, index/follow robots, internal links, and JSON-LD. The generated SPA shell is noindex/nofollow/noarchive and does not contain prerendered marketing content.

The development-only preview navigation registry/path imports were isolated behind a Vite development-only dynamic import after an initial scan found preview markers in the main bundle. A post-refactor scan of `dist` found no `__preview`, `marketingPreview`, or preview-registry markers and no credential/private-key/token patterns. No publication or deployment is authorized here.

Known build warnings are non-blocking but documented: Vite native config-loader extension warnings, unset `%VITE_APP_NAME%` replacement warnings handled by the app-name plugin, and expected large lazy chunks for MapLibre/react-pdf.

No credentials, secrets, environment files, source maps, customer records, or production data were added by M1.2.
