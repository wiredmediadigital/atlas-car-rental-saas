# PEVVY — Protection lifecycle: existing architecture and historical compatibility findings

**Date:** 2026-12-25 · **Prepared by:** Claude Code, lead integration controller
**Programme:** Agency Settings Reorganization & Protection Lifecycle
**Branch:** `integration/agency-settings-protection`, based on `a8335dec726c4915335d4735a4967beea394fe7b`

**Development only. No staging or production deployment is authorized by the directive that opened
this programme, and none has occurred.** The staging queries recorded below are **read-only
SELECTs** run through the Supabase CLI's own authenticated connection against
`yeklucfthspvejlkffln`. No row was written.

---

## 1. The headline — protection already exists, and the owner was right about the error

Two findings shaped the whole design.

**Protection is not missing. It is an optional-product lifecycle.** `optional_products.lifecycle_class`
takes exactly `'standard'` or `'full_duration_protection'`, is bound to `charge_kind = 'insurance'`
and forced to `pricing_basis = 'per_day'` by table CHECK constraints
(`20261214100000_mp026_dr_d_optional_products.sql:10, :24-29`). **Six** later migrations extend the
lifecycle, not four as first thought — the two that were missed are
`20261220100000_..._repriced_product_extension.sql` and, critically,
`20261225100000_..._commitment_survives_completion.sql`, which defines the *current* removal
boundary. **A plan built on the first four would have had the commitment rule wrong.**

**The owner's instinct about RNT-2026-00029 was correct: the refusal is legitimate, the
presentation is not.** The cause is exact, and verified against source:

| | |
| --- | --- |
| What fires | `raise exception 'Protection must be accepted before rental commencement.' using errcode = '23514'` |
| Where | `20261214100000:655` (posting) and `:946` (preview), condition replaced by `20261224100000:46-52` and `:107-113` |
| Why it is generic | `src/lib/supabase/errors.ts:99` matches `protection can only be selected before rental commencement`. The database says **"must be accepted"**. No match, so the SQLSTATE `23514` fallback answers: *"Some of the values entered are not valid. Check the highlighted fields."* |

**A second instance of the same defect was found, and it is worse.** `20261224100000:149` rewrote
the removal refusal to *"Full-duration protection is locked after the vehicle has been handed
over."* while the regex still expects *"locked after rental commencement"*. So the removal message
is **also** unmapped — **and `src/lib/supabase/errors.test.ts:150` still asserts the old string, so
the test suite passes green over a live defect.** The false confidence is the more serious half.

Three things are wrong and **none of them is the refusal**: the message is unmapped, its wording is
stale relative to the rule it now enforces, and the UI offers the action at all rather than
explaining it. The rule itself must not be relaxed to silence the error.

---

## 2. What the data model can and cannot distinguish today

**There is no column, anywhere, that records a protection decision.** The migration tree was
searched for `declin*`, `waiver`, `opted_out`, `not_offered`, `protection_decision`: every hit is
unrelated. The only decision-shaped value in the codebase is a *derived* `'protection_accepted'`
boolean in `rental_early_handover_preview` (`20261218100000:467-469`), which is literally
`EXISTS(non-reversed protection fact)` — presence, not a decision.

| Observable state | What it actually proves |
| --- | --- |
| A non-reversed protection attribution row | Protection **was accepted**, at a known price, tax version set and service period. Unambiguous |
| A reversed one | Accepted, then removed before handover, or corrected by a manager |
| A `kind='insurance'` line with **no** attribution row | A legacy charge predating `20261214100000`. Price basis, duration and tax attribution were never captured |
| **No protection line at all** | **Indistinguishable between declined, not offered, and never recorded** |

In this codebase "declined" has only ever meant *absent* — the test named *"preserves declined
protection through extension"* asserts `count(*) = 0`.

---

## 3. Measured against real staging data — and it changed the design twice

These figures are why two planned rules were abandoned before a line was written.

### 3.1 Three rentals already hold TWO live protection lines

| Status of the multi-protection rentals | Count |
| --- | --- |
| `completed` | **2** |
| `reserved` | 1 |

Today's model only forbids the *same* `product_id` twice on a rental
(`20261214100000:719-725`), so two *different* protection products coexist legally.

**The two completed ones are locked.** `app.guard_optional_product_reversal`, as patched by
`20261225100000:41-52`, refuses to reverse a protection line on any rental in `{active,
completed}`. There is no actor — manager, administrator or otherwise — who can remove either line.

**Consequence, which is decisive:** a retroactive uniqueness constraint on "one live protection per
rental" would be **unsatisfiable on existing data**. No legal operation would make those rentals
conform. **Mutual exclusion is therefore a posting-time refusal on new selections only** — no table
constraint, no `not valid` constraint, no backfill, no retroactive validation. Existing
multi-protection rentals must keep loading, invoicing, extending and completing exactly as today.

### 3.2 Nine legacy insurance lines carry no attribution row

| | |
| --- | --- |
| Legacy `kind='insurance'` lines with no attribution row | **9** |
| Rentals affected | **6** |

The system already knows this class exists and refuses to extend or reprice such a rental
(`20261214100000:553-565`, `20261215100000:70-78`). **These must remain "decision not recorded".**
They cannot honestly be called accepted, because the price basis, duration and tax attribution were
never captured — which is precisely why the amendment paths refuse them.

---

## 4. The backfill rules that follow, and they are not negotiable

Per the owner: *"Historical rentals without an explicit recorded decision must not automatically
become declined"* and *"Do not fabricate acceptance, timestamps, customer acknowledgements,
coverage terms or signatures."*

| Rule | |
| --- | --- |
| **`accepted`** | **Only** where a rental has exactly one non-reversed protection attribution row |
| **`declined`** | **Never** backfilled. Absence is ambiguous between declined, not offered and not recorded, and the data retains nothing that separates them |
| **Legacy insurance lines** | **Not recorded.** Never accepted |
| **Multi-protection rentals** | Must not be forced into a single-selection shape, and must not silently become `accepted` pointing at an arbitrary one of two lines |
| **Default for every pre-existing row** | **Not recorded** |

Any new decision column must carry a distinct *no decision recorded* state and must **not** be
back-derived from the absence of a line.

---

## 5. Enforcement boundary as it stands

**Can protection be added after checkout today? No — through every path checked.** The posting RPC,
the preview RPC, the create-with-products RPC, the generic `rental_add_charge` free-text path (via
the capture trigger), a direct PostgREST insert into `rental_line_items` (via the same trigger),
amendments and extensions (which can only extend an existing selection, never introduce one), early
handover (reprice only), manager correction (reversal only), imports (none touch charges) and
booking conversion (creates `draft`/`reserved`, so not yet locked).

Writes are structurally contained: `optional_products`, `optional_product_taxes` and
`rental_line_item_optional_products` grant **`select` only** to `authenticated`, with no insert,
update or delete grant or policy. Every write goes through a `security definer` RPC or trigger.

**One real residual gap.** Nothing prevents an agency selling protection *as prose* under a
non-insurance `charge_kind` — a `kind='other'`, `lifecycle_class='standard'` product named "Full
Protection" passes every constraint and can be posted at any time on an active rental, invisible to
the protection lifecycle: no attribution row, no commitment, freely reversible. Closing this
without over-reaching into legitimate custom charges is being attempted; **if it cannot be done
honestly it will be recorded as a residual finding rather than half-done.**

---

## 6. A trap recorded so the next migration does not fall into it

**Six migrations in this lineage patch functions by `pg_get_functiondef` + `replace` + `EXECUTE`,
each with an assertion that aborts on a non-match.** `rental_add_optional_product`,
`app.capture_optional_product_line`, `rental_optional_product_preview` and
`app.reprice_optional_products_before_commencement` each carry patches from two or three separate
migrations.

**Any new migration that `create or replace`s one of these from the `20261214100000` text silently
discards every later patch — including the commitment rules that protect handed-over rentals.** New
work must follow the same patch-and-assert pattern, or reconstruct the full current body. This is
the single highest-risk item in the programme.

---

## 7. What must not be disturbed

1. The attribution row is append-only; its frozen facts are never rewritten — including the
   prospective service start assigned to a past-scheduled reserved selection.
2. `app.optional_product_frozen_snapshot` must keep suppressing tax-version re-resolution for
   extension and reprice lines, so re-versioning a tax cannot move money on an already-sold product.
3. `rental_line_items_insert` RLS: reversal stays manager-only, or cancelled-rental settlement.
4. The three `app.r4_*_verified` transaction-local markers are set only after actor, expiry,
   one-use and fingerprint checks. Any new path that sets them weakens every guard they exempt.
5. The `security definer` grant tightness — the internal `app.*` functions stay revoked from
   `authenticated`.
6. **Deposits remain independent of protection.** Nothing links them today. "Take protection, pay a
   smaller deposit" would be new commercial policy and is **not approved**.

---

## 8. Status

| | |
| --- | --- |
| Implementation | **IN PROGRESS** on `integration/agency-settings-protection` |
| Deployment | **NONE AUTHORIZED, NONE PERFORMED** |
| Wave 2 candidates | **UNTOUCHED** — `a8335de…`, `533bd66…`, `36d523d…` all verified clean |
| Migration identifiers | new work starts at **`20270117100000`**; `…14`, `…15`, `…16` reserved |

Nothing in this document is owner acceptance, certification or a deployment authorization.
