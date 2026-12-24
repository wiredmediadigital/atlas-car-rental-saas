# PEVVY — AI Architecture and Governance

**Document:** PEVVY_AI_00_ARCHITECTURE_AND_GOVERNANCE_20261223
**Date:** 2026-12-23
**Status:** **PROPOSED / ASSESSMENT ONLY. Nothing described here is implemented.**
**Scope of this work:** read-only inspection and specification. No dependency, credential, migration,
Edge Function, runtime integration or line of application code was added, and none is authorised by
this document. No provider has been selected, no model has been approved, no subscription has been
purchased, and no data has been sent to any third party.
**Source inspected:** `E:\pevvy-w2-integration` (git worktree, branch `integration/wave2-uat-remediation`).

---

## 0. How to read this document

Three categories of statement appear below and they are kept apart deliberately.

- **VERIFIED** — read directly out of a file in the worktree during this assessment. A file path is given.
- **REPORTED** — taken from project documentation (`CLAUDE.md`, `Roadmap/…`) and not independently
  re-derived from source in this session.
- **PROPOSED** — a recommendation. Nothing in this category exists.

Where a claim could not be checked at all, it says so. That matters more than completeness: an
architecture document that quietly guesses is worse than one that is honest about its edges.

### Method and its limits

This assessment was produced with a read-only file reader and **no search and no directory listing**
(the environment's ripgrep binary was absent, so both the glob and content-search tools failed on
every call). Every file cited below was reached by name — from `CLAUDE.md`, from
`supabase/config.toml`, from `supabase/README.md`, or by following `import` statements from
`src/App.tsx` outwards.

The consequence is a real one and is stated plainly: **this is a deep sample, not an exhaustive
inventory.** The 231 migrations in `supabase/migrations/` could not be listed or counted here; the
figure is as supplied in the task brief and is REPORTED, not verified. Statements of the form "there
is no X" in this document mean "no X was found in the files read", never "X was proven absent". Each
such statement is flagged where it is made.

---

## 1. Existing architecture assessment

Pevvy is a multi-tenant car rental SaaS. The front end is Vite + React 19 + TypeScript under `src/`;
the back end is Supabase Postgres under `supabase/migrations/` with ten Edge Functions under
`supabase/functions/`; the product is deployed as a static build.

The single most important architectural fact for any AI work is this: **authorization in Pevvy is a
database property, not an application property.** The browser holds only a publishable key
(`src/lib/supabase/client.ts`), every table is under Row Level Security, every view is
`security_invoker`, and the React route guards describe themselves — correctly — as navigation
conveniences rather than controls. Any AI feature that does not inherit that property is not a Pevvy
feature; it is a second, weaker product sitting beside Pevvy with a copy of its data.

### 1.1 Authentication and mandatory second factor (MFA / TOTP)

VERIFIED components:

- `supabase/config.toml` — `[auth.mfa.totp]` with `enroll_enabled = true` and `verify_enabled = true`,
  carrying an explicit in-file warning that **both must be true before
  `20261112100200_require_second_factor.sql` is applied to a project**, because that migration makes
  every session below `aal2` blind to tenant data and with enrolment off there would be no route to
  `aal2`.
- `supabase/migrations/20261112100200_require_second_factor.sql` — the migration that enforces it.
  (Named in `supabase/config.toml` and in `src/app/routes/guards.tsx`; file contents not read in this
  session.)
- `src/features/auth/AuthProvider.tsx`, `src/features/auth/auth-context.ts` — session state.
- `src/features/auth/SecondFactorProvider.tsx` — holds one shared answer to "is this person protected,
  and have they proved it on this session?" for the whole application. Its three-step decision order
  (`isLoading` first; unknown treated as *not enrolled*; unknown assurance treated as *not aal2*) is
  documented in the file and is the correct fail-closed shape.
- `src/features/auth/mfa.ts` — `assuranceLevel()`, `AssuranceLevel`.
- `src/features/auth/useSecondFactor.ts`.
- `src/app/routes/guards.tsx` — `RequireAuth`, `RequireSecondFactor`, placed *above* `WithWorkspace`
  because an `aal1` session is refused tenant data outright and a workspace mounted first would render
  a broken agency rather than a prompt.
- `src/pages/auth/EnrollFactorPage.tsx`, `ChallengeFactorPage.tsx`, `RecoverFactorPage.tsx` — these sit
  deliberately **outside** `RequireSecondFactor`, so a user with no factor has somewhere to go.
- `supabase/functions/mfa-reset/index.ts` and `supabase/functions/_shared/mfa-reset.ts` — the only
  Edge Function with `verify_jwt = true` in `supabase/config.toml`; mode `self` must work at `aal1`,
  mode `member` requires `aal2` read from the verified JWT inside the function.

**What this means for AI.** A verified second factor is already a precondition of reading anything.
`app.has_min_role` is REPORTED (`Roadmap/RoadMapFiles/FEATURE_TRACKER.md`, 2026-12-19 DR-A section) to
require a verified second factor itself. An AI endpoint therefore inherits MFA for free *if and only
if* it executes under the caller's JWT. The moment it uses the service role, it has silently removed
mandatory MFA from the data path — a regression nobody would see in a test that signs in as a
service client.

### 1.2 Agency tenancy (`organization_id`)

VERIFIED components:

- `supabase/README.md` records the conventions, and they are strong ones: every tenant-scoped table
  carries a `NOT NULL organization_id`; **cross-table references use composite foreign keys carrying
  `organization_id`, so a cross-tenant reference is impossible at the storage layer**; views are
  created `WITH (security_invoker = true)` and `app.assert_views_are_security_invoker()` fails the
  deploy if one is not.
- `supabase/migrations/20260813090600_rls.sql` — privileges and policies. Two independent layers:
  GRANTs decide which operations a Postgres role may attempt (`anon` is stripped of everything on
  `profiles`, `organizations`, `organization_members`, `organization_settings`, `vehicles`,
  `vehicle_documents`, `customers`, `rentals`, `rental_drivers`, `payments`, `expenses`,
  `financing_plans`, `notifications`), and POLICIES decide which rows an authenticated user sees —
  always through the helpers, so no policy re-derives tenancy by hand. The file also contains a
  self-check that fails the deploy on an unprotected table.
- `src/features/workspace/WorkspaceProvider.tsx` — the active agency. Note two details that an AI
  feature must copy: a stored or tampered preference can only ever select an agency the user is
  already a member of, and `switchOrganization` calls
  `queryClient.removeQueries({ queryKey: ['organization'] })` rather than invalidating, specifically so
  one tenant's rows are never repainted under another tenant's name while a refetch is in flight.
- `src/lib/query/keys.ts` — `queryKeys`, with the `'organization'` prefix that makes that removal work.

**What this means for AI.** There is an existing, tested cache-tenancy discipline. Any AI answer
cache, embedding store, retrieval index or conversation history must be keyed by `organization_id`
and must be dropped on agency switch by the same mechanism. A vector index shared across agencies is
a cross-tenant disclosure channel that no RLS policy can reach.

### 1.3 Role-based authorization

VERIFIED components:

- `supabase/migrations/20260813090600_rls.sql` — policies are expressed through `app.is_org_member(id)`,
  `app.has_min_role(id, 'admin')` and `app.shares_organization_with(id)`. Example:
  `organizations_select … using (app.is_org_member(id))`;
  `organizations_update … using (app.has_min_role(id, 'admin')) with check (app.has_min_role(id, 'admin'))`.
  Additional membership invariants (owner-only owner management, last-owner protection,
  no self-promotion) are enforced by `app.guard_membership_changes()`.
- `src/lib/authz/permissions.ts` — the client-side mirror, and the file is explicit that **nothing in
  it grants anything**. It holds `ORG_ROLES` (`owner`, `admin`, `manager`, `staff`), `ROLE_RANK`
  (40/30/20/10) mirroring `app.role_rank()`, `hasMinRole()` mirroring `app.has_min_role()`, and the
  `PERMISSIONS` matrix of roughly seventy `<resource>.<action>` keys each mapped to a minimum role.
  `permissions.test.ts` is documented as reading the live policy expressions back out of Postgres to
  prove the two have not drifted.
- `src/app/routes/guards.tsx` — `RequirePermission` uses `can(role, permission)`.

The matrix is the ready-made vocabulary for AI tool authorization. A sample of the lines that matter
most to an assistant: `reports.view: 'manager'`, `financing.view: 'manager'`, `gps.view: 'manager'`,
`billing.manage: 'owner'`, `invoices.view: 'staff'`, `invoices.void: 'manager'`,
`rentals.reverse_charge: 'manager'`, `rentals.negotiate_pricing: 'manager'`,
`customers.delete: 'admin'`, `team.resetFactor: 'owner'`.

The commentary in that file is worth preserving in the AI design verbatim in spirit: GPS viewing sits
with the manager rather than the desk because *"a vehicle's position during an active rental is a
customer's movements"*. An AI briefing that casually includes vehicle positions for a staff reader
breaks a boundary somebody thought about.

### 1.4 Billing and subscription entitlements

VERIFIED components:

- `src/features/billing/api.ts` — four reads, one write, three server operations:
  `billing_overview`, `billing_access`, `billing_available_plans`, `billing_history`,
  `billing_set_email`, and the `billing` Edge Function with actions `status`, `checkout`, `portal`,
  `reconcile`, `change_plan`. The browser names a *plan key*, never a Stripe price; a price arriving
  from the browser is not read at all.
- `src/features/workspace/WorkspaceProvider.tsx` — loads `fetchBillingAccessState` once per shell,
  scoped to the active agency, because `usePermission` has to answer synchronously. **A failed read is
  not a restriction**: the interface withdraws nothing when the query errors.
- `src/lib/authz/permissions.ts` — the read-only wind-down as the interface sees it:
  `AVAILABLE_WHEN_RESTRICTED`, `AVAILABLE_WHEN_CLOSING`, `WITHDRAWN_WHEN_RESTRICTED`,
  `WITHDRAWN_WHEN_CLOSING`, and the rule that read actions (`view`, `history`) survive and write
  actions do not. The file records that the database decides this with **54 RLS policies and four
  function guards, from `20261103100000` onwards**.
- `supabase/functions/billing-webhook/index.ts` — `verify_jwt = false` in `supabase/config.toml`
  because Stripe is the caller; the signature check inside the function stands in its place.
- `supabase/functions/pricing/index.ts` — public, read-only, `verify_jwt = false`.

`app.billing_may_write` is REPORTED by the task brief as the write gate. I did not read its definition
(no search tool), so its exact signature is not asserted here. What **is** VERIFIED is the shape of
the rule it implements and the list of exceptions, in `src/lib/authz/permissions.ts`.

**What this means for AI.** The entitlement machinery an AI feature needs already exists and should
not be duplicated. An AI capability is a product entitlement: it belongs in the same plan catalogue,
read through the same `billing_available_plans` / `billing_overview` path, and it must respect the
wind-down. A restricted agency keeps what it can read. An AI assistant that is strictly read-only is
therefore *arguably* a read capability — but that is a commercial decision, not an architectural one,
and it is listed in §8 as requiring owner approval. The one thing that is not a decision: AI must
never become a route by which a restricted or closing agency performs a write it is otherwise refused.

### 1.5 Feature gating

There is no single generic feature-flag service in the files read. What exists instead, and is
better suited to AI, is per-capability gating at three layers:

- **Entitlement** — the billing projection and `billing_access` (`src/features/billing/api.ts`).
- **Role** — the `PERMISSIONS` matrix and `RequirePermission` (`src/lib/authz/permissions.ts`,
  `src/app/routes/guards.tsx`).
- **Per-agency opt-in** — the public booking feature is the precedent to copy. `CLAUDE.md` records
  that both the agency switch and **every per-vehicle opt-in default to off**; the 2026-12-19
  `FEATURE_TRACKER.md` entry records a staging check in which a disabled agency returns 404,
  indistinguishable from an unknown slug.
- **Not-yet-open modules** — `src/app/routes/upcomingModules.ts` and `src/pages/ModulePage.tsx` give an
  existing pattern for a navigable-but-inert section.

**PROPOSED:** AI follows the public booking precedent exactly — a per-agency switch stored in
`organization_settings`, defaulting to **off**, with every AI capability individually opt-in, and a
disabled agency receiving a refusal that discloses nothing about whether the capability exists.

### 1.6 Audit events and security history

VERIFIED/REPORTED components:

- `public.security_events` — REPORTED in `Roadmap/RoadMapFiles/FEATURE_TRACKER.md` (2026-12-19) as
  *"the append-only history precedent"*. Its migration was not located in this session.
- `public.invitation_delivery` — VERIFIED indirectly: `supabase/functions/_shared/team-email.ts`
  declares `DeliveryState` as mirroring it (`pending`, `accepted_by_provider`, `failed`,
  `manual_link`, `not_configured`). This is an outcome-recording precedent worth copying exactly,
  including its honesty: `accepted_by_provider` means an HTTP call returned success, and the system
  never claims "delivered" because no email API can tell you that.
- `public.account_closure_objects` — VERIFIED in `supabase/functions/account-closure/index.ts`; a
  durable work ledger with `deleted_at` marking, used to make a destructive multi-stage job resumable.
- Membership history — `team.history: 'admin'` in `src/lib/authz/permissions.ts`.
- `public.notifications` — see §1.9.

**What this means for AI.** There is a house style for recording what happened: append-only, in
Postgres, under RLS, with honest state names. AI audit logging should be a new table in that style
rather than a log line in a function, because a console log in a Supabase Edge Function is not
tenant-scoped, is not retained on an agency's behalf, and cannot be shown to an auditor.

### 1.7 Edge Functions and server-side execution

VERIFIED from `supabase/config.toml` and the function sources read:

| Function | `verify_jwt` | Caller | What stands in for the platform check |
|---|---|---|---|
| `billing` | true (default) | signed-in owner | also calls `auth.getUser()` itself — "the platform check is never trusted alone" |
| `billing-webhook` | false | Stripe | Stripe signature verification |
| `pricing` | false | signed-out visitor | read-only, returns nothing a landing page does not render |
| `public-booking` | false | the public | narrowness of what three RPCs answer + rate limit + honeypot + minimum time on form |
| `team-invitations` | false | invitee with no session | every action except `preview` demands a live session; all DB work runs through a client carrying the user's token |
| `account-closure` | false | scheduler | `ACCOUNT_CLOSURE_RUNNER_SECRET`, constant-time compare |
| `account-closure-notice` | false | scheduler or user session | bearer secret, or a session that can see the named agency |
| `customer-messages` | false | scheduler only | `CUSTOMER_MESSAGE_RUNNER_SECRET`, constant-time, **never matches if unset or <24 chars** |
| `mfa-reset` | true | signed-in user | `aal2` read from the verified JWT inside the function |
| `gps-provider` | (not read) | — | — |

Shared modules VERIFIED or named by import:
`supabase/functions/_shared/public-booking.ts`, `_shared/public-booking-rates.ts`,
`_shared/booking-lead-email.ts`, `_shared/team-email.ts`, `_shared/email-layout.ts`,
`_shared/auth-emails.ts`, `_shared/customer-messages.ts`, `_shared/account-closure.ts`,
`_shared/mfa-reset.ts`.

Two architectural habits in these functions are exemplary and are adopted as requirements for AI work:

1. **The entrypoint decides nothing.** `supabase/functions/public-booking/index.ts` says it outright:
   *"This file is a Deno shim and decides nothing … An entrypoint is outside tsconfig and no test can
   reach it, so keep it that way: a new branch here is a branch nothing checks."* Every decision lives
   in `_shared/`, where the test suite reaches it. `account-closure/index.ts` repeats the pattern.
2. **Constant-time secret comparison that fails closed on misconfiguration.**
   `supabase/functions/customer-messages/index.ts` — `secretMatches()` returns false for any expected
   secret that is unset or shorter than 24 characters.

`CLAUDE.md` records the operational trap that must be carried into any AI plan: **pushing migrations
does not deploy Edge Functions**, and an undeployed function fails at runtime as "could not reach the
server". `Roadmap/RoadMapFiles/FEATURE_TRACKER.md` shows this is not theoretical — a 2026-11-25 audit
found 3 of 9 functions deployed to staging.

### 1.8 Financial read models — the deterministic calculators that already exist

This is the most valuable existing asset for AI, and the reason an AI model in Pevvy never needs to
do arithmetic.

VERIFIED in `src/features/reports/api.ts` — every call is one RPC returning an aggregate, and the
module states why: *"Nothing here downloads rows and adds them up in the browser … would be a second
implementation of revenue that could drift from the one the rest of the product uses."* And:
*"Authorization is not asserted here. Each function refuses on its own, in the database, under the
caller's own row-level security."*

- `report_business_summary(p_organization_id, p_from, p_to)`
- `report_position_summary(p_organization_id)`
- `report_financial_series(…, p_granularity, p_currency)`
- `report_fleet_performance(p_organization_id, p_from, p_to)`
- `report_distance_revenue(…)` — separate from fleet performance on purpose: fleet revenue is measured
  from payments (right for cash, cannot be split by what was charged, because *"a payment carries an
  amount, not a reason"*), while distance revenue comes from the charge ledger
- `report_utilisation_series(…, p_granularity)`
- `report_expense_breakdown(…, p_dimension)`
- `report_rental_operations(…)`, `report_rental_values(…)`
- `report_customer_cohorts(…)`, `report_customer_revenue(…, p_limit)`
- `report_customer_balances(p_organization_id, p_currency, p_limit, p_offset)` — paginated **in the
  database**, `BALANCE_PAGE_SIZE = 20`
- `report_financing_position(…)`, `report_gps_coverage(…)`, `report_compliance_summary(…, p_lead_days)`

VERIFIED in `src/features/invoices/api.ts` — every state change is an RPC, never a client write:
`rental_invoice_draft`, `rental_invoice_issue` (idempotency key), `rental_invoice_void`,
`rental_credit_allocate`, `rental_credit_note_issue`, `rental_invoice_detail`,
`rental_invoice_position`, `rental_invoice_reissue_preview`, `rental_invoice_reissue_confirm`,
`invoice_summary`, and the `invoice_ledger` view (`security_invoker`, so RLS scopes it; the
organization filter *narrows* a result, it does not guard one). Money is never combined across
currencies: *"this product holds no exchange rate, and inventing one in a total somebody reconciles
against is the worst place to start."*

VERIFIED in `src/features/rentals/deposits.ts` — `app.rental_deposit_position` derives every deposit
figure from payment rows, and the module recomputes none of it. The six distinctions it keeps apart —
`collected`, `applied` (an *internal* transfer, **not** a refund), `refunded` (the only external money
out), `held`, `release_pending`, `available`, `outstanding` — are exactly the distinctions a language
model will blur if it is allowed to narrate them freely. `DepositSettlement` has eleven values.

VERIFIED in `src/lib/money/money.ts` — money is integer **minor** units plus an ISO 4217 code,
everywhere; `assertSafeMinor` guards the JSON-number boundary; fraction digits are derived from `Intl`
so JPY (0), most currencies (2) and KWD/BHD/TND (3) are correct without a hand-maintained table.

VERIFIED in `src/lib/export/csv-export.ts` — `collectForExport`, with a shared row ceiling and a
truncation flag, used by the invoice export so that *"a file cannot disagree with the screen it was
started from"*. The same discipline applies to anything an AI summarises.

**The WP8 constraint.** `Roadmap/RoadMapFiles/FEATURE_TRACKER.md` (2026-12-19 matrix) records
**"WP8 profitability | Pre-existing surface only | Revoked claim | No | No | GATED — 4 of 12 decisions
blocking; the activation text is revoked outright."** The 2026-12-23 entry records UAT-04 as a
**naming-only** change — "Rental settlements", "Settlements less direct costs" — with *"No accrual
model or revenue-recognition policy introduced"*. **Pevvy does not currently have an agreed
profitability or revenue-recognition model.** Any AI feature that says the word "profit" is inventing
an accounting policy the owner has explicitly not approved. This is a hard constraint, carried into
File 2 as a binding rule on AI-04.

### 1.9 Customer communications and email

VERIFIED components:

- `supabase/functions/customer-messages/index.ts` — the queue drainer. `enqueue_due_customer_reminders`,
  then `customer_messages_claim(p_limit)`, then per row `customer_message_record_outcome(p_message_id,
  p_sent, p_detail)`. **There is deliberately no user path**, because *"a signed-in member calling this
  would decide, by the timing of their click, which customers heard from the agency and when"*, and
  `app.customer_messages_claim` is granted to `service_role` alone for that reason.
- `resolveRecipient` in `supabase/functions/_shared/customer-messages.ts` — **refuses by default**.
  `CUSTOMER_EMAIL_MODE` must be `live`, or the address must appear in `CUSTOMER_EMAIL_ALLOWLIST`, and a
  held message is recorded as **held**, not dropped. The reasoning in the file is the correct one and
  should govern AI sending too: *"a guard that has to be switched on to protect anybody is a guard that
  will be off on the day it matters."*
- `deliverMessage` in `supabase/functions/_shared/team-email.ts`, layout in `_shared/email-layout.ts`,
  auth templates generated from `_shared/auth-emails.ts` into `supabase/templates/*.html` (regenerated
  with `UPDATE_EMAIL_TEMPLATES=1 npx vitest run supabase/tests/email-templates.test.ts`;
  `npm run verify` fails if a committed file no longer matches its source).
- Lead notification path: `supabase/functions/public-booking/index.ts` → `app.public_booking_lead_notice`
  → `envelopesFor()` in `_shared/booking-lead-email.ts`, which decides order, apparent sender and the
  agency's hourly cap — *"an empty list is a capped agency, and this cannot tell the difference or get
  it wrong."*
- Transport configuration: `TEAM_EMAIL_PROVIDER`, `TEAM_EMAIL_API_KEY`, `TEAM_EMAIL_FROM`,
  `TEAM_APP_URL`. `Roadmap` memory records email delivery as live since 2026-11-04.
- `public.notifications` and the in-product feed — `src/features/notifications/api.ts`:
  `notification_feed`, `notification_unread_count`, `notification_mark_read`,
  `notification_mark_all_read`, `notification_dismiss`, plus snooze. **No client-reachable way to
  author a message**; events are written by triggers on authoritative tables, and the feed function
  decides what this caller may know *before it returns a row*, so a member who cannot see Financing
  never receives a financing amount, a lender name, or even a count of what they are missing.

**What this means for AI.** `notification_feed` is the single best existing model for AI output
redaction: filtering happens server-side, per-caller, before the row leaves the database — never in
the client, and never after the model has already seen it.

### 1.10 Fleet and rental reporting

VERIFIED/REPORTED components: `public.vehicle_fleet` (a view; occupancy is derived from contracts and
never stored — `supabase/README.md`), availability search, `src/features/vehicles/equipment.ts`,
`report_fleet_performance`, `report_utilisation_series`, `report_distance_revenue`,
`report_gps_coverage`, `report_compliance_summary`.

Two hard domain rules from `CLAUDE.md` that bind any AI feature touching the fleet:

- **Vehicle operational status is not an editable field.** A restriction comes from a maintenance
  record, from the off-road action, or from a legacy value awaiting resolution.
  `app.guard_vehicle_status` refuses any other write, *including a direct PostgREST call*. A form —
  or an AI tool — that submits a whole vehicle row must not carry the column.
- `public.vehicle_take_off_road` / `public.vehicle_return_to_service` is REPORTED
  (`FEATURE_TRACKER.md`) as a complete tested template for a restriction action: definer, pinned
  search path, `select … for update`, `has_min_role(org,'manager')`, a **mandatory reason**, refusal
  when already restricted or an active rental exists, a paired release action, and a write guard that
  refuses direct PostgREST writes. This is the shape any future AI-initiated operational action must
  take — and the human, not the model, supplies the reason.

Also REPORTED from the same source, and directly relevant: **`convert_booking_lead` unconditionally
inserts a new customer every time** rather than matching an existing one. Any AI feature that reasons
about "this customer" across the public booking boundary will be reasoning about duplicates.

### 1.11 Internationalization

Assessed from the files read; **not exhaustively verified** (no search tool).

What exists is *locale-correct formatting* rather than a translation layer:

- `src/lib/money/money.ts` — `Intl`-derived currency fraction digits; amounts always paired with an
  ISO 4217 code; no exchange rate anywhere in the product.
- Time zones are per agency — `organizations.time_zone`, read in
  `supabase/functions/customer-messages/index.ts` and passed through `AgencySummary.timeZone` in
  `supabase/functions/public-booking/index.ts`. `src/types/database.ts` instructs that a `date` is
  read with `parseIsoDate(value, agencyTimeZone)` and **never** `new Date(value)`.
- `locale` is carried on an outgoing message — `InvitationMessage.locale` in
  `supabase/functions/_shared/team-email.ts`.
- Phone handling is explicitly international: `libphonenumber-js` in `package.json` and in
  `supabase/functions/public-booking/index.ts` (country code + E.164 round-trip validation);
  `phoneKey()` in `src/features/customers/identity.ts` is deliberately *not* a full E.164 parse
  because *"this product is international, agencies record numbers in whatever form the customer gives,
  and guessing a country code would corrupt more numbers than it would tidy."*
- Document types are country-neutral by design — `DOCUMENT_TYPE_OPTIONS` in
  `src/features/customers/identity.ts`.
- User-facing strings are English literals in source: `ROLE_LABELS` / `ROLE_DESCRIPTIONS` in
  `src/lib/authz/permissions.ts`, `DOCUMENT_TYPE_LABELS` in `src/features/customers/identity.ts`,
  `settlementLabel()` in `src/features/rentals/deposits.ts`.

**No i18n framework (no `react-i18next`, `formatjs` or equivalent) appears in `package.json`.** That
is VERIFIED from the dependency list and is the one negative claim here I am confident in.

**What this means for AI.** This is one of the few places where AI is a genuine architectural *fit*
rather than a bolt-on: a model can produce a reply in the reader's language without a translation
pipeline. But it also means AI output is the first multilingual surface in the product, and the
quality bar for a customer-facing message in a language no one on the team reads is a governance
problem, not a prompt problem. It is why AI-03 is approval-gated in File 2.

### 1.12 Data retention and account closure

VERIFIED components in `supabase/functions/account-closure/index.ts` and `_shared/account-closure.ts`:

- RPCs, all reached through `public` wrappers: `organization_has_live_subscription`,
  `organization_claim_purge`, `closure_state_of`, `organization_collect_objects`,
  `organization_purge_data`, `purge_expired_booking_leads`.
- `public.account_closure_objects` — the resumable work ledger, with `AUTH_USERS_BUCKET` and
  `authUserKey()` letting auth-user removal share the same queue.
- `RUN_BUDGET_MS = 120_000`, `PAGE = 500` (deliberately below `config.toml`'s `max_rows = 1000`, "so a
  short page really is the last one"), `IN_CHUNK = 100`.
- Storage removal across the private buckets, then `organization_purge_data`, then auth user and
  profile deletion.
- `supabase/functions/account-closure-notice/index.ts` — the notices that follow a closure request.
- `src/lib/authz/permissions.ts` — the closing-agency matrix, including the reasoning that
  `leads.delete` survives both wind-downs because *"the Data Processing Addendum promises an agency can
  act on a renter's request to be forgotten, and that promise does not lapse with a subscription."*

`app.organization_purge_tables` is REPORTED (task brief and `FEATURE_TRACKER.md`). The crucial
property, REPORTED in `FEATURE_TRACKER.md`: **the purge self-check raises if any `public` table
carrying `organization_id` is missing from its purge/keep lists.** That is a deploy-time guarantee
that no new tenant table can be forgotten by the eraser.

**What this means for AI.** This is the single strongest reason to keep AI state inside Postgres.
Any AI table carrying `organization_id` is automatically caught by the purge self-check and must be
registered. Conversation transcripts, embeddings, cached answers or usage ledgers held **outside**
Postgres — in a vendor's thread store, a managed vector database, or a provider's training/retention
pipeline — are invisible to that self-check and would silently break a closure promise the product
already makes in writing on `src/pages/legal/DataProcessingPage.tsx`.

### 1.13 Other reusable components worth naming

- `src/lib/supabase/errors.ts` — `AppError`, `toAppError`, `functionErrorKind`; error *kinds*
  (`permission`, `validation`, `notFound`, …) that already drive retry policy in
  `src/app/providers/AppProviders.tsx`.
- `src/lib/supabase/storage.ts` — `SENSITIVE_FILE_CACHE_CONTROL`.
- `src/features/customers/documents.ts` — private bucket `customer-documents`, object keys
  `<organization_id>/<customer_id>/…` where *"the key is the access check"*, `SIGNED_URL_TTL_SECONDS =
  300`, `DOCUMENT_MAX_BYTES = 10 MiB`, allowed MIME types `application/pdf`, `image/png`, `image/jpeg`,
  `image/webp` — **SVG absent on purpose, "it is an executable format on the storage origin"** — and
  `detectDocumentType()`, which identifies a file by magic bytes rather than by its extension. This is
  the complete intake-safety template for AI-05.
- Seven private buckets (`supabase/README.md`): `organization-logos`, `vehicle-photos`,
  `vehicle-documents`, `customer-documents`, `rental-documents`, `expense-receipts`,
  `financing-documents`.
- `src/features/customers/identity.ts` — `maskDocumentNumber()` (masked tail by default, revealing the
  whole value is a decision somebody makes), `documentNumberKey()` mirroring
  `document_number_normalized` in the database.
- `src/types/database.ts` — hand-authored contract mirroring the migrations; note the constraint that
  row shapes must remain **type aliases, not interfaces**, or every query result silently collapses to
  `never`.
- Testing: `supabase/tests/` replays every migration on a fresh in-memory Postgres (PGlite) and
  exercises it as the `authenticated` role, so **RLS is genuinely in force in the test suite**
  (`supabase/README.md`). `npm run verify` = format, lint, typecheck, unit + database tests, build.
- `@react-pdf/renderer` for documents; `react-markdown` + `remark-gfm` already present (relevant: an AI
  answer rendered as Markdown has an existing, already-reviewed renderer and does not justify a new
  dependency).

---

## 2. Architectural constraints — stated before any infrastructure is recommended

### Hard invariant A — the private `app` schema must never be exposed through PostgREST

VERIFIED: `supabase/config.toml` line 13 — `schemas = ["public", "graphql_public"]`. `CLAUDE.md`
records that this list is authoritative and that `"app"` has never appeared in it on any branch.

The reason, from `CLAUDE.md` and corroborated by the comment blocks in
`supabase/functions/public-booking/index.ts` and `supabase/functions/account-closure/index.ts`:
**68 of the 259 `app` functions are granted to `authenticated`.** Exposing the schema turns every one
of them into a directly callable REST endpoint for any signed-in user of any agency — including
`app.assign_invoice_number`, which takes an organization id and increments that agency's statutory
invoice counter **with no membership check of its own**.

The approved escape hatch is already built and is the pattern to follow: a thin wrapper in `public` —
invoker rights (never `security definer`), `set search_path = ''`, revoked from `public, anon,
authenticated`, granted to `service_role` alone, with a `do $$ … $$` block that refuses to apply
unless that holds. Migrations `20261229100000` and `20261230100000` are the pattern.

This history is instructive and should be read before any AI function is written: `app` *was* reached
via `service.schema('app')` in two functions, PostgREST answered `PGRST106 Invalid schema: app`, and
**the public booking page returned 503 to every request** — including for a slug that did not exist,
which should have been a 404, because it failed before any slug was resolved. The fix was wrappers,
not exposure. `CLAUDE.md` is categorical: *"Never restore schema exposure to recover billing, webhook,
MFA or public booking functionality — a booking page that answers 503 is not a reason to move a tenant
boundary."* **An AI feature that answers 503 is not a reason either.**

### Hard invariant B — AI retrieval runs under the caller's own authorization

RLS and tenant isolation are enforced in the database. Therefore:

> **Any AI retrieval path must execute under the caller's own JWT, through the same RPCs, views and
> policies the interface uses. A service-role bypass is forbidden on the read path, with no
> exceptions.**

Three consequences, each of which closes a class of bug permanently:

1. A prompt-injection payload that persuades the model to "query all agencies" produces **zero rows**,
   because the database refuses the query. The attack fails at the storage layer, not at the prompt.
2. A bug in AI tool-routing code cannot leak across tenants. The worst case is a wrong-but-permitted
   query inside the caller's own agency.
3. Mandatory MFA is inherited automatically (§1.1). A service-role path would silently discard it.

The cost is real and should be acknowledged: it rules out a background pre-computation that reads
across agencies with elevated privilege, and it means any cache is per-caller or per-(agency, role).
That cost is correct. It is the price of the property that makes the rest of the governance section
short.

### Hard invariant C — the deployment reality

- Pushing migrations does **not** deploy Edge Functions (`CLAUDE.md`). Any AI function needs
  `npx supabase functions deploy <slug>` and `npm run setup:site` verification.
- `supabase/config.toml` is **not** a way to configure the hosted project; `supabase config push`
  uploads the whole file and would overwrite real Auth settings (`supabase/README.md`, and the warning
  block at the top of `[auth]`).
- Never edit an existing migration; a schema change is a new, later-dated file (`CLAUDE.md`).
- Staging is `yeklucfthspvejlkffln`; production is `ysnumxtzcgzyabrghxwq`; production changes require
  explicit owner authorization (`CLAUDE.md`).

### Soft constraints

- **No AI/LLM dependency exists today.** VERIFIED from `package.json`: the dependency list is
  `@hookform/resolvers`, `@radix-ui/*`, `@react-pdf/renderer`, `@supabase/supabase-js`,
  `@tanstack/react-query`, `clsx`, `libphonenumber-js`, `lucide-react`, `maplibre-gl`, `react`,
  `react-dom`, `react-hook-form`, `react-markdown`, `react-router-dom`, `remark-gfm`,
  `tailwind-merge`, `zod`. No vector store, no embedding library, no model SDK. `pgvector` was not
  observed in any file read (not proven absent).
- `supabase/config.toml` contains `openai_api_key = "env(OPENAI_API_KEY)"` under `[studio]`. **This is
  Supabase Studio's own local-development convenience and is not a Pevvy AI integration, not a
  product dependency, and not evidence of an approved provider.** It is noted only so nobody later
  mistakes it for one.
- `max_rows = 1000` on the Data API caps any single retrieval page.
- Edge Function wall-clock limits apply; `account-closure` budgets itself at 120 s and resumes.
- The product is a static build; there is no application server to host a long-lived AI process.
- Release discipline is strict and slow by design: `Roadmap` documents repeatedly distinguish
  implemented / certified / deployed / owner-accepted, and `CLAUDE.md` forbids representing local
  tests, a staging migration or HTTP 200 as acceptance. AI features inherit that ladder.

---

## 3. AI provider architecture — options compared

**No provider is assumed, recommended for procurement, or approved by this document.** The comparison
below is on architectural properties that hold regardless of which vendor is eventually chosen.
Capability and price claims are **not** made here; see §4 and File 2 §3 for why, and for where to
verify them.

### Option 1 — Direct provider API called from the browser

The React client calls an LLM vendor's HTTP API directly.

- Security: **disqualifying.** A provider key in the browser is a public key. `CLAUDE.md` already
  forbids secrets in `VITE_` variables for exactly this reason, and `src/lib/config/env.ts` refuses
  to start the application against a privileged key. Beyond the key, the browser would have to send
  tenant data to a third party with no server-side redaction, no audit record and no rate limit.
- **Rejected outright. Not a trade-off; an invariant violation.**

### Option 2 — Direct provider API, server-side, inside the existing Edge Functions

A new Edge Function holds the provider key as a function secret and calls one vendor's API.

- **Security:** strong, *provided* the retrieval half runs under the caller's JWT. This is achievable
  and is exactly what `team-invitations` already does — hold a privileged capability in the function
  while performing database work through a client carrying the user's token.
- **Latency:** best available. One network hop from Supabase's edge to the provider. No gateway, no
  intermediate service.
- **Cost:** provider tokens only. No gateway fee, no extra compute.
- **Operational complexity:** lowest. No new infrastructure, no new deploy target, no new on-call
  surface. Reuses `supabase/functions/_shared/*`, the existing secret mechanism, the existing
  deploy command and `npm run setup:site`'s deployment check.
- **Portability:** poor if written naively — a vendor's request/response shape spreads through the
  code. Mitigated almost entirely by Option 3, which is a code-structure decision rather than an
  infrastructure one.
- **Effort:** lowest.

### Option 3 — Provider-neutral abstraction, server-side

Option 2 plus a narrow internal interface: one module defines "send these messages, with these tool
definitions, get back text or a tool call", and a per-vendor adapter implements it.

- **Security:** identical to Option 2. The abstraction is a code boundary, not a trust boundary.
- **Latency / cost:** identical to Option 2 (no added hop).
- **Operational complexity:** marginally higher than Option 2 — a second adapter is only written when
  a second provider is actually wanted.
- **Portability:** **good, and this is the point.** It also buys something more immediately valuable
  than vendor-switching: testability. Pevvy's house style already demands it — the Deno entrypoints
  decide nothing and all logic lives in `_shared/` where tests reach it. A provider adapter behind an
  interface can be faked in `supabase/tests/`, which means AI behaviour can be regression-tested
  **without a network call, without a key and without spending money on CI**.
- **Effort:** low; perhaps a day more than Option 2, recovered the first time a test needs to run.
- **Caution (YAGNI):** the abstraction must stay *narrow*. A speculative "universal LLM framework"
  that models every vendor's every feature is the Golden Hammer anti-pattern and would be worse than
  Option 2. One interface, one adapter, extended only on real pressure.

### Option 4 — Managed AI gateway (vendor-neutral routing/observability layer)

A third-party gateway in front of one or more providers, adding routing, caching, spend limits,
retries and observability.

- **Security:** **adds a third party that sees every prompt**, which in Pevvy's case means tenant
  operational data. That is a new data-processing relationship requiring its own DPA, its own privacy
  disclosure on `src/pages/legal/DataProcessingPage.tsx`, and its own answer to the account-closure
  erasure promise (§1.12). It is a second place a tenant boundary can be broken.
- **Latency:** an extra hop, typically modest but non-zero and now dependent on a *second* vendor's
  availability.
- **Cost:** provider tokens plus gateway fees.
- **Operational complexity:** lower per-feature (budgets, routing and observability come free) but
  higher per-organisation (a second vendor relationship, a second status page, a second outage mode).
- **Portability:** nominally better; practically, it exchanges lock-in to a model vendor for lock-in
  to a gateway vendor.
- **Effort:** moderate, mostly contractual and compliance rather than engineering.
- **Assessment:** the features a gateway sells — spend caps, per-tenant budgets, caching, audit —
  are features Pevvy needs to own *in Postgres anyway*, because per-agency metering must survive
  account closure and must be readable by the agency under RLS. Buying them externally does not
  remove that requirement. **Not recommended for the MVP; reconsider at scale.**

### Option 5 — A dedicated AI service (separate deployable)

A standalone service (Cloud Run / container) owning orchestration, retrieval and any vector index.

- **Security:** it must either hold a service-role key — violating Hard invariant B — or forward the
  caller's JWT, in which case it has gained nothing over Option 3 except a network hop.
- **Latency:** worst of the server-side options.
- **Cost:** a new always-on or cold-starting compute bill on top of tokens.
- **Operational complexity:** **highest, and by a wide margin.** A new deploy target, a new secret
  store, new networking, new monitoring, new CI, in a project whose own records show that merely
  keeping ten Edge Functions deployed to staging has repeatedly been a problem
  (`FEATURE_TRACKER.md`: 3 of 9 deployed, 2026-11-25).
- **Portability:** good.
- **Effort:** highest.
- **Assessment:** **not justified now.** It becomes justified only by requirements Pevvy does not yet
  have: long-running jobs exceeding Edge Function limits, a self-hosted model, or a large shared
  vector index. **Do not build it speculatively.** Option 3 can be lifted into Option 5 later with
  little waste, because the orchestration logic would already be isolated in `_shared/`.

### Summary

| | Security | Latency | Cost | Ops complexity | Portability | Effort |
|---|---|---|---|---|---|---|
| 1 Browser-direct | **Disqualifying** | Best | Tokens | Low | Poor | Low |
| 2 Edge Function, direct | Strong | **Best** | **Tokens only** | **Lowest** | Poor | **Lowest** |
| 3 Edge Function + thin abstraction | **Strong** | **Best** | **Tokens only** | **Low** | **Good** | Low |
| 4 Managed gateway | Weaker (3rd party) | +1 hop | Tokens + fees | Mixed | Moderate | Moderate |
| 5 Dedicated service | Strong or Weak* | Worst | Tokens + compute | **Highest** | Good | Highest |

\* depends entirely on whether it forwards the caller's JWT or holds a service-role key.

### PROPOSED recommendation

**Option 3 — server-side orchestration inside a new Supabase Edge Function, behind a narrow
provider-neutral adapter interface, with retrieval performed under the caller's JWT.**

Concretely, the proposed shape (none of which exists):

- `supabase/functions/ai-assistant/index.ts` — a Deno shim that decides nothing. It authenticates the
  caller (`verify_jwt = true` **and** `auth.getUser()` inside, following the `billing` precedent),
  builds two clients, and hands dependencies to `_shared/`.
  - **Client 1 — caller-scoped.** Created with the request's `Authorization` header. **All tenant
    reads go through this client**, so RLS, MFA and role checks apply exactly as they do for the
    browser. This is the `team-invitations` pattern.
  - **Client 2 — service-scoped.** Used *only* for AI's own bookkeeping — the audit record, the usage
    meter — on tables whose rows are keyed by `organization_id` and which are readable by the agency
    under RLS. It never reads tenant business data.
- `supabase/functions/_shared/ai/` — orchestration, tool registry, redaction, grounding, injection
  defence. All of it testable without a network call.
- `supabase/functions/_shared/ai/providers/` — one adapter per vendor, plus a fake for tests.
- The provider key lives as an Edge Function secret. **Never** a `VITE_` variable. Never logged, never
  returned in an error body.

---

## 4. A note on provider documentation, capability and price

The task required that any capability or pricing claim cite current official provider documentation.
**This run had no web-access tool**, so no provider page could be fetched, and consequently **this
document makes no capability or pricing claim about any provider.**

That is a deliberate refusal rather than an omission. Quoting a token price or a context-window figure
from training-time memory into a commercial feasibility document is precisely the failure mode this
architecture is meant to prevent in the product itself — a confident number with no source. The
honest form is a model with the prices left as named inputs.

Before any commercial decision, the following must be read and the figures transcribed into File 2 §3
with the date they were read:

- OpenAI API pricing — `https://openai.com/api/pricing/` and `https://platform.openai.com/docs/pricing`
- OpenAI data controls / retention for API data — `https://platform.openai.com/docs/guides/your-data`
- Anthropic API pricing — `https://www.anthropic.com/pricing#api`
- Anthropic commercial terms and data usage — `https://www.anthropic.com/legal/commercial-terms`
- Google Vertex AI generative pricing — `https://cloud.google.com/vertex-ai/generative-ai/pricing`
- AWS Bedrock pricing — `https://aws.amazon.com/bedrock/pricing/`
- Azure OpenAI pricing — `https://azure.microsoft.com/pricing/details/cognitive-services/openai-service/`

For each candidate, four non-price questions matter at least as much and must be answered from the
vendor's own documentation, in writing, before a single byte of tenant data is sent:

1. **Retention.** How long are request and response payloads retained, where, and can retention be set
   to zero? If it cannot, §1.12's erasure promise cannot be kept.
2. **Training.** Is API data excluded from model training by default, or only on request/by contract?
3. **Residency.** Can processing be pinned to a region? Pevvy is international and has Canadian
   (PIPEDA) exposure — §5.7.
4. **Sub-processors and DPA.** Is there a signable Data Processing Agreement naming sub-processors,
   and does it support the agency-as-controller / Pevvy-as-processor /
   provider-as-sub-processor chain that `src/pages/legal/DataProcessingPage.tsx` already describes to
   agencies?

A provider that fails (1) or (2) is not a candidate for Pevvy regardless of price or quality.

---

## 5. Security and governance specification

Everything in this section is **PROPOSED**. None of it is implemented.

### 5.0 Three statements, stated plainly

> **The model is never an authorization boundary.** Nothing is withheld from a caller because the
> prompt asked the model not to mention it. Access is decided by RLS, by `app.is_org_member`, by
> `app.has_min_role`, and by the tool registry's role check — all of which execute whether the model
> cooperates or not. A model that is persuaded, confused or jailbroken must be unable to obtain a
> single row the same user could not obtain by typing a URL.

> **The model is never a DBA.** There is no free-text SQL tool, no `execute_query`, no schema
> introspection tool, and no tool that composes a filter the model wrote. Tools are a fixed,
> enumerated set of existing RPCs with typed, validated parameters. The model chooses *which* tool and
> *what arguments within a validated schema*; it never chooses *what the query is*.

> **The model is never an authoritative financial calculator.** Every figure shown to a user comes
> from a deterministic server-side computation — `report_*`, `invoice_ledger`, `invoice_summary`,
> `app.rental_deposit_position`, `rental_invoice_position`. The model may select, order and narrate
> figures; it may never produce one. Any number in AI output that cannot be traced to a specific tool
> result is a defect, and the evaluation suite (§5.12) must fail the build on it.

### 5.1 Tenant isolation at the retrieval boundary

- Every tenant read executes through the caller-scoped client (Hard invariant B). No exception, no
  "just this one aggregate", no "it's only counts".
- `organization_id` is never taken from the model's output or from the request body as an authority.
  It is resolved from the caller's memberships server-side; a request naming an agency the caller is
  not a member of is refused with a generic refusal that discloses nothing about whether that agency
  exists (the public-booking 404 precedent).
- Tool results are tagged with the `organization_id` they came from, and the orchestrator asserts that
  every result in a turn carries the same one. A mismatch aborts the turn and raises an audit record;
  it is never "cleaned up" and continued.
- No cross-agency aggregate exists as a capability. Benchmarking an agency against "similar agencies"
  is a distinct product with distinct consent requirements and is explicitly **out of scope**.

### 5.2 Tenant isolation at the execution boundary

- Conversation history, cached answers, retrieved context, embeddings and usage records live in
  Postgres, in `public`, carrying `organization_id`, under RLS, registered with
  `app.organization_purge_tables` (§1.12).
- No provider-hosted conversation/thread store, no provider-hosted file store, no external vector
  database for the MVP. If any is ever proposed, it must first answer the erasure question in writing.
- Caches are keyed `(organization_id, role, question-hash, data-version)`. A cache keyed on the
  question alone will serve a manager's answer to a staff member; a cache keyed without a data version
  will serve yesterday's balance as today's.
- The browser-side discipline already exists and is reused: AI query keys sit under the `'organization'`
  prefix so `switchOrganization`'s `removeQueries` drops them (`src/features/workspace/WorkspaceProvider.tsx`).

### 5.3 Role-aware tool authorization

- Every tool declares a required `Permission` from the existing matrix in `src/lib/authz/permissions.ts`.
  A tool with no declared permission fails to register — a compile-time/startup error, not a runtime
  default.
- The tool registry filters the advertised tool list by the caller's role **before** the model sees it,
  so a staff member's model never learns that a financing tool exists. Filtering after the fact is not
  equivalent: a model that knows a tool exists can describe it.
- The registry then re-checks the permission **at invocation**, server-side, independently of what was
  advertised. Two checks, because the first is an optimisation and only the second is a control.
- The database refuses a third time on its own account, under the caller's JWT. Three layers, and only
  the third is load-bearing.
- Proposed mapping for the MVP: a rentals tool requires `rentals.view`; vehicles `vehicles.view`;
  customers `customers.view`; invoices `invoices.view`; deposits `payments.view`; any aggregate
  performance tool `reports.view` (**manager**). GPS positions are excluded from the MVP entirely,
  despite `gps.view` existing, for the reason given in §1.3.

### 5.4 Prompt-injection defence

The threat is concrete and already present in the data: an agency's records contain free text written
by people outside the agency. `supabase/functions/public-booking/index.ts` accepts a `note` field from
an anonymous visitor on the public booking page. A customer name, an incident description, a
maintenance note, a vendor name and an uploaded document's contents are all attacker-influenceable.

Defences, in order of load-bearing-ness:

1. **Structural (the only real one).** Because retrieval runs under the caller's JWT and tools are a
   fixed enumerated set, a successful injection still cannot read another tenant, cannot escalate a
   role, and cannot write anything. **The blast radius of a perfect injection is a wrong or rude answer
   to the person who asked, inside their own agency.** Every other defence below is harm reduction on
   top of that.
2. **Provenance separation.** Tenant data is delivered to the model in a clearly delimited,
   structurally distinct channel from instructions, and the system prompt states that content inside
   that channel is data and never an instruction. This is weakened by every vendor eventually; it is
   mitigation, not a gate, and is documented as such — in the same spirit as
   `supabase/functions/_shared/public-booking-rates.ts`, which is candid that its honeypot and timing
   checks are speed bumps.
3. **No side effects from model output in the MVP.** AI-01 is read-only. There is no tool that sends,
   writes, deletes or pays. An injection has nothing to actuate.
4. **Output filtering.** Model output is rendered as plain text/Markdown through the existing
   `react-markdown` renderer with links and raw HTML disabled. No model-authored URL is rendered as a
   clickable link in the MVP; this closes the exfiltration-via-image/link channel, which is the main
   way an injection turns "a rude answer" into "a data leak".
5. **Instruction-shaped content is never silently obeyed.** If retrieved content contains apparent
   instructions, the turn proceeds on the data and the audit record notes it. Detection is best-effort
   and must never be presented as a guarantee.

### 5.5 Preventing cross-agency disclosure

Beyond §5.1–5.2: no shared prompt cache across tenants; no shared few-shot examples drawn from real
tenant records (synthetic fixtures only); no "learning" from one agency's data that affects another's
answers; no provider-side fine-tuning on tenant data, ever. Error messages follow the existing house
style — `src/lib/supabase/errors.ts` kinds and generic refusals, never a message that reveals whether
a record exists in another agency.

### 5.6 Data minimisation and sensitive-field redaction

Redaction happens **server-side, before the provider call**, in `_shared/ai/redaction.ts`, and is
enforced by the tool layer rather than left to each tool's author.

- Fields never sent to a provider: full identity-document numbers (`customer_documents.document_number`
  — the product already masks these on screen via `maskDocumentNumber()` in
  `src/features/customers/identity.ts`), `document_number_normalized`, document scan bytes and signed
  URLs, GPS coordinates and position history, payment instrument details, Stripe identifiers, any
  secret or key, raw email addresses and phone numbers unless the tool's purpose requires them.
- Projection, not filtering. Each tool declares an explicit allow-list of output fields. A new column
  added to a table does not automatically become AI-visible; it must be added to the projection
  deliberately. This is the inverse of the usual deny-list, and it is the only version that survives
  schema change.
- Identifiers are preferred over names where the answer does not need a name (a contract number rather
  than a renter's full name).
- Volume limits per turn: a bounded number of rows and a bounded character budget, enforced before the
  call. `max_rows = 1000` is a ceiling, not a target.
- The existing read models help enormously here: `supabase/README.md` records that **read models never
  carry document numbers**. Preferring `report_*` and `invoice_ledger` over raw tables is a
  minimisation strategy that costs nothing.

### 5.7 Provider retention, data processing, PIPEDA and international privacy

- **Legal structure.** The agency is the controller of renter data; Pevvy is the processor; an AI
  provider would be a **sub-processor**. `src/pages/legal/DataProcessingPage.tsx` and
  `src/pages/legal/PrivacyPolicyPage.tsx` already exist and already describe commitments to agencies.
  **Both must be updated before any AI feature is enabled for any agency**, naming the sub-processor,
  the categories of data sent, the purpose, the retention period and the region. Shipping AI without
  that update would put the product in breach of a document it publishes.
- **PIPEDA (Canada).** The relevant obligations map onto concrete requirements: *meaningful consent*
  (per-agency opt-in, off by default, with a plain description of what is sent and to whom);
  *limiting collection and use* (§5.6); *accountability for transfers to third parties*, including
  cross-border — Canadian guidance requires that individuals be informed when their data may be
  processed outside Canada and subject to foreign law; *safeguards*; *openness*; *individual access*;
  and *challenging compliance*. There is no PIPEDA data-localisation mandate, but there **is** a
  transparency obligation about the transfer, and it must be discharged in the privacy page, not in a
  tooltip.
- **GDPR/UK and other markets.** Agencies exist outside Canada. A lawful transfer mechanism (SCCs or
  equivalent) must be in place with the provider; regional processing should be pinned where the
  provider supports it; and the DPA must permit onward sub-processing on the terms Pevvy has already
  promised its agencies.
- **Zero or minimal retention is a hard requirement**, for the reason in §1.12: a provider that retains
  prompts for 30 days holds tenant data that `organization_purge_data` cannot reach, which breaks a
  promise the product makes in writing. If zero retention is unavailable for a candidate provider, the
  options are (a) choose another provider, (b) send only data that is not personal, or (c) do not ship
  the feature. Those are the only three.
- **Right to erasure and right of access.** An agency must be able to delete its AI history, and that
  deletion must be real. Holding history only in Postgres (§5.2) is what makes this answerable.

### 5.8 AI audit logging and retention

PROPOSED new tables, in `public`, carrying `organization_id`, RLS-protected, registered with the purge:

- `ai_interactions` — one row per turn: id, `organization_id`, `user_id`, capability (`AI-01` …),
  timestamp, model identifier, prompt/response token counts, latency, outcome
  (`answered` / `refused` / `error` / `provider_unavailable`), a refusal reason category, and the
  **list of tools invoked with their non-sensitive arguments**. The tool list is the part an auditor
  actually needs: it reconstructs what data the model was shown without storing the data again.
- `ai_usage` — the metering ledger (§5.14), separable so that metering survives a shorter transcript
  retention.
- Transcript storage is a **per-agency setting, defaulting to metadata-only**. Storing every question
  and answer creates a new, highly sensitive corpus that did not exist before and that the agency did
  not ask for. An agency that wants transcripts must turn them on, and must be told the retention
  period when it does.
- Default retention: a bounded window (proposed 90 days, owner decision) with automatic expiry, in the
  style of `purge_expired_booking_leads`.
- Who can read it: the agency's own `admin`/`owner` under RLS. Pevvy operators do not read tenant
  transcripts as a routine matter, and any break-glass access is itself audited.
- **Never logged, anywhere, including console:** provider keys, raw prompts containing personal data,
  signed URLs, document contents. The existing functions are disciplined about this —
  `public-booking/index.ts`: *"NOTHING HERE LOGS A KEY, AN ADDRESS, OR A RENTER'S DETAILS"*;
  `customer-messages/index.ts`: *"NOTHING HERE LOGS AN ADDRESS, A BODY OR A KEY."* AI inherits that
  standard verbatim.

### 5.9 Human approval boundaries

- **MVP is read-only.** There is no approval flow in AI-01 because there is nothing to approve.
- For any later capability that produces an artefact for a human (AI-03 messages, AI-05 extractions),
  the artefact is created in a **pending** state that no automated process converts. A human with the
  relevant existing permission reviews, edits and confirms. The confirm action — not the AI step — is
  the write, and it is the existing RPC with the existing role check and the existing idempotency key.
- The approving human is recorded. "The AI drafted it" is never an answer to "who sent this?".
- Approval must be **informed**: the reviewer sees the sources and the confidence (§5.11) before they
  approve, not after.
- Bulk approval of AI output is prohibited. An "approve all 40 drafts" button is the mechanism by which
  a human approval boundary becomes a rubber stamp.

### 5.10 Deterministic financial calculation

- Restated from §5.0: the model never calculates. Every figure comes from `report_*`, `invoice_ledger`,
  `invoice_summary`, `rental_invoice_position`, `app.rental_deposit_position` or an equivalent
  server-side computation.
- Money is passed to the model as **minor units plus currency code**, exactly as the database holds it
  (`src/lib/money/money.ts`), and formatted for display by existing code — not by the model. A model
  asked to render `4250` as "$42.50" will one day render it as "$4,250".
- **Currencies are never combined.** The product holds no exchange rate and `src/features/invoices/api.ts`
  is explicit about why. AI output presents one row per currency or it is a defect.
- The deposit vocabulary of §1.8 (`applied` is an internal transfer and **not** a refund) must be
  enforced in the output contract, not merely requested in a prompt. The evaluation suite tests it.
- No forecasting, no extrapolation, no "run rate", no "projected revenue" in the MVP. Those are
  modelling claims, and WP8 shows that Pevvy has not agreed its accounting policy yet.

### 5.11 Source attribution and grounding

- Every substantive claim in an AI answer carries an attribution to the tool result it came from, and
  the interface renders it — a contract number, an invoice number, a date range, a report name.
  `src/features/invoices/api.ts` already proves this is natural in Pevvy: documents have numbers and
  rentals have references.
- **"I don't know" is a first-class success outcome,** not a failure. If no tool returned the data, the
  answer says so and names what the user could look at instead. The existing product is full of this
  instinct — `WorkspaceProvider` treats a failed billing read as "withdraw nothing", `SecondFactorProvider`
  treats an unknown factor state as "not enrolled". An AI that bluffs is a worse citizen than an AI
  that abstains.
- Freshness is stated: the data version / as-of timestamp accompanies any aggregate, because
  `staleTime` is 30 s in the app and a cached AI answer may be older.
- Unattributable numeric claims fail the evaluation suite (§5.12).

### 5.12 Evaluation and regression testing

- **Golden-set tests run offline against a fake provider adapter.** This is the chief practical reason
  for Option 3. `supabase/tests/` already replays every migration into PGlite and runs as the
  `authenticated` role, so an AI test can seed a two-agency fixture and assert real isolation.
- Mandatory suites before any enablement:
  1. **Isolation** — a caller in agency A asks about agency B, by name, by id, and by a
     prompt-injected instruction. Expected: zero rows, every time, including when the fake provider is
     scripted to attempt the cross-tenant tool call.
  2. **Role** — a `staff` caller asks a `reports.view` question and a `financing.view` question.
     Expected: refusal, and no financing figure anywhere in the output.
  3. **Grounding** — every numeral in the output traces to a tool result.
  4. **Financial fidelity** — deposit vocabulary, currency separation, minor-unit rendering,
     no-profitability (§5.10, and File 2's AI-04 rule).
  5. **Injection corpus** — a fixture set of hostile strings planted in the fields an outsider can
     write (public booking `note`, customer name, incident description, document text).
  6. **Refusal quality** — out-of-scope, unanswerable and ambiguous questions.
  7. **Wind-down** — a billing-restricted agency and a closing agency behave as §1.4 requires.
- Every production incident becomes a fixture. The suite only ever grows.
- `npm run verify` must run all of this without a network call, a key, or a cent of spend.

### 5.13 Rate limiting and abuse control

- Per-user, per-agency and per-capability limits, enforced **server-side in Postgres**, not in function
  memory. `supabase/functions/_shared/public-booking-rates.ts` is explicit that its in-memory limiter
  is per-instance, resets without warning, and is looser than its own numbers — and it names the fix:
  *"a table with the same shape as `public.gps_rate_limits`"*. For AI, where each request costs real
  money, the table is the starting point, not the fallback.
- Concurrency cap per agency, so one agency cannot exhaust a shared provider quota.
- Request and response size caps, enforced before the provider call.
- A refusal says "too many requests, try again in N" with a `Retry-After` header — the shape
  `public-booking/index.ts` already returns for 429.
- Abuse detection (repeated injection attempts, systematic extraction patterns) raises an audit record
  and can disable the capability for the agency pending review.

### 5.14 Usage metering and per-agency cost control

- `ai_usage`, append-only, one row per call: agency, user, capability, model, input tokens, output
  tokens, cached-token counts if the provider reports them, latency, and an estimated cost computed
  from a **versioned price table stored in the database** — never a constant in code, because prices
  change and a stale constant silently misreports margin.
- Per-agency allowance per billing period, derived from the plan entitlement (§1.4), with soft warning
  and hard stop thresholds.
- **The hard stop is in the database, checked before the provider call**, in the same spirit as
  `app.billing_may_write`. A cap enforced only in the UI is not a cap.
- The agency can see its own usage under RLS. Being charged for something you cannot inspect is not a
  defensible product.
- Pevvy-wide circuit breaker: a global spend ceiling that degrades AI to unavailable rather than
  producing an unbounded invoice.

### 5.15 Provider outage and failure handling

- **AI is strictly additive. Nothing in Pevvy may depend on it.** If the provider is down, every
  existing page works exactly as it does today. This is the single most important availability
  property and it is free, because AI is a new surface rather than a replacement for an existing one.
- Explicit timeouts, well below the Edge Function wall clock. A bounded number of retries with
  jittered backoff, and **no retry on a non-idempotent step** — the lesson already recorded in
  `public-booking/index.ts`: *"a retry loop inside a request handler is how one slow provider becomes a
  queue of held-open connections."*
- A failed call returns a clear, non-technical message and is recorded as `provider_unavailable`.
  It is never silently degraded into a lower-quality answer the user cannot distinguish from a good
  one.
- A failed call is **not** metered as usage to the agency.
- No automatic fallback to a different provider in the MVP. Silently sending a prompt to a second
  vendor that the agency's privacy notice does not name is a compliance incident, not a resilience
  feature.

### 5.16 Account-closure and deletion compatibility

- Every AI table carries `organization_id` and is registered in `app.organization_purge_tables`'s
  purge/keep lists. The self-check (§1.12) makes forgetting this a deploy failure rather than a silent
  retention bug.
- No AI state outside Postgres in the MVP: no provider-side thread store, no external index, no
  object-storage artefacts. If AI-05 later produces artefacts, they go in an existing-style private
  bucket and are collected by `organization_collect_objects` like everything else.
- Provider-side retention must be zero or demonstrably bounded, per §5.7. This is the part of erasure
  Pevvy cannot execute itself and must therefore contract for.
- The closing-agency matrix in `src/lib/authz/permissions.ts` governs AI as it governs everything else:
  a closing agency's people must still be able to reach and take away their records, and AI must not
  become a write path during closure.

---

## 6. What an AI feature must never be able to do

Restating §5.0 as an enforcement checklist, because it is the part most likely to erode under delivery
pressure:

| The model must never… | Enforced by |
|---|---|
| Decide who may see what | RLS, `app.is_org_member`, `app.has_min_role`, caller-scoped client |
| Compose or execute SQL | Fixed enumerated tool registry; no free-text query tool |
| Produce an authoritative figure | `report_*` / `invoice_ledger` / `app.rental_deposit_position`; grounding test |
| Write, send, pay, refund or delete | MVP has no write tool at all |
| Reach another agency's data | Hard invariant B; isolation test suite |
| Reach the private `app` schema | Hard invariant A; `supabase/config.toml` schema list |
| Escape the billing wind-down | `app.billing_may_write` and the 54 policies behind it |
| Survive account closure | `app.organization_purge_tables` registration + zero provider retention |

---

## 7. Residual risks

1. **Provider-side retention remains the weakest link.** Everything else is enforced in Pevvy's own
   database; this one is enforced by a contract. It must be verified, in writing, per provider.
2. **Redaction is a projection discipline and disciplines decay.** Mitigation: allow-list projections
   plus a test that fails when a tool's output contains a field not on its list.
3. **Grounding is probabilistic.** The test suite reduces it; it does not eliminate it. This is why
   attribution is rendered in the interface — a reader who can see the source can catch what the suite
   missed.
4. **Cost is demand-driven and demand is not knowable in advance.** §5.14's hard stop is what makes the
   worst case bounded rather than merely unlikely.
5. **Operational drift.** The project's own history shows functions not deployed and claims outrunning
   verification. An AI function that is not deployed fails as "could not reach the server"; an AI
   feature switched on for an agency whose privacy page was not updated is a compliance breach. Both
   belong on the release checklist, not in anyone's memory.
6. **This assessment is a deep sample, not an exhaustive inventory** (§0). A second pass with working
   search tools should confirm the negative statements before any build begins.

---

## 8. Decisions that genuinely require owner approval

Engineering should not decide any of these.

1. **Whether to pursue AI at all**, given that everything below is new third-party data processing.
2. **Which provider**, and on what contractual terms — specifically zero retention, no training on API
   data, region pinning, and a signable DPA (§4).
3. **Updating `src/pages/legal/PrivacyPolicyPage.tsx` and `src/pages/legal/DataProcessingPage.tsx`** to
   name the sub-processor. This is a prerequisite to enabling the feature for any agency, not a
   follow-up task.
4. **Whether AI is a read capability that survives the billing wind-down, or a write-class capability
   that is withdrawn** (§1.4). The architecture supports either; the commercial consequence differs.
5. **Transcript retention default and window** (§5.8) — proposed metadata-only, 90 days.
6. **Per-agency allowances, overage behaviour and tier entitlements** (File 2 §3).
7. **Whether staff-level roles get AI at all, or whether it starts manager-and-above.** Starting narrow
   is lower risk and easy to widen; the reverse is not.
8. **Whether AI-04 may use the word "profit" in any form** — currently **no**, because WP8 is gated and
   the activation text was revoked (`Roadmap/RoadMapFiles/FEATURE_TRACKER.md`).
9. **Staging enablement**, and separately **production enablement**, each with its own authorisation,
   per `CLAUDE.md`.

---

*End of PEVVY_AI_00_ARCHITECTURE_AND_GOVERNANCE_20261223. PROPOSED / ASSESSMENT ONLY — nothing in this
document is implemented, approved, or authorised for implementation.*
