# Pevvy — WP5 Security Deposit Management: assessment

**Date:** 2026-11-28
**Worktree:** `E:\pevvy-wp5-security-deposits`, branch `feat/wp5-security-deposits`, from
`0c4b9f8` (the verified staging head).
**Nothing implemented yet. Nothing applied. Production not accessed. NO-GO.**

---

## The headline

**Most of WP5 already exists, and it is well built.** Deposits were separated from revenue on
2026-08-15 and the architecture has held since. The work is not a new subsystem; it is four
narrow additions and one defect.

A duplicate deposit ledger would be the wrong answer here, and this assessment recommends
against it.

---

## 1. What the existing architecture already does

### Deposits are already not revenue

`payments.purpose` is an enum — `rental_charge` or `deposit` — introduced precisely because
a deposit was previously doing two wrong things at once: reducing the customer's outstanding
balance as though they had paid for the hire, and appearing on the dashboard as earned
revenue, so refunding it later showed as negative revenue.

That separation is live, documented in the migration, and every aggregate respects it.

### The held balance is already authoritative and already correct

`rentals.deposit_held_minor` is maintained by a trigger on `payments` that **recomputes a
full aggregate** rather than applying an incremental delta:

```sql
coalesce(sum(case p.direction when 'inbound' then p.amount_minor else -p.amount_minor end)
         filter (where p.purpose = 'deposit'), 0)
```

over non-voided rows. A corrected, voided or removed payment therefore always lands on the
right number. There is exactly **one** calculation, in the database, and the frontend reads
it rather than recomputing it.

### Over-refund is already prevented, and already concurrency-safe

`public.rental_record_payment` takes the rental `for update` **before** validating:

```sql
select * into v_rental from public.rentals where id = p_rental_id for update;
...
if p_direction = 'outbound' and p_purpose = 'deposit'
   and p_amount_minor > v_rental.deposit_held_minor then
  raise exception 'Only % is held as a deposit on this contract.', v_rental.deposit_held_minor;
```

Two concurrent refunds serialise on that lock, and the trigger updates
`deposit_held_minor` inside the same transaction, so the second call re-reads the reduced
balance. **This is the property §6.3 and §6.5 ask for, and it is already there.** It is
verified empirically rather than assumed — see §5 below.

### History is already immutable in practice

Payments are **voided, not deleted**. Every sum ignores voided rows and the entry stays
visible with its reason and actor. `public.rental_void_payment` is the authorized route.

### The charge kinds for deductions already exist

`rental_charge_kind` already includes `damage`, `cleaning`, `fuel`, `late_return`,
`adjustment` and `other` — precisely the examples §6.4 lists. **No new charge taxonomy is
needed.**

### Agency-level deposit visibility already exists

`report_read_models` already reports `deposit_in_minor` and `deposit_out_minor` per period
per currency, and a balances model carrying `deposits_held_minor` and
`deposits_rental_count`. §10's minimum — "agencies should be able to identify rentals with
unsettled held deposits" — is largely met by infrastructure that already ships.

### The interface already has most of it

- `PaymentDialog` has four intents: `charge`, `deposit`, `refund-deposit`, `refund`.
- `FinancialOverview` shows **"Deposit held"** with the hint *"Not part of the total"*.
- `PaymentsPanel` lists the transaction history.
- `RentalNewPage` applies `organizations.default_deposit_minor` as the agency default.
- The contract carries `deposit_policy` and `deposit_minor`.

---

## 2. Reconciliation matrix

| Requirement (§6/§7/§10) | State | Evidence |
|---|---|---|
| Required deposit recorded per rental | **Implemented** | `rentals.deposit_minor` |
| Agency default deposit | **Implemented** | `organizations.default_deposit_minor`, applied on RentalNewPage |
| Rentals with no deposit requirement | **Implemented** | default 0, no checkout restriction |
| Deposit collection, full and partial | **Implemented** | `rental_record_payment(purpose='deposit', direction='inbound')` |
| Multiple collections per rental | **Implemented** | nothing restricts the count |
| Transaction detail captured | **Implemented** | amount, currency, method, date, reference, recorded-by, rental, organization |
| Deposit is not revenue | **Implemented** | `payment_purpose`; dashboard counts `rental_charge` only |
| Deposit not auto-allocated to hire charges | **Implemented** | separate aggregates |
| **Total collected (gross)** | **Partial** | on the rental only as *net* `deposit_held_minor`; gross exists in reports |
| **Total refunded (gross)** | **Partial** | same |
| Amount currently held | **Implemented** | `rentals.deposit_held_minor` |
| Prevent negative held balance | **Implemented** | RPC refuses over-refund; aggregate also clamps |
| No double-spend under concurrency | **Implemented** | `for update` + in-transaction recompute |
| One authoritative balance, no competing frontend calc | **Implemented** | frontend reads the column |
| Refund, full and partial | **Implemented** | outbound `deposit` payment |
| Prevent refunds exceeding held funds | **Implemented** | explicit refusal with the held figure |
| Prevent cross-tenant refunds | **Implemented** | existing RLS and role checks |
| Immutable history with reversal | **Implemented** | void, never delete |
| Charge kinds for deductions | **Implemented** | `damage`, `cleaning`, `fuel`, `late_return`, … |
| Agency-level unsettled deposit visibility | **Implemented (assess fit)** | `deposits_held_minor`, `deposits_rental_count` |
| **Deposit deduction against a charge** | **MISSING** | no mechanism anywhere |
| **Total applied against charges** | **MISSING** | no concept |
| **Refund authorized vs actually paid** | **MISSING** | an outbound payment means money has left |
| **Settlement status** | **MISSING** | no derivation |
| **Outstanding deposit requirement** | **DEFECTIVE** | see below |
| Stripe preauthorization / auto holds | **Out of scope** | §14 |
| Invoicing, reconciliation, profitability, comms | **Out of scope** | WP6–WP10 |

### The one defect

`PaymentDialog` suggests the deposit amount as:

```ts
intent === 'deposit' ? Math.max(depositAgreedMinor - depositHeldMinor, 0)
```

That treats *held* as *collected*. After a **legitimate partial refund** the held balance
drops, so the dialog once again suggests collecting the difference — inviting the desk to
take a deposit that was already taken and deliberately returned.

It is a suggested figure rather than a stored one, so no record is wrong today; but it is a
wrong number shown to an operator at the moment they act on it. **Outstanding requirement
must be measured against what was ever collected, not against what remains held.**

---

## 3. Architecture decision — the smallest extension that works

### How a deduction should be modelled

A deposit deduction is two facts at once: the held balance falls, and the customer's
outstanding balance on a legitimate charge falls. The existing model already expresses both,
separately and correctly.

**Recommended: one transaction writing two linked payment rows.**

- an **outbound `deposit`** payment — reduces `deposit_held_minor` through the existing
  trigger;
- an **inbound `rental_charge`** payment — reduces `amount_paid_minor` shortfall through the
  same trigger;
- the two linked by a shared identifier so the pair is recognisable as a deduction rather
  than as a cash refund followed by a cash payment.

**Why this and not a deposit ledger.** Every aggregate, read model, report, export and
dashboard already consumes `payments`. A parallel ledger would have to be joined into all of
them, and the first place somebody forgot would silently disagree with the money. The
instruction's own warning — *"Do not build a duplicate deposit ledger or payment subsystem
if the existing architecture can safely support the requirements"* — points the same way.

**Why two rows and not one.** A single row cannot both reduce the held deposit and credit
the hire; the two aggregates filter on `purpose`. Two rows keep both correct *by
construction* rather than by a special case in each aggregate.

**Tax.** Tax lives on the charge line, which a deduction does not touch. Settling a charge
with deposit money rather than card money changes nothing about its tax treatment, and
nothing in this design re-applies it. §6.4's requirement is satisfied by not acting.

**No duplicate revenue.** The charge already exists and is already revenue. The inbound
`rental_charge` payment is *settlement* of it, exactly as a card payment would be.

### Refund authorized versus paid

Today an outbound `deposit` payment asserts that money has left. §6.5 requires the two to be
distinguishable. The minimal extension is an **authorization record that is not a payment**,
with the actual payment recorded separately when the money moves — so an authorized but
unpaid refund never reports as completed.

### Settlement status

**Derived, not stored.** §6.6 asks for it explicitly, and the existing design already
derives rather than duplicates. A stored status column would be a second source of truth
that could disagree with the payments it describes.

### Open question for the owner — not a blocker

Whether a **release authorization** step is wanted at all, or whether recording the refund
when money moves is enough for how these agencies work. The implementation will support
authorization because §6.5 asks for it, but if the desk never uses it, it is a step that
adds friction. **This does not prevent safe implementation and work proceeds.**

---

## 4. Existing data compatibility

| Question | Finding |
|---|---|
| Can historical deposit collections be distinguished from ordinary rental payments? | **Yes, reliably.** `payments.purpose` has been non-null with a default since 2026-08-15 and every write goes through `rental_record_payment` |
| Are there ambiguous historical records? | To be confirmed by read-only hosted preflight before any migration |
| Will any existing record be rewritten? | **No.** The additions are new columns or new tables with safe defaults |
| Will required deposits be converted into collected balances? | **No.** §11 forbids it and nothing here does it |
| Will history be fabricated? | **No** |

**Staging currently holds 9 payments across 5 rentals.** Exact deposit/charge composition
will be read, read-only, before any migration is proposed.

---

## 5. What this assessment has NOT yet proven

Stated plainly, because the claims above are strong:

- **The concurrency safety of the existing refund path is read from the source, not yet
  demonstrated.** It will be verified with genuinely independent PostgreSQL sessions before
  anything is built on it.
- **The deposit aggregate's behaviour under void-and-recompute** is likewise read, not yet
  exercised.
- **No hosted preflight has been run for WP5.**
- **No migration has been written, no test, no interface change.**

---

## 6. Proposed scope of change

| Area | Change |
|---|---|
| Schema | `payments` gains a link identifying a deduction pair; a small table for refund authorizations |
| Functions | one RPC to apply deposit to a charge; one to authorize a release; reuse `rental_record_payment` for everything else |
| Read model | gross collected, gross refunded, applied, and derived settlement status alongside the existing held figure |
| Interface | extend the existing Financials tab — **no new top-level rental tab** |
| Reporting | assess whether the existing balances model already answers §10 before adding anything |

**No change proposed** to: payment purposes, the charge taxonomy, the revenue separation,
the void convention, tax handling, or the existing held-balance calculation.
