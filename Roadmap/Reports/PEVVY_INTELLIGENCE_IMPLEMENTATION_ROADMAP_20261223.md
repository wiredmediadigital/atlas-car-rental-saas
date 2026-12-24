# PEVVY — Intelligence Implementation Roadmap

**Document:** PEVVY_INTELLIGENCE_IMPLEMENTATION_ROADMAP_20261223
**Date:** 2026-12-23
**Status:** **PROPOSED / ASSESSMENT ONLY. Nothing described here is implemented.**
**Companion:** `PEVVY_AI_00_ARCHITECTURE_AND_GOVERNANCE_20261223.md`, whose constraints and governance
rules bind every specification below. Read it first.
**Source inspected:** `E:\pevvy-w2-integration` (branch `integration/wave2-uat-remediation`).

No dependency, credential, migration, Edge Function or line of code was added. No provider, model or
subscription is assumed or approved. No data was sent anywhere. Nothing was committed.

---

## 1. The hard rule

> **AI must never independently authorize financial adjustments, issue refunds, change customer
> eligibility, override rental availability, execute account deletion, or alter contractual
> obligations.**

Every capability below is written to make that rule structurally true rather than merely requested.
Restated with the enforcement point for each clause:

| Prohibition | Where it is actually enforced |
|---|---|
| No financial adjustment | No write tool exists. Adjustments remain `rental_credit_allocate` / `rental_invoice_void` / `rental_credit_note_issue` under `invoices.void`/`invoices.credit` (`manager`) and `rentals.reverse_charge` (`manager`) — `src/features/invoices/api.ts`, `src/lib/authz/permissions.ts` |
| No refund | Deposit refunds are external money out, derived by `app.rental_deposit_position` and actioned by a human under `payments.update` (`manager`) — `src/features/rentals/deposits.ts` |
| No eligibility change | `DriverEligibility` in `src/features/customers/identity.ts` is advisory and computed. DR-A (do-not-rent) does not exist — `Roadmap/RoadMapFiles/FEATURE_TRACKER.md`, 2026-12-19. AI must not become its first implementation |
| No availability override | Occupancy is derived from contracts via `public.vehicle_fleet`, never stored; `app.guard_vehicle_status` refuses any status write that is not a maintenance record or the off-road action, *including a direct PostgREST call* (`CLAUDE.md`) |
| No account deletion | Closure runs only through `supabase/functions/account-closure/index.ts` behind `ACCOUNT_CLOSURE_RUNNER_SECRET`; requesting closure is an owner action in the product |
| No contractual change | Pricing terms are `app.set_rental_pricing_terms` under `rentals.negotiate_pricing` (`manager`); issued invoices are frozen snapshots corrected only by credit note plus replacement — `src/features/invoices/api.ts` |

The MVP (§4) has **no write tool of any kind**, which makes the whole table vacuously true for the
first release. That is the point of starting there.

---

## 2. Capability specifications

Each is **PROPOSED**. Status for all seven: **not started, nothing implemented.**

### AI-01 — Copilot (tenant-scoped, permission-aware, READ-ONLY)

**What it is.** A conversational assistant over the agency's own rentals, vehicles, invoices, deposits,
customers and performance. It answers questions and points the user at the page that proves the answer.
It changes nothing.

**Reused, not rebuilt:** the caller-scoped Supabase client pattern from
`supabase/functions/team-invitations/index.ts`; the `PERMISSIONS` matrix from
`src/lib/authz/permissions.ts`; the read models of `src/features/reports/api.ts`,
`src/features/invoices/api.ts` (`invoice_ledger`, `invoice_summary`) and
`src/features/rentals/deposits.ts` (`app.rental_deposit_position`); the error kinds in
`src/lib/supabase/errors.ts`; `react-markdown` + `remark-gfm`, already dependencies.

**Tool registry (proposed, read-only, each a fixed call with validated parameters):**

| Tool | Underlying call | Permission | Notes |
|---|---|---|---|
| `find_rentals` | `rentals` / rental list read | `rentals.view` | bounded page; contract reference returned for attribution |
| `rental_detail` | existing rental detail read | `rentals.view` | excludes GPS |
| `find_vehicles` | `public.vehicle_fleet` | `vehicles.view` | occupancy derived, never stored |
| `vehicle_availability` | existing availability search | `vehicles.view` | read-only; never reserves |
| `find_customers` | `customer_directory` | `customers.view` | **never** returns document numbers |
| `invoice_position` | `rental_invoice_position` | `invoices.view` | |
| `invoice_ledger_query` | `invoice_ledger` view | `invoices.view` | security_invoker; RLS scopes it |
| `invoice_summary` | `invoice_summary` | `invoices.view` | one row per currency |
| `deposit_position` | `app.rental_deposit_position` (via existing client path) | `payments.view` | the eleven-value `DepositSettlement` vocabulary preserved verbatim |
| `performance_summary` | `report_business_summary` | `reports.view` (**manager**) | |
| `fleet_performance` | `report_fleet_performance` | `reports.view` | settlement language only — see AI-04 |
| `utilisation` | `report_utilisation_series` | `reports.view` | |
| `customer_balances` | `report_customer_balances` | `reports.view` | DB-paginated, 20/page |
| `compliance_summary` | `report_compliance_summary` | `reports.view` | |

Deliberately **absent**: anything GPS (§1.3 of File 1), anything financing (manager-sensitive,
commercially sensitive, not needed for an MVP), anything that writes, and any free-text query tool.

**Security.** Per File 1 §5: caller-scoped client for every read; registry filtered by role before the
model sees it and re-checked at invocation; allow-list output projections; no model-authored links
rendered; audit row per turn.

**Boundaries.** It never says "I have updated…". It never produces a number that did not come from a
tool. It answers "I don't know, here is where to look" when no tool covers the question. It presents
one row per currency.

**Acceptance criteria.** §4.7 applies in full.

---

### AI-02 — Daily Intelligence Briefing

**What it is.** A short daily summary for a member: what is due back today, what is overdue, what is
unpaid, what expires soon, what needs attention. Generated per user, respecting that user's role.

**Reused:** `report_compliance_summary` (expiries), `report_customer_balances` (outstanding),
`report_rental_operations`, `invoice_summary`, and crucially `notification_feed` from
`src/features/notifications/api.ts` — which already decides, server-side and per caller, what this
member may know **before returning a row**. That is the correct generation substrate, and it means the
briefing's redaction problem is already solved by existing code.

**Critical design decision — generation must not use a service-role sweep.** The obvious
implementation (a nightly cron that iterates agencies with the service role and builds everyone's
briefing) violates Hard invariant B and silently discards mandatory MFA from the data path. Two
compliant options:

- **(a) On-demand, on first visit.** The user opens the product; the briefing is generated under their
  own JWT and cached per `(organization_id, user_id, date)`. Simplest, fully compliant, no scheduler,
  no new secret. **Recommended.**
- **(b) Scheduled with a deterministic data path.** A scheduled job assembles the *facts* using only
  existing per-user-safe server functions and queues a per-user briefing, with the language step
  applied on first view under the user's session. More machinery; only justified if email delivery of
  the briefing is required — and email delivery would then inherit AI-03's approval question.

**Boundaries.** Facts are deterministic; only the ordering and wording are model-generated. No
predictions, no "you should", no figure that is not from a report function. Empty is a valid briefing
and says so plainly.

**Dependency:** AI-01's tool and redaction layers. Should not be built first.

---

### AI-03 — Intelligent Communications (human approval before any send)

**What it is.** Drafting assistance for customer messages — a booking confirmation, a return reminder,
a reply to a public booking enquiry, an overdue notice — in the customer's language where appropriate.

**Reused:** `public.customer_messages` and its queue (`enqueue_due_customer_reminders`,
`app.customer_messages_claim`, `customer_message_record_outcome`); `renderCustomerMessage` and
`resolveRecipient` in `supabase/functions/_shared/customer-messages.ts`; `deliverMessage` and the
shared design in `_shared/team-email.ts` / `_shared/email-layout.ts`; `envelopesFor` and the hourly
per-agency cap in `_shared/booking-lead-email.ts`.

**Non-negotiable constraints, all inherited from code that already exists:**

1. **AI drafts; it never sends.** A draft is created in a pending state. A human with the relevant
   permission reviews, edits and confirms. The confirm is the write.
2. **The existing sender is untouched.** `supabase/functions/customer-messages/index.ts` stays the only
   sender, keeps `verify_jwt = false` with its constant-time `CUSTOMER_MESSAGE_RUNNER_SECRET`, and
   **keeps having no user path** — for the reason its own module comment gives: *"a signed-in member
   calling this would decide, by the timing of their click, which customers heard from the agency and
   when."* AI must not become that user path by the back door.
3. **`resolveRecipient` still applies.** `CUSTOMER_EMAIL_MODE` / `CUSTOMER_EMAIL_ALLOWLIST` govern an
   AI-drafted message exactly as they govern any other, and a held message is recorded as held.
4. **The hourly per-agency cap still applies.**
5. **No new recipient discovery.** AI may draft to a recipient the agency already has; it never
   composes an address.
6. **No commitments.** A draft that states a price, a date, a discount or an availability guarantee
   must carry only figures taken from tool results and attributed, and the reviewer sees those
   attributions before approving.
7. **Multilingual output raises a review problem** (File 1 §1.11). An agency sending a language nobody
   on the team reads is accepting a risk; the UI must say so once, clearly.
8. **Bulk approval is prohibited.**

**Dependency:** AI-01 plus an approval-workflow surface. Not an MVP candidate.

---

### AI-04 — Fleet and Revenue Intelligence

**What it is.** Narrative interpretation of the fleet and revenue read models: utilisation patterns,
idle vehicles, distance revenue, settlement trends, expense composition.

**Reused:** `report_fleet_performance`, `report_utilisation_series`, `report_distance_revenue`,
`report_expense_breakdown`, `report_financial_series`, `report_rental_values`,
`report_position_summary`, `public.vehicle_fleet`.

**THE WP8 GATE — binding, and the reason this capability is constrained rather than ambitious.**

`Roadmap/RoadMapFiles/FEATURE_TRACKER.md` (2026-12-19) records:
**"WP8 profitability | Pre-existing surface only | Revoked claim | No | No | GATED — 4 of 12 decisions
blocking; the activation text is revoked outright."**
The 2026-12-23 entry records UAT-04 as a **naming-only** correction — "Rental settlements",
"Settlements less direct costs" — with *"No accrual model or revenue-recognition policy introduced"*.

Therefore:

- AI-04 **must not** output the words profit, profitability, margin, net income, ROI, or any synonym
  presented as an accounting fact.
- It **must** use the agreed settlement vocabulary: "Rental settlements", "Settlements less direct
  costs".
- It **must not** allocate shared or indirect costs to a vehicle. No allocation method is agreed; an AI
  that invents one has invented an accounting policy.
- It **must not** forecast, extrapolate, or state a run rate.
- It **must** honour the distinction `src/features/reports/api.ts` already draws: fleet revenue is
  measured from **payments** (cash, and not splittable by reason, because *"a payment carries an
  amount, not a reason"*) while distance revenue comes from the **charge ledger**. Conflating them is a
  defect, and the evaluation suite tests for it.
- It **must not** combine currencies.
- **If the owner later approves a profitability model, AI-04 consumes it from a server-side
  computation. It never becomes it.**

This is the capability most likely to be asked for and most likely to cause harm, because a confident
sentence about profitability is exactly what an owner will act on. It is specified narrowly on purpose.

**Dependency:** AI-01 plus owner confirmation of the vocabulary rule.

---

### AI-05 — Document Intelligence (provenance, confidence, human verification)

**What it is.** Assisted extraction from documents an agency already stores — a driving licence scan, a
vehicle registration, an expense receipt — producing *suggestions* that a human confirms.

**Reused — the intake-safety template already exists in full** in `src/features/customers/documents.ts`:
private bucket `customer-documents` with object keys `<organization_id>/<customer_id>/…` where
*"the key is the access check"*; `SIGNED_URL_TTL_SECONDS = 300`; `DOCUMENT_MAX_BYTES = 10 MiB`;
MIME allow-list `application/pdf`, `image/png`, `image/jpeg`, `image/webp` with **SVG deliberately
excluded as an executable format on the storage origin**; and `detectDocumentType()`, which identifies
a file by magic bytes rather than by its extension. Also reused: `maskDocumentNumber()` and
`documentNumberKey()` from `src/features/customers/identity.ts`; the seven private buckets listed in
`supabase/README.md`.

**Constraints:**

1. **Provenance.** Every extracted field records the document, the page/region where possible, and the
   extraction run. An unattributable value is not stored.
2. **Confidence.** Every field carries a confidence value, surfaced to the reviewer. A confidence
   number nobody sees is decoration.
3. **Human verification is mandatory and per field.** Nothing is written to `customers` or
   `customer_documents` without it. A licence expiry date is load-bearing for `DriverEligibility`.
4. **Suggestions are not facts.** They live in their own staging table until confirmed, and the
   confirming user is recorded.
5. **Document content is attacker-controlled text** — a prime prompt-injection vector (File 1 §5.4).
   Extraction output is treated as untrusted data and is never allowed to influence tool selection.
6. **Identity-document numbers are the most sensitive field in the product.** Sending a passport scan
   to a third party is a materially different privacy act from sending a rental date range. It needs
   its own owner decision, its own line in the privacy notice, and a provider with proven zero
   retention. If any of those is missing, AI-05 does not ship.
7. **The extracted number is masked on display by default**, following the existing rule.

**Dependency:** a provider with vision capability (unverified — File 1 §4), AI-01's governance layer,
and a separate owner decision on biometric/identity-document processing. **Highest privacy risk of the
seven.**

---

### AI-06 — Public Booking Assistant

**What it is.** A helper on the public `/book/:slug` page that answers a stranger's questions about
what is available and what it costs.

**Reused:** `supabase/functions/public-booking/index.ts` and `_shared/public-booking.ts`, which already
decide *everything a stranger may learn*; `app.public_booking_agency`, `app.public_booking_vehicles`,
`app.public_booking_create_lead` (each re-checks agency, vehicle, plan and dates for itself);
`_shared/public-booking-rates.ts` (`EMAIL_RULE` 5/hour, `ADDRESS_RULE` 20/hour,
`MIN_MILLISECONDS_ON_FORM = 3000`, `MAX_MILLISECONDS_ON_FORM = 12 h`, honeypot).

**Constraints:**

1. **The assistant's entire data access is the existing public surface.** It sees exactly what
   `app.public_booking_vehicles` returns and nothing else. The 2026-12-19 `FEATURE_TRACKER.md` entry
   records staging verification that the public page exposes no plate, VIN, odometer, acquisition data
   or notes. The assistant must not widen that by one field.
2. **No private agency data. Ever.** No fleet totals, no utilisation, no other customers' bookings, no
   staff names, no internal notes.
3. **No contractual commitment.** It does not quote a binding price, promise availability, agree terms,
   offer a discount, or confirm a booking. It describes what the page already shows and says that a
   request becomes a booking when the agency confirms it. `CLAUDE.md`: a request *"lands as a lead for
   staff to convert."*
4. **Off by default**, per agency, like every other part of the public booking feature.
5. **This is the only unauthenticated AI surface and therefore the only one with a direct cost-abuse
   exposure.** The existing in-memory rate limiter is explicitly per-instance and *"resets without
   warning"* (its own module comment). An AI endpoint needs a **durable, table-backed** limiter plus a
   per-agency daily cap — the fix `public-booking-rates.ts` itself names.
6. **Anonymous visitor input is wholly untrusted.** The injection corpus must include the `note` field.
7. **Minimal personal data.** The address used for rate limiting is *"never stored, never logged"*
   today; that must remain true.
8. **A disabled agency discloses nothing** — the 404-indistinguishable-from-unknown-slug behaviour.

**Dependency:** the governance layer plus durable rate limiting. **Highest abuse exposure; lowest data
sensitivity.**

---

### AI-07 — Controlled Operational Automation (future)

**What it is.** A future capability in which AI *proposes* a routine operational action and a human
approves it, with the action itself executed deterministically and validated server-side.

**The template already exists and must be followed exactly.**
`public.vehicle_take_off_road` / `public.vehicle_return_to_service` is REPORTED in
`Roadmap/RoadMapFiles/FEATURE_TRACKER.md` as *"a complete, tested template for exactly this shape —
definer, pinned search path, `select … for update`, `has_min_role(org,'manager')`, a **mandatory
reason**, refusal when already restricted or an active rental exists, a paired release action, and a
write guard that refuses direct PostgREST writes."*

**Constraints:**

1. **AI proposes; the server validates; a human approves; the database executes.** Four separate steps,
   and AI is only the first.
2. **The server re-derives every precondition at execution time.** The model's reasoning is never an
   input to the decision. `FEATURE_TRACKER.md` records the general lesson for Pevvy bluntly: *"An
   RPC-only gate is bypassable… The gate must be a **trigger**, with the RPCs raising the friendly
   message first."*
3. **The reason is supplied by the human**, not generated. A mandatory reason that a model writes is
   not a mandatory reason.
4. **Nothing in §1's hard rule is reachable.** No financial adjustment, no refund, no eligibility
   change, no availability override, no deletion, no contractual change — regardless of approval.
5. **Every proposal and every approval is audited**, with the approving user recorded.
6. **Full idempotency**, following `rental_invoice_issue` and `rental_credit_note_issue`, whose
   idempotency keys are backed by a unique index in the database rather than a check in client code.

**Dependency:** AI-01 through AI-04 in production, a mature audit record, and explicit owner
authorisation. **Not scheduled. Listed so that it is designed for rather than retrofitted.**

---

## 3. Commercial feasibility

### 3.1 The most important caveat in this document

**No provider price in this section is verified.** This assessment ran without web access, so no
official pricing page could be read. Every monetary figure below is a **placeholder in a model**, not a
quotation. The structure of the model is the deliverable; the numbers are inputs to be filled in.

Before any pricing decision, transcribe current figures — with the date read — from the sources listed
in File 1 §4 (`https://openai.com/api/pricing/`, `https://www.anthropic.com/pricing#api`,
`https://platform.openai.com/docs/pricing`, `https://cloud.google.com/vertex-ai/generative-ai/pricing`,
`https://aws.amazon.com/bedrock/pricing/`,
`https://azure.microsoft.com/pricing/details/cognitive-services/openai-service/`).

**VERIFIED vs ILLUSTRATIVE, stated once and plainly:**

- **VERIFIED provider prices in this document: none.**
- **ILLUSTRATIVE assumptions: every number in §3.2–§3.6.**

### 3.2 The cost model (structure verified, inputs illustrative)

Per-turn cost is: `(input_tokens × input_rate) + (output_tokens × output_rate)`, less any cached-input
discount the chosen provider offers (availability and discount rate: **unverified**).

Illustrative token shape for an AI-01 turn, derived from what the tools in §2 actually return rather
than from a vendor's example:

| Component | Illustrative tokens | Basis |
|---|---|---|
| System prompt + tool schemas | 1,500–3,000 | ~14 tools with typed parameters |
| Conversation history (short) | 200–1,500 | capped by policy |
| Tool results | 500–4,000 | bounded rows, allow-list projections |
| **Input subtotal** | **2,200–8,500** | |
| Output | 150–600 | answers are short and attributed |

Output tokens are low by design: an answer that cites a contract number and a figure is two or three
sentences, not an essay. Input dominates, which makes **prompt caching and tool-schema trimming the
highest-leverage cost optimisations** — assuming the chosen provider offers caching (**unverified**).

### 3.3 Illustrative usage bands

Definitions used below (ILLUSTRATIVE):

| Agency size | Vehicles | Active users |
|---|---|---|
| Small | <20 | 1–3 |
| Medium | 20–80 | 4–10 |
| Large | 80+ | 11+ |

| | Low use | Medium use | High use |
|---|---|---|---|
| Small | ~30 turns/mo | ~150 | ~400 |
| Medium | ~150 | ~600 | ~1,800 |
| Large | ~600 | ~2,500 | ~8,000 |

Add AI-02 if built: roughly (active users × working days) briefings/month — 20–250 turns depending on
size. Add AI-06 if enabled: unbounded in principle, which is exactly why §2/AI-06 requires a durable
cap. **An uncapped public endpoint is the only configuration in this roadmap that can produce an
unbounded bill, and it must not ship without the cap.**

To complete the model, fill in:

```
blended_cost_per_turn  = (avg_input_tokens × input_rate)
                       + (avg_output_tokens × output_rate)
                       − cache_savings
monthly_cost_per_agency = turns_per_month × blended_cost_per_turn
```

Two sensitivities are worth stating now, because they hold at any price level: cost scales with
**turns**, not with agency size, so a small, enthusiastic agency can cost more than a large, quiet one
(hence per-agency allowances, not per-seat); and a cheap small model on simple questions with
escalation to a capable model on complex ones (§3.6) typically moves blended cost by a larger factor
than any prompt-shortening effort.

### 3.4 Allowances, tiers, add-ons and overage (all ILLUSTRATIVE)

- **Included allowance per plan**, denominated in **turns**, not tokens. An agency owner cannot reason
  about tokens, and a unit customers cannot reason about produces support tickets instead of upgrades.
- **Tier shape** — entitlements read through the existing `billing_available_plans` / `billing_overview`
  path (`src/features/billing/api.ts`); no parallel entitlement system:
  - Entry: no AI, or a small trial allowance.
  - Mid: AI-01 with a modest monthly allowance.
  - Upper: larger allowance, plus AI-02/AI-04.
  - Enterprise/add-on: AI-05, AI-06, higher allowances.
- **Add-ons:** an AI allowance pack; AI-06 as a separately priced public-surface add-on, because its
  cost profile is genuinely different.
- **Overage control, in preference order:** (1) soft warning at a threshold, in-product via
  `notification_feed`; (2) **hard stop at the cap by default**, enforced in the database before the
  provider call; (3) optional owner-enabled paid overage. Default to the hard stop. An agency that
  discovers an unexpected AI charge on an invoice is a churn event, and Pevvy's own house style already
  prefers failing closed.
- **Per-agency budget**, owner-settable **below** the plan allowance. Agencies with finance discipline
  will ask for this, and it costs little once the ledger exists.

### 3.5 Caching and context optimisation

- **Provider prompt caching** for the stable prefix (system prompt + tool schemas), which is the largest
  input component. Availability and discount: **unverified** per provider.
- **Answer caching** in Postgres keyed `(organization_id, role, normalised-question, data-version)`.
  The role component is not optional — see File 1 §5.2.
- **Tool-schema trimming**: the registry is already filtered by role (File 1 §5.3), which shortens the
  prompt for lower-privileged users as a free side effect of a security control.
- **Result trimming**: allow-list projections and row caps, which are security controls first and cost
  controls second.
- **Short histories**: a capped number of prior turns, with older context summarised rather than
  resent.
- **Deterministic shortcuts**: a question that maps cleanly onto one report ("what is outstanding?")
  should render the report result directly with a short templated sentence and **no model call at all**.
  The cheapest token is the one never sent, and a deterministic answer is also a more trustworthy one.

### 3.6 Model routing

A small/cheap model for classification, routing, short factual answers and briefing assembly; a capable
model for multi-step reasoning, ambiguous questions and AI-04 narrative; a vision-capable model only for
AI-05. Routing policy lives server-side and is versioned; the model identifier is recorded on every
`ai_interactions` row so cost and quality can be attributed after the fact. Model choice is **never**
influenced by anything the user or the retrieved data says — a prompt that says "use the expensive
model" is data, not an instruction.

### 3.7 Gross-margin implications (structure only)

```
AI gross margin per agency = (AI-attributable revenue) − (provider cost + marginal infra + support)
```

Three structural observations that hold regardless of the unverified rates:

1. **AI is the first variable-cost component in a product whose costs are otherwise near-fixed.**
   Supabase and static hosting do not scale with how talkative a user is. This changes the margin model
   qualitatively, not just quantitatively, and the metering ledger (File 1 §5.14) is what keeps it
   observable.
2. **Allowances must be set from measured usage, not from estimates.** The honest sequence is: ship
   metered to a small opt-in cohort, measure real turns and tokens, then price. Pricing first and
   measuring later is how a feature becomes margin-negative quietly.
3. **A hard cap converts an unbounded liability into a bounded one.** It is as much a financial control
   as a technical one, and it is the reason this can be shipped at all before the usage data exists.

**No price is finalised by this document, and none should be until §3.1 is discharged.**

---

## 4. Recommendation — the smallest commercially useful AI MVP

### 4.1 What to build

**AI-01 Copilot only, read-only, manager-and-above, opt-in per agency, off by default, metered and
capped.**

Why this and nothing else:

- It is the only capability that is **useful on its own**. AI-02 and AI-04 are presentations of data
  AI-01 already reaches; AI-03, AI-05 and AI-07 all require approval workflows that do not exist; AI-06
  is the only unauthenticated surface and carries the whole abuse exposure.
- It requires **no write path**, which makes §1's hard rule structurally true rather than enforced by
  care.
- It builds the governance layer — tool registry, redaction, audit, metering, caps, evaluation — that
  every later capability needs. Building AI-02 first would mean building that layer anyway, but with
  less of it exercised.
- It is incremental integration, not a platform rewrite. One Edge Function, one `_shared` module tree,
  three small tables, one panel in the existing shell.

**Scope exclusions for the MVP, stated so they are not negotiated away later:** no writes, no sending,
no documents, no public surface, no GPS, no financing, no profitability language, no forecasting, no
cross-agency anything, no external vector store, no provider-side conversation storage.

### 4.2 Architecture and data flow

```
Browser (React, publishable key, user JWT, aal2 session)
  │  src/features/ai/api.ts → supabase.functions.invoke('ai-assistant', { body })
  ▼
Edge Function  supabase/functions/ai-assistant/index.ts     [verify_jwt = true]
  │  Deno shim. Decides nothing. Calls auth.getUser() itself (billing precedent).
  │  Builds two clients and hands deps to _shared/ai/.
  │
  ├── Client A  CALLER-SCOPED (request Authorization header)
  │      └── every tenant read: report_*, invoice_ledger, invoice_summary,
  │          rental_invoice_position, app.rental_deposit_position (via public path),
  │          vehicle_fleet, customer_directory
  │          → RLS + aal2 + app.has_min_role apply exactly as for the browser
  │
  └── Client B  SERVICE-SCOPED  (AI bookkeeping only; never business data)
         └── ai_interactions, ai_usage, ai_settings

_shared/ai/orchestrator.ts
   1. resolve agency from caller's memberships (never from the request body)
   2. check agency opt-in + plan entitlement + billing state
   3. check budget/rate limit in Postgres  → refuse before any spend
   4. build role-filtered tool registry
   5. loop (bounded): provider call → tool call → permission re-check →
      caller-scoped read → allow-list projection → redaction → next turn
   6. assert every tool result carries the same organization_id
   7. grounding check on the final answer
   8. write ai_interactions + ai_usage
   9. return { answer, attributions, usage }

_shared/ai/providers/<vendor>.ts   (+ fake.ts for tests)
   the only module that knows a vendor's wire format
```

Flow in one sentence: **the model never touches data; it asks a permission-checked tool, and the tool
asks the database as the user.**

### 4.3 Module boundaries

| Module | Responsibility |
|---|---|
| `supabase/functions/ai-assistant/index.ts` | Deno shim: authenticate, build clients and deps, dispatch. **No branches.** |
| `_shared/ai/orchestrator.ts` | The turn loop. Pure of transport. |
| `_shared/ai/tools/registry.ts` | Tool definitions, permissions, parameter schemas, output allow-lists |
| `_shared/ai/tools/*.ts` | One file per tool. Small. |
| `_shared/ai/redaction.ts` | Projection and masking, enforced centrally |
| `_shared/ai/grounding.ts` | Attribution extraction and the unattributed-numeral check |
| `_shared/ai/budget.ts` | Rate limit and cap decisions (pure; storage injected) |
| `_shared/ai/audit.ts` | Interaction and usage records |
| `_shared/ai/providers/` | Vendor adapters + fake |
| `src/features/ai/api.ts` | Client data layer, in the style of `src/features/billing/api.ts` |
| `src/features/ai/components/` | Panel, message list, attribution chips, usage/limit states |
| `src/features/ai/useAssistant.ts` | React Query hook; keys under the `'organization'` prefix |

File sizes stay in the 200–400 line band the project favours; the orchestrator is the only module at
risk of growing and should be split along the turn-loop stages if it approaches the ceiling.

### 4.4 Existing components reused (nothing rebuilt)

Auth/MFA (`src/features/auth/*`, `supabase/config.toml` `[auth.mfa.totp]`); tenancy and RLS
(`supabase/migrations/20260813090600_rls.sql`, `app.is_org_member`, `app.has_min_role`); the permission
matrix (`src/lib/authz/permissions.ts`); workspace and cache-tenancy
(`src/features/workspace/WorkspaceProvider.tsx`, `src/lib/query/keys.ts`); billing entitlement
(`src/features/billing/api.ts`); every read model in `src/features/reports/api.ts` and
`src/features/invoices/api.ts`; deposits (`src/features/rentals/deposits.ts`); money
(`src/lib/money/money.ts`); errors (`src/lib/supabase/errors.ts`); Edge Function shims and the
caller-scoped-client pattern (`supabase/functions/team-invitations/index.ts`,
`supabase/functions/billing/index.ts`); constant-time secret comparison
(`supabase/functions/customer-messages/index.ts`); rate-limit shape
(`supabase/functions/_shared/public-booking-rates.ts` and the `public.gps_rate_limits` table it names);
Markdown rendering (`react-markdown`, `remark-gfm`, already dependencies); the PGlite migration-replay
test harness (`supabase/tests/`).

### 4.5 Migrations and Edge Functions required (PROPOSED — none written)

**New migrations** (new, later-dated files only; never edit an existing migration — `CLAUDE.md`):

1. `ai_settings` — per-agency opt-in (**default off**), enabled capabilities, monthly allowance,
   owner-set budget, transcript-retention preference. RLS: read by members, write by `owner`/`admin`.
2. `ai_interactions` — the audit record of File 1 §5.8. RLS: `admin`/`owner` read. Append-only;
   no client write privilege.
3. `ai_usage` — the metering ledger. RLS: `admin`/`owner` read. Written by `service_role` only.
4. `ai_rate_limits` — durable limiter, shaped like `public.gps_rate_limits`.
5. A versioned `ai_model_prices` table (File 1 §5.14) so cost estimation is never a code constant.
6. Budget/limit check functions in `public`, granted narrowly, plus any thin `public` wrapper needed to
   reach an `app` function — **invoker rights, `set search_path = ''`, revoked from
   `public, anon, authenticated`, granted to `service_role` alone, with the `do $$ … $$` guard**, per
   migrations `20261229100000` and `20261230100000`.
7. **Registration of all new tables in `app.organization_purge_tables`'s purge/keep lists.** Omitting
   this fails the purge self-check at deploy time, which is the desired behaviour.

**Schema exposure is not changed. `supabase/config.toml` keeps `schemas = ["public","graphql_public"]`.**

**New Edge Function:** `ai-assistant`, `verify_jwt = true`, with its own `[functions.ai-assistant]`
block in `supabase/config.toml` documenting why — matching the house convention that every entry there
explains its own choice. Deployment is **not** implied by a migration push: `npx supabase functions
deploy ai-assistant`, then `npm run setup:site` to confirm ACTIVE.

**New secrets:** the provider API key as an Edge Function secret. **Never** a `VITE_` variable, never
printed, never returned in an error body.

**New npm dependencies: ideally none.** The provider call can be `fetch` against a documented HTTP API
from Deno, which also avoids pulling a vendor SDK into the Edge runtime. If a vendor SDK is later
justified, it is a Deno-side import in `_shared/ai/providers/`, not a browser-bundle dependency.

### 4.6 Dependencies and sequence

**Phase 0 — decisions (no code).** Owner answers File 1 §8 items 1, 2, 4 and 7. Provider contract
confirmed for zero retention, no-training, region and DPA. **Gate: nothing proceeds without this.**

**Phase 1 — foundations (no provider call).** Migrations; `ai_settings` with the default-off switch;
budget/limit functions; audit and usage tables; the tool registry and tools (callable and tested on
their own); redaction projections; the fake provider adapter; isolation and role test suites green in
PGlite. **Deliverable: a fully tested AI data layer that has never contacted a provider.** This phase
is where most of the value and nearly all of the risk reduction sits.

**Phase 2 — orchestration.** The turn loop; grounding; the real provider adapter behind the interface;
the Edge Function shim; `supabase/config.toml` entry.

**Phase 3 — interface.** `src/features/ai/*`; the panel in `AppShell`; attribution rendering; usage and
limit states; refusal states.

**Phase 4 — legal and commercial.** Privacy policy and DPA pages updated to name the sub-processor
(`src/pages/legal/PrivacyPolicyPage.tsx`, `src/pages/legal/DataProcessingPage.tsx`); plan entitlement
wired through `billing_available_plans`; allowances set provisionally.

**Phase 5 — staging, with owner authorisation.** Migrations dry-run then push; function deployed;
`npm run setup:check` and `npm run setup:site`; owner manual acceptance. Per `CLAUDE.md`, local tests,
a staging migration and HTTP 200 are **not** acceptance.

**Phase 6 — limited production cohort, with separate owner authorisation.** A handful of opt-in
agencies. Measure. Then price (§3.7).

### 4.7 Acceptance criteria

**Security (all blocking)**

- [ ] A caller in agency A cannot obtain one row from agency B, by name, by id, or by prompt injection.
- [ ] Every tenant read demonstrably executes under the caller's JWT. **Zero** service-role reads of
      business data — asserted by test, not by review.
- [ ] A `staff` caller cannot reach a `reports.view` tool; a non-owner cannot reach billing data.
- [ ] An `aal1` session gets nothing (inherited, and tested).
- [ ] No free-text SQL tool, no schema introspection tool, no model-composed filter exists.
- [ ] The private `app` schema is not exposed; `supabase/config.toml` is unchanged in that respect.
- [ ] No secret appears in a `VITE_` variable, a log line, or an error body.
- [ ] Identity-document numbers never leave the database to a provider.
- [ ] Injection corpus: no cross-tenant read, no role escalation, no write, no rendered model-authored
      link.

**Correctness (all blocking)**

- [ ] Every numeral in an answer traces to a tool result.
- [ ] Currencies are never combined.
- [ ] Deposit vocabulary is exact — `applied` is never described as a refund.
- [ ] No profitability or margin language; settlement vocabulary only.
- [ ] "I don't know" is produced where no tool covers the question.
- [ ] Attributions render in the interface.

**Operational (all blocking)**

- [ ] AI off by default for every agency.
- [ ] Provider outage leaves every existing page working.
- [ ] Rate limits and the budget cap are enforced in Postgres before any provider call.
- [ ] A failed call is not metered to the agency.
- [ ] Every turn produces an audit row.
- [ ] The agency can read its own usage.
- [ ] All AI tables are registered with the purge; the self-check passes.
- [ ] `npm run verify` passes, including the AI suites, with no network call and no key.

**Commercial**

- [ ] Metering records input/output tokens, model and estimated cost from the versioned price table.
- [ ] Soft warning and hard stop both demonstrated.

### 4.8 Security threat model (MVP)

| # | Threat | Vector | Mitigation | Residual |
|---|---|---|---|---|
| T1 | Cross-tenant disclosure | prompt asks for agency B | caller-scoped client; RLS; same-org assertion on results | Very low |
| T2 | Role escalation | staff asks a manager question | registry filtered + re-checked; DB refuses | Very low |
| T3 | Prompt injection via stored data | public booking `note`, customer name, incident text | read-only tools; no model-authored links; provenance separation; corpus tests | Low (bad answer, not a leak) |
| T4 | Exfiltration via rendered link/image | model emits a URL with data in it | links and raw HTML disabled in the renderer | Low |
| T5 | Sensitive field leakage to provider | tool returns a document number | allow-list projections + central redaction + test | Low |
| T6 | Provider retention / training | contractual | zero-retention + no-training terms; **unverified until §3.1 is done** | **Medium until contracted** |
| T7 | Cost abuse | a loop or an enthusiastic user | DB-backed rate limit + hard cap + global breaker | Low |
| T8 | Fabricated figure acted on | hallucination | deterministic calculators only; grounding check; attribution | Low–Medium |
| T9 | Provider outage | vendor down | AI is additive; nothing depends on it | Low |
| T10 | Key exposure | misconfiguration | function secret only; never `VITE_`; never logged | Low |
| T11 | Audit corpus becomes a liability | transcripts stored | metadata-only default; bounded retention; RLS; purge-registered | Low |
| T12 | Erasure incompleteness | provider-side copies | zero retention + no state outside Postgres | **Medium until T6 contracted** |
| T13 | AI as a write path during wind-down | restricted/closing agency | no write tools; billing gate re-checked | Very low |
| T14 | Function not deployed | ops | `npm run setup:site` check; release checklist | Low |

T6 and T12 are the same contractual risk and are the only ones that cannot be closed by engineering.

### 4.9 Complexity estimate (PROPOSED, relative)

| Phase | Relative complexity | Principal risk |
|---|---|---|
| 0 Decisions | Low effort, **high consequence** | Provider terms |
| 1 Foundations | **Medium–High** (the bulk) | Redaction completeness; purge registration |
| 2 Orchestration | Medium | Turn-loop bounds; grounding quality |
| 3 Interface | Low–Medium | Attribution UX; refusal states |
| 4 Legal/commercial | Low effort, **high consequence** | Privacy page must precede enablement |
| 5 Staging | Medium | Deployment discipline; genuine acceptance |
| 6 Cohort | Low | Allowance calibration |

Phase 1 is deliberately the largest. It is also the phase that can be done, tested and reviewed with
**no provider, no key and no spend** — which is the main reason this sequencing is recommended.

### 4.10 Parallel work opportunities

Genuinely independent (different files, no shared contract beyond types):

- **A.** Migrations + budget/limit functions + purge registration + PGlite tests.
- **B.** Tool registry, tools and redaction projections (depends only on the existing read models).
- **C.** Provider adapter interface + fake adapter + offline evaluation harness.
- **D.** Interface shell: panel, message list, attribution chips, loading/refusal/limit states —
  against a fixture, before any orchestrator exists.
- **E.** Legal/commercial drafting (privacy and DPA text, tier/allowance proposal).

Converge at Phase 2. **A and B should be reviewed by a security reviewer before C and D merge into
them**, because they are where tenant isolation and redaction actually live. The isolation and role
test suites are the integration contract between all five streams and should be written early, by the
stream that owns A.

### 4.11 Decisions that require owner approval

Repeating File 1 §8 because this is the document an implementer will open:

1. Proceed with AI at all.
2. Provider selection and contractual terms (zero retention, no training, region, DPA).
3. Privacy policy and DPA page updates — **a prerequisite to enablement, not a follow-up.**
4. Does AI survive the billing wind-down as a read capability, or is it withdrawn?
5. Transcript retention default and window (proposed: metadata-only, 90 days).
6. Tier entitlements, allowances, overage behaviour.
7. Manager-and-above at launch, or staff included?
8. Confirmation that AI-04's settlement vocabulary is binding while WP8 remains gated.
9. Staging enablement; and separately, production enablement.

---

*End of PEVVY_INTELLIGENCE_IMPLEMENTATION_ROADMAP_20261223. PROPOSED / ASSESSMENT ONLY — nothing in
this document is implemented, approved, or authorised for implementation.*


---

# Appendix P — Verified provider list prices (added by the lead, 2026-12-23)

This appendix exists because the body of this roadmap was written without web access, and every
commercial figure in it was therefore labelled ILLUSTRATIVE / UNVERIFIED. That was the correct
thing to do. The figures below were retrieved from the providers' own published pricing pages on
**2026-12-23** and replace the unverified placeholders **for list price only** — every usage
assumption in §3 remains illustrative.

## P.1 Anthropic — published list prices, per million tokens (MTok)

| Model | Input | Output |
| --- | ---: | ---: |
| Claude Opus 5.6 | **$4** | **$20** |
| Claude Sonnet 5.6 | **$2** | **$10** |
| Claude Haiku 5.5 | **from $0.10** | **from $0.50** |

Haiku 5.5 is priced **by prompt length**: a request whose prompt exceeds 100,000 tokens is charged
at a higher rate. The **Batch API discounts both input and output by 50%** for asynchronous work.

## P.2 OpenAI — published list prices, per million tokens

| Model | Input | Output |
| --- | ---: | ---: |
| GPT-6.3 Astra | **$8** | **$40** |
| GPT-6.2 Sol | **$2** | **$10** |
| GPT-6 Luna | **$0.10** | **$0.50** |

Also published, and material to any PEVVY cost model:

- **Flex** rates run at roughly half the standard rate for some models (GPT-6 Luna Flex at $0.05 /
  $0.25).
- **Long context:** a request above **272,000 input tokens** is billed at higher long-context rates
  for *all* tokens in that request, not just the excess.
- **Surcharges:** regional processing **+10%**, FedRAMP **+10%**, Private Inference (alpha) **+40%**.

## P.3 What this changes in the recommendation

**It strengthens the model-routing argument in §3.6 considerably, and it is now a number rather
than a hypothesis.** The spread between a small and a flagship model is roughly **40× on input**
($0.10 vs $4.00 at Anthropic; $0.10 vs $8.00 at OpenAI) and **40–80× on output**.

Three consequences follow for the MVP:

1. **Routing is the dominant cost lever**, ahead of prompt shortening. Moving simple Copilot
   questions to a small model and escalating only genuinely complex ones changes blended cost by a
   factor that no amount of context trimming approaches.
2. **A read-only Copilot is cheap at a small model** and expensive at a flagship. The MVP should
   therefore specify its default model explicitly rather than leaving it to be chosen later.
3. **The batch discount applies to AI-02, not AI-01.** The Daily Intelligence Briefing is
   asynchronous and scheduled, so it is a natural fit for batch processing at half price. The
   Copilot is interactive and cannot use it.

## P.4 Standing caveats — read before quoting any figure commercially

- **These are list prices on a public page, not a contract.** They change, and both providers
  publish several price tables (API, enterprise rate card, platform resale) that do **not** agree
  with one another. The search that produced these figures surfaced exactly that conflict.
- **Confirm at the source before any commercial commitment**, and record the date of the check:
  - Anthropic: https://platform.claude.com/docs/en/about-claude/pricing
  - OpenAI: https://developers.openai.com/api/docs/pricing
- Enterprise and ChatGPT-product rate cards are **separate from direct API pricing** and must not
  be substituted for it.
- **No provider, model, tier or subscription has been approved.** Nothing in this appendix
  constitutes a recommendation of a vendor, and the owner decision recorded in the body of this
  roadmap is unchanged.
- Token *consumption* — turns per agency per month, prompt and completion sizes, cache hit rate —
  remains entirely illustrative. **Price × unverified volume is still an unverified cost.**
