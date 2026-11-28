# Pevvy — WP5 Security Deposit Management: verification

**Date:** 2026-11-28
**Nothing applied. Nothing deployed. Production not accessed. NO-GO.**

---

## 1. The canonical verification chain

| Step | Result |
|---|---|
| Formatting (`prettier --check`) | **clean** |
| Lint (`eslint .`) | **14 problems, 0 errors** |
| Type checking (`tsc -b --noEmit`) | **clean** |
| Tests (`--maxWorkers=4`) | **209 files, 4,377 tests, all passed** |
| Every-file-ran check | **"all 209 test files ran."** |
| **Chain exit code** | **0** |

Against the staging baseline of 205 files / 4,292 tests: **+4 files, +85 tests.**

Nothing was suppressed, skipped or marked expected-to-fail, and no assertion was weakened.

### Three lint errors, found and fixed rather than excused

The first run exited **1** with three `@typescript-eslint/no-unnecessary-type-assertion`
errors, all in code added by this work. They were removed. The fourteen remaining warnings
are the same fourteen as before — thirteen `react-refresh/only-export-components` and one
compiler skip — and no unrelated lint refactoring was done.

---

## 2. Focused automated coverage

**85 new tests.**

| Area | File | Tests |
|---|---|---|
| Deposit database behaviour | `supabase/tests/security-deposits.test.ts` | 43 |
| Deposit figures and actions | `src/features/rentals/deposits.test.ts` | 22 |
| The deposit panel | `src/features/rentals/components/deposit-panel.test.tsx` | 13 |
| PaymentDialog, against the real component | `src/features/rentals/components/payment-dialog.test.tsx` | 11 |

Every case §12 lists is covered:

no-deposit rentals; required but uncollected; partial and full collection; multiple
collections; partial and full deductions; partial and full refunds; combined deductions and
refunds; refund authorization versus actual payment; insufficient balances; invalid charge
associations; duplicate transactions; unauthorized staff operations; cross-tenant access;
immutable history; correct outstanding balances; correct tax treatment; existing financial
adjustment compatibility; historical contract preservation.

Plus two the instruction did not list and the code needed: **a charge that has been
reversed cannot take a deduction**, and **a charge carrying a deduction cannot be reversed**.

---

## 3. Independent PostgreSQL concurrency verification

**Performed. 8 scenarios, 27 of 27 assertions passed, 0 failed.**

PGlite is a single connection and cannot express these properties at all, so the real
schema — 153 migrations plus the Supabase role doubles — was replayed into a throwaway
**PostgreSQL 17** container and driven by genuinely independent sessions. Synchronisation is
a **barrier, not a sleep**: both sessions open their transaction and reach the contended
statement before either is released. **Hosted staging was not used**, so no acceptance
record was at risk.

| # | Scenario | Assertions | Result |
|---|---|---|---|
| 1 | Concurrent deposit refunds | 4 | PASS — one accepted; loser told *"Only 5000 is held as a deposit"*; never over-drawn; never negative |
| 2 | Concurrent deductions, different charges | 4 | PASS — one accepted; the deposit is not spent twice |
| 3 | **Concurrent deductions against the same charge** | 3 | PASS — the charge is not settled twice from the deposit |
| 4 | Concurrent deduction and refund | 3 | PASS — the same money is never both applied and refunded |
| 5 | Release authorization versus deduction | 3 | PASS — the same money is never both reserved and spent |
| 6 | Duplicate deduction requests | 2 | PASS — one key, one deduction, exactly one pair of legs |
| 7 | Linked-payment reversal integrity | 5 | PASS — one leg alone refused; concurrent reversals do not double-restore; both legs void together |
| 8 | Atomic rollback when a deduction fails | 3 | PASS — no payment leg left behind; the position untouched |

### A harness bug on the way, recorded rather than dropped

The first run died with `Authentication required.` from `create_organization`, which reads
like a product failure. It was not. `set_config(..., true)` is **transaction-local**, and
the setup session was not in a transaction, so the JWT claims silently never applied and the
function correctly refused.

This is the third time in this project that a transaction-scoped setting has silently done
nothing in a harness — the same family as `SET LOCAL ROLE` outside a transaction. It is
written down because the failure mode is a security function appearing to be broken when it
is in fact working exactly as designed.

---

## 4. Responsive verification — what was and was not done

**Four layout-contract tests** assert that the deposit panel:

- stacks to one column on a phone, two from `sm`, three from `lg`, with no unprefixed
  `grid-cols` that would apply at every width;
- gives every money figure `truncate` inside a `min-w-0` container, so a long amount cannot
  widen the grid;
- wraps a long release reason rather than overflowing;
- carries no fixed pixel width anywhere.

### Stated plainly

**This is not visual verification and is not offered as such.** jsdom has no layout engine,
so none of it proves how the panel looks at any viewport. **No browser screenshots were
captured**, and the screenshot directory named in the instruction is therefore empty.

What the tests do prove is that the classes which prevent overflow are present and stay
present. The appearance of the deposit panel and its dialogs at tablet and phone widths
remains for the owner's acceptance pass.

---

## 5. Guarded staging build

| | |
|---|---|
| Source commit | `4cf1529` on `feat/wp5-security-deposits` |
| Project reference | `yeklucfthspvejlkffln` |
| Artifact files | **200** |
| Manifest SHA-256 | **`e0591428041cf22ff91f8b7a27ebec8b3716631991925d49590026d62c58d427`** |
| **Build exit code** | **0** |

Artifact scan:

| | |
|---|---|
| Staging reference present | yes (2 files) |
| Publishable browser key present | yes (1 file) — expected |
| **Production reference** | **0 files** |
| `sb_secret_` key material | **0** |
| `service_role` JWT | **0** |
| Database password | **0** |
| Supabase access token | **0** |
| PEM private key | **0** |

**ARTIFACT CLEAN.** The owner-supplied browser key was loaded inside the build process and
appears in no report, log or commit.

---

## 6. Hosted read-only preflight

Against `yeklucfthspvejlkffln`, one transaction, `SET TRANSACTION READ ONLY`, rolled back.
**Nothing was written.** Production was not connected to.

| | |
|---|---|
| Hosted ledger | **148**, latest `20261128140000` |
| Local ledger | **153** |
| Pending | exactly the five WP5 migrations |
| PostgreSQL | 17.12 |

**Every object WP5 creates is correctly absent**; every object it depends on is present
(`payment_purpose`, `payments.purpose`, `payments.idempotency_key`, `rentals.deposit_minor`,
`rentals.deposit_held_minor`, `rental_record_payment`, `organization_purge_tables`).

### Existing deposit data — §11 answered

| Question | Finding |
|---|---|
| Deposit payments on staging | **zero.** Every payment is `rental_charge`: 8 inbound, 2 outbound |
| Payments with a null purpose | **0** |
| Rentals requiring a deposit | **0** — every `deposit_minor` is 0 |
| Stored held balance disagreeing with the payment rows | **0 of 5 rentals** |
| Deposit payment with no rental | 0 |
| Deposit payment in a currency the rental does not use | 0 |
| Rental with a negative held balance | 0 |

**There is no historical deposit data to reconcile, and nothing ambiguous.** No backfill is
proposed, none is needed, and no rental payment is reclassified as a deposit — there are no
deposits to confuse them with.

---

## 7. Dry run

```
$ npx supabase db push --linked --dry-run
Would push these migrations:
 • 20261129100000_security_deposit_transfers.sql
 • 20261129100100_security_deposit_operations.sql
 • 20261129100200_security_deposit_charge_integrity.sql
 • 20261129100300_security_deposit_reporting.sql
 • 20261129100400_security_deposit_purge.sql
{"upToDate":false,"dryRun":true,"migrations":[...5...],"seeds":[],"roles":[],
 "message":"Finished supabase db push."}
```

Exactly five, **no seeds, no role changes**.

---

## 8. What this verification does not establish

- **Nothing is applied.** 153 local / 148 hosted.
- **Nothing is deployed.** `origin/staging` is unchanged; the WP5 branch has not been
  pushed.
- **No visual or browser verification**, and none is claimed.
- **No owner manual acceptance.** Everything here is automated.
- **The concurrency evidence is from a container**, which is the right place for destructive
  racing writes, but it is not a statement about the hosted database's configuration.
- **The hosted preflight is a snapshot.** It should be re-read immediately before applying.
