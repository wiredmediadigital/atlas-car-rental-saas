# Marketing workstream isolation and integration boundary

Marketing Terminal 2 remains **ON HOLD**. This Core Product handover did not modify, stage, commit, stash, reset, reconcile, merge, cherry-pick, delete or promote any Marketing worktree or branch.

## Read-only checkpoint snapshot

The primary Marketing integration path is recorded as worktree `E:\pevvy-car-rental-saas-main\.superpowers\worktrees\marketing-m1-4a-r1-5`, branch `integration/marketing-m1-4a-r1-5`, HEAD `7b7527400fa2ffb461432361181062e29aff4544`. It contains modified roadmap/runbook files plus an untracked R1.6 prompt and a set of R1.6/R1.4B reports, including readiness, build, integrated artifact, baseline/environment, CI/promotion and completion reports. These changes are intentionally preserved. Read the latest Marketing checkpoint for the exact tracked/untracked inventory before any separately authorized work.

The checkpoint described M1.4A-R1.6 as partial: it reused older Core Product test evidence, had a local guarded artifact (198 content files, 199 with manifest, reported hash `b2fd9acef8a84655129ef24a718f7f310889867435ba1c19529ae349243cbef46`), and lacked completed remote release provenance, hosted/browser/rollback/owner acceptance. M1.4B reported GitHub run `48230113606` failed at Build because the staging URL/public key were unavailable; no promotion was recorded. Its historical staging reference `6c…` is stale relative to current Core Product staging and must not be used for reconciliation.

Other observed Marketing worktrees include `marketing/m0-project2-20261205` and `marketing/m1-priority-country-pages`. The latter had untracked instructions/continuity documents. Do not infer these are clean or current; inspect the current Marketing-owned checkpoint only if a later directive authorizes that work. Do not inspect or change beyond the read-only snapshot already made for this handover.

## Integration boundary

Marketing’s historical staging baseline predates current Core Product staging `61258b3349fbeff4c4f87fcf85f9b7bffe83695e`. Before any future integration, the Marketing owner must separately authorize reconciliation against the current Core Product source, define an isolated candidate, restore independent certification/build provenance, and complete its own deployment/UAT gates. No Core Product or Marketing branch should be silently rebased or promoted across this boundary.

Core Product state remains: DR-D R4.1 deployed, latest early-handover owner UAT failure reopened, formal acceptance pending. WP8 remains GATED, DR-A deferred, production unauthorized. Marketing activity does not change these states.
