# PEVVY — Public Booking and Reservation Conversion: Implementation Verification and Design Assessment

| Field | Value |
| --- | --- |
| **Report title** | Public Booking and Reservation Conversion — Implementation Verification and Design Assessment |
| **Execution date** | 2026-12-19 |
| **Workstream** | Public Booking Page, Contact Form, Confirmation and Lead-to-Reservation Conversion (Wave 2) |
| **Assigned agent** | Agent 2 (Public Booking and Reservation Conversion), Multi-Agent PEVVY Assessment |
| **Execution authority** | **ASSESSMENT ONLY — implementation is NOT authorized.** No application source, migration, test, config or CI file was modified. No migration was created. No `supabase` command was run. No database was touched. Nothing was deployed. Production (`ysnumxtzcgzyabrghxwq`) was not accessed. **No booking request was submitted and no agency email was triggered.** No state-changing git command was run. This document is the single authorized file. |
| **Repository** | `wiredmediadigital/atlas-car-rental-saas` |
| **Worktree (document target)** | `E:\pevvy-master-integration` |
| **Branch** | `integration/master-roadmap` |
| **Full commit SHA** | `213008b88c8447845655f89550d2a56c3f2c7d5f` |
| **Application source cited** | `E:\pevvy-followon`, branch `integration/invoice-hardening`, full SHA `2c4def5666582f2edd61794f0aa58e9091ddb796`. Every `file:line` in this report is against **that** tree unless stated otherwise. |
| **Staging application** | `https://quantum-lavenderblush-buffalo-97.hostingersite.com/` (not signed into; no authenticated check performed) |
| **Staging Supabase** | `yeklucfthspvejlkffln` — one anonymous, read-only `GET` of the public booking Edge Function was performed; see §1.11 |

> **Source-tree note.** The booking feature is **not identical** between the two worktrees. `E:\pevvy-followon@2c4def5` carries `src/features/booking/refine.ts`, `src/features/booking/components/FleetRefine.tsx` and `src/features/booking/booking-specifications.test.tsx`, which do not exist in `E:\pevvy-master-integration`, and its `src/features/booking/api.ts` and `components/VehicleCard.tsx` differ. The directive names `E:\pevvy-followon` as the application source, so that is what was read. **Anyone implementing from this report must confirm which lineage they are on first.** [V]

---

## Sources inspected

**Wave 1 reports consumed in full and built upon, not re-derived:**

- `E:\pevvy-master-integration\Roadmap\Reports\PEVVY_CUSTOMER_IDENTITY_DRA_ASSESSMENT_20261219.md` (585 lines) — Agent 1. **Authoritative for identity resolution, duplicate prevention, eligibility and the conversion rebuild.** This report does not propose a competing identity architecture and defers to Agent 1 §4, §5, §7.5 and §10 throughout.
- `E:\pevvy-master-integration\Roadmap\Reports\PEVVY_COMMERCIAL_AND_DEPOSIT_ASSESSMENT_20261219.md` (817 lines) — Agent 5. **Authoritative for the deposit policy, the freeze point and public disclosure (§4, §5, §9).**
- `E:\pevvy-master-integration\Roadmap\Reports\PEVVY_CORE_SECURITY_REMEDIATION_AND_STAGING_DEPLOYMENT_REPORT.md` (281 lines) — the public-booking restoration evidence; lines 52–53 and 38–48 are the measured probes.
- `E:\pevvy-followon\DESIGN.md` (58 lines) — binding on every proposal below.
- `E:\pevvy-master-integration\Roadmap\Prompts\PEVVY_AGENT_02_PUBLIC_BOOKING_PROMPT_20261219.md` — read to locate the referenced design screenshots. **They are not in the repository** (§2.1).

**Application source read directly (all under `E:\pevvy-followon`):**

- `supabase/functions/public-booking/index.ts` (314 lines, read whole)
- `supabase/functions/_shared/public-booking.ts` (689 lines, read whole)
- `supabase/functions/_shared/public-booking-rates.ts`, `_shared/booking-lead-email.ts` (notification cap)
- `src/pages/booking/BookingPage.tsx` (270 lines, read whole)
- `src/features/booking/components/RequestForm.tsx` (322 lines, read whole), `DateWindowPicker.tsx`, `FleetRefine.tsx`, `VehicleCard.tsx` (part)
- `src/features/booking/api.ts` (303 lines, read whole), `booking-shape.check.ts`
- `src/features/leads/api.ts` (part), `components/ConvertLeadDialog.tsx` (194 lines, read whole), `components/LeadTable.tsx` (part), `src/pages/leads/LeadsPage.tsx` (part)
- `src/components/ui/Field.tsx`, `field-context.ts`, `Input.tsx`, `Alert.tsx`, `Button.tsx`
- `src/features/customers/components/DuplicateWarning.tsx`, `src/features/customers/identity.ts`
- `src/lib/authz/permissions.ts` (lead permissions), `src/lib/supabase/errors.ts` (booking mappings)
- Migrations: `20261113100100`, `20261113100200`, `20261113100300`, `20261113100700`, `20261113101200`, `20261203100500`, `20261211110000`, `20261211120000`, `20261227100000`
- Test inventories: `src/features/booking/components/request-form.test.tsx`, `src/pages/booking/booking-page.test.tsx`, `src/features/leads/components/convert-lead-dialog.test.tsx`

## Evidence convention

- **[V]** — verified by this assessment, in source at `2c4def5`, with the `file:line` given.
- **[M]** — **measured** by this assessment against the running staging Edge Function (one anonymous read-only `GET`; see §1.11).
- **[W1]** — inherited from Wave 1 (Agent 1 or Agent 5) and **not** re-derived here.
- **[I]** — inference. Marked as such everywhere it appears.

**Interface status vocabulary, used strictly below:**
**EXISTING** (shipped and in source) · **PROPOSED** (a change this report recommends; not built, not authorized) · **ILLUSTRATIVE** (a wording or layout sketch written in text; **no screenshot, image or mockup file is produced by this report**) · **MEASURED** (observed from the running system).

---

## Confirmed findings — headline

1. **[V][M] The public booking surface is intact, coherent and correctly bounded.** Slug resolution, the enabled/disabled distinction, per-vehicle opt-in, the public projection, availability, pricing by model, the four 2026-12-27 specifications, submission, the confirmation panel, the agency notification and the staff queue all exist and behave as documented. The private schema boundary is preserved: `anon` holds no grant on any table or function in this feature, and the service role never leaves the Edge Function entrypoint.
2. **[V] The contact form asks for name, email and telephone — but telephone is OPTIONAL today.** `RequestForm.tsx:216-224` carries no `required`; the column is nullable (`20261113100200_booking_leads.sql:66`); the boundary treats it as optional (`_shared/public-booking.ts:298`); the writer nulls a blank (`20261203100500:128`). The owner's requirement that the form require **name, telephone, email** is therefore a **four-layer change**, not a form attribute. It is Agent 1's blocking decision **N3**.
3. **[V] The form sets `noValidate` while its inputs carry `required`.** `RequestForm.tsx:185` disables the browser's own validation; `:196-213` keep `required` on name and email. Nothing in the component blocks submission of an empty name or a malformed address, and nothing renders a **field-level** error — `Field` supports one (`Field.tsx:13`, `:73-77`) and the whole aria wiring exists (`field-context.ts:24-39`), and this form uses neither. The visitor gets one generic server sentence, *"Please check the details and try again."* (`_shared/public-booking.ts:188`), which does not name the field. This is a verified accessibility and usability defect, and it gets worse the moment telephone becomes mandatory.
4. **[V] Duplicate-submission protection is real but keyed on five values that exclude the telephone number and the note.** The identical-request suppression (`20261203100500:254-293`) matches on agency, vehicle, both instants, lowercased email and `estimated_distance`. A visitor who re-sends after correcting their telephone number creates a **second lead** — and after §2.2 makes telephone mandatory, correcting a mistyped number becomes the ordinary case. [I] for the consequence; [V] for the key.
5. **[V] Conversion still creates a customer unconditionally, and the deposit is a hard-coded zero.** `20261211120000_mp026_dr_b3_tax_document_integration.sql:105-116` inserts into `public.customers` with no probe; the dialog that drives it (`ConvertLeadDialog.tsx:42-194`) shows **no duplicate check at all**, although the product already ships `DuplicateWarning` for exactly this purpose. Agent 5's F2 is confirmed and **sharpened**: the taxed branch does not merely omit the deposit, it passes the literal `0` into `p_deposit_minor` (`20261211120000:128`, against the signature at `20261211110000:553-574`); the legacy branch omits the column entirely (`20261211120000:135-150`).
6. **[V] The staging payload carries no deposit field and no private vehicle data, and the public projection is the only place that can change that.** Any disclosure is a change to a declared return signature (`20261227100000:303-304`), a deployed migration and a deployed Edge Function — Agent 5 §9.4 already says this is not that package's gift, and this report accepts the coordination.
7. **[V] The owner's preferred design screenshots are not accessible to this assessment.** Stated plainly in §2.1. Every visual proposal below is **PROPOSED** or **ILLUSTRATIVE** text. **No claim of visual compliance with the owner's references is made, and none may be read into this document.**

---

# 1. The public booking surface as it stands — verified

## 1.1 Route and boundary

| Element | Where | Status |
| --- | --- | --- |
| Route pattern | `src/app/routes/paths.ts:80` — `booking: '/book/:slug'`; helper `bookingPath` `:137-139` | EXISTING [V] |
| Registration | `src/app/routes/AppRouter.tsx:354`, lazily imported at `:248-251`, registered **above** `RequireAuth` beside `/terms` and `/privacy` | EXISTING [V] |
| Page component | `src/pages/booking/BookingPage.tsx:38-269`; the header comment at `:18-37` states the guard position and the no-utilisation rule | EXISTING [V] |
| Public transport | Plain `fetch` to `${supabaseUrl}/functions/v1/public-booking` — **no Supabase client on this page** (`src/features/booking/api.ts:173-225`, reasoning at `:179-186`) | EXISTING [V] |
| Edge entrypoint | `supabase/functions/public-booking/index.ts` — a Deno shim that "decides nothing" (`:11-15`); the service role never leaves the file (`:17-20`); dispatch at `:292-313`, `405` otherwise | EXISTING [V] |
| All decisions | `supabase/functions/_shared/public-booking.ts` — where the tests can reach them (`:1-20`) | EXISTING [V] |
| Shape pin | `src/features/booking/booking-shape.check.ts:24-40` — compile-time mutual assignability between the browser's copy and the function's. Its own limits comment (`:17-19`) notes it does **not** catch optional-field drift | EXISTING [V] |

## 1.2 Slug resolution, enabled and disabled pages

- **Shape first.** `SLUG_PATTERN` at `_shared/public-booking.ts:33` mirrors the `organizations.slug` check; `parseBookingQuery` (`:253-265`) answers **404 `NOT_FOUND`** for anything that does not match, before any database call. [V]
- **Resolution.** `app.public_booking_agency(p_slug)` — `supabase/migrations/20261113100300_public_booking_reads.sql:197-222`. `security definer`, `set search_path = ''`, `stable`. It returns **no rows** when the slug is unknown, when the page is switched off, or when closure has been requested — `and app.public_booking_is_open(o.id)` at `:221`. [V]
- **One answer, byte for byte.** `serveBooking` maps `null` to 404 with the single `NOT_FOUND` sentence (`_shared:506-507`), and the message table at `:179-192` states the rule: an agency that does not exist and one that switched its page off are indistinguishable. [V]
- **Disabled ≠ not-found.** `accepts_requests` is a **separate** fact: `app.billing_may_write(o.id) and app.plan_includes_public_booking(o.id) is not false` (`20261113100300:215`). A billing-restricted agency keeps its page and its prices and loses the **form** — `BookingPage.tsx:183-198` renders *"To book, please call us"* with a `tel:` link, and `VehicleCard` receives no `onRequest` (`BookingPage.tsx:259`). The POST path refuses independently with **409 `CLOSED_TO_REQUESTS`** (`_shared:637`). [V]
- **Grants.** `revoke all … from public, anon, authenticated; grant execute … to service_role` on the agency function (`20261113100300:226-227`). [V]

## 1.3 Vehicle opt-in and the public projection

- Both switches default **off**: `organizations.public_booking_enabled` and `vehicles.public_booking_enabled` were added together in `20261113100100_public_booking_opt_in.sql`, `not null default false`, with the reasoning in the header. [V] (Agent 5 §4.1(c) cites the same migration as the house template.)
- The projection is `app.public_booking_vehicles(uuid, timestamptz, timestamptz)` — current definition `20261227100000_fleet_vehicle_specifications_and_equipment.sql:303-383`. It filters `v.organization_id = p_organization_id and v.public_booking_enabled and v.archived_at is null` (`:377-379`) and re-asks `app.public_booking_is_open` itself (`:315-317`) rather than trusting that a slug was resolved first. [V]
- **What is absent and must stay absent** is written into the migration at `:284-290`: vin, registration plate, odometer, notes, every acquisition and financing column, every maintenance column, every compliance date, and anything at all about a customer or a rental. [V]
- The grants are reinstated after the drop-and-recreate (`:386-388`) and **asserted** in a `do $verify$` block (`:390-404`) that raises if `anon` or `authenticated` can execute it. [V]

## 1.4 Availability

- `is_available` is a **left join** of the opted-in fleet onto `app.vehicles_free_between(...)` — `20261227100000:376` with `free.id is not null` as the flag. **Unavailable vehicles are returned, not hidden**, and the reason is never published: the header at `:302`-era commentary and `src/features/booking/components/VehicleCard.tsx:13-21` both state it, and the card carries exactly one sentence, `UNAVAILABLE_LABEL = 'not free for these dates'`. [V]
- **No utilisation figure anywhere.** The payload carries a list and nothing counting it (`_shared:486-493`); the page publishes no count (`BookingPage.tsx:31-36`); the refine control publishes no count either, deliberately (`FleetRefine.tsx:26-29`). [V]
- **A request against an unavailable car is still accepted.** `20261203100500:192-203` states it verbatim — availability is decided once, at conversion. The conversion then re-checks with `public.rental_period_conflicts` and raises `23P01` (`20261211120000:67-71`). [V]

## 1.5 Pricing and specifications

- The quote is the **time part only**: a starting charge for `base_distance`/`base_included`, otherwise days at the daily rate (`20261227100000:344-356`). Days come from `public.rental_billable_days`, the same function the rental will use — elapsed 24-hour days, immune to time zones and DST (reasoned in `20261113100300` around `:250`). [V]
- The distance half is **disclosed, never guessed**: the payload carries `pricingModel`, `baseChargeMinor`, `distanceRateMinor`, `includedDistance`, `distanceUnit` (`_shared:448-459`), and the form states the policy in words per model (`RequestForm.tsx:272-278`). [V]
- **Equipment is never priced** — `20261227100000:350-354` and `_shared:460-469` both say so; chargeable extras are optional products and do not cross this boundary. [V]
- The browser drops an equipment identifier it has never heard of rather than printing it raw (`src/features/booking/api.ts:47-55`). [V]

## 1.6 Request submission

Order of checks in `serveRequest` (`_shared:596-685`), cheapest first:

| # | Check | Where | Answer |
| --- | --- | --- | --- |
| 1 | Body shape, slug, lengths, email shape, distance | `:279-324` | 400 `BAD_DETAILS` / 404 `NOT_FOUND` / 400 `BAD_DATES` |
| 2 | Honeypot + impossible speed | `:602-612` — logged **with** its reason, answered **without** one | 400 `BAD_DETAILS` |
| 3 | Window | `:614-615`, rule at `:243-251` | 400 `BAD_DATES` |
| 4 | Rate limit, **both keys counted before either is judged** (`:617-627`) | `public-booking-rates.ts:33-34` — email 5/hour, address 20/hour, in-memory per instance | 429 + `Retry-After` |
| 5 | Agency | `:629-636` | 404 `NOT_FOUND` |
| 6 | Accepting requests | `:637` | 409 `CLOSED_TO_REQUESTS` |
| 7 | The write | `:639-650` | 201 + reference, or 409 `UNAVAILABLE` |

**The database's words never reach the browser** (`:675-684`): a refusal is logged in full and answered with one fixed sentence, because the SQL messages name whether an agency stopped paying or withdrew a car. [V]

`app.public_booking_create_lead` (`20261203100500_public_booking_all_models.sql:103-349`) re-asks every condition at the moment of the write: page open (`:150-152`), `app.billing_require_write` (`:156`), dates (`:159-176`), non-empty name (`:177-180`), and the vehicle as it is **now** — this agency's, opted in, not archived, still existing, all under one message so a refusal cannot be used to probe which (`:181-190`). The estimated distance is required only for `daily_distance` and refused elsewhere (`:205-240`). **No price parameter exists anywhere on this boundary** (`_shared:64-77`): the only figure a stranger supplies is a distance. [V]

**Duplicate suppression.** A transaction-scoped `pg_advisory_xact_lock` over `('booking_lead_duplicate', org|vehicle|from|to|lower(email))` is taken **before** the read (`:243-252`), with the header stating the read-then-write race it exists for. The lookup then matches those five values plus `estimated_distance`, `status = 'new'`, within one hour (`:275-288`), and answers the second caller **with the first one's reference and `created = false`** (`:290-293`). The Edge Function announces only when `created` is true (`_shared:662-672`), so a retry sends no second email to anyone. [V]

## 1.7 Confirmation (the request-received panel)

**EXISTING**, and it is good. `RequestForm.tsx:131-181` replaces the form in place with:

- a heading, *"Your request has been sent"* (`:133-136`);
- a definition list: **Reference**, **Car**, **Dates**, **Estimate before tax** (`:138-155`);
- an `info` Alert carrying the honesty sentence — *"This is a request, not a confirmed booking. {agency} will be in touch to confirm. The car is not held in the meantime, and the price is an estimate until they confirm it."* (`:162-165`);
- the agency telephone number for someone who needs an answer sooner (`:167-175`);
- a secondary **Back to the cars** action (`:177-179`).

It discloses **no** eligibility, no internal note, no matching result and no agency-internal setting — there is nothing in the component or the 201 body but the reference (`_shared:674`). [V]

## 1.8 Agency notification

- Both messages are sent inline, awaited, and **nothing throws** (`index.ts:172-244`): a mail provider having a bad minute must not become an error on a renter's screen, and nothing is retried inside the handler. [V]
- The renter is written to **first** (`booking-lead-email.ts:282-284`). [V]
- The **hourly cap is the whole of the cap**: `envelopesFor` returns an empty list when the agency is over it (`booking-lead-email.ts:285-302`), and the caller loops over whatever it is handed with no branch (`index.ts:217-231`). `recent_requests` comes from `app.public_booking_lead_notice` (`20261113101200_booking_mail_cap.sql:44`, `:80`, one-hour window). **Capping mail is not capping requests** — the lead is written regardless (`booking-lead-email.ts:275-280`). [V]
- No provider configured is an ordinary state, not a fault (`index.ts:187-189`). [V]
- Nothing logs a key, an address or a renter's details (`index.ts:22-24`; the address is used for rate limiting and never stored, `:100-105`). [V]

## 1.9 Staff request management and conversion

- `public.booking_leads` — `20261113100200_booking_leads.sql:47-128`. Deliberately **not** a customer and **not** a draft rental (`:5-9`). Tenant-carrying composite foreign keys to vehicle (`on delete restrict`), customer and rental (`on delete set null` on the one column) at `:103-117`. A `converted` lead must name both records, enforced by check constraint (`:118-127`) as well as by the function. [V]
- `anon` is revoked and never granted; `authenticated` reaches it only through RLS with `app.has_min_role(organization_id, 'staff')` and `app.billing_may_write` on every write policy (`:217-245`). [V]
- Retention: `app.purge_expired_booking_leads` deletes at **12 months** (`20261113100700:25-55`), `service_role` only. [V] **[I]** Pevvy has no scheduled-job infrastructure (Agent 1 §7.4 [W1]), so this is a function somebody must call, not a sweep that runs.
- Queue UI: `src/pages/leads/LeadsPage.tsx:60-69` and `LeadTable.tsx:125-148` — Contact, Convert, Decline, Delete, with status badges. Permissions: `leads.view` / `leads.update` / `leads.convert` = staff, `leads.delete` = manager (`src/lib/authz/permissions.ts:128-131`). A button somebody cannot use is hidden rather than shown and refused (`LeadsPage.tsx:65-68`). [V]
- Conversion dialog: `ConvertLeadDialog.tsx:42-194`. It shows **both prices** and the drift between them (`:128-148`), splits the name into two editable fields with a hint that the split may be wrong (`:150-159`, helper at `:21-26`), carries an editable email and telephone (`:160-169`), requires a tax selection before the primary action enables (`:118`, `:172-177`), shows what the renter wrote (`:179-184`), and states the consequence in one sentence (`:186-189`). [V]
- **What the dialog does not do: any duplicate check.** There is no `DuplicateWarning`, no candidate list, no existing-customer selection, no `p_customer_id`. [V] This is the UI face of Agent 1 §10 [W1].

## 1.10 The private schema boundary — preserved

| Assertion | Evidence | Status |
| --- | --- | --- |
| `anon` has no grant on any table or function in this feature | `20261113100200:217`; `20261113100300:226-227`; `20261227100000:386-388` + the `do $verify$` at `:390-404`; `20261203100500:354-359` | **Holds** [V] |
| The service role never leaves the entrypoint | `index.ts:17-20`; the browser holds no key for this feature (`BookingPage.tsx:26-29`) | **Holds** [V] |
| The three `app.public_booking_*` functions each re-check their own conditions | `20261113100300:221`; `20261227100000:315-317`; `20261203100500:150-156` | **Holds** [V] |
| `app` is private; the function calls through `public` wrappers | `index.ts:108-125` records the PGRST106 incident and the `20261229100000` fix; the security report measures `Content-Profile: app → PGRST106` and `42501` on each wrapper | **Holds** [V] + [W1] |
| Images are published by short-lived signed URL, not by a public bucket | `index.ts:246-271`, TTL 300 s at `:76` | **Holds** [V] |

## 1.11 Live, read-only measurement

One anonymous `GET` was issued against the staging Edge Function. **No POST was sent; no lead was created; no email was triggered.**

| Probe | Result |
| --- | --- |
| `GET …/functions/v1/public-booking?slug=pevvy-qa-tenant-a` | **200** [M] |
| `GET …?slug=no-such-agency-xyz` | **404**, body exactly `{"error":"This booking page is not available."}` [M] |
| Top-level keys | `agency`, `window`, `vehicles` — nothing else [M] |
| `agency` keys | `acceptsRequests`, `currency`, `logoUrl`, `name`, `phone`, `timeZone` [M] |
| `vehicle` keys (all 4 rows, union) | `baseChargeMinor`, `billableDays`, `bodyType`, `category`, `currency`, `dailyRateMinor`, `distanceRateMinor`, `distanceUnit`, `doors`, `drivetrain`, `equipment`, `fuelType`, `id`, `imageUrl`, `includedDistance`, `isAvailable`, `luggageCapacity`, `make`, `model`, `pricingModel`, `quotedTotalMinor`, `seats`, `transmission`, `year` — **24 keys, exactly the declared shape** [M] |
| Private fields present? | **None.** No plate, VIN, odometer, notes, acquisition, maintenance, compliance, customer or rental field [M] |
| Deposit field present? | **None** — confirming Agent 5 §9.1 against the running system [M] |
| Unavailable vehicles returned? | **Yes** — `isAvailable` was `false, true, true, true` across the four rows [M] |
| Utilisation data? | **None** — no total, no free count, no taken count [M] |
| Photo URL | A signed `…/storage/v1/object/sign/vehicle-photos/…?token=…` URL with a short expiry, as designed [M] |

This measurement **supersedes nothing** in Wave 1; it corroborates the restoration evidence at `PEVVY_CORE_SECURITY_REMEDIATION_AND_STAGING_DEPLOYMENT_REPORT.md:52-53` and adds the payload-key verification that report did not carry.

---

# 2. Form design

## 2.1 The owner's design screenshots are not accessible — stated plainly

The brief references preferred design screenshots. **They are not reachable from this assessment.** `E:\pevvy-master-integration\Roadmap\Reports\Screenshots` contains exactly one subdirectory, `SecurityDepositManagement`, holding one sign-in image and a README; the Agent 2 prompt (`Roadmap/Prompts/PEVVY_AGENT_02_PUBLIC_BOOKING_PROMPT_20261219.md`) references them only in the abstract, at lines 61–63, and names no file. [V]

**Consequence, recorded as a limitation and not worked around.** Everything in §2 and §3 is a **PROPOSED** change expressed in text and justified against `DESIGN.md` and the existing primitives. **No claim is made that any of it matches the owner's references.** No mockup image is produced, and nothing here may be presented as an implemented screenshot. If the references later show a materially different layout, §2.3–§2.7 are the parts most likely to need rework; §2.2 (which fields are asked for) is a product rule and does not change with the visuals.

## 2.2 Which fields the form asks for — and the one change the owner's rule requires

**The constraint is already honoured and is already tested.** `RequestForm.tsx:11-25` states it as the component's purpose: *"WHAT IS DELIBERATELY NOT HERE: date of birth, licence number, passport, address, a file upload. An enquiry is not a hire."* The test at `src/features/booking/components/request-form.test.tsx:93-117` asserts the absence of date of birth, licence/license, passport, identity/ID number, address, postcode and card/payment labels, and `:119-130` asserts there is **no file input anywhere**. There is no account registration and no payment surface on this boundary at all. [V]

**Nothing in this report adds a field.** The single required change is that telephone stops being optional.

| Layer | Today | PROPOSED |
| --- | --- | --- |
| Form control | `RequestForm.tsx:216-224` — `<Field label="Telephone" hint="Optional, but it is usually the quickest way to reach you.">`, no `required` [V] | `required`, hint rewritten to say why it is needed, not that it is optional |
| Client submission | no gate [V] | refuse with a field-level error (§2.5) |
| Edge boundary | `_shared/public-booking.ts:298` — `optional(body.phone, MAX_PHONE)`, `null` for blank [V] | required; blank → 400 `BAD_DETAILS` |
| SQL writer | `20261203100500:128` — `v_phone := nullif(btrim(coalesce(p_phone,'')),'')` [V] | raise `22023` on empty, in the same style as the name check at `:177-180` |
| Column | `20261113100200:66` — `phone text check (char_length(btrim(phone)) between 3 and 40)`, **nullable** [V] | a later-dated migration; see the caution below |

> **Caution on the column.** Making `phone` `NOT NULL` is a change to a table that already holds rows, including staff-created leads written under RLS (`20261113100200:16-18`). The nullable column with a server-side refusal in the writer achieves the product rule without a backfill decision; tightening the column is a separate, later question. **[I]** — the existing-row count was not measured and must not be assumed to be zero.

**This is Agent 1's decision N3** (*"Does telephone capture become mandatory, with an explicit country selector?"*, Tier 1 HARD BLOCKING, absent from the existing register) [W1]. **This report does not answer N3; it records that the owner's stated form rule presupposes a "yes" to the first half of it, and that the second half — the country selector — is a separate question with a cost (§2.4).**

## 2.3 International telephone input — PROPOSED, deliberately minimal

Agent 1 §4.3 is authoritative and is **not** re-derived: `customers.phone_normalized` is digits-only over `phone` alone, there is no phone library in `package.json`, and `src/features/customers/identity.ts:32-41` states the reason — *"guessing a country code would corrupt more numbers than it would tidy."* Agent 1's design is E.164 **beside** digits-only, never instead of it, written only where a country context was explicitly supplied at capture, normalized in the client, with no backfill ever. [W1]

**What this report adds is only the public-page end of it, and it is the cheapest end:**

1. **Short term, with no new dependency.** Keep `type="tel"`, add `inputMode="tel"` (absent today — `RequestForm.tsx:218-223`), keep `autoComplete="tel"`, keep `maxLength={40}` (which matches the column's 40, `20261113100200:66`). Accept the number as typed. Validate **shape only**, in the same spirit as the email check at `_shared:293-295`: at least 6 digits after stripping non-digits, which is exactly the threshold the existing matcher already uses (`DuplicateWarning.tsx:41`). Do not reject `+`, spaces, parentheses or hyphens.
2. **The country selector is a decision, not a detail.** It is the half of N3 that costs: a selector means either a new dependency (`libphonenumber-js` or equivalent) or a hand-maintained dialling-code list, and `DESIGN.md` says *"Reuse existing components and patterns. Do not add competing workflows, visual systems or dependencies."* **Recommendation: ship the mandatory telephone without a selector first, and treat the selector plus `phone_e164` as Agent 1's Slice 4, which is explicitly separable because the matcher degrades cleanly without it.** [W1]
3. **Never derive a country from the agency.** An agency in Paris receives requests from everywhere; defaulting a visitor's country to the agency's is the guess the product refused.

**Explicitly not proposed:** an in-database E.164 parser, a backfill of existing numbers, or any change to `phone_normalized`.

## 2.4 Autocomplete — EXISTING, correct, one addition

`autoComplete="name"` (`:200`), `"email"` (`:210`), `"tel"` (`:222`) are all present and correct, and the honeypot carries `autoComplete="off"` with `tabIndex={-1}` and `aria-hidden` on its wrapper (`:289-306`). [V] The only addition is `inputMode="tel"` per §2.3. The distance field already carries `inputMode="numeric"` (`:234`). [V]

## 2.5 Validation and accessible errors — PROPOSED, and the most important change in §2

**The verified defect** (headline finding 3): `noValidate` at `RequestForm.tsx:185` with `required` on `:201` and `:212`. The browser blocks nothing, the component checks nothing except the estimated distance (`:97-102`), and the only failure path is a server round trip answering *"Please check the details and try again."* with no field named. The infrastructure to do better is already in the design system and already used elsewhere: `Field` takes `error` and renders it with an id (`Field.tsx:13`, `:46-47`, `:73-77`), and `useFieldControlProps` wires `aria-describedby`, `aria-invalid` and `aria-required` automatically (`field-context.ts:24-39`). [V]

**PROPOSED — stay with `noValidate` and validate in the component, which is the house pattern:**

| Field | Rule | Message (ILLUSTRATIVE wording) |
| --- | --- | --- |
| Your name | non-empty after trim; ≤120 (mirrors `MAX_NAME`, `_shared:40`) | *"Please enter your name."* |
| Email | non-empty; shape `^[^@\s]+@[^@\s]+\.[^@\s]+$` — **the same rule as `_shared:295`, no stricter**, because a stricter client rule rejects addresses the database would have taken | *"Please enter an email address the agency can reply to."* |
| Telephone | non-empty; ≥6 digits after stripping non-digits; ≤40 | *"Please enter a telephone number, including the country code if you are abroad."* |
| Distance | existing rule, unchanged (`:97-102`) | existing sentence, moved from the form-level Alert to the field |

**Accessibility requirements on the implementation, all satisfiable with existing primitives:**

- Each message goes through `Field`'s `error` prop, so the control gains `aria-invalid` and `aria-describedby` pointing at it, and the message sits beside the control rather than only at the top of the form. [V] that the primitive does this.
- Keep **one** form-level `Alert tone="critical"` for the *server's* sentence only. `Alert` already renders `role="alert"` for the critical tone (`Alert.tsx:48`), so it interrupts; field errors are read when focus reaches the control. Do not give both roles the same text.
- On a failed submit, **move focus to the first field in error**. Nothing does this today; it is the difference between an accessible error and an announced one.
- Keep everything the visitor typed — the component already does, deliberately (`:125-128`). [V]
- Do not colour-code alone: `Field`'s error is text, and the required marker at `Field.tsx:58-62` is `aria-hidden` with `aria-required` carried on the control. This satisfies `DESIGN.md`'s *"Do not rely on colour or an icon alone."* [V]

## 2.6 Mobile and desktop layout — EXISTING, one PROPOSED refinement

- The page is `mx-auto max-w-5xl px-4 py-10` with a `grid gap-5 sm:grid-cols-2 lg:grid-cols-3` fleet (`BookingPage.tsx:172`, `:252-254`) — one column on a phone, three on a desktop, with content allowed to wrap. [V]
- **The form replaces the fleet rather than opening over it**, and the reasoning is written down: a visitor on a telephone filling in four fields should not be doing it through a dialog they can dismiss by brushing the screen (`BookingPage.tsx:200-214`). **This is the right decision and `DESIGN.md`'s progressive-disclosure principle; it must not be converted into a `Dialog` or a wizard.** [V]
- The car, the dates and the estimate are repeated at the top of the form (`RequestForm.tsx:186-191`), which is what makes the full-page swap safe. [V]
- The date picker is `grid gap-4 sm:grid-cols-2` (`DateWindowPicker.tsx:47`). [V]
- **PROPOSED refinement, small:** the form's fields are a flat `space-y-4` stack (`RequestForm.tsx:185`). Once telephone is mandatory, the three contact fields read better as one labelled group — a `<fieldset>` with a visually-present legend such as *"How the agency reaches you"* — which also gives the focus-management rule in §2.5 an anchor. This adds no component and no token.
- **200% zoom and narrow viewport are NOT VERIFIED.** No browser check was performed (§Verification limitations). The classes are reflow-friendly and there are no fixed heights on the form's text regions, which is **[I]**, not a measurement.

## 2.7 Submission progress and duplicate-submission protection

| Layer | Mechanism | Status |
| --- | --- | --- |
| Button state | `<Button isLoading={isSending}>` — `Button.tsx:80-81` sets `disabled` and `aria-busy` and swaps in a `Spinner` (`:85`) | EXISTING, correct [V] |
| Cancel during send | `disabled={isSending}` (`RequestForm.tsx:312`) | EXISTING [V] |
| Server, same instant | `pg_advisory_xact_lock` over the five-value key, taken **before** the read (`20261203100500:243-252`) | EXISTING [V] |
| Server, within an hour | identical-request lookup returns the first reference with `created = false` (`:275-293`) | EXISTING [V] |
| No second email on a retry | `if (created.created)` guards `announce` (`_shared:662-672`) | EXISTING [V] |
| Rate limit | 5/hour per email, 20/hour per address, in memory per instance (`public-booking-rates.ts:33-34`, caveat at `:10-18`) | EXISTING [V] |

**The gap** (headline finding 4). The duplicate key is agency + vehicle + both instants + lowercased email + `estimated_distance` (`:275-288`). **The telephone number and the note are not in it, by design** — the migration argues that somebody re-sending with a corrected distance is *saying something new* (`:184-196`). That argument is sound for the distance. It is **not** sound for a corrected telephone number, and §2.2 is about to make a mistyped telephone number the most likely thing a visitor re-sends to fix. [V] for the key; [I] for the consequence.

**PROPOSED — do not widen the key.** Widening it would make the "corrected distance" case inconsistent and would weaken the double-click protection the lock exists for. Instead:

1. **Add a `aria-live="polite"` progress line beside the button** while sending, so that a visitor on a slow connection does not press twice because nothing visibly happened. `aria-busy` alone is not announced by every combination.
2. **Accept the second lead and let staff see it.** The two rows differ only in a contact detail and will be adjacent in the queue; the real fix is at conversion, where Agent 1's locked, document-aware probe now refuses a silent second customer (§4). **This is the correct place for it, and it is already in Agent 1's Slice 1.** [W1]
3. **Do not add a client-side "you have already sent this" memory.** It would live in browser storage, would be wrong for a shared device, and would tell a visitor something the server has not confirmed.

## 2.8 Request versus reservation — EXISTING, and it must be preserved exactly

Four separate statements, in four places, all verified:

- Before sending, under the buttons: *"Sending this does not book the car. {agency} will confirm by email or telephone."* (`RequestForm.tsx:317-319`) [V]
- After sending, the `info` Alert (`:162-165`) [V]
- In the component's own header comment, as a design rule: *"A renter who believes a car is booked and turns up to find it gone has been misled by this screen, not by the agency."* (`:22-24`) [V]
- In the database: a lead is *"deliberately NOT a customer and NOT a draft rental"* (`20261113100200:5-9`), nothing is held, and the vehicle is only taken at conversion (`20261211120000:67-71`) [V]

**No proposal in this report weakens any of the four.** In particular, the deposit disclosure in §5 must not introduce a word that suggests a holding, a charge or a payment.

---

# 3. Confirmation page design

**Status: the existing confirmation is sound. The PROPOSED changes are additive and small.** It stays a panel that replaces the form, not a new route — `DESIGN.md` forbids an unnecessary page, and a separate `/book/:slug/sent` route would be exactly that, would survive a refresh with nothing to show, and would need the reference in a URL.

**PROPOSED content, in order (ILLUSTRATIVE wording; all of it text, no mockup):**

| # | Block | Source | Status |
| --- | --- | --- | --- |
| 1 | Heading — *"Your request has been sent"* | `RequestForm.tsx:133-136` | EXISTING, keep |
| 2 | **Reference** | `:140-143`, from `20261113100200:52-58` (random base32, not a counter, so it publishes no volume) | EXISTING, keep |
| 3 | **Car** | `:144-147` | EXISTING, keep |
| 4 | **Requested pick-up and return** — PROPOSED: split the single `Dates` row into two labelled rows, in the **agency's** time zone, which is already how `formatWindow` renders it | `:148-151` | PROPOSED refinement |
| 5 | **Estimated charges** — the time part, labelled *before tax*; for a distance model, the same per-model sentence the form already shows | `:152-155`, `:243-278` | EXISTING, extend |
| 6 | **Estimated deposit — a separate block, never added into any total** | §5 | PROPOSED, conditional on Agent 5 P3 |
| 7 | The honesty Alert — not a confirmed booking, car not held, price an estimate | `:162-165` | EXISTING, keep verbatim |
| 8 | **Next steps** — PROPOSED: one short line, *"{agency} will reply by email or telephone. Quote your reference if you call."* | — | PROPOSED |
| 9 | Agency contact | `:167-175` | EXISTING, keep |
| 10 | **Back to the cars** | `:177-179` | EXISTING, keep |

**Hard rules on this panel, all of which the current implementation already satisfies and none of which may be relaxed:**

- **It must not imply a confirmed reservation.** No "booked", no "confirmed", no "reserved", no hold countdown, no calendar invitation.
- **It must not imply a payment was taken or is due now.** Agent 5 §9.2 is explicit: *the word to avoid everywhere in the copy is "pay."* [W1] There is no payment surface on this boundary and `anon` is granted nothing.
- **It must expose nothing internal.** No eligibility state, no reason code, no explanation, no match evidence, no internal note, no agency setting. Agent 1 §7.5 is absolute on this and adds the reason it matters here: *a restricted person's request is accepted and must be acknowledged normally, because an absent confirmation leaks the restriction's existence by its absence.* [W1] The 201 body carries the reference and nothing else (`_shared:674`) — **that is the enforcement, and it must stay that way.** [V]
- **It must not reflect anything the agency has not decided.** The deposit block in §5 is a *resolved current requirement*, not a frozen one, and must say so.

**Focus management, PROPOSED:** when the panel replaces the form, move focus to the `#request-sent` heading. The heading and its `aria-labelledby` section already exist (`:133-134`); nothing moves focus to it today. A visitor using a screen reader currently has to go looking for the outcome of their own submission. [V] for the absence.

---

# 4. Conversion interface — consuming Agent 1's design

**Agent 1 §5 is the design. This section does not restate it, does not alter it, and adds only the interface that sits on top of it.** The server contract below is Agent 1's, cited, not re-derived.

## 4.1 What Agent 1 settles, carried here unchanged [W1]

- The transaction boundary is already right and does not change; what changes is the order inside it (§5.1).
- Steps 3–10 are new: derive the identity key set, take `app.lock_customer_identity` over every derived key **sorted**, probe `app.find_customer_duplicates` **with documents**, resolve, evaluate eligibility, insert only on "create", write `customer_documents`, record the resolution (§5.2).
- The resolution branch table (§5.3): no match → create; one strong match without `p_customer_id` → **refuse** naming the existing customer; weak matches only → **refuse** listing candidates; `p_customer_id` that is not a candidate → **refuse `42501`**; a recorded "different person" assertion → create.
- `p_customer_id uuid default null` is added as the **last** parameter of **both** overloads, both staying SECURITY INVOKER (§5.4). This is decision **N4**, Tier 1 blocking.
- **Every new refusal sentence needs a mapping in `src/lib/supabase/errors.ts` or it surfaces as "You do not have permission to do that."** (§5.4.3)

**Verified here, independently, because it is the load-bearing claim:** `src/lib/supabase/errors.ts:239-263` is the block that special-cases this function's four sentences, its comment explains exactly why, and `:974` is the `'42501'` default that catches anything unmapped. [V]

## 4.2 The conversion dialog — PROPOSED changes

**It stays one dialog.** `DESIGN.md` forbids a multi-step wizard, and `Dialog` is the existing primitive the lead queue already uses (`ConvertLeadDialog.tsx:102-124`). Progressive disclosure, not a second screen.

| # | Element | Status | Detail |
| --- | --- | --- | --- |
| 1 | Two prices and the drift warning | EXISTING, keep | `:128-148` |
| 2 | **Duplicate review** | PROPOSED | Reuse `DuplicateWarning` (`src/features/customers/components/DuplicateWarning.tsx:34-80`) — it already renders candidates with `match_reason`, a link to each record, an `Archived` badge, `caution` tone for a strong match and `info` for a weak one, and it already warns-and-links rather than merging. Drive it from the dialog's live email and telephone fields, exactly as the customer form does. **Nothing new is designed; an existing component is placed where it was always needed.** [V] |
| 3 | **Existing-customer selection** | PROPOSED | A radio group inside the warning: *"Link to this customer"* per candidate, plus one *"This is a different person"* option. Selecting a candidate sets `p_customer_id`, disables the name/email/telephone override fields (they belong to the existing record, and a conversion must not silently rewrite a customer's details), and changes the primary button from **Create customer and rental** (`:120`) to **Link customer and create rental**. |
| 4 | **The "different person" path** | PROPOSED, **gated** | It is Agent 1's decision **N5** (is the assertion a persisted record, and at what role?) and is **not** settled. Until it is, this option must be **visible and disabled**, with the reason stated, rather than present and permissive. **It must never be an unrestricted "Create anyway" button** — that is the bypass under a new name, and `DESIGN.md` and the brief both forbid it. |
| 5 | **Internal eligibility warnings** | PROPOSED, **gated** | Rendered as a `caution`/`critical` Alert above the actions, staff-side only, with role-dependent detail per Agent 1 §7.1 — reason **code** at the staff threshold, free-text explanation only at the manager threshold and **only** from a view the CSV export does not read (§7.2). Blocked on Q4.2. [W1] |
| 6 | **Authorized identity resolution** | PROPOSED, **gated** | The manager override at booking time is Agent 1's **Q2.2**, which changes the signature of the live creation RPCs. Not designed here. |
| 7 | **Clear refusal messages** | PROPOSED | Each new sentence rendered through `toErrorMessage` (`:96`) after a mapping is added at `errors.ts:239-263`. The dialog already shows the database's own sentence as written and already explains why (`:91-95`). [V] |
| 8 | **Transactional revalidation** | EXISTING, keep | The function re-checks the vehicle, the period conflict and the lead status inside the transaction (`20261211120000:60-71`, lead lock [W1]); the dialog surfaces the result (`:129-139` test coverage at `convert-lead-dialog.test.tsx:129`). Nothing client-side may pre-empt it. |
| 9 | **Deposit** | PROPOSED | §5.3 |
| 10 | Double-submit | EXISTING | `disabled={isConverting ‖ taxIds === null}` (`:118`), with the reasoning at `:116-117` and a test at `convert-lead-dialog.test.tsx:152`. [V] |

## 4.3 The two rules that keep the public side clean

**Rule 1 — a public request must never be silently refused because the details match a restricted customer.** Agent 1's settled S8 and §7.5 require that the request is accepted and acknowledged **normally**. [W1] The enforcement is structural and already true: `app.public_booking_create_lead` has no access to eligibility, no branch on a customer, and does not look for one (`20261203100500:103-349` — the only person-level checks are a non-empty name at `:177-180` and the email domain on insert). **Any future eligibility work must leave that function alone.** A refusal belongs at conversion, where a member of staff can see it and act. [V]

**Rule 2 — restriction information must never reach the anonymous requester.** The 201 body carries the reference and nothing else (`_shared:674`); the renter acknowledgement is built from `app.public_booking_lead_notice`, whose row shape (`index.ts:49-64`) carries reference, vehicle label, dates, currency, quoted total, renter name and email, agency name, phone, email, time zone, recipients and a count — **and nothing about any customer record**. [V] The certification is Agent 1's scenario 21: the page, the confirmation and the notice for a restricted person must be **byte-identical** to those for anyone else. [W1]

## 4.4 What this does to the lossy name split

The split-on-last-space is in both halves — `20261211120000:95-103` in SQL and `ConvertLeadDialog.tsx:21-26` in the browser, deliberately mirrored so the fields agree, with a hint telling staff to check it (`:154-157`). [V] Agent 1 §5.5 records that a **linked** conversion stops writing a name at all, so the split stops mattering on that path, and that it is **not** fixed on a genuine create. [W1] **This report adds one small, independent improvement:** on a create, when the lead's name is a single token, the Last name field should carry a visible error rather than a hint, because the database writes `null` there (`20261211120000:96-98`) and a customer with no surname is a record somebody has to fix later. That is a `Field error` on an existing control — no new component.

---

# 5. Deposit disclosure — consuming Agent 5's design

**Agent 5 §9 is the design. It is adopted, not re-derived, and not amended.** [W1]

## 5.1 What is adopted verbatim

1. **Separate figure, never inside `quoted_total_minor`.** A deposit folded into the quoted total misstates the price of the hire on a page a stranger reads.
2. **Nothing is collected at request time, and the page must not imply otherwise.** Informational only; the word to avoid everywhere is *"pay"*.
3. **The disclosed figure is the resolved requirement at that moment and is explicitly not a quote** — nothing is frozen until a rental exists, so the page must say, in a sentence a non-specialist understands, that it is confirmed when the agency confirms the booking.
4. **It reaches the page through `app.public_booking_vehicles` as another declared column**, not through a new RPC and not by the Edge Function computing anything.
5. **When the policy is disabled or the resolved amount is zero, the field is absent, not zero.** A `€0.00 deposit` line is a statement the agency did not make.

## 5.2 What this report adds — the public-booking owner's answer to Agent 5 §9.4

Agent 5 recorded that the disclosure *"is not in this package's gift"* and asked for the booking surface's owner to be nominated. **From this side, the coordination requirements are these, and they are not negotiable:**

- The projection's **return signature is the contract** (`20261227100000:303-304`). Adding a column means a `drop function … create` — `create or replace` refuses a widened return type, exactly as `20261227100000:301` had to do — and the `revoke`/`grant` pair plus the `do $verify$` assertion block (`:386-404`) **must be reproduced**, or a clean-looking migration hands `public` execute on the projection. [V]
- The Edge Function declares `VehicleRow` (`_shared/public-booking.ts:99-130`) and `PublicVehicle` (`:432-474`), the browser declares `PublicVehicle` again (`src/features/booking/api.ts:21-60`), and `booking-shape.check.ts` pins the two copies at `tsc` time. **All three change together, and `isVehicle` (`api.ts:97-135`) must be extended too** — it accepts only a wholly well-formed payload and rejects the page otherwise (`:150-155`), so a field added to the server and not to the parser **empties the agency's booking page with no error**. The shape check's own limits comment says it does not catch optional-field drift (`booking-shape.check.ts:17-19`). **This is the single sharpest implementation hazard in the whole disclosure.** [V]
- **The deposit must be `number | null`, and `null` must be the rendered-nothing case**, matching Agent 5's "absent, not zero".
- **Deploying the migration is not deploying the function.** Both are required; `npm run setup:site` verifies every local function is deployed and ACTIVE.

## 5.3 Where the figure appears, and where it must not

| Surface | PROPOSED |
| --- | --- |
| Vehicle card (`VehicleCard.tsx`) | A single muted line beneath the price — ILLUSTRATIVE: *"Refundable deposit {amount}"*. Never added to any displayed total. Absent when null. |
| Request form header (`RequestForm.tsx:186-191`) | Carried through unchanged beside the estimate, so the visitor sees it while typing. |
| The per-model breakdown (`:243-270`) | **A separate row below the "Estimated total before tax" line, outside the total**, mirroring the existing *"Deposit held — not part of the total"* treatment Agent 5 cites from `FinancialOverview`. |
| Confirmation panel (§3, block 6) | Its own labelled block with one sentence: refundable, held against damage, returned after the vehicle comes back, **confirmed when the agency confirms the booking**. |
| Anywhere | **No payment control. No "pay now". No hold. No authorization language.** |

## 5.4 Revalidation at conversion, and the policy-changed-between case

**The defect first.** Agent 5's F2 is **confirmed and sharpened** by this assessment: the taxed branch of `convert_booking_lead` passes the **literal `0`** into `p_deposit_minor` (`20261211120000:128`, against the signature `p_deposit_minor bigint default 0` at `20261211110000:565`), and the legacy branch omits the column entirely from its insert list (`20261211120000:135-150`). It is not an omission that a default happens to fill — it is an explicit zero. [V] The rental is created directly in `reserved`, and `app.guard_rental_pricing_inputs` then refuses any client change to `deposit_minor` outside `draft`. [W1]

**Consequence, restated for this workstream:** *the one booking channel the agency does not staff is the one channel where the deposit is guaranteed to be zero*, and **a deposit gate keyed on a required figure would be silently inert across the entire public-booking funnel.** [W1]

**PROPOSED — all of it inside Agent 5's P1, none of it new policy:**

1. **The resolver is called at conversion**, because conversion is the moment the rental row is created and Agent 5 §5.1 freezes the requirement at creation in every channel. The literal `0` is replaced by the resolved figure.
2. **The disclosed figure is not carried from the lead.** `booking_leads` freezes the *price* snapshot (`20261113100200:69-76`) and the product deliberately re-prices from the vehicle at conversion — the dialog exists to show staff both figures (`ConvertLeadDialog.tsx:28-36`). The deposit follows the same rule: **resolve fresh, show both, let a person decide.** [V] for the price precedent.
3. **When the policy changed between request and conversion**, the dialog shows it the way it already shows rate drift — a `caution` Alert naming the disclosed figure, the resolved figure and the difference, above the actions. **Nothing is applied silently in either direction.** The existing drift Alert (`:128-138`) is the pattern and the component; this adds a second instance, not a second mechanism.
4. **If the agency wants to honour the disclosed figure**, that is an authorized adjustment by a manager with a mandatory reason, through Agent 5's §6 adjustment RPC. It is **not** a free-text field on this dialog, and this report does not design it.
5. **Nothing about the deposit is collected at conversion either.** Collection stays `rental_record_payment`, unchanged. [W1]

---

# 6. Verification scenarios — prepared, not executed

**None of these may be run under this authorization.** They are written so an authorized slice has an acceptance script rather than an improvised one. Scenarios marked **[live-write]** create data or send mail and require the controlled test recipients in §6.4.

## 6.1 Page, projection and privacy (read-only; can be run anonymously)

| # | Scenario | Expected |
| --- | --- | --- |
| B1 | `GET` with a valid slug for an enabled agency | 200; body is `{agency, window, vehicles}` and nothing else |
| B2 | `GET` with a nonexistent slug | 404, body exactly `{"error":"This booking page is not available."}` |
| B3 | `GET` for an agency with `public_booking_enabled = false` | **Byte-identical to B2.** Any difference in status, body or timing class is a leak |
| B4 | `GET` for an agency whose closure has been requested | Byte-identical to B2 |
| B5 | Opted-in vehicles only | Every returned `id` has `public_booking_enabled = true` and `archived_at is null`; a vehicle opted out mid-window disappears on the next read |
| B6 | Unavailable vehicles | Returned with `isAvailable: false`, **not omitted**; the card reads exactly `not free for these dates`; nothing names the reason |
| B7 | **Public field privacy** | The vehicle key set is exactly the 24 declared keys. **Assert by set equality, not by spot-checking absences** — a new column added upstream is the failure this catches |
| B8 | No utilisation | No count of any kind in the body or on the page |
| B9 | Signed images | Photo and logo URLs are `…/object/sign/…?token=…`; the same URL fails after the TTL |
| B10 | Window handling | No `from`/`to` → agency-zone default window; a window in the past → 400 with the visitor sentence and **the fleet stays on screen** (`BookingPage.tsx:111-119`); return before pick-up → refused client-side without a round trip |
| B11 | `Content-Profile: app` against PostgREST | `PGRST106`; and each `public.public_booking_*` wrapper as `anon` → `42501`, not `PGRST202` |
| B12 | 405 | `PUT`/`DELETE` on the function → 405 |

## 6.2 Form and submission

| # | Scenario | Expected | Notes |
| --- | --- | --- | --- |
| F1 | Valid telephone, all fields | 201 + reference | **[live-write]** |
| F2 | Blank telephone | Refused **before** the request leaves the browser, with a field-level error on the telephone control and focus moved to it | after §2.2 |
| F3 | Telephone of fewer than 6 digits | Same | |
| F4 | International formats — `+33 6 12 34 56 78`, `(212) 555-0147`, `0033612345678` | **All accepted.** This scenario exists to catch an over-strict client rule | |
| F5 | Blank name / malformed email | Field-level errors, nothing sent | |
| F6 | Screen reader pass over a failed submit | Each error is announced on reaching its control; the server sentence is announced once via `role="alert"`; the text is not duplicated in both places | |
| F7 | Keyboard only, start to finish | Reachable, operable, visible focus throughout, including the full-page swap into the form and back |
| F8 | 200% zoom, 320 px width | No horizontal scroll, no clipped control, no fixed-height text region | **not yet verified at any zoom level** |
| F9 | **Duplicate submission — double click** | One lead, one reference, **one email to each party** | **[live-write]** |
| F10 | **Duplicate submission — resend with a corrected telephone** | **Two leads today** (§2.7). Record the observed behaviour; do not treat it as a pass or a fail until the owner has seen it | **[live-write]** |
| F11 | Resend with a corrected distance | Two leads, by design (`20261203100500:184-196`) | **[live-write]** |
| F12 | Honeypot filled | 400 `BAD_DETAILS`; the log names the rule; the response does not | |
| F13 | Rate limit | 6th submission from one address within an hour → 429 with `Retry-After` | **[live-write]** |
| F14 | Agency not accepting requests | No form offered; a forged POST → 409 `CLOSED_TO_REQUESTS` | |
| F15 | Request against an unavailable car | **Accepted** — a real person asking a real question (`20261203100500:192-203`) | **[live-write]** |
| F16 | No field beyond name, email, telephone, distance, note | `request-form.test.tsx:93-130` extended to assert telephone is **required**; no file input anywhere | |

## 6.3 Confirmation and conversion

| # | Scenario | Expected |
| --- | --- | --- |
| C1 | Confirmation reference | Matches the `booking_leads.reference` row and is quotable to the agency |
| C2 | Confirmation content | Request-received wording, reference, car, **separate** requested pick-up and return, estimated charges labelled *before tax*, next steps, agency contact |
| C3 | Confirmation discloses nothing internal | No eligibility, no reason code, no explanation, no match evidence, no internal note, no agency setting |
| C4 | Confirmation implies nothing | No "booked"/"confirmed"/"reserved", no hold, no payment taken or due |
| C5 | Focus on confirmation | Focus moves to the `#request-sent` heading |
| C6 | **Existing customer conversion** | Staff see the candidate, link, and **no new `customers` row is created** |
| C7 | **New customer conversion** | No candidate; a customer is created; `customer_documents` written per Agent 1 §5.2 step 9 |
| C8 | **Restricted customer conversion** | Refused or forced-link per Agent 1; **the lead was accepted and acknowledged normally** — Agent 1 scenario 14, the certification gate for DR-A |
| C9 | **Changed name, matching telephone** | Surfaced as a weak candidate; **never auto-blocking**; staff decide |
| C10 | **Shared telephone (household/company)** | Surfaced as weak; asserting a different person **succeeds**; a stranger is not refused on a recycled number — Agent 1 §4.2 |
| C11 | Strong match, no `p_customer_id` | Refused with a sentence naming the existing customer; succeeds on resubmission with `p_customer_id` |
| C12 | **Every new refusal sentence renders as itself** | None appears as *"You do not have permission to do that."* |
| C13 | Two leads from the same person converted simultaneously | Exactly one customer row; deterministic second outcome; **no deadlock** when the key sets overlap |
| C14 | Public surface unchanged by any of the above | The page, the confirmation and the renter acknowledgement for a restricted person are **byte-identical** to the unrestricted case |
| C15 | **Deposit at conversion** | The rental's `deposit_minor` is the resolved requirement, **not `0`** — the F2 regression test |
| C16 | **Deposit policy changed between request and conversion** | Both figures shown with the difference; nothing applied silently |
| C17 | Transactional revalidation | Vehicle withdrawn / period taken / lead already converted → the existing mapped sentence, no partial write |
| C18 | Single-token name on a create | Last name field shows an error before the record is written |

## 6.4 Notification behaviour, and the controlled test recipients

**A booking request sends real email.** Two messages leave the system for every lead the call actually creates (`index.ts:182-244`): a renter acknowledgement and one notification per agency recipient. **No scenario marked [live-write] may be run until all of the following are in place:**

1. A **disposable staging agency** with a slug used for nothing else, its own vehicles, and `public_booking_enabled` on.
2. The agency's **notification recipients replaced by controlled mailboxes the test owner holds.** The recipients come from `app.public_booking_lead_notice` (`index.ts:62`); a real agency address must never be the target of a test.
3. A **renter email address the test owner holds**, used as the submitted address. It is also the rate-limit key (`_shared:618`), so each scenario needs its own address or a wait.
4. **TEAM_EMAIL_* configured for a test provider**, or deliberately unset — with no provider the lead is still written and nothing is sent (`index.ts:187-189`), which is the right configuration for scenarios that only need the lead.
5. The **mail cap** acknowledged: above `MAIL_CAP_PER_HOUR`, `envelopesFor` returns an empty list (`booking-lead-email.ts:290`) and **no message is sent at all**, which will look like a delivery failure to anyone who has not read the cap. Run F13 last.
6. A **cleanup plan for the leads created**, noting that deletion requires `leads.delete` (manager) and that `booking_leads` rows are personal data under the closure purge lists.

| # | Scenario | Expected |
| --- | --- | --- |
| N1 | One created lead | Exactly one renter acknowledgement and one notification per recipient; renter **first** |
| N2 | Suppressed duplicate | **Nothing sent** — `created = false` |
| N3 | Over the hourly cap | **Nothing sent**; the lead is still written; the queue is unaffected |
| N4 | No provider configured | Nothing sent, no error, lead written |
| N5 | Provider failure | The visitor still sees their reference; the failure is logged |
| N6 | Log hygiene | No key, no address, no renter detail in any log line |

## 6.5 Regression

`npm run verify` — format, lint, typecheck, unit and PGlite database tests, build. The database tests replay every migration on a fresh in-memory Postgres, so a migration that is not re-runnable fails there rather than on staging. The existing booking suites (`request-form.test.tsx`, `booking-page.test.tsx`, `convert-lead-dialog.test.tsx`, `supabase/functions/tests/`) must pass **unchanged** except where a scenario above deliberately changes an assertion.

---

# 7. Assumptions

1. `E:\pevvy-followon@2c4def5` is the authoritative application source for the public booking feature, as the directive states. The booking-feature divergence from `E:\pevvy-master-integration` noted in the header is real and unresolved by this report.
2. Wave 1's findings are accepted as given and are not re-derived. Where this report verified one independently it says so and gives the line.
3. Agent 1's eleven Tier 1 decisions are **unanswered**. Every conversion proposal in §4 is conditional on them.
4. Agent 5's eight owner decisions are **unanswered**. Every deposit proposal in §5 is conditional on them.
5. The staging agency `pevvy-qa-tenant-a` is a test tenant and its four published vehicles are test data. No personal data was read, stored or reproduced; the one anonymous `GET` returned fleet and agency information only.
6. The owner's design references exist but are outside this assessment's reach (§2.1).

---

# Outstanding decisions

| ID | Decision | Owner of the decision | Blocks |
| --- | --- | --- | --- |
| **N3** (Agent 1, Tier 1) | Does telephone capture become mandatory, and does it come with a country selector? | Owner | §2.2, §2.3, §2.5, and the form's whole validation layer |
| **PB-1** **NEW** | Does the mandatory telephone also make `booking_leads.phone` `NOT NULL`, or does a writer-level refusal suffice? | Owner, with a measurement of existing null rows first | the migration shape |
| **PB-2** **NEW** | Is a second lead from a corrected telephone number acceptable (§2.7), or does the owner want the duplicate key widened? | Owner. **Recommendation: accept it and fix it at conversion** | the suppression key |
| **Q3.1 / Q3.2 / N4 / N5** (Agent 1, Tier 1) | Lead handling for a restricted customer; must conversion resolve identity before creating; `p_customer_id`; is a "different person" assertion persisted | Owner | §4.2 rows 2–6 |
| **Q2.2, Q4.2** (Agent 1) | Manager override at booking time; who reads the reason and the explanation | Owner | §4.2 rows 5–6 |
| **Agent 5 #1, #2, #6** | Frozen requirement vs live figure; agency-default-only for Release 1; **approve public disclosure and nominate the booking-surface owner for coordination** | Owner | §5 in its entirety |
| **Agent 5 #8** | Authorize P0 (F1, the `deposit_held_minor` guard) as a standalone correction | Owner | everything downstream of the deposit |
| **PB-3** **NEW** | Are the owner's design references to be made available before any form work starts? | Owner | §2.3–§2.7 may need rework without them |

---

# Dependencies

- **Agent 1 Slice 1 → §4 in full.** The conversion interface has nothing to render until the server can resolve identity. §4.2 rows 2–3 are the UI half of that slice and should ship in it, not after it.
- **Agent 1 N5 → §4.2 row 4.** The "different person" control stays disabled until the assertion has a home.
- **Agent 1 Q4.2 → §4.2 row 5.** Eligibility warnings cannot be rendered before it is decided who may read what, and Agent 1 §7.2 shows the CSV export makes that decision irreversible on day one.
- **Agent 5 P1 → §5.4.** The resolver must exist before conversion can call it.
- **Agent 5 P3 → §5.2, §5.3.** Disclosure is a migration **and** an Edge Function deployment **and** three TypeScript shapes **and** the runtime parser.
- **§2.2 → §2.5.** Mandatory telephone without field-level validation is worse than optional telephone with none.
- **A reserved migration timestamp block** must be allocated by the orchestrator before any package here is written.
- **The booking-feature divergence between the two worktrees** must be resolved before any of this is implemented, or it will be implemented twice or in the wrong lineage.

---

# Blockers

1. **Implementation authority is not granted.** Nothing in this report may be built.
2. **Agent 1's eleven Tier 1 decisions are unanswered.** §4 cannot start. This is the hard blocker for conversion.
3. **Agent 5's deposit decisions are unanswered, and F1 is a live financial-integrity defect in deployed code.** §5 cannot start.
4. **The owner's design references are unavailable** (§2.1). §2 is provisional in its visual claims.
5. **No authenticated staging session is available to an agent, and MFA must not be bypassed for automation** [W1]. Every staff-side scenario in §6.3 needs a human.
6. **Controlled test recipients do not exist yet** (§6.4). No `[live-write]` scenario may run until they do.

---

# Verification limitations — stated plainly

- **Static analysis plus one anonymous read-only `GET`.** No POST was sent, no lead created, no email triggered, no database queried, no migration applied, no function deployed, no `supabase` command run, no production access.
- **No authenticated session was used.** Nothing staff-side was observed running. Every claim about the lead queue and the conversion dialog is a reading of source.
- **No browser check, no screenshot, no visual certification.** `DESIGN.md` is explicit that *"source inspection alone is not visual certification"*. **Mobile layout, desktop layout, 200 % zoom, focus order, focus-visible rendering and screen-reader announcement are all NOT VERIFIED.** The class names are reflow-friendly, which is **[I]**.
- **No mockup, image or prototype was produced.** Every layout statement in §2 and §3 is text. **Nothing in this document is a screenshot of an implemented screen, and nothing may be presented as one.**
- **The owner's preferred design screenshots were not seen.** No compliance with them is claimed.
- **Wave 1 findings were consumed, not re-verified**, except the three places this report says it checked directly: the unconditional customer insert, the hard-coded `p_deposit_minor := 0`, and the `errors.ts` 42501 default.
- **The staging measurement is one agency at one instant.** Four vehicles, one time zone, one currency, `acceptsRequests: true`. It proves the payload shape and the 404; it proves nothing about a disabled agency, a closing agency, a multi-tax agency or a distance-priced vehicle.
- **PB-1's premise is unmeasured.** How many `booking_leads` rows carry a null telephone today is unknown, in staging and in production.
- **The duplicate-key consequence in §2.7 is [I].** The key is verified; that a corrected telephone produces a second lead is reasoned from it and was not executed.
- **No performance claim.** The cost of an identity probe inside the conversion transaction is unquantified; Agent 1 records the same limitation.

---

# Exact next action

**Put three things to the owner, in this order, as one sheet — and start no work on the form, the confirmation or the conversion dialog until all three come back in writing.**

1. **Agent 1's decision N3, in full** — mandatory telephone, and separately whether it comes with a country selector. The form rule the owner has already stated presupposes the first half; the second half is a dependency and a cost, and **§2.3 recommends shipping the mandatory field first and taking the selector as Agent 1's separable Slice 4.**
2. **PB-3 — the design references.** Either make them available, or record in writing that §2 and §3 proceed on the provisional design in this document. **The second answer is acceptable; silence is not**, because the alternative is work that is redone the first time somebody opens the screenshots.
3. **Agent 5 decision #6 — approve public deposit disclosure in principle and nominate the owner of the public booking surface.** §5.2 is this side's answer to Agent 5 §9.4 and lists the four artefacts that must change together; the `isVehicle` parser is the one that silently empties an agency's page if it is missed.

Nothing else in this workstream is on the critical path. **The one item that is independently valuable and independently small is §2.5** — field-level, accessible validation on a form that today sets `noValidate` and validates nothing. It needs no owner decision, adds no component, depends on neither Wave 1 package, and it is a prerequisite for the mandatory telephone rather than a consequence of it.
