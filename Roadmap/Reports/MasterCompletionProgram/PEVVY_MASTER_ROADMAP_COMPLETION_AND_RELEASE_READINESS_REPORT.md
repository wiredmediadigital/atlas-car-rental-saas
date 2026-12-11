# Pevvy — master roadmap completion and release readiness

**Written for:** the owner, and whoever continues this work.
**Date:** 2026-12-04.
**Directive:** `Roadmap/Prompts/PEVVY_MASTER_CONTINUATION_AFTER_WP5A_DEPLOYMENT.md`,
3,011 bytes, SHA-256 `ee44bb95d5ca664e391ee0ebb78064461a169045a8eb98b13943a5b05405c289`.

---

## 1. The short version

WP6 through WP10 are implemented, verified locally, **and deployed to staging**. The six
migrations are applied — the hosted ledger reads **175 / 175 with zero drift** — the
`customer-messages` Edge Function is deployed and inert, and the frontend is on
`origin/staging` at `a11a4c4`.

Hosted behaviour was verified against the **deployed** function bodies: **36 of 36**, a
further **5 of 5** for the deposit-release message, and **8 of 8** for MP-015. Every writing step
ran inside one transaction that ends in ROLLBACK; afterwards the agency's 9 rentals were
untouched and nothing had been persisted.

Nothing in this work has been executed by a person in a browser. That is what
`PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md` is for, and until it has been run, **no work
package past WP5 is accepted**.

Production is untouched. `origin/main` is `31383a9`, exactly as it was.

| Work package | Built | Locally verified | On staging | Owner accepted |
|---|---|---|---|---|
| WP6 — Rental invoicing | the missing half, yes | yes | **yes** | no |
| WP7 — Payment reconciliation | yes, interface included | yes | **yes** | no |
| WP8 — Fleet profitability | yes | yes | **yes** | no |
| WP9 — Rental exceptions | the four that were missing | yes | **yes** | no |
| WP10 — Customer communications | yes | yes | **yes, and inert** | no |

---

## 2. What each work package actually needed

The useful part of this session was not building the features. It was finding, in four of
the five cases, that the obvious implementation was wrong.

### WP7 — the money the agency can see

The database layer shipped on 2026-12-03 and nothing in the product could reach it. An
agency had a certified way to allocate a payment to an invoice and no screen to do it
from.

The directive's own constraint decided the design: *"Ensure the payment_ledger and
allocation_ledger views are projections of the existing authoritative financial records,
not competing financial ledgers."* That rules out the obvious implementation — a table
somebody maintains — and makes the feature three `security_invoker` views that store
nothing. Every figure is derived at read time from `payments`, `payment_allocations` and
`rentals`. A view cannot disagree with its source.

`payment_ledger` reuses `app.payment_allocated_minor`, the function the write path uses,
rather than re-summing the table. A second definition of "how much of this is allocated"
would follow the first until a reversal rule changed, and then it would not.

`outstanding_balances` includes **finished hires**, which the directive asked for and which
is the point of the view. An unpaid balance never blocks a check-in — a deliberate rule, so
a car is not held at the desk over money — and the consequence is that a hire can complete
owing money. A collection list of live bookings only would hide the case most likely to go
uncollected.

**The allocation dialog defaults to the lower of** what is left of the payment and what the
booking owes, because every other default overpays something, and both ceilings are in the
form as well as in the database. A refusal that arrives after the operator has committed is
a screen that teaches people the product is unreliable.

**Reversing is a negative row naming the original.** Nothing is deleted, the reason is
required, and the list shows both rows.

**The exports page through the whole result**, not the current screen — a bookkeeper
reconciling a month does not want page three of twenty-five — and declare it when they stop
at the cap. A truncated ledger that does not admit it is worse than no ledger: somebody will
add up the column.

### WP6 — an invoice that no longer says what the rental says

WP6 looked complete and was not, and the gap was invisible precisely because both halves
were correct. An issued invoice is frozen on purpose; a rental is not. Extend the hire, add
a damage charge, settle the distance at return, and the document the customer is holding
states a figure that is no longer the agency's position — silently. The usual way it got
noticed was the customer querying the bill.

`rental_invoice_position` is the comparison, derived on read. `rental_invoice_reissue`
credits in full and re-issues **in one transaction**, because as two requests a dropped
connection between them leaves a credited invoice with no replacement and a gap in a number
series somebody has to explain.

It is `SECURITY INVOKER` on purpose: both halves are existing functions that run as the
caller, so the subscription gate, the policies and the manager-only credit permission all
still apply. A definer wrapper would have been a way to credit an invoice without the
permission to credit one.

It **refuses when the document already states the position**, because re-issuing burns two
numbers and producing a document identical to the one in the customer's hands puts two
unexplained entries in a sequence an auditor will one day read.

### WP8 — distance revenue, and MP-006

`report_fleet_performance` measures revenue from payments, which is right for cash and
cannot be split by what was charged: a payment carries an amount, not a reason. Only the
charge ledger knows, and the subtlety is WP5A's — a rental billed up front carries an
`estimate` line and a signed `reconciliation` line, which are two rows of one charge. The
test asserts the right figure **and separately asserts the forbidden one**, because
"it equals 136.50" and "it is not 214.50" fail differently when somebody changes the
arithmetic.

**MP-006 is closed with the column, not the caveat.** The register permitted either. An
agency that cannot see what an incident cost it cannot decide whether its excess is set
correctly, and a report that silently omits an excess, a fine or a third party settled with
directly reads as though those costs do not exist.

The risk that creates is double counting, because a cost can now reach one incident by two
routes. `public.incident_cost` counts **expenses, not paths**.

**And one correction to my own first attempt.** The obvious signature —
`incident_cost_minor(uuid) returns bigint` — was written, and it was wrong: it would have
added euros to dollars. An excess paid abroad and a third party settled at home are both
costs of the same accident, and their sum would need a rate, on a date, from a source this
product does not have. It returns one row per currency.

### WP9 — the exceptions, and the day's most instructive failure

Nine of the thirteen exception areas were already shipped and are reused rather than
rebuilt — cancellation with a kept fee, early and late return, overdue rentals, breakdown
and theft through Incidents, recall through Maintenance, exceptional completion. Four were
missing.

**A no-show is not a cancellation.** Both end with an empty car; an agency reviewing why
its fleet sat idle could not tell them apart.

The first implementation posted a `no_show_fee` line and then cancelled the booking. It was
wrong, and the test caught it: `app.settle_cancelled_rental` makes a cancelled booking
charge its cancellation fee **and nothing else** — it zeroes every other line. The fee was
reversed inside the same transaction that charged it. The money looked right for exactly one
statement. The fee now goes through `rental_cancel`, the certified path, and the fact that
distinguishes a no-show is a column no client can write.

**A corrected return reading** is the harder one, and the obvious implementation is the
wrong one: updating the reading and recomputing the charge silently replaces a figure the
customer may already have been invoiced for and destroys the evidence of what was first
recorded. The previous reading is preserved, the original charge is left standing, and the
difference is posted beside it. WP6's notice then reports the invoice as overstated.

**The correction is a distance line with a role of its own, not an adjustment**, and that is
load-bearing. `app.recalculate_rental_totals` classifies any negative line that is not a
distance settlement as a **discount** — so a reading corrected downwards, booked as an
adjustment, would be reported as a concession the agency granted. That is the exact defect
WP5A fixed for reconciliations, reintroduced under another name. The continuation directive
asked for this to be verified; one test exists for nothing else.

**Three charge kinds** the product could not name: a toll, a traffic fine and the agency's
fee for handling one. The old placeholder for "other" was *"Toll charges"*, which is the
product admitting the gap.

### WP10 — what the customer hears

A working transport existed and three messages used it, each sent inline by the request
that caused it. That is right for three messages and wrong for eleven, for three reasons
that bite in order:

1. A send inside the transaction that issued an invoice makes the mail provider's
   availability a condition of invoicing. The right failure for a provider being down is a
   late message, not a document that cannot be raised.
2. A send after the transaction leaves no record if the process dies, and an agency asked
   *"did the customer get the invoice?"* has nothing to look at.
3. A retry needs somewhere to retry **from**. Without a row, the second attempt is a second
   message.

**The queue is also the history**, in one table. A separate delivery log fed from a queue
that deletes what it sends is two records of the same fact.

**Duplicate suppression is structural**: every enqueue carries a key derived from the thing
that happened — `invoice:<id>`, `overdue:<rental>:<date>` — unique per agency.

**A suppressed message is still a row.** A customer with no address, or who declined
reminders, gets a row saying so. Returning quietly is how an agency ends up believing
somebody was told something.

**What a customer may decline is one function.** Reminders are a courtesy. An invoice, a
receipt and a completion record are what the agency owes them, and there is deliberately no
switch that would silence those.

**The sender refuses every recipient by default.** A project that has not set
`CUSTOMER_EMAIL_MODE=live` writes only to the addresses it has named. A guard that must be
switched **on** to protect anybody is a guard that will be off on the day it matters, and a
staging project draining a queue of real addresses is the failure the work package names.

**No message carries a document link.** Invoices live in a private bucket behind a second
factor; a URL in a forwarded email would be a way round it.

---

## 3. Two defects in this session's own work

Both were found by tests rather than by reading, which is the only reason they are in this
section rather than in production.

**`app.recalculate_rental_totals` was rebuilt from its live definition and the rebuild
dropped two lines.** The deployed body wraps its `update` in
`set_config('app.rental_totals_sync', 'on'/'off', true)`; the reconstruction, written from
a 55-line excerpt, did not. Every total in the product silently stopped updating. Found by
a test expecting 20,850 and getting nought, then confirmed by **diffing the rebuild against
the deployed body** — which is how a rebuild should be checked, and was not.

This is the second time this program has made that mistake. The first was
`app.public_booking_create_lead` on 2026-12-03, rebuilt from the migration that created it
rather than from the live body, which would have dropped an advisory lock, duplicate
suppression and the `created` flag. **The house pattern is not "reconstruct carefully". It
is "reconstruct, then diff."**

**`customer_messages` carried composite foreign keys with `on delete set null`.** That
form nulls *every* referencing column, and `organization_id` is `not null` — so deleting a
customer would have failed with a constraint violation from a table nobody was looking at.
Fixed with the column-list form, `on delete set null (customer_id)`, and covered by a test
that deletes a customer and asserts the record of what was said survives with its agency
intact.

---

## 4. The project's own guardrails caught two more

Worth recording because they are the reason this section is short.

`supabase/tests/analytics-security.test.ts` enumerates every `SECURITY DEFINER` function in
`public` and fails on any that is not listed with a written reason. The two WP9 entry points
appeared and the suite went red.

`supabase/tests/billing-restricted-access.test.ts` looks for `app.billing_require_write` in
the body of every definer write path. Both WP9 functions called `app.billing_may_write` and
raised by hand — equivalent in behaviour, invisible to the check. They now call the function
the check looks for, which is what makes the check worth having.

Neither was worked around. Both lists gained an entry with a reason.

---

## 5. Verification

### The canonical chain

Run on the integration worktree at the state described in §6.

| Step | Result |
|---|---|
| `format:check` | pass |
| `lint` | **0 errors**, 14 pre-existing `react-refresh` warnings |
| `typecheck` | pass |
| `test` | **244 files, 5,228 tests, all passed** |
| gate | `all 244 test files ran, 5228 tests executed, report consistent, baseline accounted for` |
| `build` | **206 files, SHA-256 `801d67ac3545fdff6a08c625a5ebe5363a6e9c8f764010a36668493348334118`** |

> Every figure above comes from a run that reported it. On 2026-12-04 this program wrote
> "232 files / 5,051 tests" into a report from the updated **baseline** rather than from a
> completed run, and had to correct it. The baseline is a statement of intent; it is not
> evidence. These rows were left empty until the run finished.
>
> One honest note on the build: `npm run verify` reported it as a failure on the first
> attempt, with `approved-staging-url-required, browser-publishable-key-required`. That is
> the staging build guard refusing to build without an explicitly approved staging URL and
> a browser-safe publishable key in the environment — working exactly as designed, and not
> a defect in anything built here. Re-run with them supplied, it produced the artifact
> above.

The gate is `scripts/check-test-files-ran.mjs`. It reconciles every test file against
`scripts/test-baseline.json` and fails on any difference in either direction: a file that
did not run is as much a failure as a count that grew without being accounted for.

**New coverage in this session**, 108 tests across five files plus 6 added to an existing
one:

| File | Tests | What it establishes |
|---|---|---|
| `supabase/tests/payment-ledger-views.test.ts` | 17 | The views agree with `payment_reconciliation` and `rental_invoice_detail`; allocating recognises no new money; `is_allocatable` agrees with what `payment_allocate` actually accepts, checked by calling it |
| `src/pages/payments/PaymentsPage.test.tsx` | 9 | The dialogs refuse an over-allocation before submission and send a fresh key |
| `src/features/payments/export.test.ts` | 8 | Formula neutralisation, currency fraction digits, declared truncation |
| `supabase/tests/invoice-lifecycle.test.ts` | 15 | Every drift state; the frozen document is never rewritten; a retry credits nothing twice |
| `src/features/invoices/components/invoice-panel.test.tsx` | +6 | The notice, and who is offered the replacement |
| `supabase/tests/fleet-profitability.test.ts` | 15 | 70 km charged once, **and not 21,450**; an incident cost counted once across two routes; never two currencies added |
| `supabase/tests/rental-exceptions.test.ts` | 20 | The no-show fee survives the cancellation; a downward correction is **not** a discount |
| `src/features/rentals/components/rental-exceptions.test.tsx` | 13 | Every refusal happens on screen before the operator commits |
| `supabase/tests/customer-communications.test.ts` | 21 | Events fill the queue; duplicates are structurally impossible; an invoice cannot be silenced |
| `supabase/functions/tests/customer-messages.test.ts` | 13 | The recipient rule defaults to silence; no message carries a URL |
| `src/features/communications/message-log.test.tsx` | 6 | A message not sent says why |

### Real PostgreSQL concurrency

**23 of 23 across four suites, in one execution, re-run after the six migrations landed.**
No skips. That matters here: WP9 rewrote `app.recalculate_rental_totals` and narrowed the
distance-line unique index, both of which the payment and invoice-numbering concurrency
suites lean on. The readiness fix from 2026-12-04 is
permanent in `scripts/qa/pg-harness.mjs`, as the directive required: the harness waits for
the postgres image's entrypoint to hand over from its temporary init server before asking
`pg_isready`, and asks over TCP rather than the socket. Before the fix this reported 11
passed and 12 skipped, intermittently, and looked like contention.

### Hosted, against the deployed bodies

**36 of 36.** `.qa-scratch/hosted-wp6-wp10-readonly.mjs`, output saved to
`evidence/hosted-wp6-wp10-2026-12-04.txt`. Every writing step ran inside one transaction
ending in ROLLBACK, in a `finally` so it happened on any path; afterwards the agency held
0 queued messages, 0 fixtures and its original 9 rentals.

What it establishes that the suite cannot: the bodies exercised are the ones **deployed**,
read from the hosted schema, not a replay of the same migrations into a fresh database.
Among them:

- the four new views exist, are `security_invoker`, and `anon` can read none of them;
- the nine new `public` functions exist, and the two invoice-lifecycle ones are **not**
  `SECURITY DEFINER`;
- no client can queue a message or write a correction, and no signed-in user can claim the
  sender's work — but `service_role` can;
- `WP6` reports an invoice as current, then understated by exactly the charge added, then
  current again after a credit-and-reissue that produced `INV-00002`;
- `WP7` assigning money **changed no total** (11,200 → 11,200) while the booking's paid
  figure rose and it left the outstanding list; reversing left both rows and netted to nought;
- `WP9` posted −3,900 beside an original 13,650 that was left standing, moved the total by
  exactly that, and **left the discount figure at nought**;
- `WP8` reported the distance charge once: 9,750.

**The deployed bundle was read back, not assumed.** The staging site's entry chunk changed
from `index-BgFyN317.js` to `index-BieciUCC.js`, and its lazy chunks were fetched and
searched: "Still to assign", "Replace this invoice", "Record a no-show", "Distance
revenue" and "Send this customer reminders" are all present. A push that succeeded and a
site that serves the result are different claims.

**One misstep, recorded.** `npm run setup:site -- pevvy.io` was run to check the deployed
site. `pevvy.io` is **production**, not staging. The check is read-only — public HTTP GETs
with no credentials and no database — so nothing was touched, but it should not have been
pointed there, and its findings describe production rather than this work. The staging
site is `quantum-lavenderblush-buffalo-97.hostingersite.com`, which is what the paragraph
above actually read.

**Two bugs were found during this — both in the verification script, neither in the
product.** It inserted a rental already-reserved, so the lifecycle trigger did not fire;
the trigger is right, because a row that arrives reserved was not confirmed by anybody and
a "your booking is confirmed" message would be the product inventing an event. And it set
a rental active without a pick-up time, which the status machine refused. Both were fixed
in the script rather than worked around in the schema.

### What was NOT verified, and why

| Not verified | Why |
|---|---|
| The `customer-messages` function actually sending | Deployed and **inert**: no `CUSTOMER_MESSAGE_RUNNER_SECRET` is set, so a POST with no bearer and a POST with a wrong one both answer **401**, confirmed against the live function. It also refuses every recipient without an allowlist. |
| Any browser workflow | MP-009: the automated browser cannot complete the second factor. Owner manual acceptance is the route, and it has not been run. |
| A live public booking submission | Still outstanding, recorded below. |
| Production compatibility | Production was not accessed. The checks that need it are listed in the release packages. |

---

## 6. Where everything is

| | |
|---|---|
| Integration worktree | `E:\pevvy-master-integration`, branch `integration/master-roadmap` |
| `origin/main` | `31383a9` — **untouched** |
| `origin/staging` | **`a39e69d`** — fast-forwarded throughout, no force at any point |
| Hosted migration ledger | **177 / 177, zero drift**, last applied `20261203101400` |
| Deployed Edge Functions | `public-booking`, and **`customer-messages`, deployed and inert** |
| Deployed frontend | `a39e69d`. Entry chunk **`index-BieciUCC.js`**, where it was `index-BgFyN317.js` — read off the live staging site, not inferred from the push |

---

## 7. Outstanding acceptance scenarios

Recorded as the directive asked, and not quietly satisfied.

| # | Scenario | Status | Why |
|---|---|---|---|
| 1 | **A live public booking submission, end to end** | **not executed** | It creates a lead and sends an acknowledgement through live SMTP. The hosted verification on 2026-12-04 ran against the deployed functions inside a transaction that was rolled back, so no request was ever submitted. Sending a test message through live SMTP to satisfy a checklist is not verification, and the directive says so. |
| 2 | Every scenario in the owner acceptance plan | **not executed** | No part of WP5A, WP6, WP7, WP8, WP9 or WP10 has been run by a person in a browser. |
| 3 | Staging recipient isolation for customer messages | **not proved** | The function is deployed and **inert**: no runner secret, so every caller gets 401, and no allowlist, so every recipient is refused. No schedule exists and none should until isolation is proved — deploying it is not enabling it. |
| 4 | Independent reviewer approval for WP5A and WP6–WP10 | **not obtained** | No independent reviewer has examined this work. The matrix says `no`. |

---

## 8. What is deliberately not finished

| Item | Position |
|---|---|
| ~~`deposit_released` customer message~~ | **Closed 2026-12-04**, `20261203101300`. See below. |
| A scheduled customer-message run | Forbidden until staging recipient isolation is proved. |
| `maintenance_actual_cost_minor` summing across currencies | A pre-existing figure with the same flaw `incident_cost` was corrected for. **Not changed**: altering a certified financial figure is not a side effect WP8 gets to have. Now **MP-015** in the register, with what fixing it would take. |
| MP-002 — `scripts/**` outside Prettier | Open, deliberately deferred since 2026-12-03. |
| MP-009 — automated browser second factor | Owner-blocked, and not a blocker to manual acceptance. |

---

## 8a. The gap this report named, and then closed

The first version of §8 listed `deposit_released` as deliberately unfinished: the message
kind was defined, worded, rendered and tested, and nothing could ever queue it. The reason
given was that the deposit release path belongs to WP4 and should not be modified as a
side effect.

**That reasoning was half right and the conclusion was wrong.** WP10's required
capabilities name "deposit-related communications where appropriate", so a kind that can
never be produced is not a deferred decision — it is a gap with a comment over it. And the
path did not need modifying: `rental_deposit_releases.settled_at` is already the moment
the money goes back, so an AFTER trigger reads the row and touches no deposit function,
constraint or policy.

**The release and not the deduction.** Money spent from a deposit against a charge already
reaches the customer — it posts a charge, the charge changes the booking total, and the
invoice and receipt say so. A second message would be the product saying the same thing
twice. A release is the opposite: the agency sending money back, and nothing else tells
them, because the payment is outbound and `payment_receipt` deliberately excludes outbound
money — a refund is not a payment they made.

**At settlement, not at authorization.** A release is authorized first and settled
afterwards, and the two are separate on purpose: an authorization can be cancelled. A
message sent when somebody decided the deposit should go back would be telling the
customer about an intention.

**And a guard so this cannot recur.** A test now enumerates `customer_message_kind` and
fails on any value no `app` function mentions. It would have caught the original gap, and
it will catch the next one.

## 8b. The staging acceptance baseline, frozen

Frozen 2026-12-04, at the owner's direction, after MP-015 was triaged and corrected.

| | |
|---|---|
| Commit | **`a39e69d`** on `origin/staging` |
| Hosted migration ledger | **177 / 177, zero drift**, last `20261203101400` |
| Canonical chain | **244 files, 5,228 tests**, gate passed |
| Build | 206 files, SHA-256 `801d67ac3545fdff6a08c625a5ebe5363a6e9c8f764010a36668493348334118` |
| Concurrency | **23 of 23** against real PostgreSQL, one execution |
| Hosted verification | **36 / 36**, **5 / 5**, **8 / 8** against deployed bodies |
| Deployed Edge Functions | `public-booking`; `customer-messages` deployed and **inert** |
| Customer communication delivery | **disabled** — no runner secret, no allowlist, every caller 401 |
| Production `main` | `31383a9` — **untouched** |

**What the freeze means here.** No further implementation change unless it is a
demonstrated defect or an unmet existing requirement, which is the standard MP-015 was
held to and met: the product's own source already asserted the invariant it failed to
enforce. Nothing in this round added a feature.

## 9. What has to happen next, in order

Items 1 to 3 of the previous version of this list are **done**: the migrations are applied
(ledger 175/175), the function is deployed and inert, the frontend is pushed, and hosted
behaviour is verified 36 of 36. What remains is not something this program can do.

1. **Run `PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md`.** Nothing past WP5 is accepted until a
   person has run it in a browser, and the automated browser cannot (MP-009). This is the
   gate on everything below.
2. **Decide about staging recipient isolation.** Until an allowlist or `live` is set,
   `customer-messages` writes to nobody. Proving isolation is what would let a schedule
   exist; a schedule without it is the thing the work package forbids.
3. **Then, and only then**, consider the release packages. Preparing one is not permission
   to run it, and production deployment remains prohibited for this program.

The deployment order used on staging is the one `PEVVY_PRODUCTION_RELEASE_PACKAGES.md`
prescribes for RP-4, and it was followed here: migrations, then the function, then the
frontend, then verification. It is written down because it is the order that works, not
because it is the order that happened.

---

## Release readiness after WP6A, WP7A and MP-025 — 2026-12-05

### Does this change the release position?

**No, and one item makes it slightly worse before it makes it better.**

The two screens are a presentation change over financial records that already existed, and they
raise no new release risk of their own. What moved the position is **MP-025**: a CRITICAL,
pre-existing defect by which a Void control could undo an allocation without reversing it,
leaving money off the customer's account and off the booking while the receipt and the invoice
still read as allocated. It was found on staging, guarded on staging, and it is **present in
production** — because it is pre-existing, and production has not had this migration.

That is not a reason to deploy to production here. It is a reason the owner should know the
shape of it before deciding:

- The only Void control in the product is on a booking's own payments. There is none on the
  Money page.
- The guard that applies there is the first of four, and it is the one that fires on the real
  path.
- The guards read totals, not provenance, so a cash payment of the same size standing beside an
  allocation's internal leg can still satisfy the invariant.
- Nothing already written is altered by the migration. It adds two `app.*` functions, one
  SECURITY INVOKER wrapper, and a rebuilt `rental_void_payment`. No backfill, no new column, no
  data touched.

### What is added to the production path

| Object | Kind | Migration |
|---|---|---|
| `app.rental_allocation_totals`, `app.customer_allocation_totals` | new functions | `20261205130000` |
| `public.rental_allocation_position` | new SECURITY INVOKER wrapper | `20261205130000` |
| `public.rental_void_payment` | rebuilt from the live definition, four guards added | `20261205130000` |
| `public.invoice_ledger` | new `security_invoker` view | `20261205140000` |
| `public.invoice_summary`, `public.money_summary` | new functions | `20261205140000` |

No Edge Function changed. No RLS policy, authorization function or existing grant changed. Both
migrations carry self-checks that raise on disagreement, so an apply that completes is an apply
whose arithmetic agreed with `rental_invoice_detail` on that database.

### The gate is still the gate

1. **`PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md` has still not been run**, and nothing past WP5 is
   accepted until a person has run it in a browser. WP6A, WP7A and MP-025 join the queue behind
   it; §11 of the package report is their checklist.
2. **Production deployment remains prohibited for this program.** Preparing a release package is
   not permission to run it, and the owner's explicit authorization is required for production
   whatever the severity of what is waiting.
3. Nothing in this round — not 5,453 passing tests, not a clean migration apply, not an HTTP 200
   from the staging site — is authenticated manual acceptance, and none of it is recorded as
   such anywhere in this program's documents.

### 2026-12-06 consolidated package

WP6A, WP7A and MP-025 implementation is complete in the isolated integration
checkout and the two database migrations are applied to staging. The package is
not release-ready: the local staging build stopped at the existing guard for
`approved-staging-url-required, browser-publishable-key-required`, so no hosted
frontend deployment or authenticated browser UAT is claimed. Production remains
prohibited pending those gates and owner approval.

### 2026-12-06 owner acceptance closure and WP8 handoff

The owner confirmed the core MP-025 scenario as **PASS** on staging for TEST
MARY / RNT-2026-00016 / USD, including the complete $200 deposit lifecycle,
Paid refund records, Refunded in full status, unchanged $270 rental
outstanding, and separation from settlement. WP6A and WP7A Invoice/Money UI
improvements are also **PASS** by owner confirmation. Owner test records were
preserved.

The package is technically closed: 261 test files and 5,463 tests passed, the
test-run integrity baseline is current, and the financial write-boundary
closure migration applied to staging. WP8 — Financial Reporting and Vehicle
Profitability — is the next active roadmap phase. Production remains NO-GO and
unauthorized.

### 2026-12-06 MP-026 status

MP-026 is implemented and staged, but not yet technically closed. The
authoritative invoice ledger now drives lifecycle presentation and action
eligibility, and the database RPC boundary rejects duplicate issuance, invalid
credits and ineligible Voids with actionable domain errors. Focused invoice
and UI evidence passed, and the only pending staging migration was applied.

The remaining closure gates are the complete post-change regression, real
PostgreSQL concurrency evidence, responsive/browser validation and verified
frontend artifact provenance. MP-026 owner acceptance remains open. After
technical and owner gates pass, the roadmap continues directly to WP8.
Production remains NO-GO and unauthorized.

### 2026-12-11 post-MP-026 roadmap reconciliation

The Post-MP-026 international tax, products and financial architecture
assessment is recorded at
`Roadmap/Reports/PEVVY_INTERNATIONAL_TAX_PRODUCTS_AND_FINANCIAL_ARCHITECTURE_ASSESSMENT.md`.
MP-026 is now recorded as **CLOSED / OWNER ACCEPTED WITH DOCUMENTED
QUALIFICATIONS** at accepted staging SHA
`22bffd9f0442e710d432e3f114d71da941415266`. Its authoritative document-level
settlement attribution is preserved, including the corrected overpaid
replacement invoice semantics.

The assessment registers `MP026-DR-A` through `MP026-DR-D` as deferred or
proposed, not implemented. `MP026-DR-B` is the recommended next directive;
Marketing remains **ON HOLD**, production remains **UNAUTHORIZED**, and WP8
remains **GATED** pending separate authorization and the documented owner
decisions.

### 2026-12-11 international tax and Products & Fees direction

The current deferred names are `MP026-DR-B` **International Tax Configuration
& Charge Tax Integration**, `MP026-DR-C` **Financial Document Tax Compliance**
and `MP026-DR-D` **Agency Products & Fees Catalogue**. Customer-facing
selectable items are **Optional Products**. The earlier independent
cancellation/no-show tax-settings proposal is superseded by the shared
charge-level tax contract. No deferred requirement is implemented or
activated; Marketing remains **ON HOLD**, WP8 remains **GATED**, and production
remains **UNAUTHORIZED**.

