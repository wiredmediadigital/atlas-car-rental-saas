# PEVVY — Residual findings register

**Date:** 2026-12-24 (night) · **Prepared by:** Claude Code, lead integration controller
**Authority:** registration and recommendation only. **Nothing here is implemented, authorized or
deployed**, and nothing here changes a certified candidate.

Scope: every confirmed finding that is **not** closed in the Wave 2 successors
`a8335dec726c4915335d4735a4967beea394fe7b` / `533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`.

Findings A–L from the Wave 2 authorization package are **closed** except I (operational note) and
J (cosmetic); they are not repeated here.

---

## 1. Elevated for review — residual privilege issue

### R-1 · A demoted manager keeps import authority until their session expires

|              |                                                                              |
| ------------ | ---------------------------------------------------------------------------- |
| **Severity** | **MEDIUM** — raised from LOW on review                                       |
| **Boundary** | Authorization. `app.customer_import_session_claim`, `20270113100000:184-192` |
| **Status**   | CONFIRMED by reading the DDL                                                 |

**What happens.** A manager opens a customer-import session, which may run for up to **480
minutes**. They are then demoted to staff. The claim predicate checks only
`s.opened_by = p_actor` — **it never re-checks the opener's current role**. `customer_import_create`
checks `has_min_role(..., 'staff')`, which a demoted manager still satisfies. For up to eight hours
they can keep creating customers with **no phone identity and no duplicate review** — the one path
in the product that is permitted to set that rule aside.

**Why this is a privilege issue and not a timing wrinkle.** The session is the _entire_ authorization
for bypassing mandatory phone identity. Its value rests on being manager-granted. A demotion is
precisely the moment the organisation has decided that person should no longer hold manager
authority, and this is the one capability that survives the decision.

**Mitigating facts, verified:** removal from the agency stops it, and losing `aal2` stops it,
because `has_min_role` checks both. So the window is bounded to a demotion-in-place.

**No test covers demotion.** That is itself worth noting: the behaviour is unpinned either way.

**Recommended disposition — a one-predicate forward migration:**

```sql
-- inside app.customer_import_session_claim, alongside the existing predicates
and app.has_min_role(p_organization_id, 'manager')
```

**Production-release implication.** This should be fixed **before** the feature reaches production.
In staging the blast radius is synthetic data; in production it is real customer records created
outside the identity rule by someone the agency has just demoted. It is a small, well-understood
change — but it needs a migration, so it cannot ride on the current candidate without
recertification.

---

## 2. Bounded remediation proposal — public booking entitlement fails open

### R-2 · `plan_allows_public_booking` has no `public` wrapper

|              |                                                     |
| ------------ | --------------------------------------------------- |
| **Severity** | MEDIUM                                              |
| **Boundary** | Commercial entitlement. **Not** a security boundary |
| **Status**   | CONFIRMED                                           |

**What happens.** `src/features/settings/components/BookingPageCard.tsx:27` calls
`.rpc('plan_allows_public_booking', …)`. The only definition is
**`app.plan_allows_public_booking(uuid)`** (`20261113100100:133`), and `config.toml:13` exposes
`public` and `graphql_public` only — **verified live**: PostgREST answers `PGRST106`, _"Only the
following schemas are exposed: public"_. The call therefore returns `PGRST202` every time.

**Verified impact, and it is narrower than it first looks.** `fetchPlanAllows` throws, but TanStack
Query captures it, the card never renders `entitlement.error`, and `const allowed =
entitlement.data ?? true` resolves to **`true`**. So **no screen breaks** — but the plan entitlement
gate for public booking **has never once executed**. No agency has ever been shown the
_"Your current plan does not include a public booking page"_ notice, and no plan has ever prevented
the switch being turned on.

That direction is deliberate in the source — the entitlement is documented as failing open so a
paying agency cannot lose a feature to a lookup error. The defect is that it fails open
_unconditionally_, which is indistinguishable from having no gate.

**The comment at `20261113100100:118` is also wrong** and should be corrected in the same change: it
says _"Browsers use app.plan_allows_public_booking"_. Browsers cannot reach the `app` schema and
never could.

### Proposed remediation — bounded, one migration, no schema exposure

**The `app` schema is not to be exposed. Not for this, not for anything.** The fix is the wrapper
pattern `CLAUDE.md` already mandates and that `20261229100000` / `20261230100000` demonstrate:

1. A new forward migration creating `public.plan_allows_public_booking(p_organization_id uuid)`:
   - **invoker rights — never `security definer`**;
   - `set search_path = ''`;
   - body delegating to `app.plan_allows_public_booking(p_organization_id)`;
   - `revoke all … from public, anon`; `grant execute … to authenticated`, matching the existing
     `app` function's grants (`:149-150`), which already allow `authenticated`;
   - a `do $$ … $$` assertion block that refuses to apply unless invoker rights, the empty
     `search_path` and the grant shape all hold.
2. A `supabase/tests/` case asserting the wrapper exists in `public`, is **not** `security definer`,
   and is not granted to `anon`.
3. A test that the card renders the upgrade notice when the entitlement resolves `false` — the
   branch that has never executed in production.
4. **Decide the failure policy explicitly.** Keeping `?? true` means a genuine lookup failure still
   fails open. That is defensible; it should be a recorded decision rather than a side effect.

**This is a separate candidate.** It is not folded into the Wave 2 successors.

---

## 3. Confirmed residual findings

| #    | Severity | Finding                                                                                                                                                                                                                                                                                                                                                                                                                              | Boundary                                             | Disposition                                                                                            | Production implication                                                                                                                                            |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-3  | **HIGH** | **`rental_line_item_deposits` is a frozen `select l.*` view.** Created `20261201100000`, before `distance_role` (`20261203100300`) and `tax_selection_recorded` (`20261211110000`) existed, so neither is returned. `pricing.ts:349` therefore **never classifies a below-estimate distance reconciliation as a reversal**, while `app.recalculate_rental_totals` does. Totals agree; the classification the screen reports does not | Financial **presentation**. Not security, not totals | **Under separate bounded remediation** on `fix/rental-line-item-deposits-view`. Not folded into Wave 2 | **Already live in production and in the accepted Wave 1 release.** It misreports pricing classification to agencies today. Should ship as its own small candidate |
| R-4  | MEDIUM   | **CSV-imported customers are not linked to the authorization that allowed them.** The session id is claimed and null-checked but never stored on the row; the session holds only an `imported_count`. **No row cap**                                                                                                                                                                                                                 | Audit attribution                                    | Needs a nullable `customers.import_session_id` or a per-row audit event — a schema change              | Without it you cannot answer "which customers did this authorization create?" after the fact. That is the question an audit asks                                  |
| R-5  | MEDIUM   | **An agency that has ever used identity or eligibility features can never be purged.** The fail-closed hold is correctly wired into both chokepoints; **no clearance capability exists**                                                                                                                                                                                                                                             | Retention / erasure                                  | **Owner-deferred, already recorded in source.** Not a code defect                                      | **Blocks account closure** for any such agency. This becomes an erasure-request problem the moment the feature is used in production                              |
| R-6  | MEDIUM   | **A billing-restricted agency cannot flag a dangerous customer**, because `20270111100000` puts the billing gate on all three eligibility RPCs                                                                                                                                                                                                                                                                                       | Commercial vs safety policy                          | **Owner decision. Not to be changed without one**                                                      | An agency behind on payment cannot record a Do-not-rent. That is a safety consequence of a collections control                                                    |
| R-7  | LOW      | **Cross-tenant state oracle.** `customer_eligibility_reinstate` and `_transition` read and lock the customer row **before** the membership check, so the error code differs by the foreign customer's state                                                                                                                                                                                                                          | Tenant isolation, information disclosure             | Check membership first; return one error for "not found" and "not allowed"                             | Requires a guessed UUID (122 bits). Real but very low exploitability                                                                                              |
| R-8  | LOW      | **The column-level `revoke update (eligibility_state)` does nothing.** `authenticated` holds a table-level UPDATE grant that a column revoke cannot undo, and `20270113110000:156` depends on that grant. **The trigger is the only real control** — and it is sound                                                                                                                                                                 | Documentation of a control                           | Correct the comment. **Do not rely on the revoke**                                                     | Already corrected in the release documents, including the checklist step that would have had an operator verify the wrong thing                                   |
| R-9  | LOW      | **`customer_create_with_identity_decisions` is declared but unreachable** from any client — revoked from `authenticated` at `20270106100000:81` with no later re-grant                                                                                                                                                                                                                                                               | Dead surface                                         | Remove the declaration, or give it a caller                                                            | None while unreachable. It is a trap for a future reader who assumes it is callable                                                                               |
| R-10 | LOW      | **`booking_leads` pricing columns are frozen by judgement, not by trigger**                                                                                                                                                                                                                                                                                                                                                          | Data integrity                                       | Accept, or add a guard                                                                                 | A future code path could rewrite a lead's quoted price with nothing to stop it                                                                                    |
| R-11 | LOW      | **`fetchLeads` ends in a double cast** (`as unknown as LeadQueryRow[]`), discarding all checking of the select string and the embedded `vehicles` relation                                                                                                                                                                                                                                                                           | Type safety                                          | `.returns<>()` or a runtime guard                                                                      | A rename in the select string compiles and fails at runtime as `undefined`                                                                                        |
| R-12 | LOW      | **`RentalDistanceRole` omits `'correction'`**, added by `20261203101000:40`                                                                                                                                                                                                                                                                                                                                                          | Type contract                                        | Covered by the R-3 remediation                                                                         | —                                                                                                                                                                 |

## 3a. R-3 update — remediated, certified, undeployed

**`fix/rental-line-item-deposits-view` / `integration/financial-view-remediation`**, head
`36d523de5044af2524d96acd9c5fb2b07829cc1c`, based on the certified Wave 2 application successor.
Certified at `335162fd7e7ed6aad091ad33c2dac47f0be117c6`: **CI 11/11, 324 files / 6,530 tests, 0
failed, 0 pending, 0 todo.** Independently reviewed by a different reviewer than the implementer —
**verdict: would certify, no CRITICAL, no HIGH.** Two LOW review findings were fixed rather than
registered. **Neither Wave 2 candidate was touched. No deployment is authorized and none occurred.**

Full detail: `PEVVY_FINANCIAL_VIEW_REMEDIATION_20261224.md`.

**R-12 (`RentalDistanceRole` missing `'correction'`) is closed by the same change.**

### R-3a · The same defect had a second half I had missed

`app.recalculate_rental_totals` excludes **both** `'reconciliation'` and `'correction'` from the
discount bucket. `pricing.ts` named only `'reconciliation'`, so a negative `correction` line would
have been misclassified as a discount **even after the view was fixed**. Verified against
`20261211110000` directly. Both roles are now named.

### New, found by the independent review — registered, NOT fixed

| #    | Severity | Finding                                                                                                                                                                                                                                       | Why it is out of scope here                                                                                               |
| ---- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| R-16 | LOW      | **Reversal of a discount diverges.** The reversal line is positive; the books net it against `discount_minor`, the screen leaves the discount at full value and puts the reversal into extras. **Totals agree, the discount figure does not** | Pre-existing, independent of the frozen view. Same class as R-3 but a different mechanism                                 |
| R-17 | INFO     | **Reversal lines of positive originals** go to the screen's reversal bucket while the books fold them into extras or subtotal                                                                                                                 | Documented as deliberate in `quoteFromLines`. Flagged because it is not literally "the same classification"               |
| R-18 | LOW      | **`public.rental_board_deposits` is structurally the same hazard** — `b.*` over `public.rental_board`. Currently safe only because `rental_board`'s last definition precedes it; extend that table and this view silently lags                | Found by the collateral sweep. Scope was deliberately not widened                                                         |
| R-19 | INFO     | **PGlite cannot reproduce Supabase's default grants**, so the vitest posture test is close to vacuous for the "a drop reinstates ALL" scenario                                                                                                | The real proof is the in-migration assertion on the hosted push. That assertion was **hardened** in response, not relaxed |

## 4. New findings from the read-only staging preflight

| #    | Severity                | Finding                                                                                                                                                                                              | Disposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R-13 | MEDIUM (operational)    | **Only 7 of 11 Edge Functions are deployed on staging.** `account-closure`, `account-closure-notice`, `gps-provider` and `customer-phone-identity` are absent. Only the last was previously recorded | Three of the four were **unrecorded**. `account-closure*` being absent is consistent with the nightly job targeting production. **`gps-provider` has simply never been deployed to staging.** Checked: the Wave 2 owner UAT guide contains **no** GPS or tracking scenario, so this does **not** block Wave 2 UAT — but any future tracking scenario on staging would fail with "could not reach the server" until it is deployed. Release documents should stop implying staging runs ten functions                                                                                                                   |
| R-14 | MEDIUM (infrastructure) | **The database network restriction is `0.0.0.0/0` and `::/0`** — open to the world — and **SSL enforcement on the database is off**                                                                  | Pre-existing, applied 2026-11-17, not a Wave 2 change. **CORRECTED 2026-12-25:** an earlier version of this row said Data API isolation "must never be described as containment" because Edge Functions bypass PostgREST. That premise was false - all eleven reach the database through PostgREST, so isolation **does** contain them. What remains true, and is the actual content of this finding, is the direct-connection path: turning PostgREST off leaves a direct PostgreSQL path open from any address, unforced onto TLS. Narrowing the CIDR list is an owner decision and **no change is authorized here** |
| R-15 | INFO                    | **`pitr_enabled` is false**; recovery granularity is the daily 07:29 UTC physical backup                                                                                                             | Schedule release windows shortly after a fresh backup. Storage objects, Edge Functions and Auth configuration are **not** covered by a database backup at all                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

## 5. Evidence gaps — not findings, but not closed either

| #   | Gap                                                       | Why it is open                                                                                                                                                                                     |
| --- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G-1 | **Deposit availability for existing reservations**        | Needs `app.rental_deposit_position`, which requires arbitrary SQL this workspace cannot reach. The exact read-only statement is in the preflight §1. **No local reimplementation was substituted** |
| G-2 | **Owner-role `BYPASSRLS` for the two `FORCE RLS` tables** | Same cause. Statement in preflight §2. Fail-closed if wrong                                                                                                                                        |
| G-3 | **Stripe sandbox endpoint and delivery state**            | No Stripe access from this workspace. Owner-attested only                                                                                                                                          |
| G-4 | **Auth restrictions and TOTP enforcement**                | Owner-attested via `SUPABASE_TOTP_ENABLED_FOR`; the dashboard was not observed                                                                                                                     |

## 6. Explicitly NOT done

No commercial policy was created or changed. No retention or legal-hold clearance model was
designed. The billing-restricted eligibility policy (R-6) was **not** altered. Each of those
requires an owner decision first, and inventing one was out of scope.
