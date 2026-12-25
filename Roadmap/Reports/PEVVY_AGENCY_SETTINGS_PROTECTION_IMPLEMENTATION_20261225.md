# PEVVY — Agency Settings Reorganization & Protection Lifecycle: implementation report

**Date:** 2026-12-25 · **Prepared by:** Claude Code, lead integration controller
**Branch:** `integration/agency-settings-protection` · **Base:** `a8335dec726c4915335d4735a4967beea394fe7b`
**Worktree:** `E:\pevvy-agency-settings`

> **STATUS: IMPLEMENTED. NOT YET CERTIFIED, NOT REVIEWED, NOT DEPLOYED, NOT ACCEPTED.**
>
> This report records what was built and what was measured **by the tracks**. The lead's own clean
> integrated run, the independent review of the integrated candidate, the test-inventory
> reconciliation and remote CI certification are **still outstanding**, and nothing below may be
> read as any of them. **No deployment of any kind is authorized by the directive that opened this
> programme, and none has occurred.**

---

## 1. Commits — verified against the repository, not taken on report

| | Commit | Track |
| --- | --- | --- |
| 1 | `1ebabeb` | A — group agency settings, split rental operations out of contract terms |
| 2 | `c8be8e0` | A — name what is wrong with a rejected deposit amount |
| 3 | `65cc276` | C — record the customer protection decision at hand-over |
| 4 | `41f08c3` | C — say what an extension does to the customer's cover |
| 5 | `b551466` | B — configure protection packages and record the decision |
| 6 | `74e2e7e` | B — let a handover be quoted before the customer has answered |
| 7 | `57c312f` | C — assert the protection payload whole, drop a stale comment |

Every commit was staged by explicit path. No track ran `git add -A`; the three disjoint file sets
never mixed, which was checked rather than assumed.

### A reporting defect worth naming: two commit identifiers were reported that do not exist

**Track C reported `4cd4b02` and `fd3e7b4`. Neither is a valid object in the repository.** The real
commits are **`41f08c3`** and **`57c312f`**, and in both cases the *contents* matched the report
exactly — 3 files / +206/−1, and 4 files / +54/−34 respectively. So the work is accurate and the
labels are not.

This is recorded rather than waved through because **the exact SHA is the unit of authorization in
this programme.** The owner's Wave 2 release is authorized by two exact forty-character SHAs, and
the standing rule is that a correction changing a candidate SHA forces recertification. A handback
that names a commit which does not exist is the same class of error as a test asserting a
superseded string: the content is fine, the identifier lies, and anything downstream that trusts
the identifier is wrong.

**Every SHA in this report was read from `git log` and `git cat-file`, not copied from a handback.**

--- | --- | --- |
| 1 | `1ebabeb` | A — group agency settings, split rental operations out of contract terms |
| 2 | `c8be8e0` | A — name what is wrong with a rejected deposit amount |
| 3 | `65cc276` | C — record the customer protection decision at hand-over |
| 4 | `41f08c3` | C — say what an extension does to the customer's cover |
| 5 | `b551466` | B — configure protection packages and record the decision |
| 6 | `74e2e7e` | B — let a handover be quoted before the customer has answered |

Every commit was staged by explicit path. No track ran `git add -A`; the three disjoint file sets
never mixed. **One reporting slip:** Track C reported commit `4cd4b02`, which does not exist; the
real commit is `41f08c3`, whose contents match what was described exactly (3 files, +206/−1).
Content verified, label wrong.

---

## 2. What was built

### Settings reorganization (Track A)

Four groups — **Agency** / **Rental operations** / **Preferences & security** / **Administration**.
Taxes, Optional products and Rental policies became their own pages. `SettingsPage.tsx` went
**588 → 251 lines** as pure composition; the largest new file is 355. Section identity moved from
three duplicated places into one table-driven `sections.ts`.

**All seven contractual clause fields stay under Contract terms**, whose "Policies" card is renamed
**"Contractual policy clauses"**. Rental policies holds the Wave 2 default deposit and nothing else.
`app.bump_terms_version()` fires only on those seven columns, so a Rental policies save writes
`default_deposit_minor` alone and creates no terms version — **pinned by an executable test**, not
left to convention.

All nine legacy deep links still resolve; an unknown hash still falls back to General.

### Protection configuration and enforcement (Track B)

Additive, all nullable, on the **existing** `optional_products` catalogue — no second product table,
no parallel financial engine: `package_group`, `protection_classification`, `customer_excess_minor`,
`coverage_conditions`, `coverage_exclusions`, `display_order`, `offered_at_checkout`. A non-null
classification is constrained to require `lifecycle_class = 'full_duration_protection'`.

`public.optional_product_vehicles` carries vehicle applicability; **no rows means the whole fleet**,
which is never written out. RLS select-only to members, no write grant, every write through a
`security definer` RPC.

On `public.rentals`: `protection_decision` (`accepted` | `declined` | `not_applicable` |
`not_recorded`, defaulting to `not_recorded`), plus `_at`, `_by`, `protection_package_id` and
`protection_terms`. No column-level UPDATE grant to `authenticated`, plus a guard trigger.

Migration **`20270117100000`** alone. `20270114100000`, `20270115100000` and `20270116100000` remain
untouched. **Every change to an existing function used `pg_get_functiondef` + `replace` +
abort-on-no-match**; no earlier body was re-issued, so no later patch was discarded.

### Checkout decision and lifecycle (Track C)

A dedicated Vehicle protection section in the handover dialog, between condition notes and the
early-handover block. **Unset by default**, `submit()` refuses while null, footer disabled. Not a
checkbox — a checkbox cannot express three states and an unticked box is a silent decline. It
discloses the agreed daily rate, duration, charge, per-component taxes, customer excess and cover
terms, and states in words that the record carries the staff member and the server clock and **is
not a customer signature**.

`'insurance'` removed from `ADDABLE_CHARGE_KINDS`, which closes the generic custom-charge route to
protection entirely. The picker withholds protection once the vehicle is out.

Extension previews now report the decision in all four states and never re-ask it.

---

## 3. The four defects found that nobody asked us to look for

**1. A false statement on a customer-facing quote.** `HandoverDialog.tsx:966-971` printed
`Protection: declined` whenever the accepted flag was falsy — so for a rental that was **never
offered** protection, the desk read "declined" aloud to the customer. Fixed across four states.

**2. Five unmapped refusal sentences, one hidden by its own test.** The owner's reported
RNT-2026-00029 message was the generic SQLSTATE `23514` fallback: the database says *"Protection
must be accepted before rental commencement"* while `errors.ts` looked for *"can only be
selected"*. Four more were unmapped the same way. Worse, when `20261224100000` rewrote the removal
message, **`errors.test.ts` kept asserting the old string, so the suite passed green over a live
defect.** All five now mapped, the test corrected.

**3. A latent picker bug.** The rental-period banner read `products.data[0]` blindly; on an active
rental that asked the server about protection, failed, and made the banner vanish unexplained.

**4. A manual insurance charge can never post, and never could.** `app.capture_optional_product_line`
assigns `v_is_extension` only in its catalogue branch, so the manual path violates a NOT NULL
constraint. The existing suite only exercised it on a commenced rental, where an earlier guard
refuses first and the insert is never reached. **Pre-existing, not fixed** — that function carries
corrections from three later migrations and the manual path is outside this programme — but
characterised in a test so a future repair fails loudly.

---

## 4. The release-blocking defect, and why the first fix was not enough

**Recording a decision invalidated every outstanding amendment quote.**
`app.r4_rental_fingerprint` hashes `to_jsonb(r)` — the entire `rentals` row — and the decision
columns live on that row. Recording one moved the fingerprint, so `rental_early_handover_confirm`
and `rental_extension_confirm` refused with `40001`. It did not self-heal: the timestamp stamps on
every call, so each retry moved the row again.

**A second cause was found during the fix that the analysis had missed.** Excluding the five
decision columns was not sufficient, because `rentals_set_updated_at` bumps `updated_at` on the
decision write and that column is in the same hash. `updated_at` is excluded too — and that
exclusion loses nothing, because `to_jsonb(r)` already hashes every other column, so a mirror of
"something on this row changed" adds no detection power and can only produce false positives.

**What stays hashed, deliberately:** accepting protection posts a rental line, and the `lines` term
hashes each line with `to_jsonb(op)` of its attribution row. **Selling protection still invalidates
a quote** — correctly, because the money changed. A decline moves no money and now moves no
fingerprint.

The patch asserts the replacement landed, asserts both new markers are present, **and asserts
`lines.facts`, `documents.facts`, `settlement.facts`, `assignments.facts` and `to_jsonb(op)` all
survive** before executing. That last check is what stops a future edit silently gutting tamper
detection.

### A second ordering defect, rejected rather than relayed

The checkout guard also fired inside `rental_early_handover_preview`, which simulates the whole
handover in a rollback subtransaction. The proposal was to relay "record the decision, then
preview" to the frontend as an ordering constraint. **That was refused**, for two reasons:

1. **A quote is not a handover.** Demanding a recorded decision in order to *simulate* one confuses
   the quote with the act it quotes.
2. **It would record decisions for handovers that never happen.** The only way to satisfy it is to
   write the decision when the dropdown changes, leaving rentals carrying a customer's recorded
   decision — with a staff name and a server timestamp against it — for an abandoned handover. The
   directive requires *"the actual customer decision"*. That would not be one.

Instead the guard is exempt inside the simulation only, through a transaction-local marker set on
the simulating statement and nowhere else. The migration **asserts that the confirmation path does
not carry the marker**, so the real transition can never be exempt.

---


## 4a. Independent review of the integrated candidate, and what it found

Two independent reviewers inspected the **integrated** candidate at `57c312f` — not individual
tracks, as §15 requires. Neither wrote any of the code. Both were read-only and barred from running
tests, so the verification measurement in flight was not disturbed.

**Both independently found the same critical defect, from different directions.** That agreement is
the strongest signal in this report.

### What they found

| | Finding | Disposition |
| --- | --- | --- |
| **CRITICAL** | Early handover with accepted protection **committed the charge and then refused the handover**. The client posted the protection line before confirming the quote; the line moved the fingerprint; the confirm raised `40001`. The retry was poisoned, because queries invalidated only on success | **FIXED** — `848ff3e`, server-side |
| **HIGH** | The **protection decision was forgeable on a write path the guards did not cover**. The migration's own assertion block exercised one privilege three times and never the one that mattered, so it read as proof of something it did not prove. Mechanism withheld: the same shape is still live elsewhere | **FIXED** — `be5b38d` |
| **HIGH** | **The extension preview told the desk the opposite of the truth** — it sent no protection field at all, so the dialog printed *"this extension adds no cover"* directly above a line it labelled "Vehicle protection" and charged for | **FIXED** — `be5b38d` |
| **HIGH** | **Nothing in the product could configure the new columns**, so `offered_at_checkout` could never be set and the database guard was permanently inert | **FIXED** — Track A, see §4b. **This was the lead's error**, not a track's |
| **HIGH** | **The disclosed charge was not the charge the server would post** | **FIXED** — `05de126`; the browser-side money arithmetic is deleted |
| **MEDIUM** | A manager's authorized correction **silently erased the decision** | **FIXED** — `02b53ed`. See below: this was a directive violation, not a polish item |
| **MEDIUM** | A transient catalogue read failure could write a **permanent false "none offered"** | **FIXED** — `05de126`, now fails closed |
| **MEDIUM** | The recorded decision was never shown back; `protection_terms` was write-only data | **FIXED** — `05de126` |
| **MEDIUM** | Single-column FK on `protection_package_id` accepted another agency's product id | **FIXED** — `02b53ed`, composite key |
| **MEDIUM** | The "second lock" omitted `protection_package_id`, the column it most needed | **FIXED** — `be5b38d` |
| **MEDIUM** | Mutual exclusion injected ahead of the closed-rental check — wrong sentence, right refusal | **FIXED** — `be5b38d` |

### A finding the lead had mis-framed

M4 — the manager correction erasing the decision — was put to a track as *"say what you
recommend, because I need to put it to the owner"*. On re-reading the directive that was wrong.
**§10 says, in terms:**

> *"Preserve legitimate financial corrections through existing audited credit and invoice workflows
> **without allowing those corrections to rewrite the protection decision**."*

A correction taking `accepted → not_recorded` and nulling the actor, timestamp, package and terms
**is** a correction rewriting the decision. It was a requirements gap, not a judgement call, and it
was built rather than escalated: an append-only `rental_protection_decision_events` table, written
from the two existing choke points, with UPDATE and DELETE refused by a guard rather than merely
discouraged.

### What the reviews cleared, stated plainly rather than padded

Both reviewers attacked the **amendment-fingerprint exclusion** and the **simulation marker** and
**neither could break either.** The `app` schema boundary is clean — no `app` function granted to
`authenticated` or `anon`, `config.toml` untouched, no new `public` wrapper leaking `app`
capability. Patch anchors were traced through the whole lineage and match the **live** function
bodies, not the originals. All seven clause fields and their document ordering are unchanged;
`app.bump_terms_version` still fires only on those seven, so a deposit save creates no terms
version. The frozen-price and tax-snapshot machinery is undisturbed. No RLS policy, grant or
boundary moved. **No test was weakened to make a gate pass** — exactly one existing test changed
and it was a rename with byte-identical assertions.

One reviewer singled out `errors.test.ts` as genuinely good work rather than a restatement: it
globs the migration tree, extracts every protection refusal carrying a SQLSTATE, and fails if any
maps to a generic fallback — a structural fix for a defect class that had already recurred three
times in this file.

### One observation worth carrying forward

The simulation marker is **the first GUC in this codebase used as an exemption that fails *open*
when present**; every sibling marker fails *closed* when absent. Nothing exploits that today, and
the migration asserts the confirmation path does not carry it. But it means the blast radius of any
future way to set a GUC now includes a checkout gate. **Recorded as a standing consideration, not
a defect.**

### A reporting defect that recurred

One track reported commit identifiers that do not exist **three times** — `4cd4b02`, `fd3e7b4` and
`82c5f5c`. The real commits are `41f08c3`, `57c312f` and `05de126`, and the contents matched the
descriptions every time. Content accurate, identifier wrong, consistently. **Every SHA in this
report was read from `git`.**

## 5. Historical compatibility — what the backfill does

| Rentals | Decision |
| --- | --- |
| Exactly one non-reversed, non-extension protection attribution row | **`accepted`**, with package and frozen terms |
| Two or more | **`accepted`**, `protection_package_id` **NULL**, `protection_terms` **NULL** |
| The 6 rentals carrying 9 legacy `kind='insurance'` lines with no attribution row | **`not_recorded`** |
| Everything else | **`not_recorded`** |
| | **`declined` 0 · `not_applicable` 0**, enforced by a migration assertion |

The three staging rentals holding two live protection lines land in the second row: acceptance is
not in doubt, which package is — directly readable as `protection_decision = 'accepted' and
protection_package_id is null`. Not an arbitrary pick, and not silent.

**Extension rows are excluded from the count.** They share the protection lifecycle, and counting
them would read an extended rental as multi-protection. That was a real bug the tests caught.

**Nothing is fabricated.** No acceptance, timestamp, acknowledgement, coverage term or signature is
invented, and absence is never read as a decline.

---

## 6. What is NOT done

| | |
| --- | --- |
| **Lead's clean integrated run** | **OUTSTANDING.** Track B measured 329 files / 6627 tests / 0 failures; that is a track's measurement taken in a shared worktree, not the certification run |
| **`scripts/test-baseline.json`** | **UNTOUCHED, deliberately.** No track was permitted to edit it. The lead reconciles it from a clean run |
| **Independent review** | **NOT STARTED.** §15 requires review of the integrated candidate, not of individual tracks |
| **Remote CI certification** | **NOT RUN.** `integration/**` triggers `verify.yml` and nothing in it deploys |
| **Guarded staging build** | Fails locally with `approved-staging-url-required` / `browser-publishable-key-required` — **environmental.** `staging-build-guard.mjs` reads `VITE_SUPABASE_URL` and a publishable key from the environment, and no worktree here has an `.env.local`; the certified Wave 2 candidate fails the same guard identically. CI holds these as repository variables |
| **Browser verification, screenshots** | **NOT DONE** |
| **Deployment of any kind** | **NOT AUTHORIZED, NOT PERFORMED** |

### Residual findings carried forward

1. **Free-text protection is still possible.** `rental_add_charge` accepts any kind but
   `base_rental`/`distance`, so a `kind='other'` line described as "Full Protection" escapes the
   lifecycle. Refusing on description text would misfire on legitimate charges and be trivially
   reworded. The half that **can** be closed honestly was closed: a catalogue product carrying a
   protection classification must now be in the protection lifecycle.
2. **The manual `kind='insurance'` path is broken and always has been** (§3.4). Pre-existing,
   characterised, not fixed.
3. **A migration applied between a preview and its confirmation invalidates in-flight quotes**,
   since the backfill touches `rentals`. Self-healing: 15-minute expiry, one use, refresh.

---

## 7. Wave 2 is untouched throughout

| | |
| --- | --- |
| `a8335dec726c4915335d4735a4967beea394fe7b` | **UNCHANGED**, clean |
| `533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d` | **UNCHANGED**, clean |
| `36d523de5044af2524d96acd9c5fb2b07829cc1c` | **UNCHANGED**, clean |
| `origin/staging` | **`8fcc1aca481f5c697229f3020550224a174f1434`** |
| Staging migration ledger | **220**, no hosted mutation |

This programme is third in the delivery sequence, behind Wave 2 acceptance and the separately
authorized registered remediations. Nothing here may be deployed before them.
