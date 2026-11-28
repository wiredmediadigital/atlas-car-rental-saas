# Pevvy — WP5 deposit collection UI remediation

**Date:** 2026-11-28
**Raised by:** owner acceptance, scenario 2.
**Database architecture:** unchanged. **No migration added.**
**Production:** not accessed. **NO-GO.**

---

## 1. What was found — two defects, not one

### The one scenario 2 hit

`PaymentsPanel` offered the deposit actions as an **either/or**:

```tsx
{depositHeldMinor > 0 ? (
  <Button …>Return deposit</Button>
) : depositAgreedMinor > 0 && !isCancelled ? (
  <Button …>Take deposit</Button>
) : null}
```

The moment **any** deposit was held, "Take deposit" was **replaced** by "Return deposit".

Collecting $100 of a $200 deposit made `depositHeldMinor > 0`, so the collect route
disappeared and the remaining $100 had no way in. The ternary assumed a deposit is taken
**once, in full**, and a deposit taken in two parts stranded itself after the first.

This predates WP5. It was latent for as long as the panel has existed and only shows when
somebody collects a deposit in instalments — which is what the owner did.

### The larger one, which is mine

**`DepositPanel` shipped display-only.** I wrote `availableActions` in `deposits.ts`,
exported it, unit-tested it — and **never wired it to a single button**. A search for
`availableActions` across `src/` returned nothing outside its own module and test.

So the panel had **no actions at all**: no collect, no apply, no authorize, no record
refund, no cancel.

**Scenarios 4, 5, 6 and 7 would each have failed the same way.** The owner reached
scenario 2 first; the gap was not specific to collection.

The verification that preceded this missed it because every test asserted *figures* —
what the panel displays — and none asserted that an operator could *do* anything. A panel
that renders the right numbers and offers no way to act on them passes a display test
perfectly.

---

## 2. What was changed

### The deposit actions moved to the panel that knows the figures

`DepositPanel` holds the authoritative position, so it can tell **still to collect** from
**currently held** — the distinction the old either/or could not make.

| Action | Who | Shown when |
|---|---|---|
| **Collect** | anyone who may record payments, **including staff** | always, while the rental has or could have a deposit |
| **Apply to a charge** | manager | funds available **and** an eligible charge exists |
| **Authorize return** | manager | funds available |
| **Record refund** | manager | anything held, or an authorization awaiting payment |
| **Cancel** (per authorization row) | manager | that authorization is open |

The collect button reads **"Collect €100.00"** when something is outstanding, taking the
figure from `position.outstanding_minor` — measured against what was ever **collected**,
never against what remains **held**. When nothing is outstanding it reads simply **"Collect
deposit"** and names no amount, because a further collection can be legitimate but the
system must not ask for one unprompted.

### The Money section keeps to the hire

The two deposit buttons were removed. **Record payment is now exclusively a rental
payment.** The props remain on the component, deprecated, so nothing else breaks.

### Dialogs — reused, not duplicated

- **Collect** → the existing `PaymentDialog`, intent `deposit`, suggesting
  `depositOutstandingMinor`.
- **Record refund** → the existing `PaymentDialog`, intent `refund-deposit`, suggesting
  `depositAvailableMinor` — what is available, not what is held, because money already
  authorized for release cannot be returned twice.
- **Apply** and **Authorize** → a new, small `DepositActionDialog`.

**Why a new dialog for those two and not more intents on PaymentDialog.** Collecting and
refunding are external cash movements and belong there. Applying a deposit to a charge and
authorizing a release are **neither** — no money enters or leaves the agency. Bolting them
onto a dialog about cash would have blurred the distinction the whole work package exists
to keep.

The deduction dialog suggests **the smallest** of three ceilings — available funds, the
rental's outstanding balance, and the charge's own value — so the first attempt is the one
most likely to be accepted rather than the one most likely to be refused.

### Permissions

`canManageDeposits` reuses the existing manager-level `rentals.reverse_charge` permission
rather than inventing a new one. A second permission meaning the same thing is how two
permissions drift apart. The database enforces manager on all five operations regardless;
the UI only decides what to show, and an action that would certainly be refused is worse
than no button.

**No database change. No migration. The architecture was already right — the interface
could not reach it.**

---

## 3. Verification

### Render-level regression, as required

`deposit-panel.test.tsx` — **24 tests**, including the scenario 2 case driven against the
real component:

| Test | Asserts |
|---|---|
| offers a collect action after a partial collection | the defect is gone |
| names the amount still to collect on the button | **€100.00**, from the authoritative figure |
| calls back so the page can open the payment dialog | the wiring exists |
| still offers collection to a user who may not apply or refund | staff permission preserved |
| offers collection on a rental with no agreed deposit | legitimate extra collection preserved |
| does not suggest recollection after a deliberate refund | requirement 8 |
| does not suggest recollection after the deposit was applied | requirement 8 |
| offers apply, authorize and refund to a manager | requirement 10 |
| hides apply when there is no charge to settle | |
| hides every manager action from a non-manager | |
| lets a manager cancel a pending authorization | requirement 10 |

### Two pre-existing tests had to change

`payments-panel.test.tsx` asserted the behaviour that moved — *"still returns a deposit that
is being held"* and *"takes payment and a deposit as it always did"*. Both now assert the
new contract: the Money section offers **no** deposit action.

**The coverage was not dropped.** What those two tests protected — that collecting and
returning a deposit are reachable — is now protected by the deposit panel tests, and more
thoroughly than before. The regression chain caught them, which is what it is for.

### Full chain

| Step | Result |
|---|---|
| Formatting | clean |
| Lint | 14 problems, **0 errors** |
| Type checking | clean |
| Tests | see §5 |

---

## 4. Browser verification — not performed, and why

**No authenticated browser session is available.** The staging application redirects to
sign-in and entering credentials is not something this process does, so the deposit panel
cannot be reached from here.

An earlier attempt to capture multiple viewports produced **byte-identical images** — the
window resize did not change the rendered frame — so nothing was kept that would have
misrepresented a viewport.

**Scenario 2 must be retested by the owner.** The automated evidence above proves the
button exists, carries the right amount, and calls the right handler. It does not prove the
end-to-end flow in a live browser, and this report does not claim it does.

---

## 5. Status

**Scenario 2 remains BLOCKED pending owner retest.** It is not marked passed.

Scenario 1 stands as passed, six checks, no observations.

Scenarios 3 to 10 are untested; scenarios 4, 5, 6 and 7 could not have passed before this
remediation, because the actions they exercise had no interface.

**Retest guidance.** On the acceptance rental with $200 required and $100 collected, the
Security Deposit panel should now show **"Collect $100.00"**. Pressing it opens the deposit
payment dialog with **$100.00** suggested — not $522, which is the hire balance and belongs
to Record payment.
