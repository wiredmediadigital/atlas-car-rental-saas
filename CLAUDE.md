# Pevvy — notes for Claude

Pevvy is a multi-tenant car rental SaaS: Vite + React 19 + TypeScript in `src/`, a Supabase
backend in `supabase/` (ordered migrations and eleven Edge Functions), deployed as a static
build from `dist/`. `npm run setup:check` prints the migration count; a number written here
is one more thing to keep true, and this one had been wrong by 45 migrations and four
functions before anybody noticed.

An agency can publish a **public booking page** at `/book/:slug`, linked from its own
website: the cars it has opted in, real availability, and a form a stranger can send a
request from. The request lands as a lead for staff to convert. The whole public surface is
one Edge Function holding the service role -- `anon` is granted nothing -- and both the
agency switch and every per-vehicle opt-in default to off.

## Setting Pevvy up

When someone asks to install, set up, connect, publish or deploy Pevvy, follow the
**atlas-setup** skill (`.claude/skills/atlas-setup/SKILL.md`). It is deployment-first and
agent-led. Supabase comes first, then their own GitHub repository, then Hostinger. Sign-in
settings use the live address, and the first agency is created on the live site; setup never
runs Pevvy on localhost. You do every safe step yourself and keep going without "continue?"
questions. You stop only when the user must act in their own accounts or approve a change
outside this folder. Then you ask once, naming the exact destination and operations, and that
approval covers them. Don't hand out manual testing. Keep Pevvy's default name, logo and
colours unless asked.

`npm run setup:check` is a read-only checklist of where the folder stands. Run it at the
start of a session and between stages. `npm run setup:site -- <domain>` checks a deployed
site, read-only.

## Rules that always apply

- **Secrets never go in `VITE_` variables.** Everything prefixed `VITE_` is compiled into
  the browser bundle. The frontend needs exactly `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_PUBLISHABLE_KEY` (`VITE_SUPABASE_ANON_KEY` still works as the older name).
  Never print a secret key, access token, database password or invitation link back to
  the user.
- **The database schema is the migration history.** Never edit an existing file in
  `supabase/migrations/`; a schema change is a new, later-dated migration. Apply
  migrations with `npx supabase db push` after a `--dry-run` and the user's approval.
  Do not apply them through the SQL editor or an MCP `apply_migration`: that records a
  different history, and several migrations are not safe to run twice.
- **Pushing and applying migrations does not deploy Edge Functions.** A change that adds
  or modifies a function in `supabase/functions/` needs `npx supabase functions deploy <slug>`;
  a function nobody deployed fails at runtime as "could not reach the server". `npm run
setup:site` verifies every local function is deployed and ACTIVE.
- **The App Authenticator must be on before migrations are pushed.** Pevvy requires a
  verified second factor for every user, enforced in the database. Pushing that schema to
  a project where Authentication → Multi-Factor Authentication has TOTP switched off
  leaves every user of every agency unable to enrol and unable to read anything, with no
  way back from inside Pevvy. `npm run setup:check` blocks on this; it reads
  `SUPABASE_TOTP_ENABLED_FOR=<ref>` in `.env.local`, which records the user confirming it.
  You write that line, but only after the user has answered a question about TOTP
  specifically and said they have switched it on in their dashboard. Never infer it, assume
  it, or carry it over from another approval — a yes to installing, publishing or anything
  else is not that answer.
- **Confirm the Supabase project before every remote command.** `supabase/.temp/project-ref`
  must equal the project in `.env.local` and the one the user confirmed. `npm run setup:check`
  fails when they differ — stop and ask.
- **Never run against a project you were not explicitly given.** Do not run
  `supabase config push`, `supabase db reset --linked` or `npm run smoke:live` for a user;
  the smoke test is a developer tool for disposable projects only.
- **Never push to the original repository** (`github.com/salhiworks/atlas-car-rental-saas`).
  Publishing goes to the user's own repository, after they approve the remote and branch.
  Never force-push or rewrite history.
- **Do not change security boundaries as a side effect.** Row Level Security policies,
  authorization functions, migrations and payment logic are out of scope for setup and
  rebranding.

## Never infer a schema shape — read the DDL

`src/types/database.ts` is **hand-authored**, not generated. Its own header says it mirrors
`supabase/migrations/*.sql` exactly, and that word _exactly_ is the whole contract: nothing checks
it at build time, so a wrong type compiles perfectly and lies to every call site that trusts it.

**Before adding or editing any row type, RPC `Args` or `Returns`, open the migration and read the
`create table` or `create function` statement.** Do not copy the shape of a neighbouring type, do
not infer it from the feature it belongs to, and do not reconstruct it from how the code uses it.

This is written down because it has already happened here. Three row types were added by pattern-
matching against adjacent tables rather than reading their DDL, and all three were wrong in three
different ways at once:

- **Omitted columns** — `event_kind` on `customer_eligibility_events`, `match_kind` on
  `customer_identity_decisions`. Both are `not null` with a CHECK constraint, so code written
  against the type could not even see the column it had to supply.
- **Wrong nullability** — `previous_state`, `matched_customer_id`, `decided_by` and `opened_by` were
  typed nullable when every one of them is `not null`. This is the dangerous direction: the compiler
  forces callers to handle a `null` that cannot occur, and null-guards accumulate around a
  non-existent case.
- **Invented columns** — `decided_by` and `decided_at` on an events table whose real columns are
  `actor_id` and `created_at`, plus a `created_at` on two tables that have none. A select naming
  those columns fails at runtime, in production, against a type that said it was fine.

The failure mode generalises past this file. **Absence from a narrow search is not absence of
behaviour**, and a shape that looks like its neighbours is not evidence that it _is_ like its
neighbours. The same mistake earlier in this repository's history produced a "missing" UAT
remediation that was present all along, under a helper rather than a literal, and a trigger reported
as absent because the search was scoped to a column list the trigger did not use.

**When a hand-authored type is unavoidable, pin it with a test** that compares the real catalog —
column names, nullability, enum values — against the declared expectation, so drift fails a suite
rather than a customer's request. Prefer generated types wherever practical.

## Checking work

- `npm run verify` — format, lint, typecheck, unit + database tests (PGlite), build.
- `npm run build` — enough to confirm a configuration change.
- Database tests in `supabase/tests/` replay every migration on a fresh in-memory Postgres.

## 2026-11-26 development handoff

Read `Roadmap/Handoff/PEVVY_PROJECT_HANDOFF.md` together with the other six
handoff documents before continuing feature work, and
`Roadmap/Reports/PEVVY_CLAUDE_CODE_ONBOARDING_REPORT.md` for the verified
state of the repository. Development moved from Codex to Claude Code on
2026-11-25.

The primary checkout `E:\pevvy-car-rental-saas-main` is intentionally dirty:
preserve its changes, untracked investigations, worktrees and branches. Do not
reset, clean, stash, rebase, merge, force-push, apply migrations, deploy or
access production as part of ordinary continuation. Work in an isolated
worktree cut from `origin/staging`, not from the primary checkout, which is
behind the feature lineage and mixes unrelated billing work.

Staging Supabase is `yeklucfthspvejlkffln`; production is `ysnumxtzcgzyabrghxwq`.
Production changes require explicit owner authorization. Maintenance remains
production NO-GO, while Driver Availability has owner manual acceptance 9/9.
Never represent local tests, a staging migration, or HTTP 200 as authenticated
manual acceptance or production approval.

`20261122100000_billing_platform_state_service_rpc.sql` belongs to the billing
lineage in `E:\pevvy-billing-remediation`. It is not in the staging source and
has never been applied to staging. Do not import it into feature work.

Vehicle operational status is no longer an editable field. A restriction comes
from a maintenance record, from the off-road action, or from a legacy value
awaiting resolution; `app.guard_vehicle_status` refuses any other write,
including a direct PostgREST call. A form that submits the whole vehicle row
must not carry the column.
