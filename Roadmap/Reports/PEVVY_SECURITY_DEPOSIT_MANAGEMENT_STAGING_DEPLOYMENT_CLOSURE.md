# Pevvy — WP5 Security Deposit Management: staging deployment closure

**Date:** 2026-11-28
**Status:** **IMPLEMENTED — DEPLOYED TO STAGING — AWAITING OWNER ACCEPTANCE.**
**Production `ysnumxtzcgzyabrghxwq`:** not accessed, not connected to, not named in any
deployed byte. **NO-GO.**

---

## 1. Pre-application verification — all passed

| Check | Result |
|---|---|
| Linked project | `yeklucfthspvejlkffln` |
| Not production | confirmed |
| Remote | `wiredmediadigital/atlas-car-rental-saas`, not the original upstream |
| Branch | `feat/wp5-security-deposits` |
| Authorized staging base an ancestor of HEAD | `0c4b9f8` |
| `origin/main` | `31383a9` |
| `origin/staging` before | `0c4b9f8` |
| Local ledger | **153** |
| Hosted ledger | **148** |
| All five checksums and sizes | **match the authorized package exactly** |
| Pending migrations | exactly the authorized five |
| Previously applied migrations changed | **none** |
| Dry run | five migrations, no seeds, no roles |

### Baseline reconciliation, as §5 requires

The hosted baseline had moved since the WP5 preflight:

| Item | Preflight | At application | Explanation |
|---|---|---|---|
| Amendments | 3 | **5** | owner hardening acceptance, scenario 5 |
| Assignments | 14 | **16** | owner hardening acceptance, scenario 6 |
| Payments | 10 | 10 | unchanged |
| Rentals | 5 | 5 | unchanged |

**This is legitimate owner activity from the hardening acceptance run, and it is unrelated
to deposits.** Every WP5-relevant condition held exactly as authorized:

- five rentals;
- **zero** deposit payments of any direction;
- **zero** rentals requiring a deposit;
- **zero** held-balance discrepancies across all five rentals;
- **zero** ambiguous rows — no deposit payment without a rental, no currency mismatch, no
  negative held balance.

The changed figures were checked rather than assumed harmless.

---

## 2. Recovery preparation — a real backup, this time

Docker was available, so `supabase db dump` worked where it had previously failed.

| File | Bytes | SHA-256 | Scope |
|---|---|---|---|
| `schema.sql` | 1,088,785 | `e2d45ffc5e78702b22d6960b4ad77f0e16bcd523efcfb1cc847b219d0599e808` | full schema, 321 function definitions |
| `data.sql` | 145,443 | `ac208ba36fcf691f625f23ea84bf707e9ac4588b81511ec246a65b6aff71072b` | data only, 100 `COPY` tables |
| `roles.sql` | 370 | `168a95a9c745af5ed4679751f90419ac9dc434240a213b03e32a06d5664c2308` | cluster roles |
| `reporting-functions-before.sql` | 32,505 | `463b7c0024cc1efe9e91e0cc3746fae69e6e4913eca85bf9b6288e0701d8bdfb` | the seven reporting functions, directly replayable |
| `pre-application-definitions.json` | 71,443 | `32ec4d328119f3b98165ff482f53aecf1ea7276f79b0a3026fcb0175eb85576e` | functions, views, triggers, policies, columns, ledger, counts, totals |

**Location:** `E:\pevvy-wp5-preapply-20261128` — outside Git, outside any build directory.
**Captured:** 2026-11-28, before any write. **All dump exit codes: 0.**

### Known omissions and status, stated plainly

- **Not restore-tested.** No restore was performed and none is claimed. Nothing was restored
  into staging or anywhere else.
- `data.sql` is a `--data-only` dump; `pg_dump` itself warns it may need
  `--disable-triggers` or constraint handling to restore. It is evidence of row state, not
  a turnkey restore.
- Storage objects, auth configuration and Edge Function code are **not** included.
- **Supabase platform recovery options were not independently verified** — that needs
  dashboard access this process does not have. The platform's own backups remain the
  primary recovery mechanism and nothing here replaces them.

The reporting-function capture is the piece that actually matters, because migration 4
rewrites those bodies **from their live definitions** and the prior text existed nowhere
else.

---

## 3. Application

```
$ npx supabase db push --linked
Applying migration 20261129100000_security_deposit_transfers.sql...
Applying migration 20261129100100_security_deposit_operations.sql...
Applying migration 20261129100200_security_deposit_charge_integrity.sql...
Applying migration 20261129100300_security_deposit_reporting.sql...
Applying migration 20261129100400_security_deposit_purge.sql...
{"upToDate":false,"dryRun":false,"migrations":[...5...],"seeds":[],"roles":[],
 "message":"Finished supabase db push."}
```

**Exit code 0. No warning, no error, no notice.** No seeds, no role changes.

| | |
|---|---|
| Local / hosted ledger | **153 / 153** |
| Drift | **zero** |
| `db push --dry-run` after | `{"upToDate":true,"migrations":[],"seeds":[],"roles":[]}` |
| Last five hosted versions | `20261129100000` … `20261129100400` |

---

## 4. Documentation correction, as §3 required

The authorization package's **migration list was always correct**. Its **data-impact and
recovery sections had migrations 3 and 4 transposed**, describing charge integrity as the
reporting change and vice versa.

Corrected in place, with the error recorded rather than silently overwritten:

| # | File | What it actually does |
|---|---|---|
| 3 | `…_charge_integrity.sql` | `app.deposit_applied_to_line`; the per-charge ceiling in `rental_apply_deposit`; the charge-reversal guard |
| 4 | `…_reporting.sql` | **seven** reporting function rewrites; `customer_payment_ledger`; `rental_deposit_overview` |

**No migration was modified** to fix a description.

---

## 5. Hosted structural verification — 47 of 48 passed

Read-only against the applied database.

**Passed:** both new columns exist and are `NULL` on all 10 pre-existing payments;
`rental_deposit_releases` exists and is empty; the foreign key is validated; both indexes
present; all three guard triggers enabled; all six entry points SECURITY DEFINER with fixed
`search_path` and revoked from `PUBLIC` and `anon`; **all seven reporting functions contain
`deposit_transfer_id is null`**; `customer_payment_ledger` exposes the association;
`rental_deposit_overview` present and returning no rows; `organization_purge_tables`
includes the new table; RLS enabled.

**Data preserved exactly:** rentals 5, line items 11, payments 10, contracts 5, amendments
5, maintenance 8, expenses 3, assignments 16; charges in 213,480; refunds out 4,800. All
five rentals report `not_required` with zero held, applied and refunded.

### The one failure — a real finding

**`authenticated` holds INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and TRIGGER on
`public.rental_deposit_releases`.**

Migration 1 revoked from `anon` but **not** from `authenticated`, and Supabase grants ALL
to `authenticated` by default on a new table in `public`. The `grant select` that followed
added nothing that was not already there.

**Actual exposure: none.** Row level security is enabled and the table carries **only a
SELECT policy**, so every write is denied regardless of the grant. Verified behaviourally
rather than argued:

> `new row violates row-level security policy for table "rental_deposit_releases"`

So it is **redundant surface, not an open door** — defence in depth that is missing, with
the actual control holding.

**Not fixed in this execution.** §4 authorized exactly five migrations and no other.
Correcting it needs a sixth:

```sql
revoke insert, update, delete, truncate, references, trigger
  on table public.rental_deposit_releases from authenticated;
```

**Recommended for the next authorized migration window.** It is recorded here rather than
applied without authorization.

---

## 6. Hosted behavioural verification — 33 of 33 passed

Driven as the **real signed-in roles** — `request.jwt.claims` plus `set local role
authenticated` — not as the PostgreSQL owner, which is exempt from these guards by design
and would have proven nothing. Everything inside one transaction, always rolled back.

| Area | Result |
|---|---|
| A signed-in user cannot INSERT a release directly | **refused by RLS** |
| Zero-deposit rental | `not_required` |
| Required but uncollected | `not_collected`, outstanding 20,000 |
| Staff may record a collection | allowed |
| Partial then full collection | `partially_collected` → `held`, outstanding 0 |
| Staff cannot apply a deposit | *"Rental not found."* |
| Staff cannot authorize a release | *"Rental not found."* |
| Applying a deposit | applied 10,000, held 10,000 |
| **It is not counted as a refund** | refunded **0** |
| Collected unchanged by the deduction | 20,000 |
| **Rental balance falls by the deduction** | 15,000 → 5,000 |
| **Charge line and tax flag untouched** | byte-identical |
| Per-charge ceiling counts what was applied | *"Only 5000 of that charge is left to settle from the deposit."* |
| Counterfeit transfer association | *"A deposit deduction is recorded by applying the deposit, not by writing a payment."* |
| One leg voided alone | *"A deposit deduction is reversed as a whole, not one side at a time."* |
| **Charge reversal while a deduction stands** | *"Deposit money of 10000 has been applied to that charge, so it cannot be reversed yet."* |
| Reversing the deduction restores the deposit | held 20,000, applied 0 |
| The charge then reverses | accepted |
| Authorizing reserves without refunding | pending 12,000, held 20,000, refunded 0 |
| Available excludes reserved funds | 8,000 |
| Reserved funds cannot also be deducted | *"Only 8000 is available…"* |
| Cancelling restores availability | 20,000 |
| Recording the actual refund | refunded 12,000, held 8,000 |
| **Outstanding does not reappear after a deliberate refund** | 0 |
| The agency sees its own unsettled deposit | `partially_refunded` |

**The rollback left no trace:** rentals 5, payments 10, vehicles 40, customers 2, line items
11, release records **0** — every figure identical to before.

### One check that did not run, recorded rather than left silent

The hosted **cross-tenant** probe was skipped. Selecting another organization returned
nothing, because row level security correctly hid it from the signed-in owner session, so
no outsider identity could be obtained to test with.

Cross-tenant refusal **is** covered by the local suite (`security-deposits.test.ts`, *"refuses
another agency entirely"*) and by the existing tenancy architecture, but it was **not
exercised against hosted staging** in this run.

### Preserved as evidence

The independent PostgreSQL concurrency verification — **8 scenarios, 27 of 27 assertions**,
including concurrent deductions against the same charge — stands as recorded. It was not
re-run against hosted staging, deliberately: destructive racing writes do not belong near
acceptance records.

---

## 7. Staging deployment

| | |
|---|---|
| Build inputs changed since `4cf1529` | **none** — the verified artifact remained valid |
| Local artifact | 200 files, SHA-256 `e0591428041cf22ff91f8b7a27ebec8b3716631991925d49590026d62c58d427`, exit 0 |
| Published | `origin/staging` **`0c4b9f8` → `86542e6`**, fast-forward, **no force** |
| `origin/main` | **`31383a9` — unchanged**, verified after the push |

### The deployed site is this release

`https://quantum-lavenderblush-buffalo-97.hostingersite.com`

Verified by following the **deployed site's own asset graph**, requiring a non-HTML content
type — because the host returns `index.html` with HTTP 200 for any missing path, so a 200
proves nothing.

| | |
|---|---|
| Files genuinely served | **174** |
| Fallback responses while walking the graph | **0** |
| Total bytes | 4,783,245 |
| **Deployed artifact SHA-256** | **`f1fdbfe5bc6daa8dc003c26e2f9a4695f82c0fe44daacd719f42a47dcf72fed5`** |

**This is the deployed build's own manifest**, deliberately not equal to the local
`e0591428…`: Hostinger rebuilds from the branch, so its chunk hashes are its own. Recording
the local hash as the deployed one would be a false attestation.

Six strings exist only in this release. **All six present:**

| Marker | |
|---|---|
| the deposit panel heading | present |
| the applied-to-charges figure | present |
| the authorized-but-unpaid figure | present |
| *"That is not a refund"* | present |
| *"has not been paid yet"* | present |
| the no-deposit case | present |

**A detection note worth keeping:** the first automated poll reported the release absent for
thirteen minutes. The entry chunk hash *had* changed — the site had rebuilt — but the poll
only inspected the entry chunk, and the deposit panel lives in a lazily-loaded route chunk.
Walking the full graph found all six markers immediately. **The poll was wrong, not the
deployment.**

### Deployed bytes — identity and credentials

| | |
|---|---|
| Staging reference | **present** |
| Production reference | **absent** |
| Publishable browser key | present — expected, it is the browser key |
| `sb_secret_` key material | **none** |
| `service_role` JWT | **none** |
| Database password | **none** |
| Supabase access token | **none** |
| PEM private key | **none** |

**DEPLOYED ARTIFACT CLEAN.**

---

## 8. Browser and responsive verification — what was and was not done

**No authenticated browser verification was performed.** The staging application redirects
to sign-in and credentials were not entered. Every deposit screen is behind that redirect.

**Per-viewport capture did not work.** The window was resized to tablet dimensions and the
captured frame did not change — the two images were **byte-identical, same SHA-256**.
Saving them as "desktop" and "tablet" would have been a fabricated responsive check, so
only one image was kept.

**What exists:** `Roadmap\Reports\Screenshots\SecurityDepositManagement\01-deployed-signin-unauthenticated.jpg`
— the deployed release rendering its sign-in page. It proves the application loads. **It
shows nothing of the deposit work.**

**What stands in for it:** four layout-contract tests asserting the panel stacks on a phone,
truncates long amounts inside `min-w-0` containers, wraps long reasons, and carries no fixed
pixel widths. **jsdom has no layout engine**, so those prove the classes are present, not
how anything looks.

**Responsive and visual verification of the deposit workflows is retained in full for owner
acceptance.** It has not been done by anyone.

Per §12, this does **not** block the deployment, which succeeded on every check that could
be made.

---

## 9. Architecture decisions preserved

- **No duplicate deposit ledger.** The atomic linked-payment design is intact.
- The six distinctions are preserved and visible in the interface: required deposit,
  external collections, internal applications, actual refunds, held liability, authorized
  but unpaid, available uncommitted.
- **Refund authorization is available, not mandatory.** A direct refund through
  `rental_record_payment` still works exactly as before; nothing forces the authorization
  step.
- Per-charge payment **allocation** remains **WP7**.
- Revenue recognition and profitability remain **WP8**.
- **Recorded as a standing obligation:** any future aggregate over `public.payments` must
  distinguish internal deposit transfers from external cash movement by excluding
  `deposit_transfer_id`. This is in `ARCHITECTURE_DECISIONS.md`.

---

## 10. Status

**WP5: IMPLEMENTED — DEPLOYED TO STAGING — AWAITING OWNER ACCEPTANCE.**

Not complete and not accepted. WP6 not begun. Production not accessed. **NO-GO.**
