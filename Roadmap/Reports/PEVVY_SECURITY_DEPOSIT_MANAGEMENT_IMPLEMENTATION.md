# Pevvy — WP5 Security Deposit Management: implementation

**Date:** 2026-11-28
**Worktree:** `E:\pevvy-wp5-security-deposits`, branch `feat/wp5-security-deposits`, from
`0c4b9f8`.
**Nothing applied. Nothing deployed. Production not accessed. NO-GO.**

---

## 1. What was built, and what was left alone

The assessment found most of WP5 already present and well built. **That architecture was
not replaced.** Deposits have been separate from revenue since 2026-08-15:
`payments.purpose` distinguishes `deposit` from `rental_charge`, `deposit_held_minor` is
recomputed as a full aggregate by trigger, over-refund is refused under a row lock, and
payments are voided rather than deleted.

Five forward migrations add what was missing.

| Migration | What it does |
|---|---|
| `20261129100000_security_deposit_transfers.sql` | the link between the two halves of a deduction; the counterfeit guard; the void guard; release authorizations; the authoritative position |
| `20261129100100_security_deposit_operations.sql` | apply, reverse, authorize, cancel, settle |
| `20261129100200_security_deposit_charge_integrity.sql` | the per-charge ceiling, and the charge-reversal guard |
| `20261129100300_security_deposit_reporting.sql` | seven aggregates stop counting internal transfers as cash; the customer ledger marks them; the agency overview |
| `20261129100400_security_deposit_purge.sql` | a closing agency takes its release authorizations with it |

**No change** to payment purposes, the charge taxonomy, the revenue separation, the void
convention, tax handling, or the existing held-balance calculation.

---

## 2. How a deduction is modelled

One transaction, two linked payment rows:

- an **outbound `deposit`** payment, which reduces `deposit_held_minor`;
- an **inbound `rental_charge`** payment, which settles the charge;
- both carrying the same `deposit_transfer_id`, and both naming the charge in
  `settles_line_item_id`.

**Why this and not a deposit ledger.** `payments` is already consumed by the rental read
models, the dashboard, the period reports, the customer ledger and the exports. A parallel
ledger would have to be joined into every one of them, and the first place somebody forgot
would silently disagree with the money. Two rows keep both aggregates correct *by
construction* rather than by a special case added to each.

**Tax.** The charge line is never touched. Settling a charge with deposit money rather than
card money is not a taxable event and nothing here re-applies tax. The requirement is met
by **not acting**, and a test asserts the line is byte-identical afterwards.

**No duplicate revenue.** The charge already existed and was already revenue. The inbound
leg is *settlement* of it, exactly as a card payment would be.

---

## 3. Why an internal transfer is not cash — and the judgement behind it

The pair makes every **rental-level** figure correct without touching it. The same rows are
wrong for every **organization-level cash** figure, because no cash moved: the money
arrived when the deposit was collected.

Seven aggregates therefore exclude `deposit_transfer_id`:

`report_business_summary`, `report_financial_series`, `report_fleet_performance`,
`report_rental_values`, `report_customer_revenue`, `organization_overview`,
`organization_financial_series`.

**The judgement, stated rather than buried.** Applying a deposit does convert a liability
into money the agency keeps, and an accrual view would call that revenue. Pevvy's period
reports are explicitly a **cash** measure — *"revenue is rental-charge cash net of
refunds"* — and no cash moved, so they exclude it. The applied figure is reported
separately, per rental and across the agency, so nothing is hidden.

**Recorded for WP8:** whether applied deposits should be recognised as revenue on an
accrual basis is a profitability question, and it is left to WP8 rather than silently
answered here.

### A method note worth keeping

The first attempt to patch those seven functions anchored on text copied from the migration
files, and failed. `pg_get_functiondef` re-indents the stored body, so an anchor taken from
source **can never match** what is actually in the catalog. The migration now anchors on a
stable predicate and **verifies against the catalog**, failing loudly rather than leaving a
transfer counted as cash.

---

## 4. The integrity safeguards

| Safeguard | How |
|---|---|
| Both rows commit or roll back together | one transaction; tested by forcing the second guard to fire and asserting no leg survives |
| Durable association | shared `deposit_transfer_id`, plus `settles_line_item_id` on both legs |
| Same organization, rental and currency | taken from the locked rental row, never from the caller |
| References a valid eligible charge | must be on the rental, not a discount, not a reversal, not already reversed |
| Cannot exceed available held deposit | refused, **net of funds reserved by an open release** |
| Cannot exceed outstanding rental balance | refused |
| Cannot exceed the charge's remaining deductible value | refused, counting deposit already applied to that charge |
| Concurrency | the rental is taken `for update` before any balance is read |
| Duplicate requests | idempotency key; a repeat returns without writing |
| **Ordinary payment creation cannot counterfeit a deduction** | a SECURITY INVOKER guard refuses the link columns to every writer that is not the table owner |
| **Neither leg can be voided alone** | refused by name; the authorized whole-transfer reversal voids both |
| Authorized reversal preserves both sides | held restored, balance reopened, charge deductible again |
| Reversing the underlying charge cannot orphan a deduction | refused, with a message naming the required sequence |

### The required sequence, when a charge is wrong

1. a manager reverses the **deposit deduction** — both legs void together, the held deposit
   is restored and the balance reopens;
2. the manager then reverses the **charge**.

The refusal says this in words rather than only saying no, because an operator told "no"
and not told "do this first" will look for another way round.

---

## 5. The limitation, stated plainly

**Pevvy has no per-charge payment allocation, and WP5 does not add one.** A payment settles
the rental, not a particular line. So:

- the **deposit** limit per charge is exact, because every deduction records which charge it
  settled;
- the **outstanding** limit is the rental's balance, not the charge's.

Nothing in the code or the interface claims that ordinary rental payments have been
allocated to individual charges. The migration header says so, the function comment says
so, and `app.deposit_applied_to_line` is documented as a deposit figure rather than an
allocation. Building real allocation is **WP7**.

---

## 6. Refund authorization versus an actual refund

An outbound `deposit` payment asserts money has left. Authorizing a release does not, so
they are different rows.

- `rental_authorize_deposit_release` creates an authorization that **reserves** funds.
  Reserved funds are excluded from `available_minor`, so they cannot also be deducted or
  refunded elsewhere.
- `rental_cancel_deposit_release` releases the reservation.
- `rental_settle_deposit_release` records the money actually leaving, as an ordinary
  outbound deposit payment linked back to the authorization.

**A pending authorization never reports as a refund.** `refunded_minor` counts only
external outbound deposit payments that are not transfers.

**Open for the owner, not a blocker:** whether the authorization step is wanted at all, or
whether recording the refund when the money moves is enough for how these agencies work. It
is implemented because §6.5 asked for it; if the desk never uses it, it is friction.

---

## 7. Settlement status

Derived, never stored. Eleven states — `not_required`, `not_collected`,
`partially_collected`, `held`, `release_pending`, `partially_applied`,
`partially_refunded`, `partially_settled`, `fully_applied`, `fully_refunded`, `settled` —
all computed from the payment rows. A stored column would be a second source of truth that
could disagree with the money it describes.

---

## 8. The interface

Inside the existing **Financials tab**. No new top-level rental tab, no duplicated payment
or refund controls.

`DepositPanel` shows five kinds of money as five separate figures, because conflating any
two is a real error:

| | |
|---|---|
| **Collected** | external money in. Never falls, which is why "still to collect" is measured against it |
| **Applied to charges** | held money used to settle charges — an internal transfer, **not** a refund |
| **Refunded** | external money out, back to the customer. Only this |
| **Held** | what the agency is still holding |
| **Authorized to return** | approved but not paid. Still held, already committed |

Where a deposit has been applied the panel says, in words: *"That is not a refund — the
customer did not get that money back."* Where a release is pending it says the money **has
not been paid yet** and names what is actually available.

### The PaymentDialog defect, corrected

It suggested `agreed − held`. Applying a deposit to a charge or refunding it on purpose
both reduce what is held, so the old sum invited the desk to **collect a deposit that had
deliberately been spent or returned**.

Collection progress is now measured against what was ever **collected**. A deposit refund
suggests what is **available** rather than what is held, because money already authorized
for release cannot be returned twice.

Nothing forbids a legitimate further collection — the change only stops the system asking
for one unprompted.

**Eleven tests drive the real dialog**, not the helper, because the calculation being right
does not establish that the box shows the right number.

---

## 9. Agency-level visibility

`public.rental_deposit_overview` lists every rental with an open deposit question — money
held, money authorized but unpaid, or a deposit required and never fully collected. Settled
rentals drop out. `security_invoker`, so tenant isolation is the existing one.

The period reports already carried `deposit_in_minor`, `deposit_out_minor` and
`deposits_held_minor`; what was missing was the per-rental list behind that number. **No
standalone deposit reporting subsystem was built.** Accounting exports and profitability
remain WP8.

---

## 10. Authorization

| Operation | Who |
|---|---|
| Record a deposit collection | staff, through the existing `rental_record_payment` |
| Apply a deposit to a charge | **manager** |
| Authorize, cancel or settle a release | **manager** |
| Reverse a deduction | **manager** |
| Read the position | any member of the agency |

This matches the proposed baseline and the existing convention — `maintenance_create` and
the pricing functions already ask for manager. **No permission conflict was found and no
new role model was introduced.**

Every function is SECURITY DEFINER with a fixed `search_path`, takes the rental `for
update` before reading a balance it is about to spend, carries the billing entitlement
check, and is revoked from `public` and `anon`. `rental_deposit_releases` has **no** insert,
update or delete grant for any browser role.

---

## 11. What was changed outside the deposit code, and why

- **`app.organization_purge_tables()`** gained `rental_deposit_releases`. The list is
  explicit on purpose and its own comment warns that an unlisted table stops the purge. The
  closure tests caught the omission, which is what they are for.
- **The purge fixture** now creates a release row. A table that is empty when the purge runs
  cannot demonstrate that the purge emptied it.
- **The definer allow-list** acknowledges the six new entry points, with the justification
  that being privileged is the point.
- **`public.customer_payment_ledger`** exposes the transfer marker so the history can label
  an internal transfer rather than show it as a payment the customer made.
