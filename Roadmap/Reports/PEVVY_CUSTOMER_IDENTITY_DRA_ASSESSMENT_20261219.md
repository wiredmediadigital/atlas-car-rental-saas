# PEVVY — Customer Identity, Duplicate Prevention and DR-A Eligibility: Architecture Assessment

| Field | Value |
| --- | --- |
| **Report title** | Customer Identity, Duplicate Prevention and DR-A Eligibility — Architecture Assessment |
| **Execution date** | 2026-12-19 |
| **Workstream** | DR-A — Customer Rental Eligibility, Identity Resolution and Do Not Rent |
| **Assigned agent** | Agent 1 (Customer Identity, Duplicate Prevention and DR-A), Multi-Agent PEVVY Assessment |
| **Execution authority** | **ASSESSMENT ONLY — implementation is NOT authorized.** No application source, migration, test, config or CI file was modified. No migration was created. No database was touched. Nothing was deployed. Production (`ysnumxtzcgzyabrghxwq`) was not accessed. No `supabase` command was run. No state-changing git command was run. This document is the single authorized file. |
| **Repository** | `wiredmediadigital/atlas-car-rental-saas` |
| **Worktree** | `E:\pevvy-master-integration` (primary read target) |
| **Branch** | `integration/master-roadmap` |
| **Full commit SHA** | `213008b88c8447845655f89550d2a56c3f2c7d5f` |
| **Secondary source** | `E:\pevvy-followon`, branch `integration/invoice-hardening`, SHA `2c4def5666582f2edd61794f0aa58e9091ddb796` — read only to confirm that the six migrations ahead of master-integration introduce no new customer or rental creation path. |

## Sources inspected

**Prior work read in full and built upon, not re-derived:**

- Prior DR-A architecture audit (read-only, 2026-12-19), session tool-result file
  `C:\Users\Oni\.claude\projects\E--pevvy-master-integration\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\tool-results\toolu_011fQm9zg8XiFkguo14Bt11F.txt`.
  Referred to below as **the prior audit**. Its ten sections are not reproduced here.
- `E:\pevvy-master-integration\Roadmap\Reports\PEVVY_DR_A_COMMERCIAL_POLICY_DECISION_REGISTER.md` (351 lines) — treated as authoritative on settled commercial policy S1–S10.
- `E:\pevvy-master-integration\Roadmap\Reports\PEVVY_DR_A_CUSTOMER_ELIGIBILITY_AND_IDENTITY_ARCHITECTURE_PROPOSAL.md` (127 lines) — the existing proposal, extended and in two places contested below.

**Source read directly by this assessment (all paths relative to `E:\pevvy-master-integration` unless stated):**

- `supabase/migrations/20260814120100_customer_read_models.sql:240-340` — `public.find_customer_duplicates`
- `supabase/migrations/20261211120000_mp026_dr_b3_tax_document_integration.sql:100-180` — `convert_booking_lead` worker body
- `supabase/migrations/20261211110000_mp026_dr_b2_charge_tax_integration.sql:20-40`, `:590-695` — `rentals_freeze_columns`, `rental_create_taxed`
- `supabase/migrations/20261118100000_rental_pointer_security_remediation.sql:1-70` — the rentals column-grant revocation
- `supabase/migrations/20260813090400_rentals.sql:136-150` — original `rentals_freeze_columns` list
- `supabase/migrations/20261118110000_assignment_lifecycle_integration.sql:46-100` — `rental_confirm`, `rental_extend`, `rental_substitute_vehicle`
- `supabase/migrations/20260813090600_rls.sql:255-290`, `supabase/migrations/20261103100100_billing_read_only_policies.sql:145-182` — rentals / rental_drivers RLS
- `supabase/migrations/20261125100000_driver_availability_conflicts.sql:1-30`, `:128-142` — `app.lock_driver_commitment`, the deferred constraint trigger
- `supabase/migrations/20261115100800_the_same_request_at_the_same_moment.sql:135-175` — the content-keyed advisory lock precedent
- `supabase/migrations/20261110100400_closure_purge_lists_agree.sql:40-80`, `:140-160`, `:230-250` — the purge self-check
- `src/features/customers/export.ts:1-90` — the customer CSV export header list
- `src/features/rentals/api.ts:795-830` — `updateRental` / `deleteRental`
- `src/lib/supabase/errors.ts:235-280` — the `convert_booking_lead` sentence mappings
- `E:\pevvy-followon\supabase/migrations/20261229100000_public_booking_public_wrappers.sql`, `20261230100000_edge_function_public_wrappers.sql` — the six newest migrations, checked for new creation paths

## Evidence convention

Every claim below is tagged:

- **[V]** — verified by this assessment, directly in source, with the file:line given.
- **[P]** — inherited from the prior audit and **not** re-verified here.
- **[I]** — inference, reasoned from what is present; marked as such everywhere it appears.

## Confirmed findings (headline)

1. **[V] The register's five-path rental inventory is incomplete.** It enumerates five *creation* paths and omits three *attachment* paths, one of which — direct `UPDATE` of `public.rentals.customer_id` — is named nowhere in the register and is ungated at every layer. See §3.
2. **[V] `rentals.customer_id` and `rental_drivers.customer_id` are both directly updatable by any `authenticated` staff member with a second factor.** `20261118100000_rental_pointer_security_remediation.sql:14-36` revokes `UPDATE` on `public.rentals` and re-grants it column by column for every non-generated column *except* `vehicle_id`; `customer_id` is therefore re-granted. `rentals_freeze_columns` freezes only `id, organization_id, reference, created_at, created_by, tax_contract_v2, tax_default_ids` (`20261211110000_…:24-31`), and `rental_drivers`' freeze list is `id, organization_id, rental_id, created_at` (prior audit; [P]). A repository-wide grep for a trigger `of customer_id` returns nothing [V].
3. **[V] The register misstates what the matcher does.** Q3.2 says `find_customer_duplicates` "reports match reasons for email/phone/name". There is **no name branch**. `20260814120100_customer_read_models.sql:278-322` has exactly three branches: documents (`strong`), email (`weak`), phone (`weak`, ≥6 digits). This matters, because a name-based signal is what the lossy conversion name split would have degraded, and no such signal exists to degrade.
4. **[V] The register's own blocking arithmetic does not hold.** Header: "Eight of the fifteen questions are marked BLOCKING." There are **eighteen** questions (`Q1.1`–`Q6.3`) and exactly **seven** carry `BLOCKS implementation: YES`. §4 then lists **eight** required answers by adding `Q4.3`, which its own entry marks `BLOCKS implementation: NO`. See §1.
5. **[V] `rental_confirm` is SECURITY INVOKER, not DEFINER.** `20261118110000_assignment_lifecycle_integration.sql:46-47` declares `language plpgsql set search_path = public, pg_temp` with no `security definer`. The prior audit's path table records it as DEFINER. This contradicts the prior audit and changes nothing about gate placement, but it does mean `rental_confirm` carries no privilege of its own and performs no role or billing check — it relies entirely on RLS for its `UPDATE`.
6. **[V] The six migrations in `E:\pevvy-followon` ahead of this worktree add no customer or rental creation path.** The new `public.public_booking_*` and billing/closure wrappers are invoker-rights delegates revoked from `public, anon, authenticated` and granted to `service_role` alone (`20261229100000_…:181-191`, `20261230100000_…:583-584`). A grep for `insert into public.customers|rentals|rental_drivers` across all 216 migrations returns no new site.
7. **[V] The customer CSV export already carries `Notes`.** `src/features/customers/export.ts:82` (`'Notes'` in `HEADERS`), driven by the `security_invoker` `customer_directory` view. Any DR-A reason or explanation added to that view is exported by default, to anyone who can export. §7 turns this into a hard design constraint.
8. **[P] / [V] The conversion bypass is real and unchanged.** `convert_booking_lead` inserts a customer unconditionally with no `select` against `public.customers`, no `on conflict`, no `p_customer_id` (verified at `20261211120000_…:105-116`) [V]. Its only lock is `booking_leads FOR UPDATE` [P].

---

# 1. Reconciling the decision register

## 1.1 What is wrong with the register's classification

Three defects, all verified against the register text itself.

**Defect A — the counts are wrong.** Eighteen questions exist; seven are marked `YES`; the header says "eight of fifteen". `Q4.3` is pulled into §4's required-answers list while its own entry says `NO`. Nothing downstream can rely on either number.

**Defect B — five of the eleven `NO` answers are conditional, and the condition is the register's own recommendation.** Verbatim:

- `Q1.4`: "`NO` (if the answer is the recommended one). It becomes blocking if the owner wants automation."
- `Q4.1`: "`NO` with a lookup table … It would block if the owner insists on an enum."
- `Q4.3`: "`NO`, but answer it before the migration is written since it is a column."
- `Q5.1`: "`NO`, provided the `expires_on` column exists from slice 1."
- `Q6.3`: "`NO` for the default."

Each of these is `NO` **only if the owner adopts the recommendation**. Carrying them forward as `NO` is exactly the silent conversion of a recommendation into approved policy that must not happen. They are not blocking and they are not settled; they are a third category.

**Defect C — the classification is scoped to a path inventory that is incomplete.** `Q1.3` ("hirer only, or every named driver?") is marked blocking "because it determines the tables the trigger must cover". That reasoning is right and the answer is under-specified, because the tables are not the only variable: the *operations* are. §3 shows the gate must cover `INSERT` **and** `UPDATE` on two tables, and the register never asks the owner about reassignment.

## 1.2 The definitive decision set

Three tiers. Register IDs are preserved. Decisions this assessment raises that the register does not contain carry an `N` prefix and are flagged **NEW**.

### Tier 1 — HARD BLOCKING (no SQL can be written without an owner answer)

| ID | Decision | Why it blocks | Status in register |
| --- | --- | --- | --- |
| **Q1.1** | The eligibility state set and its names | It is the primary column of the state table | YES (consistent) |
| **Q1.2** | What each state does at a creation attempt, and whether `flagged` records an acknowledgement | It *is* the enforcement predicate | YES (consistent) |
| **Q1.3** | Which persons are gated: hirer, primary driver, additional drivers | Determines which tables and which operations the trigger covers | YES (consistent, but see N1) |
| **Q2.1** | The three role thresholds (flag / restrict / clear) | The authorization predicate of every write | YES (consistent) |
| **Q2.2** | Manager override at booking time, and how it is recorded | Changes the signature of the live creation RPCs | YES (consistent) |
| **Q3.1** | Lead handling for a restricted customer | Public booking is live; this is a day-one surface | YES (consistent) |
| **Q3.2** | Whether conversion must resolve identity before creating a customer | Determines whether DR-A is certifiable at all (§10) | YES (consistent) |
| **N1** **NEW** | **Does DR-A gate customer/driver *reassignment* on an existing rental?** i.e. `UPDATE public.rentals SET customer_id`, and `UPDATE public.rental_drivers SET customer_id` | Blocking: it decides whether the trigger is `BEFORE INSERT` or `BEFORE INSERT OR UPDATE`, and whether the `customer_id` column grant on `public.rentals` is revoked — which is a change to the authenticated client's write surface and therefore the same class of decision as `20261118100000` made for `vehicle_id` | **Absent** |
| **N2** **NEW** | **May a `public.customers` INSERT be *refused*, or only annotated?** | Blocking: the existing proposal specifies an INSERT trigger on `customers` that "refuses a creation which collides with an unresolved restricted identity". That reverses a documented product decision — *"Contact details are a warning, not a bar"* (`20260814120100_customer_read_models.sql:249-250`) [V] — and would break the CSV import path and the stated design that *"a name is all that is needed to start"*. §4.5 recommends against it and proposes a different instrument, but the owner must decide | **Absent** |
| **N3** **NEW** | **Does telephone capture become mandatory, with an explicit country selector?** | Blocking for the identity design: E.164 requires a country context, and no library exists in the project (`package.json` has no `libphonenumber`) [P]. The existing proposal assumes mandatory telephone plus a country selector supplies that context, but no document asks the owner for it. It changes the create form, the import schema and the public booking form | **Absent** |
| **N4** **NEW** | **Does `public.convert_booking_lead` gain `p_customer_id`?** | Blocking, and in the same expensive class as Q2.2: both overloads are SECURITY INVOKER with `jsonb default` arguments, so adding a parameter is an overload-resolution hazard and a client contract change (`src/features/leads/api.ts:188` [P]). It cannot be deferred past slice 1 if Q3.2 is answered "yes" | **Absent** (implied by Q3.2 but never stated as a signature change) |

**Eleven hard-blocking decisions**, not eight and not seven.

### Tier 2 — SCHEMA-SHAPED (not blocking in principle; must be answered before the migration is written, because each is a column, an index or a view)

| ID | Decision | Register says | This assessment says |
| --- | --- | --- | --- |
| **Q4.1** | Reason code list; lookup table or enum | `NO` with a lookup table | Schema-shaped. The `NO` is conditional on a recommendation |
| **Q4.2** | Who reads the reason code and the free-text explanation | `NO` — "can be tightened in slice 2" | **Reclassify: schema-shaped, not deferrable.** The customer CSV export already emits `Notes` (`src/features/customers/export.ts:82`) [V] from the `security_invoker` `customer_directory`. If the explanation reaches that view it is exported on day one, and tightening it in slice 2 is a retraction of data already taken out of the product |
| **Q4.3** | Optional rental / incident reference columns | `NO`, "but answer it before the migration" | Schema-shaped — the register's own caveat says so |
| **Q5.1** | `expires_on`, and lapse-at-read | `NO`, provided the column ships | Schema-shaped |
| **Q5.2** | `review_on` | `NO` | Schema-shaped |
| **N5** **NEW** | **Is a "this is a different person" determination a persisted record?** | — | Schema-shaped. Q3.2's recommended flow requires a manager to record that decision, which is a row somebody must design, RLS, and register with the purge list. It is not free |

### Tier 3 — DEFERRABLE (slice 2 or later, with the register's recommendation recorded as *recommended, not approved*)

`Q1.4` (action on existing future reservations — deferrable **only** if the owner records "no automatic action"), `Q2.3` (same-actor clearing), `Q5.3` (history after reinstatement), `Q6.1` (age rules — out), `Q6.2` (jurisdictional licence rules — out), `Q6.3` (retention — deferrable **only** if the owner records "indefinite, deleted at closure"; the purge-list registration in §7.3 is mandatory under every answer).

## 1.3 Settled policy carried forward unchanged

S1–S10 of the register are treated as authoritative and are **not** re-opened. Two of them bind this assessment's design directly and are checked against it in §6: **S3** (a restriction never blocks returns, checkout completion, payments, refunds, credit notes, void eligibility, document access, or settling existing obligations) and **S9** (extension and checkout are contractual operations and must not be blocked by a newly created restriction).

One tension is **recorded, not re-opened**: S9 settles that an extension is contractual, yet an extension creates a new period of possession for a person who may have become `do_not_rent` since. The settled answer stands. It should be named in the UAT script so it is not discovered as a defect.

---

# 2. Eligibility state model

## 2.1 The four states, assessed

The proposed set is `can_rent` / `flagged` / `restricted` / `do_not_rent`. Assessment: **the set is sound and the register's reasoning for four over two is correct**, with one correction and one caveat.

**Correction — `flagged` is not a server state in the sense the other three are.** The register notes this in Q1.2 and then partly loses it: *"a warning cannot be enforced server-side at all — the server can only allow or refuse."* That is right. If `flagged` records no acknowledgement it is a **display state** that never appears in an enforcement predicate, and it should be modelled as such: stored in the same table, read by the same read model, and explicitly absent from the gate. Mixing it into the gate's `case` statement invites a later change that accidentally makes it refuse.

**Caveat — "no row = can_rent" is correct and should be stated as an invariant, not an implementation detail.** It means the gate's default is permissive, which is the right failure mode for a commercial product, and it means a cleared restriction leaves no current-state row to go stale.

## 2.2 State transition matrix

Rows are the current effective state; columns are the target. Each cell gives **minimum role · event written · precondition**. `—` means the transition is not offered. Roles use `app.has_min_role`, which folds in the verified second factor (`20261112100200_require_second_factor.sql:96-110`) [P].

| From ↓ / To → | `can_rent` | `flagged` | `restricted` | `do_not_rent` |
| --- | --- | --- | --- | --- |
| **`can_rent`** (no row) | — (no-op) | `staff` · `flagged` · reason code + explanation | `manager` · `restricted` · reason code + explanation | `manager` · `do_not_rent` · reason code + explanation |
| **`flagged`** | `manager` · `cleared` · — | `staff` · `reason_amended` · amends reason only | `manager` · `escalated` · reason code + explanation | `manager` · `escalated` · reason code + explanation |
| **`restricted`** | `manager` · `cleared` · — | `manager` · `de_escalated` · reason code + explanation | `manager` · `reason_amended` · — | `manager` · `escalated` · reason code + explanation |
| **`do_not_rent`** | `manager` · `cleared` · — | `manager` · `de_escalated` · reason code + explanation | `manager` · `de_escalated` · reason code + explanation | `manager` · `reason_amended` · — |

Plus one pseudo-transition, which is **not** a write:

| Pseudo-transition | Mechanism | Event |
| --- | --- | --- |
| any blocking state → `can_rent` **by lapse** | `expires_on is not null and expires_on <= now()` evaluated **at read and at enforcement time**, per Q5.1's recommendation | **none at the moment of lapse.** The register names this consequence (Q5.1 §6) and it is correct: reporting must compute effective status, never count events |

**Design rules the matrix encodes.**

1. **Clearing is never weaker than setting.** `manager` sets, `manager` clears. The register's Q2.1 alternative (b) — a lower bar for clearing — is explicitly rejected there and the matrix honours that.
2. **`staff` may raise a `flagged` state and amend its reason, and may do nothing else.** This follows Q2.1's recommended default; it is a recommendation, not approved policy, and the matrix is therefore conditional on Q2.1.
3. **Every transition writes an event**, including de-escalation and amendment. S5 settles append-only history; a de-escalation that writes nothing would make the history lie by omission.
4. **No transition deletes history.** Q5.3's "delete the current-state row or set it to `can_rent`" are functionally identical given the `no row = can_rent` invariant; the matrix assumes the row is **set**, not deleted, so that `expires_on`, `review_on` and the clearing actor remain queryable without reading the event log.

## 2.3 Role and authorization matrix

`anon` holds nothing anywhere in the customer domain [P] and is omitted from the body of the table.

| Operation | `staff` | `manager` | `admin` | `owner` | `service_role` | `anon` |
| --- | --- | --- | --- | --- | --- | --- |
| Read effective status + reason **code** | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Read free-text **explanation** | ⚠️ Q4.2 | ✅ | ✅ | ✅ | ✅ | ❌ |
| Read event history | ⚠️ Q4.2 | ✅ | ✅ | ✅ | ✅ | ❌ |
| Set `flagged` | ⚠️ Q2.1 | ✅ | ✅ | ✅ | ✅ | ❌ |
| Set `restricted` / `do_not_rent` | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Clear any state | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Override a `restricted` state at booking | ❌ | ⚠️ Q2.2 | ⚠️ Q2.2 | ⚠️ Q2.2 | n/a | ❌ |
| Override a `do_not_rent` state at booking | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Record "this is a different person" at conversion | ❌ | ⚠️ N5 | ⚠️ N5 | ⚠️ N5 | n/a | ❌ |
| Create a rental for a `can_rent` / `flagged` person | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Complete a return, take a payment, issue a credit note | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ (S3) |

✅ permitted · ❌ refused · ⚠️ **conditional on the named undecided question** — these cells are the reason Tier 1 is blocking.

**Three authorization notes that must survive into implementation, all inherited and all load-bearing [P]:**

- `public.org_role` is declared `('owner','admin','manager','staff')`, i.e. strongest-first. Never compare the enum directly; `app.role_rank` exists precisely to prevent the inverted test.
- `app.billing_require_write` is granted to `service_role` only. A function running as `authenticated` must use the boolean `app.billing_may_write`.
- New code should call `app.may_write` / `app.require_write`; `billing_*` survives only because 75 RLS policies name it.

## 2.4 Acknowledgement and override semantics

**Acknowledgement (`flagged`).** Recommended: none recorded, per Q1.2. If the owner wants one, it must be an *argument to the creation call*, not a session flag — see below. Undecided.

**Manager override (`restricted`).** The register's Q2.2 enforcement note is correct and this assessment strengthens it: the override must be an explicit parameter on the creation RPCs, carried into a transaction-local `set_config(..., true)` immediately before the insert, in the style of `20261214100000_…:852-854` [P] and `app.guard_vehicle_status`'s `pevvy.vehicle_status_write` [P]. Two constraints:

1. **The GUC key must be new.** `pevvy.vehicle_status_write` is a shared global namespace; a DR-A key must be its own, e.g. `pevvy.customer_eligibility_override`.
2. **The transaction-local flag must be cleared immediately after the insert**, not left set for the rest of the transaction. `convert_booking_lead` inserts a customer, a rental, line items, driver rows and a lead update in one transaction; a flag left on would authorize every one of them.

**No override for `do_not_rent`.** Recommended and endorsed: a manager must first de-escalate, which is itself an audited transition in §2.2. Undecided.

---

# 3. Entry-point enforcement matrix

## 3.1 Is the register's five-path inventory still complete? — **No.**

It is complete as a list of ways a rental *row* is created. It is incomplete as a list of ways a **restricted person becomes attached to a rental**, which is what DR-A actually has to prevent. Three paths are missing, one of them entirely unnamed.

| Missing path | Evidence | Why it matters |
| --- | --- | --- |
| **Direct `INSERT` into `public.rental_drivers`** (adding a driver to an existing rental) | RLS `rental_drivers_insert` is `has_min_role('staff') AND billing_may_write` (`20260813090600_rls.sql:280-283` + `20261103100100_…:173-175`) [V]; `authenticated` holds `INSERT` on the table [P] | Named in the register only inside `Q1.3`'s prose, never in the path table. A `do_not_rent` person added as an additional driver after creation passes every creation-path gate |
| **Direct `UPDATE public.rentals SET customer_id = …`** (hirer reassignment) | `20261118100000_…:14-36` revokes `UPDATE` then re-grants every non-generated column except `vehicle_id` [V]; `customer_id` is not in `rentals_freeze_columns` (`20261211110000_…:24-31`) [V]; no trigger is declared `of customer_id` [V]; `rentals_update` RLS is role + billing only (`20261103100100_…:149-153`) [V] | **Named nowhere in the register.** This is the cleanest bypass of a creation-time gate that exists: create the rental for an eligible person, then one REST call moves it. The shipped UI does not do this (`src/features/rentals/api.ts:804-820` updates only locations, notes, deposit and tax) [V], but the privilege does |
| **Direct `UPDATE public.rental_drivers SET customer_id = …`** (driver substitution) | `rental_drivers_update` RLS is role + billing (`20261103100100_…:177-181`) [V]; the freeze list omits `customer_id` [P] | Same bypass one table down. Partly mitigated for free: the deferred constraint trigger `rental_drivers_validate_availability` already fires `after insert or update` (`20261125100000_…:134-138`) [V], so an eligibility check added inside `app.validate_rental_driver_row` covers this path with no new trigger |

This is **decision N1**, and it is why N1 is Tier 1.

## 3.2 The matrix

"RPC check" = an imperative `raise` at the top of the function, which produces the readable sentence. "Trigger" = the binding gate. A path with no RPC has only the trigger.

| # | Path | Mechanism | Security | Gate: RPC check? | Gate: trigger? | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| **E1** | `public.rental_create_taxed` | RPC, the live path | DEFINER | ✅ before the insert, after `app.billing_require_write` (`20261211110000_…:600-610`) [V] | ✅ covered by the `rentals` trigger | **Enforceable, both layers** |
| **E2** | `public.rental_create_taxed_with_optional_products` | RPC, delegates to E1 | DEFINER | ✅ inherited from E1 | ✅ | **Enforceable** |
| **E3** | `public.rental_create` (legacy, untaxed) | RPC, still granted to `authenticated`, not called from `src/` [P] | **INVOKER** | ✅ possible, but it is dead UI surface | ✅ | **Enforceable.** Consider revoking it from `authenticated` instead; cheaper than maintaining a second refusal sentence |
| **E4** | `public.convert_booking_lead` (both overloads) | RPC, the only server-side `customers` insert | **INVOKER** | ✅ — and it must also resolve identity first (§5) | ✅ | **Enforceable only together with §5.** An id-keyed check here is a no-op, because the id is minted one line earlier |
| **E5** | Direct `INSERT` into `public.rentals` | PostgREST | n/a | ❌ no function exists | ✅ **the only gate** | **Trigger-only** |
| **E6** | Direct `INSERT` into `public.rental_drivers` | PostgREST | n/a | ❌ | ✅ via `app.validate_rental_driver_row`, already deferred | **Trigger-only** |
| **E7** | Direct `UPDATE rentals.customer_id` | PostgREST | n/a | ❌ | ✅ requires `BEFORE INSERT OR UPDATE OF customer_id`, **or** revoking the column grant | **Trigger-only — and currently unprotected. Decision N1** |
| **E8** | Direct `UPDATE rental_drivers.customer_id` | PostgREST | n/a | ❌ | ✅ free — the deferred trigger already fires on `UPDATE` | **Trigger-only. Decision N1** |
| **E9** | `public.rental_confirm` (draft → reserved) | RPC | **INVOKER** (`20261118110000_…:46-47`) [V] — correcting the prior audit | ✅ after the existing `for update` and the primary-driver check (`:50-55`) | ✅ (fires on the `rentals` `UPDATE` only if N1 extends the trigger to status transitions) | **Enforceable. The right second gate for a draft created before the restriction** |
| **E10** | `rental_check_out`, `rental_early_handover_confirm` | RPC | DEFINER [P] | ❌ **must not gate** | ❌ | **Out of scope by S3** |
| **E11** | `rental_extend`, `rental_extension_confirm` | RPC | `rental_extend` INVOKER [V]; `rental_extension_confirm` DEFINER [P] | ❌ **must not gate** | ❌ | **Out of scope by S9** (tension recorded, §1.3) |
| **E12** | `rental_substitute_vehicle`, `rental_swap_vehicle` | RPC | DEFINER [V/P] | ❌ | ❌ | **Out of scope** — moves a vehicle pointer, attaches no new person |
| **E13** | `rental_move_to_account` | RPC | INVOKER [P] | ❌ | ❌ | **Out of scope** — money, S3 |
| **E14** | Public booking Edge Function → `public.public_booking_create_lead` | Edge Function, `service_role` only (`20261229100000_…:184-190`) [V] | invoker wrapper over definer | ❌ **must not refuse** | ❌ | **Out of scope by S8.** It creates `booking_leads`, never `customers` or `rentals` |
| **C1** | `public.customers` direct `INSERT` (create form, CSV import) | PostgREST [P] | n/a | ❌ no RPC exists | ⚠️ **decision N2** | §4.5 recommends **annotate, do not refuse** |
| **C2** | `public.customers` direct `UPDATE` (edit, notes, archive/restore, reminder preference) | PostgREST [P] | n/a | ❌ | ❌ | Out of scope. Archiving must **not** launder a restriction — see §4.4 |

## 3.3 Conclusion of the matrix

**Three statements, each load-bearing.**

1. **No RPC-only gate can be correct.** Four of the eight in-scope paths (E5–E8) have no function to put a check in. This confirms the register's conclusion and the existing proposal's finding 4, and extends both to `UPDATE`.
2. **The binding gate is two triggers, not one.** A `BEFORE INSERT OR UPDATE OF customer_id` trigger on `public.rentals`, and the eligibility predicate folded into the existing deferred constraint trigger on `public.rental_drivers`. Folding into the existing `app.validate_rental_driver_row` is strongly preferred over adding a second trigger on the same table: the existing one is already `deferrable initially deferred`, which is exactly what a batch insert of primary plus additional drivers needs, and a second non-deferred trigger would fire on the intermediate state.
3. **The gate must key on identity, not on `customer_id`.** This is the single most important design conclusion in this document, and it differs from both prior documents. If the trigger resolves the hirer's and drivers' *identity set* (§4) and refuses when **any strongly-matching identity** carries a blocking state, then a hand-created duplicate customer row is caught at the rental, and the duplicate row itself never needs to be refused. That lets N2 be answered "annotate, do not refuse" without leaving a hole, and it keeps `20260814120100_…:249-250`'s documented policy intact.

---

# 4. Identity resolution design

The design **extends** `public.find_customer_duplicates` and does not replace it. The existing proposal is right about that and about why.

## 4.1 What has to change in the matcher

| Change | Reason | Verified basis |
| --- | --- | --- |
| **(a) Split the function in two.** Move the body to `app.find_customer_duplicates(...)` with no membership assertion; keep `public.find_customer_duplicates` as a thin wrapper that raises `42501` unless `app.is_org_member`, preserving its signature and grants exactly | A trigger or a `service_role` caller cannot pass `app.is_org_member`, which is `has_second_factor() AND active membership`. Calling today's function from the gate would raise for every service-role path and every Edge Function | `20260814120100_…:274-277` is the membership guard [V]; `app.is_org_member` composition [P] |
| **(b) Make the strong branch live** by passing `p_documents` from every caller that has documents | It has never run in production: no caller passes documents | `20260814120100_…:279-294` is the branch [V]; dead-caller finding [P] |
| **(c) Add `secondary_phone` to the weak phone branch** | `phone_normalized` is generated from `phone` only. A customer whose mobile is in `secondary_phone` is invisible to the matcher today | `customers.phone_normalized` definition [P]; matcher branch `20260814120100_…:317-322` [V] |
| **(d) Add an E.164 branch as a *second* weak signal**, never replacing the digits-only one | §4.3 | — |
| **(e) Return `organization_id`-scoped evidence sufficient for a decision**: the existing columns plus, for DR-A, the matched customer's effective eligibility state | The gate needs the state, and a second round trip from a trigger is avoidable | — |
| **(f) Do not add a name branch** | The register believes one exists; it does not. Adding one now would invent a weak signal on top of a lossy, last-space name split and produce noise | `20260814120100_…:278-322` has three branches [V]; name split [P] |

The matcher's existing contract is kept: it returns candidates with `match_reason` and `match_strength`, it never merges, and the decision stays with a person. What changes is that on **two** paths the result becomes consequential — conversion (§5) and the rental gate (§3.3) — rather than merely displayed.

## 4.2 Strength semantics, restated for enforcement

This is where recycled and shared numbers are handled, and it must be written down because the matcher's two strengths are about to carry authorization weight.

| Strength | Source | May it **inherit** a blocking state onto a new record? | Rationale |
| --- | --- | --- | --- |
| **`strong`** | `customer_documents.document_number_normalized` + `document_type` + `coalesce(issuing_country,'~~')` | **Yes** | This is already the product's hard identity key. `customer_documents_unique_number_idx` enforces it per agency and *deliberately spans archived customers* [P] |
| **`weak`** | email, phone digits, E.164, `secondary_phone` | **No — surfaced, never auto-blocking** | A recycled mobile number or a shared household line would otherwise refuse an innocent stranger. The product has already decided this: *"families and companies legitimately share a phone number"* (`20260814120100_…:249-250`) [V] |

A weak match to a blocking state therefore produces a **refusal to create a new record silently** on the conversion path (staff must link or record a different-person decision), but never a refusal of the rental on the ground of the match itself. That distinction is the whole of the shared/recycled-number answer.

## 4.3 International telephone — E.164 beside digits-only, never instead of it

**The constraint is real and documented, not an oversight.** `customers.phone_normalized` is `regexp_replace(coalesce(phone,''),'[^0-9]','','g')` — digits only, over `phone` alone [P] — and `src/features/customers/identity.ts:32-38` states the reason: *"guessing a country code would corrupt more numbers than it would tidy."* [P] There is no phone library in the project [P].

**Proposed design — a dual key, honest about which rows it can be confident on.**

1. **New nullable column `customers.phone_e164 text`**, CHECK `phone_e164 ~ '^\+[1-9][0-9]{6,14}$'` when present. Written **only** when a country context was explicitly supplied at capture — i.e. only if N3 is answered "yes, with a country selector".
2. **Normalization happens in the client**, where the selector supplies the country, not in the database. No in-database E.164 parser is proposed, because writing one is the home-grown-parser mistake `app.normalize_email`'s header already warns against [P].
3. **Partial, tenant-leading index**: `(organization_id, phone_e164) WHERE phone_e164 is not null`, matching the house shape of `customers_email_idx` and `customers_phone_idx` [P].
4. **Matching order**: E.164 = E.164 when **both** sides have it (weak); otherwise fall back to the digits-only key (weak). Never compare an E.164 value to a digits-only value by stripping the `+` — that is the guess the project refused.
5. **No backfill. Ever, by guessing.** Legacy rows keep `phone_e164 = NULL` and continue to match exactly as they do today.

**Migration and backfill implications, stated plainly:**

- The column and index are additive and non-breaking. The generated `phone_normalized` column is untouched, so no generated-column rewrite is triggered.
- **DR-A does not resolve the duplicates that already exist.** Staging shows two phone-collision groups of size 2 and 4, covering 6 of 17 customers, and **31 of 40 rentals belong to customers inside those groups** [P]. No merge capability exists anywhere in the product [P], and building one is not proposed here. This is a recorded limitation, not a gap to be closed by slice 1.
- Staging is one agency with 17 customers [P]. Every proportion above is an illustration of a pattern, not a rate.

## 4.4 Archived customers

**An archived customer must still match, and an archived blocking state must still block.** Three supports: the matcher already returns `archived_at` rather than filtering it (`20260814120100_…:262`, `:286`, `:313`, `:320`) [V]; `customer_documents_unique_number_idx` deliberately spans archived rows [P]; and `archived_at` is written by an ungated direct PostgREST update with no authorization beyond `customers_update` [P]. If archiving cleared a restriction, archiving would become the override that Q2.2 says must not exist.

**Consequence for the read model:** the rental gate must not join through any view that filters `archived_at`, and `customers_organization_name_idx` (`WHERE archived_at IS NULL`) [P] is not usable for the gate's lookups.

## 4.5 The `public.customers` INSERT trigger — recommend *annotate*, not *refuse* (decision N2)

The existing proposal specifies *"an INSERT trigger on `public.customers` that refuses a creation which collides with an unresolved restricted identity."* This assessment recommends against that instrument, for four reasons, and proposes a narrower one.

1. **It reverses documented policy.** Contact-level matching is warning-only by decision (`20260814120100_…:249-250`) [V].
2. **It breaks the create form's stated design.** `CustomerNewPage.tsx:45` — *"A name is all that is needed to start"* [P]. A customer created at the phone, before any document exists, would be refused on a phone collision with a household member.
3. **It breaks the CSV import.** The import calls `createCustomer` sequentially, N times, with no duplicate check for rows carrying no document number [P]. A refusing trigger turns a 400-row import into an unexplained partial failure, and `customer_documents_unique` has no friendly error mapping today [P].
4. **It is not necessary.** §3.3(3) places the identity resolution in the **rental** gate. The harm DR-A exists to prevent is the hire, not the row.

**Recommended instrument instead — a provenance trigger.** A `BEFORE INSERT` trigger on `public.customers` that:

- sets `created_by` from `auth.uid()` when NULL, using the existing `app.set_created_by()` [P] — this closes the finding that customer-record provenance is unrecorded on *every* path today [P], and an eligibility audit built on unprovenanced records is weaker than it looks;
- records the creation source (form / import / conversion), which is what makes the conversion bypass measurable after the fact.

This refuses nothing, so it cannot break an import or a desk workflow, and it establishes the trigger point if the owner later decides otherwise on N2.

## 4.6 Concurrency and locking

**The contention key cannot be the customer id.** Two concurrent creations of the same person do not yet share an id — that is the duplicate case itself. The key must be derived from identity attributes, exactly as the booking-lead duplicate suppression derives a key from the five values that make two requests identical (`20261115100800_…:153-159`) [V], whose header states the problem verbatim: *"The check below reads and then writes, and the double click it exists for is precisely what slips between the two."*

**Proposed helper** — a new `app.lock_customer_identity(p_organization_id uuid, p_key text)`, modelled on `app.lock_driver_commitment` (`20261125100000_…:5-22`) [V], which is the best-hardened of the five lock sites in the codebase: `security definer`, `set search_path = ''`, fully `pg_catalog.`-qualified, one-argument `pg_advisory_xact_lock(bigint)` over `hashtextextended(format(...), 0)`, transaction-scoped so it unwinds on rollback.

**Four rules, each of which prevents a specific failure:**

1. **A new literal prefix — `pevvy-customer-identity:` — is mandatory.** Reusing `pevvy-driver:` would collide **totally**, not incidentally, with the driver-commitment lock, because the inputs are the same two UUIDs.
2. **Lock the whole derived key set, sorted.** A conversion derives up to four keys (email, phone digits, E.164, each document). They must be taken in a deterministic total order — the discipline `app.validate_rental_driver_commitments` already uses with `order by rd.customer_id` [P] — or two conversions with overlapping key sets deadlock.
3. **Lock before probing.** The locks are taken *before* `find_customer_duplicates`, not after, or the read-then-write race is still open.
4. **Transaction scope only.** No session locks, no explicit unlock.

## 4.7 Tenant scoping

Every new index leads with `organization_id`, matching `customers_email_idx` and `customers_phone_idx` [P]. Every new table carries `organization_id NOT NULL` and a composite tenant foreign key against `customers_tenant_key (id, organization_id)` [P] — which exists solely to be that target and is not an identity key. The matcher's strong branch is already tenant-safe without an explicit predicate on `c.organization_id`, because it joins `customer_documents` on `organization_id = p_organization_id` and the composite FK forces `c.organization_id` to agree [V]. That is correct but implicit; a DR-A extension should state it in a comment rather than rediscover it.

---

# 5. Booking conversion — resolve-or-create

## 5.1 The transaction boundary

**One plpgsql function body = one transaction**, entered by the client's single `.rpc()` call [P]. The customer resolution or insert, the rental insert, the driver rows, the line items and the lead status update all commit together or roll back together. The nested `rental_create_taxed` is SECURITY DEFINER but runs inside the same transaction [P], so a trigger-level refusal anywhere unwinds the whole conversion — including the advisory locks, which are transaction-scoped.

This is the right boundary and it does not need to change. What changes is the order of operations inside it.

## 5.2 The proposed order

Steps **1, 2 and 11–14** exist today. Steps **3–10** are new. Line references are to `supabase/migrations/20261211120000_mp026_dr_b3_tax_document_integration.sql` as it stands.

| # | Step | Status |
| --- | --- | --- |
| 1 | Unlocked read of the lead; `has_min_role(org,'staff')`; `app.billing_may_write` | existing [P] |
| 2 | `select * into v_lead … for update`; refuse if already `converted` (`23505`) | existing [P] |
| 3 | **Derive the identity key set** from the lead plus `p_customer_overrides`: `email_normalized`, phone digits (≥6), `phone_e164` if present, and each document in the overrides | **new** |
| 4 | **Take `app.lock_customer_identity` over every derived key, sorted** | **new** — §4.6 |
| 5 | **Probe `app.find_customer_duplicates`** with documents passed, so the strong branch runs | **new** — §4.1 |
| 6 | **Resolve**, by the branch table below | **new** |
| 7 | **Evaluate eligibility of the resolved customer**, per Q1.2 and Q1.3; refuse or require the override argument | **new** |
| 8 | **Insert the customer only if step 6 resolved to "create"** — the statement at `:105-116` moves here, unchanged in content | **moved** |
| 9 | **Write the `customer_documents` rows** carried in the overrides | **new** — closes the self-compounding defect that a converted lead can never become a strong-match candidate later [P] |
| 10 | **Record the resolution** (linked / created / different-person-asserted) as an event | **new**, subject to N5 |
| 11 | Vehicle lookup; `rental_period_conflicts`; tax resolution | existing [P] |
| 12 | `rental_create_taxed(...)` with `p_confirm = true` (`:123-131`) [V], or the legacy direct insert (`:134-150`) [V] | existing |
| 13 | Legacy branch only: line item + `rental_drivers` primary row (`:168-170`) [V] | existing |
| 14 | `update public.booking_leads set status='converted', converted_customer_id, converted_rental_id` (`:172-174`) [V] | existing |

**Steps 3–7 must sit between the lead lock and the customer insert.** The register's Q3.1 says the same thing and is right.

## 5.3 The resolution branch

| Probe result | `p_customer_id` supplied? | Outcome |
| --- | --- | --- |
| No match | — | **Create** (today's behaviour, now provably the only case in which it happens) |
| Exactly one `strong` match | no | **Refuse** with a readable sentence naming the existing customer; staff re-submit with `p_customer_id` |
| Exactly one `strong` match | yes, and it is that customer | **Link.** Apply step 7's eligibility check to the linked customer |
| One or more `weak` matches only | no | **Refuse** with a readable sentence listing candidates; staff either link or assert a different person |
| Any match | yes, and it is a candidate | **Link** |
| Any match | yes, but it is **not** a candidate and not in this agency | **Refuse `42501`.** `p_customer_id` must never be a free-text pointer to an arbitrary row |
| Any match, staff assert "different person" | n/a | **Create**, with the assertion recorded (N5) at the role N5 sets |

**Why refuse rather than auto-link on a single strong match?** Because `20260814120100_…:245-250` and `DuplicateWarning.tsx:22-33` both state that deciding two records are one person is a judgement staff make [V/P]. Auto-linking would be the silent merge the product has twice refused to build. Refusing-and-asking preserves that while removing the ability to proceed in ignorance.

## 5.4 Signature and client contract (decision N4)

`public.convert_booking_lead` gains `p_customer_id uuid default null` on **both** overloads. Three implementation constraints:

1. **Both overloads stay SECURITY INVOKER.** A self-test asserts this (`20261113100500_booking_lead_conversion.sql:246-247`) [P], and the single-transaction argument for it still holds.
2. **Overload resolution is a hazard.** Today's two overloads are `(uuid, jsonb)` and `(uuid, jsonb, uuid[])`, both with defaults [P]. Adding a defaulted `uuid` to each risks an ambiguous call. Adding `p_customer_id` as the **last** parameter of each, with a default, and having the client always pass it explicitly, is the safe shape.
3. **Every new refusal sentence needs an entry in `src/lib/supabase/errors.ts`.** The file already special-cases this function's four sentences, with a comment explaining that an unmapped `42501` surfaces as *"You do not have permission to do that"* and sends staff to the wrong place (`src/lib/supabase/errors.ts:239-263`) [V]. A new refusal without a mapping is a defect at UAT, not after it. `customer_documents_unique_number_idx` has no mapping today — a pre-existing defect worth fixing in the same slice [P].

## 5.5 What this does to the other conversion defects

Three defects the prior audit found are fixed as a by-product, and should be named in the slice so they are tested: the lossy last-space name split stops mattering on a linked conversion (no new name is written) [P]; `created_by` is populated by §4.5's provenance trigger [P]; and `customer_documents` rows now exist for converted leads, so the strong branch has something to match next time [P]. The name split still applies on a genuine create and is **not** fixed by this design.

---

# 6. Existing obligations — does anything proposed break S3 or S9?

Assessed operation by operation. **Finding: nothing proposed breaks them, provided two scoping rules are honoured.**

| Operation | Gated by this design? | Settled policy | Verdict |
| --- | --- | --- | --- |
| New rental creation (E1, E2, E3, E5) | **Yes** | — | Intended |
| Lead conversion (E4) | **Yes** | S8 — enforcement at conversion, not on the public form | Compliant |
| `rental_confirm`, draft → reserved (E9) | **Yes** | — | Intended. A draft is not yet a commitment |
| Confirmed reservation, already `reserved` | **No** | S3, and Q1.4's recommended "no automatic action" | Compliant. A restriction set today does not touch yesterday's reservation |
| `rental_check_out`, `rental_early_handover_confirm` (E10) | **No** | S3, S9 | Compliant |
| `rental_extend`, `rental_extension_confirm` (E11) | **No** | S9 | Compliant; the tension is recorded at §1.3, not re-opened |
| Return, settlement, charges, deposit release | **No** | S3 | Compliant |
| Payments, refunds, credit notes, void eligibility | **No** | S2, S3 | Compliant. No restriction is derived from any balance |
| Contract and invoice document access | **No** | S3 | Compliant |
| Vehicle substitution / swap (E12) | **No** | — | Compliant; no new person is attached |
| `rental_move_to_account` (E13) | **No** | S3 | Compliant |
| **Hirer / driver reassignment (E7, E8)** | **Yes — but only on `draft` and `reserved` rentals** | S3 | **Scoping rule 1** below |
| Customer archive / restore / notes / reminder preference (C2) | **No** | — | Compliant. Archiving does not clear a restriction (§4.4) |

**Scoping rule 1 — the reassignment gate must be status-bounded.** The `rental_drivers` deferred trigger fires on `UPDATE` for every rental regardless of status. An unbounded eligibility check there would refuse a correction to a *completed* rental's driver record — a historical correction, which S3 protects. The predicate must therefore be: evaluate eligibility only when the rental's status is `draft` or `reserved`, and only when `customer_id` actually changed. The precedent for the no-op short-circuit is `app.guard_vehicle_status`, which returns early when the value is unchanged so that whole-row resubmits and imports are unaffected [P].

**Scoping rule 2 — the gate must not fire on `service_role` closure and purge paths.** `app.organization_purge_data` deletes `customers` dynamically as service role [P]. A gate that calls `app.is_org_member` would raise there; §4.1(a)'s split (an `app.`-level matcher with no membership assertion, wrapped by a membership-checking `public.` function) is what prevents it.

**One further interaction worth naming.** `rental_create_taxed` supports an idempotency key and returns the pre-existing rental when it matches (`20261211110000_…:613-615`) [V]. The eligibility check must sit **after** the idempotency short-circuit, or an idempotent replay of a rental created before a restriction would be refused on the second call — a different answer to the same request, which is what idempotency exists to prevent.

---

# 7. Data protection

## 7.1 Reason visibility by role

Q4.2 is **undecided** and is reclassified here as schema-shaped (§1.2). The register's recommendation — staff see status and reason code, managers and above see the free-text explanation — is sound and is **not** adopted as policy by this document.

**Implementation note if that recommendation is taken.** `public.customer_directory` is a `security_invoker` view [P]; RLS is row-level, so a role-differentiated *column* needs either a `case when app.has_min_role(organization_id,'manager') then explanation else null end` expression inside the view, or a second view. **A second view is strongly preferred.** A role-dependent `CASE` inside a view that is also the source of a CSV export and of list filters is a construct whose failure mode is silent over-disclosure, and `customer_directory` is already consumed by the export, the toolbar filters and the badges [P].

## 7.2 Customer CSV privacy

**[V] This is the sharpest data-protection constraint in the design, and neither prior document states it as a constraint.**

`src/features/customers/export.ts` exports forty columns including `'Notes'` (`:82`), and its header argues the position deliberately: names, addresses, telephone numbers and dates of birth are included because *"a product that holds them hostage behind a payment is a product nobody should trust with them in the first place"* (`:11-27`) [V]. The export is driven by `CustomerDirectoryEntry`, i.e. by `customer_directory`.

**Therefore: the free-text explanation must not enter `customer_directory`.** If it does, it is exported on day one, by whoever can export, with no role check, and tightening it later does not retract the file. A reason **code** may enter the directory if Q4.2 says staff may see it; the explanation belongs in a separate manager-scoped view that the export does not read, and the export's `HEADERS` list must be left alone unless Q4.2 explicitly says otherwise.

## 7.3 Account-closure purge registration — mandatory under every answer

**[V] Verified mechanism.** `app.organization_purge_lists_agree()` (`20261110100400_closure_purge_lists_agree.sql:51-71`) asks `pg_catalog` directly for every `public` table of relkind `r` or `p` carrying an `organization_id` attribute, and returns false unless the set exactly equals `app.organization_purge_tables() || app.organization_retained_tables()` — in **both** directions. Its own comment says why it asks the catalogue rather than a stored list: *"the question is whether somebody has added a table without deciding what closure means for it."*

It is asked twice [V]:

- in `app.organization_claim_purge` (`:150-154`), **with no errcode on purpose**, because the runner reads `55000` as "still billed" and this must surface as a failure. The comment explains the placement: this is the last moment before Storage is swept, and Storage is not transactional.
- in `app.organization_purge_data` (`:239-244`), with `errcode = '55000'`.

**Consequence for DR-A: both new tables** — the current-state table and the append-only event table — **plus any reason-code lookup table that carries `organization_id`** must be added to `app.organization_purge_tables()` or `app.organization_retained_tables()` in the same migration that creates them. Omitting one does not fail that migration; it fails **account closure**, for every agency, at the moment that is hardest to recover from. This is an implementation obligation under every answer to Q6.3, as the register correctly says.

A reason-code lookup table that is **global** (no `organization_id`) escapes the check entirely — which is an argument for making the starter list global and agency-extensions a later feature.

## 7.4 Retention

Q6.3 is **undecided**; its recommended default (indefinite within the agency, deleted at closure) is recorded as a recommendation. Two facts bound whatever is chosen [P]: Pevvy has **no scheduled-job infrastructure**, so a timed purge is new infrastructure, not a column; and there is **no per-customer data-subject erasure tool anywhere in the product**. A permanent conduct record about a named individual, readable by every manager and exportable in CSV, is the item in DR-A with the most regulatory exposure, and it deserves an entry in the platform release-gate register regardless of the answer.

## 7.5 What the public surface must never receive

Unchanged and absolute: nothing. The public booking Edge Function holds the service role and `anon` is granted nothing [P]; `public.public_booking_*` wrappers are revoked from `public, anon, authenticated` (`20261229100000_…:181-185`) [V]. No eligibility state, reason code, explanation, or match evidence may reach the booking page, the lead confirmation, or the lead notice email. S8 settles that a restricted person's request is accepted; it must also be *acknowledged normally*, because an absent confirmation leaks the restriction's existence by its absence.

---

# 8. Certification scenarios

Each scenario names the path, the setup, and the observable that certifies it. None of these may be run under this authorization; they are written so a future authorized slice has an acceptance script rather than an improvised one.

**Gate correctness**

1. **E1 refusal.** Customer `do_not_rent`; staff creates a rental via `rental_create_taxed`. Expect refusal with the mapped sentence, no `rentals` row, no `rental_drivers` row.
2. **E5 refusal — the direct insert.** Same customer; a direct `POST /rest/v1/rentals` as an authenticated staff member with a verified second factor. Expect the **same** refusal from the trigger. *This is the scenario that distinguishes a real gate from an RPC check, and it is the one most likely to be skipped.*
3. **E6 refusal.** Rental created for an eligible hirer; a `do_not_rent` person added afterwards by direct `POST /rest/v1/rental_drivers`. Expect refusal from the deferred constraint trigger, at statement end.
4. **E7 refusal — hirer reassignment.** Rental created for an eligible hirer; `PATCH /rest/v1/rentals?id=eq.…` setting `customer_id` to a `do_not_rent` person. **Expect refusal.** Today this succeeds [I — reasoned from grants, freeze list and the absence of any trigger on `customer_id`; not executed]. Scenario 4 failing is the single clearest signal that N1 was answered "no" or implemented incompletely.
5. **E8 refusal — driver substitution.** The same, on `rental_drivers`.
6. **E9 refusal.** A `draft` rental created before the restriction; `rental_confirm` after it. Expect refusal.
7. **`flagged` does not refuse.** A `flagged` customer; every creation path succeeds; the badge is present. Certifies that the display state never leaked into the predicate.
8. **Batch driver insert is validated once.** Primary plus three additional drivers inserted in one statement, one of them restricted. Expect exactly one refusal naming that person, not three intermediate failures — certifying the deferred trigger was reused rather than a second non-deferred trigger added.

**Existing obligations (S3 / S9)**

9. **Checkout of a pre-existing reservation after a `do_not_rent` is set.** Expect **success**.
10. **Extension of an active rental after a `do_not_rent` is set.** Expect **success**.
11. **Return, settlement, payment, refund, credit note and contract download** on an active rental for a `do_not_rent` customer. Expect **success** throughout.
12. **A correction to a completed rental's driver record.** Expect **success** — certifies scoping rule 1 (§6).
13. **Idempotent replay.** `rental_create_taxed` called twice with the same idempotency key, with a restriction set between the two calls. Expect the second call to return the first rental, not a refusal — certifying the check sits after the idempotency short-circuit.

**Identity and conversion**

14. **The conversion bypass.** A `do_not_rent` customer submits a public booking request and staff convert it. Expect **refusal or forced link** — never a new customer row. *This is the certification gate for §10.*
15. **Strong match refuses a silent create.** A lead whose overrides carry a document number matching an existing customer. Expect refusal naming the existing customer; expect success on re-submission with `p_customer_id`.
16. **Weak match does not auto-block the rental.** A lead sharing a household phone number with an unrelated `do_not_rent` customer; staff assert a different person. Expect the conversion to **succeed** — certifying §4.2's strength semantics and that a recycled or shared number does not refuse a stranger.
17. **Archived does not launder.** Restrict a customer, archive them, then attempt a rental for a record that strongly matches them. Expect refusal.
18. **Concurrency.** Two different leads from the same person, converted simultaneously in two sessions. Expect exactly one customer row and a deterministic outcome for the second — certifying §4.6's content-keyed lock. Expect **no deadlock** when the two leads share two or more identity keys — certifying the sorted lock order.

**Closure, privacy and audit**

19. **Purge self-check.** Run the closure claim path against a disposable project after the DR-A migration. Expect `app.organization_purge_lists_agree()` to return true. *Deliberately run before anything else in the closure suite, because its failure mode is the whole purge.*
20. **CSV export carries no explanation.** Export the customer directory as a manager and as a staff member. Expect the free-text explanation in neither file, and the `HEADERS` list unchanged unless Q4.2 said otherwise.
21. **Public surface discloses nothing.** The booking page, the lead confirmation and the lead notice for a restricted customer are byte-identical to those for an unrestricted one.
22. **Every refusal sentence is mapped.** Each new sentence raised by E1–E4 and E9 appears in `src/lib/supabase/errors.ts` and renders as itself, never as "You do not have permission to do that".

**Regression**

23. `npm run verify` — format, lint, typecheck, unit and PGlite database tests, build. The database tests replay every migration on a fresh in-memory Postgres, so a DR-A migration that is not re-runnable fails here rather than on staging.

---

# 9. Recommended implementation slices

Not authorized; recommended sequencing only. Each slice is independently shippable and independently certifiable.

**Slice 0 — decisions.** Obtain written owner answers to the eleven Tier 1 decisions and the six Tier 2 decisions (§1.2). Record each as approved policy with its ID, and record the recommendations the owner declines. No code. **This slice is the critical path; nothing after it is safe to start.**

**Slice 1 — identity resolution, with no eligibility at all.**
Split the matcher (§4.1a); make the strong branch live (b); add `secondary_phone` (c); add the provenance trigger on `public.customers` (§4.5); add `app.lock_customer_identity` (§4.6); rebuild `convert_booking_lead` as resolve-or-create with `p_customer_id` (§5), writing `customer_documents` for converted leads; add the error mappings including the missing `customer_documents_unique_number_idx` one. Register nothing with the purge list — no new table yet.
**Why first:** it closes the conversion bypass, which §10 says must be closed before DR-A can be certified, and it delivers value on its own — it stops the duplicate accumulation the public booking path produces today. It also carries no commercial-policy dependency beyond Q3.2 and N4.

**Slice 2 — the eligibility state, with no gate.**
The current-state table, the append-only event table, the reason-code list, `expires_on` / `review_on` / optional rental and incident references, the set/clear RPCs with their role thresholds, RLS on both tables, the purge-list registration (§7.3), the badge, the filter, and the manager-scoped read model that the CSV export does not read (§7.2).
**Why before the gate:** an agency can start recording conduct immediately, the data model is proven under RLS and closure before anything depends on it for authorization, and a mistake here refuses nothing.

**Slice 3 — the gate.**
The `BEFORE INSERT OR UPDATE OF customer_id` trigger on `public.rentals`; the eligibility predicate folded into `app.validate_rental_driver_row`; imperative checks with readable sentences in E1, E2, E3, E4 and E9; the override parameter and its transaction-local GUC with a new key (§2.4); scoping rules 1 and 2 (§6); scenarios 1–13 and 17–18.
**Why last:** it is the only slice that can refuse a booking, and it should be the only variable when the first refusal is observed in UAT.

**Slice 4 — E.164, conditional on N3.**
`customers.phone_e164`, its CHECK, its partial tenant-leading index, the client-side country selector and normalization, and the matcher's fourth branch. No backfill. Separable because the matcher degrades cleanly to slice 1's behaviour without it.

**Explicitly not proposed, in any slice:** customer merge, automatic linking, a name-matching branch, an in-database E.164 parser, a scheduled expiry sweep, per-record retention purge, age rules (Q6.1 — out), jurisdictional licence rules (Q6.2 — out), and any change to `rental_check_out`, `rental_extend`, `rental_extension_confirm`, the settlement path or the payment path.

---

# 10. MANDATORY STATEMENT — the booking-conversion duplicate bypass

**Requirement, restated:** DR-A must not be certifiable while booking conversion remains a duplicate-record bypass.

**Does the design in this document close it? — Yes, structurally; and no, absolutely. Both halves are stated, because only the first is a design claim.**

**What is closed.** `convert_booking_lead` is today the only server-side writer of `public.customers` and it inserts unconditionally, with no `select` against the table, no `on conflict`, no `p_customer_id`, and a lock on the lead that serialises nothing about the person (`20261211120000_…:105-116`) [V]; [P] for the lock. §5 removes that unconditional insert. After slice 1, a conversion can create a customer **only** when a locked, document-aware probe of the agency's own records finds no candidate. Every other outcome forces staff either to link to the existing customer — at which point the eligibility gate sees the real record and its real history — or to assert in writing that this is a different person. §4.6's content-keyed advisory lock, taken before the probe and over a sorted key set, closes the read-then-write race that two simultaneous conversions would otherwise slip through. **The "clean new record with no history" outcome, which is the bypass, ceases to be reachable for any person the agency can recognise from their own data.**

**What is not closed, and must not be claimed.** A person who supplies an entirely different name, a different email address, a different telephone number and no identity document will not be matched, because there is nothing to match on. No normalization changes that; mandatory telephone (N3) raises the cost of evasion without eliminating it; SMS or OTP verification would prove control of a number and is out of scope here. There is also a population the design cannot help: **the duplicate records that already exist.** No merge capability exists anywhere in the product [P], none is proposed here, and staging shows 6 of 17 customers inside phone-or-email collision groups holding 31 of 40 rentals [P].

**Certification consequence, stated for the record.** Scenario 14 (§8) is the gate: a `do_not_rent` customer's public booking request, converted by staff, must not produce a new customer row. **DR-A must not be certified before scenario 14 passes.** And DR-A must never be described — in a release note, a UAT sign-off or a sales claim — as *preventing* a determined individual from re-registering. It prevents the accidental and the casual case, which is the overwhelming majority, and it makes the deliberate case visible and expensive. Any stronger claim would be false.

---

# 11. Assumptions

1. The register's S1–S10 are settled and are not re-opened by this assessment.
2. The owner has not yet answered any question in the register; every "recommended default" in it remains a recommendation.
3. DR-A remains **DEFERRED / NOT AUTHORIZED** per the handover documents the register cites. This assessment is planning, not a start.
4. The customer-domain source in `E:\pevvy-master-integration` is identical to `E:\pevvy-followon` at `2c4def5`. **[V] — verified by `diff` across five customer-domain migrations; the only difference found was one trailing whitespace character on line 539 of `20261211120000_…`.**
5. Staging data proportions quoted from the prior audit are illustrative of a pattern at n=17, not rates.

# Outstanding decisions

Eleven Tier 1 (`Q1.1`, `Q1.2`, `Q1.3`, `Q2.1`, `Q2.2`, `Q3.1`, `Q3.2`, **`N1`**, **`N2`**, **`N3`**, **`N4`**), six Tier 2 (`Q4.1`, `Q4.2`, `Q4.3`, `Q5.1`, `Q5.2`, **`N5`**), six Tier 3 (`Q1.4`, `Q2.3`, `Q5.3`, `Q6.1`, `Q6.2`, `Q6.3`). Full text and rationale at §1.2.

# Dependencies

- **Slice 0 → everything.** No migration may be drafted before the Tier 1 answers exist in writing.
- **Slice 1 → §10 certification.** Scenario 14 cannot pass before the conversion rebuild lands.
- **Slice 2 → slice 3.** The gate has nothing to read until the state table exists.
- **N3 → slice 4.** The E.164 column is pointless without a country context at capture.
- **Q4.2 → the read model and `src/features/customers/export.ts`.** Both are written once; see §7.2.
- **§7.3 → account closure.** The purge-list registration must land in the same migration as the tables.
- **DR-A as a whole → S4.** No new public-booking or catalogue entry point that can create rentals should ship before the gate does.

# Blockers

1. **Decision blocker:** eleven Tier 1 decisions unanswered (§1.2). This is the only hard blocker.
2. **Governance blocker:** DR-A implementation is NOT AUTHORIZED. This document does not change that.
3. **Latent production blocker, newly identified:** `rentals.customer_id` is directly updatable by any authenticated staff member with no trigger, no freeze and no RPC (§3.1). This is a live gap today, independent of DR-A. It is not exercised by the shipped UI [V], and this assessment makes no change to it.

# Verification limitations

- **Static analysis only.** No database was queried, no application run, no browser check performed, no migration applied, no function deployed. Every behavioural claim is reasoned from source.
- **No schema or data dump was read by this assessment.** The prior audit's dump-line citations are reproduced as `[P]` and were not independently confirmed. Where this assessment and the prior audit disagree — `rental_confirm`'s security mode (§Confirmed finding 5) — the migration source was read directly and is cited.
- **Scenario 4's premise is inference.** That a direct `PATCH` of `rentals.customer_id` succeeds today is reasoned from the column grant, the freeze list, the RLS predicate and the absence of any trigger on that column. It was **not executed**, and must not be reported as an observed defect until it is.
- **The six migrations in `E:\pevvy-followon` beyond this worktree were checked only for new customer and rental creation paths.** They were not reviewed in full.
- **No live staging or production state was observed.** The staging duplicate counts, the empty `booking_leads` table and the zero archived customers are all inherited from the prior audit and are as of its run.
- **No claim is made about what a user sees.** The refusal-sentence mapping analysis is a reading of `src/lib/supabase/errors.ts`, not a UI observation.
- **Performance of an identity-keyed gate was not measured.** The supporting indexes exist [P]; the cost of a matcher call per rental insert is unquantified.

# Exact next action

**Put the eleven Tier 1 decisions in §1.2 to the owner as a single decision sheet, in that order, and record each answer against its ID — including the four marked NEW, which the existing register does not contain.** Nothing else in DR-A should be started, drafted or scheduled until those eleven answers exist in writing. The decision sheet should carry, verbatim, the three corrections at §1.1 so the owner is not reading a register whose own blocking arithmetic is wrong.
