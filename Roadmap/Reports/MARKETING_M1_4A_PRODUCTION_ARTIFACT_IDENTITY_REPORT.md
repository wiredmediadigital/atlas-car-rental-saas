# Marketing M1.4A Production Artifact Identity Report

Date: 2026-12-07

## Fresh local build

- Source revision: `a6bd75d9d1b84f356c9809b47f9f83dabd585652` (provider correction); remote CI has not validated this revision.
- Command: `npm run build`.
- Result: PASS LOCAL-ONLY.
- Generated inventory: 172 files, 6,747,121 bytes.
- Artifact contains prerendered `index.html`, noindex `spa.html`, `.htaccess`, `sitemap.xml`, and `robots.txt`.

## Hashes

| Artifact | SHA-256 |
|---|---|
| `dist/index.html` | `CAD788DC8C884D8C81E5360BA485F7FC15E04AA52A298EBA79D28DFBC77549D1` |
| `dist/spa.html` | `1550C404ABDF6C920954993115B5D619D0A31781377653AF71156330CB981349` |
| `dist/.htaccess` | `9062012E97C8A0DD3A52F2895D0EE0D1E36A5F036351A633D604C40FB6EAFD47` |
| `dist/sitemap.xml` | `24B0A00A1B87E7F3D5698A800A29A178EE74DC4612C31E8A9808074099EFE5A6` |
| `dist/robots.txt` | `17A44CCCC0386156554F6CDC06A7CDA2D6F96FF6E635B280FBA57AEDBAA5E1D0` |

## Audit result

The root artifact contains meaningful marketing HTML, metadata, canonical, robots, Open Graph, heading, and WebSite JSON-LD. The SPA fallback is noindex/nofollow/noarchive. No source maps, environment files, private-key markers, preview paths, or synthetic approved fixtures were found by the limited scan. Draft country/solution pages remain excluded from sitemap/prerender output. Hosted identity and deployment equivalence remain unverified.

