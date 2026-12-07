# Marketing M1.4A Production Artifact Identity Report

Date: 2026-12-07

## Fresh local build

- Source revision: `1990e50` (provider and local release-preparation corrections); remote CI has not validated this revision.
- Command: `npm run build`.
- Result: PASS LOCAL-ONLY.
- Generated inventory: 172 files, 6,747,249 bytes.
- Artifact contains prerendered `index.html`, noindex `spa.html`, `.htaccess`, `sitemap.xml`, and `robots.txt`.

## Hashes

| Artifact | SHA-256 |
|---|---|
| `dist/index.html` | `D5613DE9B777F89A8B186F6B77BCAC7FF5B32B5D4AD1298C86AB3A55B2B7CEF9` |
| `dist/spa.html` | `E3BED24A2545D94F2D6678DACB47C1BE8E366601D49E3CB3EA087D81FAE0C189` |
| `dist/.htaccess` | `2E9C2C65F091E976899E7213FE7C68CDD24E252799FE0B98486B197955BC78EE` |
| `dist/sitemap.xml` | `24B0A00A1B87E7F3D5698A800A29A178EE74DC4612C31E8A9808074099EFE5A6` |
| `dist/robots.txt` | `17A44CCCC0386156554F6CDC06A7CDA2D6F96FF6E635B280FBA57AEDBAA5E1D0` |

## Audit result

The root artifact contains meaningful marketing HTML, metadata, canonical, robots, Open Graph, heading, and WebSite JSON-LD. The SPA fallback is noindex/nofollow/noarchive. The built `.htaccess` preserves the indexable shell for existing sitemap-listed `/help` routes while draft country/solution routes continue to use the noindex fallback. No source maps, environment files, private-key markers, preview paths, or synthetic approved fixtures were found by the limited scan. Draft country/solution pages remain excluded from sitemap/prerender output. Hosted identity and deployment equivalence remain unverified.

## Historical reconciliation

The M1.2A artifact from source `9347e173e93f07d17f89d81c947024acacf04edf` contained 172 files and 6,747,100 bytes. The final local artifact contains the same file count, is 149 bytes larger, and has changed HTML/fallback/rewrite hashes because it includes the provider correction, Help Centre rewrite preservation, and hash-navigation code. This is a fresh local artifact, not an independently CI-validated or deployed artifact.

