# Marketing M1.4A-R1 Artifact Identity Report

Date: 2026-12-07
Scope: provenance reconciliation only; no artifact was deployed or uploaded.

## Evidence classification

- VERIFIED READ-ONLY: current source/documentation revisions and origin/staging build contract.
- LOCAL-ONLY: the prior fresh local production artifact, checksums, file count, and content scan.
- UNVERIFIED: CI artifact identity, Hostinger-served identity, production equivalence, and staging equivalence.
- BLOCKED: final release-artifact acceptance.
- NOT AUTHORIZED: upload, deployment, or rollback.

## Prior local production artifact

- Validated application/source revision: 1990e50.
- Later documentation-only closeout commits follow the validated source revision; they do not alter the application artifact.
- Command: npm run build.
- Result: PASS LOCAL-ONLY.
- Inventory: 172 files; 6,747,249 bytes.
- Included: prerendered index.html, noindex spa.html, .htaccess, sitemap.xml, and robots.txt.

| Artifact | SHA-256 |
|---|---|
| dist/index.html | D5613DE9B777F89A8B186F6B77BCAC7FF5B32B5D4AD1298C86AB3A55B2B7CEF9 |
| dist/spa.html | E3BED24A2545D94F2D6678DACB47C1BE8E366601D49E3CB3EA087D81FAE0C189 |
| dist/.htaccess | 2E9C2C65F091E976899E7213FE7C68CDD24E252799FE0B98486B197955BC78EE |
| dist/sitemap.xml | 24B0A00A1B87E7F3D5698A800A29A178EE74DC4612C31E8A9808074099EFE5A6 |
| dist/robots.txt | 17A44CCCC0386156554F6CDC06A7CDA2D6F96FF6E635B280FBA57AEDBAA5E1D0 |

The prior limited scan found meaningful marketing HTML/metadata, noindex SPA fallback, published-only sitemap/prerender output, no source maps, environment files, private-key markers, preview paths, or synthetic approved fixtures. This remains LOCAL-ONLY.

## Staging artifact distinction

origin/staging contains the guarded staging command npm run build:staging, which invokes scripts/build-staging.mjs and outputs dist-staging after staging-mode checks. The M1 worktree normal build outputs dist and lacks that guard. No staging-configured artifact was generated in this phase.

A local artifact is not byte-identical to a Hostinger rebuild merely because it used the same source revision. Hostinger rebuilds from a Git branch using its own build environment. Artifact equivalence requires a later authorized provenance capture.

## Identity verdict

PARTIAL / BLOCKED. The local artifact is identified and historical source equivalence to the documentation-only HEAD is understood, but no CI-validated, staging-configured, or production-served artifact identity exists.

