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

---

# Updated for the deployed release — 2026-11-28

The five migrations are **applied to hosted staging** and the WP5 frontend is **deployed**.
This section supersedes the "before you start" notes above.

## Where to go

| | |
|---|---|
| Application | `https://quantum-lavenderblush-buffalo-97.hostingersite.com` |
| Deposit panel | **Rental → open a rental → Financials tab** |
| Position in the tab | directly **above** the payments section, under the financial summary strip |
| Agency-level deposit visibility | the existing **Reports** area already carries deposits held and deposit flows per period. The new per-rental list behind that number is the `rental_deposit_overview` read model; if it is not yet surfaced on a screen you can reach, say so in scenario 9 rather than hunting for it — that is a finding, not a failure on your part |

## Use a NEW rental

Create a fresh staging rental for these scenarios. **Do not use `RNT-2026-00001` to
`RNT-2026-00005`** — those carry your earlier acceptance evidence and there is no reason to
disturb them.

Give the new rental a **required deposit of 200.00** and **one charge of 150.00**, so the
figures below match.

## Expected figures, scenario by scenario

All amounts in the rental's currency.

| Step | Required | Collected | Applied | Refunded | Held | Still to collect | Authorized | Rental outstanding |
|---|---|---|---|---|---|---|---|---|
| New rental, nothing done | 200 | 0 | 0 | 0 | 0 | **200** | 0 | 150 |
| Collect 80 | 200 | 80 | 0 | 0 | 80 | **120** | 0 | 150 |
| Collect the remaining 120 | 200 | 200 | 0 | 0 | 200 | **0** | 0 | 150 |
| Apply 100 to the charge | 200 | 200 | **100** | 0 | 100 | 0 | 0 | **50** |
| Authorize 60 to return | 200 | 200 | 100 | 0 | 100 | 0 | **60** | 50 |
| Cancel that authorization | 200 | 200 | 100 | 0 | 100 | 0 | **0** | 50 |
| Authorize 60, then record the refund | 200 | 200 | 100 | **60** | **40** | 0 | 0 | 50 |

### The two balances when reversing, which are easy to confuse

Starting from *"Apply 100 to the charge"* above — charge 150, outstanding 50, applied 100:

| Action | Applied | Held | Charge total | **Rental outstanding** |
|---|---|---|---|---|
| before anything | 100 | 100 | 150 | 50 |
| **reverse the deduction** | 0 | **200** | 150 | **150** ← intermediate |
| **then reverse the charge** | 0 | 200 | **0** | **0** ← final |

**The intermediate 150 is correct and is not an error.** Reversing the deduction puts the
deposit money back and therefore re-opens the full charge. Reversing the charge afterwards
removes it. Seeing 150 in between is the system working.

Attempting the two in the other order is **refused** — that is scenario 7.

## The ten scenarios

The detailed steps are in the sections above. In short:

1. **No deposit required** — a zero-deposit rental says so plainly, with no figures.
2. **Partial and full collection** — the dialog suggests the shortfall, not the full amount.
3. **No erroneous recollection after refund** — the one that matters most; see scenario 3.
4. **Deposit application to charges** — *Applied* rises, *Refunded* stays at zero, the
   outstanding balance falls, and the panel says it is not a refund.
5. **Refund authorization and cancellation** — held does not fall; available does.
6. **Actual refund recording** — only now does *Refunded* move.
7. **Deduction and charge reversal sequence** — the refusal names the order.
8. **Staff and manager permissions** — staff may collect; staff may not apply or authorize.
9. **Agency-level unsettled deposit visibility.**
10. **Responsive appearance** — see below.

## Scenario 10 is a first look, not a re-check

**No visual verification of the deposit interface has been performed by anyone.** No
authenticated browser session was available, and an attempt to capture tablet and phone
widths produced byte-identical images, so nothing was kept that would have misrepresented a
viewport.

At desktop, tablet and phone widths on the Financials tab, please check: the deposit
figures stack rather than overflow; long amounts are not clipped misleadingly; a long
authorization reason wraps; the collection, deduction and refund dialogs fit a phone
screen; error messages stay readable; and a staff account is not shown controls it cannot
use.

## One known gap to expect

`authenticated` still holds unused write grants on `rental_deposit_releases`. **Row level
security denies every write**, which was verified on the live database, so there is nothing
you can do in the interface that should succeed and does not. It is redundant surface
awaiting a one-line `revoke` in the next authorized migration window, and it is recorded
rather than quietly fixed because only five migrations were authorized.

---

# Acceptance register — 2026-11-28

| # | Scenario | Result |
|---|---|---|
| 1 | No deposit required | **PASS** — six checks, no observations |
| 2 | Partial and full deposit collection | **BLOCKED → remediated, awaiting retest** |
| 3 | No erroneous recollection after refund | not tested |
| 4 | Deposit application to charges | not tested |
| 5 | Refund authorization and cancellation | not tested |
| 6 | Actual refund recording | not tested |
| 7 | Deduction and charge reversal sequence | not tested |
| 8 | Staff and manager permissions | not tested |
| 9 | Agency-level unsettled deposit visibility | not tested |
| 10 | Responsive appearance | not tested |

## Scenario 2 — what was wrong and what to retest

A $200 deposit with $100 collected offered **no route to the remaining $100**. Two causes:

1. The Money section's deposit buttons were an either/or — the moment anything was held,
   "Take deposit" was replaced by "Return deposit".
2. **The Security Deposit panel had no actions at all.** The helper that decides which
   actions to offer was written and never wired to a button.

**Scenarios 4 to 7 could not have passed either**, for the second reason. They exercise
apply, authorize, refund and reversal — none of which had an interface.

### Retest

On the acceptance rental ($200 required, $100 collected), the Security Deposit panel should
show **"Collect $100.00"**. Pressing it opens the deposit payment dialog suggesting
**$100.00** — not $522, which is the hire balance and belongs to **Record payment**.

Then continue with scenarios 3 to 10, which are now reachable for the first time.

### Still not verified by anyone

**No browser verification has been performed.** No authenticated session is available to
this process, so the end-to-end flow is proven only by render-level tests against the real
components. Those prove the button exists, carries **$100.00**, and calls the right handler.
They do not prove the live flow.
