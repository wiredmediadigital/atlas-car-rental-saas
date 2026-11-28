# Pevvy — WP5: staging migration authorization package

**Date:** 2026-11-28
**For:** owner authorization of hosted staging application.
**Status:** **NOT APPLIED.** Developed and verified locally only.
**Production `ysnumxtzcgzyabrghxwq`:** not accessed, not connected to. **NO-GO.**

---

## The five migrations

Apply in filename order. They are ordered by dependency.

| # | File | SHA-256 | Bytes | Lines |
|---|---|---|---|---|
| 1 | `20261129100000_security_deposit_transfers.sql` | `63be9601d085fe1778f3e4e456254b449e60fb5c2cc6b84713f7a79fda00d03f` | 14,900 | 347 |
| 2 | `20261129100100_security_deposit_operations.sql` | `96605fa5cf326af8de29958c893a9eb4573dbe3ad28599b7e0ba4bc81ae342ad` | 18,440 | 462 |
| 3 | `20261129100200_security_deposit_charge_integrity.sql` | `1228834d46674d54bcc2e141560e42a9cbc698ad3ca5438e5e501a498c7d7350` | 6,653 | 164 |
| 4 | `20261129100300_security_deposit_reporting.sql` | `d3de808865f405f70426f759d2c7c96466c25446cc295eda5a5cf16d068ee456` | 7,953 | 201 |
| 5 | `20261129100400_security_deposit_purge.sql` | `40e424cb6b57cd96684abf47ad22ca8700760c1374e9a52dfe5741fea68ea6ac` | 3,117 | 65 |

**None of the 148 applied migrations is modified.**

---

## Ledger and dry run

| | |
|---|---|
| Local | **153** |
| Hosted staging | **148**, latest `20261128140000` |
| Pending | exactly these five |
| Seeds | **none** |
| Role changes | **none** |
| Dry run exit | **0** |
| Hosted PostgreSQL | **17.12** |

---

## Data impact — nothing is written

**This set writes no business row at all.**

| Migration | Data impact |
|---|---|
| 1 — transfers | two nullable columns on `payments`; one new empty table; functions and triggers |
| 2 — operations | functions only |
| 3 — charge integrity | adds `app.deposit_applied_to_line`; rewrites `rental_apply_deposit` to carry the per-charge ceiling; adds the charge-reversal guard trigger. **No row read or written** |
| 4 — financial reporting | rewrites **seven** reporting function bodies; recreates `customer_payment_ledger` and creates `rental_deposit_overview`. **No row read or written** |
| 5 — purge | one function body |

> **Corrected 2026-11-28.** An earlier version of this table had migrations 3 and 4
> transposed, describing charge integrity as the reporting change and vice versa. The
> migration list above was always correct; the data-impact and recovery sections were not.
> **No migration was modified** to fix the description.

The foreign key added in migration 1 (`payments.settles_line_item_id` →
`rental_line_items`) is validated against existing rows, which are all `NULL`, so it cannot
fail on data.

### Behaviour that changes on application

- **Seven reports stop counting internal deposit transfers as cash.** On staging today there
  are **zero** such transfers, so **no reported figure moves**. The change matters from the
  first deduction onwards.
- A charge carrying a deposit deduction can no longer be reversed directly. No such charge
  exists on staging today.
- `customer_payment_ledger` and `expense_ledger`-style consumers gain columns; existing
  consumers keep the shape they read.

---

## Hosted preflight, already performed read-only

| Check | Result |
|---|---|
| Project identity | `yeklucfthspvejlkffln`, PostgreSQL 17.12 |
| Objects WP5 **creates** | **all correctly absent** |
| Objects WP5 **depends on** | **all present** |
| Deposit payments on staging | **zero** |
| Payments with a null purpose | **0** |
| Rentals requiring a deposit | **0** |
| Held balance disagreeing with the payment rows | **0 of 5** |
| Ambiguous rows of any kind | **0** |

**There is no historical deposit data.** No backfill is proposed and none is needed. No
rental payment is reclassified.

---

## Verification behind this package

| | |
|---|---|
| Canonical chain | **exit 0** |
| Tests | **209 files, 4,377 tests**, every file ran |
| Lint | 0 errors |
| Deposit concurrency, independent PostgreSQL sessions | **8 scenarios, 27 of 27** |
| Guarded staging build | 200 files, `e0591428…`, exit 0, artifact clean |
| Visual/browser verification | **none, and none claimed** |

---

## Preflight to run immediately before applying

```powershell
Set-Location 'E:\pevvy-wp5-security-deposits'

# 1. The project must be staging, and nothing else.
Get-Content 'supabase\.temp\project-ref'          # expect yeklucfthspvejlkffln

# 2. The ledger must be 153 local / 148 remote.
npx supabase migration list --linked

# 3. Every checksum must match the table above, exactly.
Get-ChildItem 'supabase\migrations\2026112910*.sql' |
  ForEach-Object { '{0}  {1}' -f (Get-FileHash -Algorithm SHA256 $_.FullName).Hash.ToLower(), $_.Name }

# 4. The dry run must list exactly these five, and nothing else.
npx supabase db push --linked --dry-run
```

**If any of those four disagrees, stop and report it rather than continuing.**

---

## Apply

Only with owner authorization.

```powershell
Set-Location 'E:\pevvy-wp5-security-deposits'
npx supabase db push --linked
npx supabase migration list --linked    # expect 153 / 153, zero drift
```

**No notices are expected.** Nothing in this set counts, releases or repairs rows, so any
notice or warning is unexpected and is a reason to stop and inspect rather than continue.

---

## Expected state after application

- ledger **153 / 153**, zero drift;
- `payments.deposit_transfer_id` and `payments.settles_line_item_id` present, both `NULL`
  on every existing row;
- `public.rental_deposit_releases` present and **empty**;
- `payments_guard_transfer_columns`, `payments_guard_transfer_void` and
  `rental_line_items_guard_deposit_reversal` present and enabled;
- the six deposit functions present, SECURITY DEFINER, revoked from `anon`;
- `app.rental_deposit_position` returning `not_required` for all five existing rentals;
- `public.rental_deposit_overview` present and returning **no rows**;
- the seven patched reporting functions each containing `deposit_transfer_id is null`;
- `app.organization_purge_tables()` containing `rental_deposit_releases`;
- existing rentals, charges, payments, contracts and amendments **unchanged in count**.

---

## Recovery

Every migration is additive or replaces a function body.

- Migration 1: drop the two columns, the table, the triggers and the functions.
- Migrations 2, 3 and 5: restore the prior function bodies by forward migration. Migration
  3 also drops the `rental_line_items_guard_deposit_reversal` trigger and
  `app.deposit_applied_to_line`.
- **Migration 4 — financial reporting** — is the one that needs its prior state captured.
  It rewrites the seven reporting functions **from their live definitions**, so the earlier
  text exists only in the hosted catalog:

  ```sql
  select p.proname, pg_get_functiondef(p.oid)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('report_business_summary','report_financial_series',
                       'report_fleet_performance','report_rental_values',
                       'report_customer_revenue','organization_overview',
                       'organization_financial_series');
  ```

**No business row is written, so there is no data to recover.**

---

## What this package does not authorize

- Applying these migrations to **production**.
- Deploying any frontend change. The deposit interface **depends on these migrations** and
  must not be published before they are applied.
- Pushing the WP5 branch.
- Beginning WP6.
