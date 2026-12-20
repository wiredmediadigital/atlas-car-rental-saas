# Edge Function Quality and Certification Gate — Proposal

**Planning only. Nothing implemented.**

The eleven CI gates do not validate the ten Edge Function entrypoints: they sit in no tsconfig
`include` and are explicitly listed in `eslint.config.js`'s ignore list, leaving Prettier as their
only coverage. `supabase/functions/_shared` is covered by both, which is why testable logic belongs
there. This proposal establishes what a permanent gate would cost, what it would catch, and what it
would break on day one.

## 2026-12-19 — Assessment and staged proposal

**Planning only. Nothing implemented.**

The exclusion is narrower than it sounds. Across all ten entrypoints the **only** external specifier
is `jsr:@supabase/supabase-js@2`, once per file — no `deno.land`, no `npm:` — and the only Deno
globals are `Deno.serve` and `Deno.env`. `_shared` has zero external imports, which is exactly why it
fits inside the existing tsconfig.

Two obvious routes were **measured, not assumed**, and both fail:

- **Removing the ESLint ignores alone lints nothing.** It yields ten
  `Parsing error: … was not found by the project service`, because `projectService` needs the files
  inside a tsconfig. ESLint coverage and tsconfig coverage are one problem, not two.
- **A tsconfig `paths` entry keyed on the `jsr:` specifier does not work** — `TS2307` in all ten
  files. A clean program needed an ambient module declaration *plus* a deprecated `baseUrl` wildcard
  *plus* a hand-written `Deno` shim — and it then checks against the **npm** supabase-js types rather
  than the jsr build the runtime loads, so it can be green while production is wrong.

So `deno check` strictly dominates: a ten-line config, and it resolves `jsr:` natively.

**It must start advisory, and the reason is the interesting part.** Day one it produces **10 errors
in 3 files**, but only **three are real defects** — a null header typed as `string`, a dead import,
an unused parameter — each a one-line fix. The other **seven are typing friction** in
`gps-provider`, where an untyped `.rpc().maybeSingle()` yields `{}`. Seven of ten failures being
friction rather than bugs is precisely why the gate cannot open blocking.

### Defects found, all pre-existing

Verified by `git blame`: every one pre-dates the recent work. **The wrapper commit and the MFA commit
introduced nothing.** Three were re-verified by hand here:

- `public-booking` constructs its client with `?? ''` fallbacks **before any guard and outside any
  try/catch**, so a missing environment variable becomes an unhandled rejection. `billing` checks all
  three and returns a clean `not_configured` — booking is the inconsistent one.
- `billing-webhook` imports `normalizeSubscription` and never uses it; one occurrence in the file,
  the import itself, left behind when the logic moved into `_shared`.
- `team-invitations`'s `rpcFailure` returns `error.message` **verbatim for unmapped codes** — the only
  message-leak path found. A raw constraint name or hint reaches an authenticated caller; a tenant
  member, not the public.

Also recorded: `customer-messages` discards the error on its outcome write *after* a customer email
has been sent, which can allow a re-send; `billing-webhook`'s `resolveOrganization` still drops its
error, leaving the tenant-column fix incomplete; and two HIGH false-success defects in `gps-provider`
of the same shape as the `reconcile` bug — **not deployed**, so no live impact.

### The right fix for the discarded-error class is not a gate

Nine sites discard a `{ data, error }`. No test can reach them — the entrypoints call `Deno.serve` at
module scope with no export — and no lint rule fires, because `error` was never destructured in the
first place. But **two entrypoints already carry the right primitive**, a `must<T>()` helper. Lifting
one into `_shared`, where it is typechecked and testable, and adopting it at the nine sites closes
the class at its source. A permanent lint gate is the wrong tool for a problem a shared helper solves
outright, so that refactor is named as the fix and deliberately **not** folded into this proposal.

**Recommended against:** per-function smoke tests (Docker, a live database and secrets — or a
refactor contradicting the stated design that an entrypoint stays a shim) and the tsconfig/ESLint
route above. **Nearly free and worth taking:** a test asserting every function has an explicit
`verify_jwt` block or sits on a documented inherits-the-default list. Today that flags `billing`
(rationale present, but as a dangling comment rather than a block) and `gps-provider` (no block, no
comment) — and it guards a setting `deno check` can never see.
