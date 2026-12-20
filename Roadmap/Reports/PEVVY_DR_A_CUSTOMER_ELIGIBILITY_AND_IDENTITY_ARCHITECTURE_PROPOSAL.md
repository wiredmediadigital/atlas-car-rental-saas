# DR-A Customer Eligibility and Identity Resolution — Architecture Proposal

**Planning only. DR-A implementation is not authorized by this document.**

This proposal is grounded in a read-only audit of what the customer domain actually does today. The
audit changed the shape of the work in three material places, so the findings precede the design
rather than following it. Read alongside
`PEVVY_DR_A_COMMERCIAL_POLICY_DECISION_REGISTER.md`, which carries the outstanding commercial
decisions.

## 2026-12-19 — Findings and proposed architecture

**Planning only. Nothing implemented, nothing authorized.** The audit changed the shape of this
proposal in three places, so the findings come first.

### What the audit established, with consequences

**1. The matcher already exists.** `public.find_customer_duplicates(p_organization_id, p_email,
p_phone, p_documents, p_exclude_customer_id)` — `supabase/migrations/20260814120100_customer_read_models.sql:253` —
already does tenant-checked matching on documents (strong), email (weak) and phone (weak, ≥6 digits),
opening with `if not app.is_org_member(...) then raise 42501`. **DR-A does not need a new matcher.
It needs this one to become decisive on the paths that matter.**

**2. Its strong branch is dead code in production.** No caller anywhere passes `p_documents` — a grep
of `src/` for `documents={` returns zero hits, and `DuplicateProbe.documents` defaults to `[]`. So
`match_strength` is **always** `'weak'` today and the decisive document branch has never run.

**3. The conversion path has no duplicate detection at all**, and `convert_booking_lead`
unconditionally inserts. Verbatim from `20261211120000_mp026_dr_b3_tax_document_integration.sql:105`:
there is **no `select` against `public.customers` anywhere in the function**, no `on conflict`, no
`p_customer_id` parameter, and no branch that reuses a row. The only thing between a repeat customer
and a duplicate record is the UI, and the UI does not probe on this path.

**4. The gate cannot live in an RPC.** Exactly **one** server-side function inserts into
`public.customers` — `convert_booking_lead`. Every other creation and update path is a **direct
PostgREST write from the browser** under the `customers_*` RLS policies: the standard create and edit
forms, notes updates, archive/restore/delete, the communications module's reminder-preference write,
and the sequential CSV import. **There is no RPC to hook a gate into.** A rule that must hold for all
customer creation has to be an INSERT trigger on `public.customers`. The same is true one layer up:
`rentals_insert` permits a direct insert by any staff member with a second factor, so the eligibility
gate on rentals must also be a trigger, with the RPCs raising the friendly sentence first.

**5. Telephone uniqueness does not exist, and that is a decision, not an oversight.**
`20260814120100_customer_read_models.sql:249` says it outright: *"Contact details are a warning, not a
bar — families and companies legitimately share a phone number."* The only `UNIQUE` on `customers` is
`customers_tenant_key (id, organization_id)`; `customers_phone_idx` is a plain btree. **A hard
telephone uniqueness constraint would contradict a documented product decision and is not proposed.**

**6. There is already a hard identity anchor, and it is not the telephone.**
`customer_documents_unique_number_idx` on `(organization_id, document_type,
coalesce(issuing_country,'~~'), document_number_normalized)` — and its rationale says it
*"deliberately spans archived customers too."* That is the strongest identity key PEVVY has, it is
per-agency, and archiving cannot shake it off. **DR-A should hang its strong matching on this**, which
also means fixing finding 2.

**7. E.164 collides with an existing, reasoned decision.** `customers.phone_normalized` is a
generated column doing `regexp_replace(coalesce(phone,''),'[^0-9]','','g')` — **digits only, never
E.164**, and only over `phone`, never `secondary_phone`. There is no phone library in `package.json`.
`src/features/customers/identity.ts:32–38` states why: *"guessing a country code would corrupt more
numbers than it would tidy."* That reasoning is sound and the directive agrees with it — "do not
blindly apply the agency's country calling code when the country context is ambiguous."

The resolution is not to overturn it but to notice that **E.164 needs a country context, and mandatory
telephone with a country selector supplies one for new data only.** So: capture and store E.164
alongside the existing digits-only column for records created with a known country context; match on
E.164 when both sides have it, and fall back to the digits-only key otherwise. Legacy rows are never
retroactively "upgraded" by guessing. This is a dual-key matcher, and it is honest about which rows it
can be confident on.

### Consequences the audit surfaced that nobody asked about

- **`created_by` is never written by any customer path.** The column has no default and no trigger;
  `toRow` omits it and `convert_booking_lead` omits it. Customer-record provenance is unrecorded,
  which weakens any eligibility audit built on top. `app.set_created_by()` already exists and is used
  on other tables.
- **Conversion creates no `customer_documents` row**, so a converted lead can never become a
  strong-match candidate later. The defect compounds itself.
- **The name split is lossy.** It splits on the *last* space, so "Maria del Carmen Lopez" becomes
  first `Maria del Carmen`; a single-token name gets `last_name = NULL`. Two conversions of the same
  person who typed their name differently differ even in `display_name`.
- **Two different leads from the same person convert concurrently with no contention.** The only lock
  is `booking_leads FOR UPDATE`, which serialises two conversions *of the same lead* and nothing else.
  No advisory lock is reachable from this function. Any duplicate guard must take a lock keyed on the
  identity, not the lead — `app.lock_driver_commitment` is the existing pattern.
- **A new refusal sentence needs an error mapping** or it is mis-reported.
  `src/lib/supabase/errors.ts:239–263` already special-cases this function's messages, noting that
  without the mapping a 42501 surfaces as "You do not have permission to do that" and sends staff to
  the wrong place. Note also that `customer_documents_unique` has **no** friendly mapping today — a
  pre-existing UX defect worth fixing alongside.
- **The CSV import pre-loads existing document keys with `.limit(5000)`**, so an agency past that
  number silently loses collision warnings for the overflow.

### The shape of the proposal

**Eligibility** is a per-agency customer state — `can_rent`, `flagged`, `restricted`, `do_not_rent` —
with an append-only history, a mandatory reason, an optional end date, and explicit reinstatement.
The enforcement template already exists and is tested: `public.vehicle_take_off_road` /
`vehicle_return_to_service` (`20261125130000`) — definer, pinned search path, `select … for update`,
`has_min_role(org,'manager')`, a mandatory reason, refusal when already restricted, a paired release
action, and a write guard that refuses direct PostgREST writes. **Point that pattern at customers;
do not copy its vehicle semantics.**

**Identity resolution** extends `find_customer_duplicates` rather than replacing it: pass documents so
the strong branch lives, add the E.164 key as a second weak signal beside the digits-only one, and
return enough evidence for staff to decide. The decision stays with staff — the existing design note
is right that *"deciding they are one person is a judgement a member of staff makes with the customer
in front of them."* What changes is that on the conversion path an **unresolved** match blocks rather
than merely warns.

**Enforcement** is two triggers and a revised RPC contract: an INSERT trigger on `public.customers`
that refuses a creation which collides with an unresolved restricted identity, an eligibility trigger
on `public.rentals` and `public.rental_drivers`, and `convert_booking_lead` gaining a
`p_customer_id` so it can reuse rather than always insert. Both overloads are SECURITY INVOKER today
and should stay that way.

**Two constraints bind any migration here**, both already proven by existing code:
`app.organization_purge_tables()` raises unless every new `public` table carrying `organization_id` is
registered in its purge or keep list; and the account-closure self-check applies regardless of what
retention is chosen.

### Residual limitation, stated rather than buried

Telephone matching identifies a *number*, not a person. Someone who supplies an entirely different
name, email and telephone will not be matched, and no amount of normalization changes that. Mandatory
telephone raises the cost of evasion; it does not close it. SMS or OTP verification would prove
control of the number and is explicitly out of scope here. Any claim that DR-A "prevents" a determined
individual from re-registering would be false, and the proposal does not make it.
