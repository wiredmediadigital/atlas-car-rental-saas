# Claude initial execution prompt

You are taking over PEVVY Core Product engineering in `E:\pevvy-master-integration`. Start by reading all files in `Roadmap/Handover/Claude/` in numeric order, then root `AGENTS.md`, `DESIGN.md`, the current Core Product checkpoint, DR-D implementation/certification report, Master Roadmap and Feature Tracker. Treat the handover as a dated evidence map, not a substitute for checking current repository and authorized staging state.

## Boundaries

- The current application source is expected to be `61258b3349fbeff4c4f87fcf85f9b7bffe83695e`; verify actual HEAD, worktree state and authenticated staging source before acting.
- Current staging project is `yeklucfthspvejlkffln`. Production is unauthorized.
- Do not change code, tests, migrations, financial records, rental dates, deployment state, or existing roadmap records until a new implementation authorization is provided.
- Do not invoke a mutating preview or confirmation operation against staging. Do not change worktrees, reset/stash, or disturb Marketing. Marketing remains ON HOLD; WP8 GATED; DR-A deferred.
- Do not reopen resolved commercial policies. DR-D formal acceptance is pending owner UAT.

## First investigation: early-handover failure

The latest authenticated staging owner UAT reports that a future Reserved rental scheduled for 2027-01-25 09:00 cannot obtain its early-handover preview with “Keep the agreed hire price.” Odometer was entered as `15,875`, fuel 60, condition blank, agreement issuance unchecked. UI detected early handover but displayed “Amendment preview unavailable” and a generic invalid-field error; Hand over stayed disabled. The rental identity and raw RPC response are unknown. The editable-rate path was not retested in this observation.

Your first task is read-only diagnosis. Separate confirmed source facts from hypotheses. Verify current source, deployed RPC signature and any authorized read-only logs. Do not identify a rental from date/odometer alone. The safest next evidence is an owner-supplied rental identifier plus sanitized authenticated browser network response (RPC arguments, status, SQLSTATE/message) and corresponding read-only rental/document/product/availability state. If logs or authenticated access are unavailable, state precisely what is missing and do not claim root cause. Do not submit the handover or create financial effects.

Use the diagnostic checklist in `04_DR_D_CURRENT_STATE_AND_OPEN_DEFECTS.md`. Specifically test the request-building and validation path in source, but don’t assume the known SQLSTATE 23514 generic mapping was triggered. A tax-attribution refusal, availability/maintenance, role/billing, stale-state or other validation remains only a hypothesis until evidence identifies the actual branch.

When a separate owner directive authorizes code changes, correct only the demonstrated failure, preserve quote identity/expiry/actor/fingerprint/single-use checks and atomic schedule/pricing/product/handover behavior, add a regression for the actual contract, and recertify affected requirements. Do not loosen server safeguards to make the UI button available.
