# Pevvy — WP5 Security Deposit Management: owner acceptance plan

**Date:** 2026-11-28
**Status:** for use **after** the five migrations are applied to staging and the branch is
deployed. Neither has happened.

---

## What has already been verified, and what has not

**Verified automatically:** 209 test files / 4,377 tests; 85 of them new; 8 concurrency
scenarios with 27 assertions against real PostgreSQL; a clean guarded build; a read-only
hosted preflight.

**Not verified at all:** how any of this looks or behaves in a browser. No screenshots were
captured and no visual check was performed. The scenarios below are therefore the first
time a human sees the deposit interface.

---

## Before you start

The deposit panel appears on **Rental → Financials**. You will need:

- a manager or owner account (staff can record a collection but not apply, authorize or
  refund);
- a rental with at least one outstanding charge;
- roughly fifteen minutes.

Nothing below is destructive to existing acceptance records if you use a **new** rental.

---

## Scenario 1 — A rental with no deposit

1. Open a rental whose required deposit is zero.

**Expect:** the panel says *"No deposit is required on this rental, and none has been
taken."* and shows no figures or actions.

---

## Scenario 2 — Collecting a deposit

1. On a rental with a required deposit, choose to take a deposit.
2. Check the amount the dialog suggests **before** typing anything.

**Expect:** it suggests the full required amount. Record a **partial** collection, reopen
the dialog, and expect it to suggest only the shortfall.

**Expect on the panel:** *Collected* and *Held* both rise; *Still to collect* shows the
remainder.

---

## Scenario 3 — The defect that was corrected

This is the one worth doing carefully.

1. Collect the deposit **in full**. Confirm *Still to collect* disappears.
2. Refund the whole deposit.
3. Reopen the take-a-deposit dialog.

**Expect:** it suggests **nothing**, and the panel does **not** show *Still to collect*.

Before this work the dialog computed `required − held`. Refunding reduced what was held, so
it asked you to collect the deposit you had just deliberately returned. If you see it
asking again, that is a regression and the scenario has failed.

---

## Scenario 4 — Applying a deposit to a charge

1. With a deposit held and a charge outstanding, apply part of the deposit to that charge.

**Expect:**
- *Applied to charges* rises; *Held* falls; *Refunded* **does not move**;
- the panel says the money *"was used to settle charges on this rental. That is not a refund
  — the customer did not get that money back."*;
- the rental's outstanding balance falls by the same amount;
- the charge line itself, including its tax, is unchanged.

2. Try to apply more than the charge is worth.

**Expect:** refused, naming how much of that charge is left to settle from the deposit.

---

## Scenario 5 — Authorizing a release without paying it

1. Authorize a release for part of the held deposit.

**Expect:**
- *Authorized to return* appears; *Held* **does not fall**; *Refunded* stays at zero;
- the panel says the money **has not been paid yet** and names what is available;
- the settlement badge reads *Release authorized*.

2. Try to apply the reserved money to a charge.

**Expect:** refused — reserved funds are committed.

3. Cancel the authorization.

**Expect:** availability returns to the full held balance, and nothing was ever recorded as
a refund.

---

## Scenario 6 — Recording the actual refund

1. Authorize a release, then record the refund against it.

**Expect:** *Refunded* rises, *Held* falls, *Authorized to return* disappears.

**The point:** an authorized refund and a paid refund are different things, and only the
second is money the customer has back.

---

## Scenario 7 — Reversing a deduction, and the required sequence

1. Apply a deposit to a charge.
2. Try to reverse that **charge**.

**Expect:** refused, with a message naming the sequence — reverse the deposit deduction
first, which puts the money back on the deposit, then reverse the charge.

3. Reverse the deduction, then reverse the charge.

**Expect:** the held deposit is restored exactly once, the outstanding balance reopens, and
the history shows both without anything having been deleted.

---

## Scenario 8 — Authorization

1. As a **staff** member, record a deposit collection. **Expect:** allowed.
2. As the same staff member, try to apply a deposit to a charge. **Expect:** not offered,
   and refused if reached directly.

---

## Scenario 9 — Agency-level visibility

1. Check that rentals still holding a deposit, or with one authorized but unpaid, or with a
   deposit required and never collected, can be identified.
2. Confirm a fully settled rental drops off that list.

---

## Scenario 10 — Responsive appearance

**No visual verification has been done at all**, so this is a first look rather than a
re-check.

At phone, tablet and desktop widths, on the Financials tab:

- the deposit figures stack rather than overflow;
- long amounts and long release reasons do not push the layout sideways;
- the collection, deduction and refund dialogs are usable at phone width;
- error messages are readable.

---

## What to report back

For each scenario: **PASS** or **FAIL**, and for a failure the exact message or figure you
saw. A number that looks wrong is worth reporting even if nothing was refused — the
distinction between held, applied, refunded and authorized is the whole point of this work,
and a figure in the wrong column is a real defect.

---

## Known limitations to expect

- **Deposit money applied to a charge is limited per charge; ordinary payments are not
  allocated to charges at all.** The outstanding limit is the rental's balance. Per-charge
  payment allocation is WP7.
- **Whether applied deposits should count as revenue** on an accrual basis is deliberately
  unanswered and recorded for WP8. Today the period reports treat them as a cash measure and
  exclude them, reporting the applied figure separately.
- **A mis-keyed vehicle return still has no correction workflow** — unrelated to deposits,
  carried as a WP9 candidate.
