# PEVVY Wave 2 Owner UAT Guide — 2026-12-22

> ## AMENDMENT - third correction, 2026-12-24 (supersedes both earlier 2026-12-24 revisions)
>
> This guide now targets a **committed, pushed and independently certified successor**. The two
> earlier 2026-12-24 revisions are superseded in full.
>
> ### What this edition targets
>
> |                            | **This edition**                                                                                                                 |
> | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
> | Application successor      | **`a8335dec726c4915335d4735a4967beea394fe7b`** on `integration/wave2-successor`, tree `f1c31ddb7bf6f207a90822ec7572f41fd09c2cc9` |
> | Maintenance-gate successor | **`533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`** on `integration/wave2-gate-successor` - **never a promotion target**              |
> | Migrations                 | **233**; pending against staging's 220 is **13**                                                                                 |
> | Certification              | **Exact-SHA CI 11/11, run `51676375340`** - 323 files / 6,512 tests, **0 failed, 0 pending, 0 todo**, 6 of 6 shards reconciled   |
> | Working tree               | **clean and pushed**                                                                                                             |
> | Scenarios                  | **14**, resequenced so every precondition is produced by an earlier step                                                         |
>
> ### The previous certification warning is WITHDRAWN
>
> The second revision warned that the successor was _"working-tree state, not a commit"_ and that
> **"no CI run has certified the code this guide describes."** **That is no longer true.** The
> successor is committed, pushed and certified at the exact SHA above, and the maintenance gate
> alongside it. §1.1 P0 is satisfied by those two runs.
>
> **What has NOT changed:** Wave 2 is still **not deployed**, no migration has been applied to
> hosted staging, no Edge Function has been deployed, no branch has been promoted, and there is
> **no owner acceptance**. A green CI run certifies the code; it is not a release and not
> acceptance.
>
> ### Superseded identities - do not test against any of these
>
> | Commit                    | Status                                                                                                                                   |
> | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
> | `1909b4a2…` / `70c10c40…` | Declined by the owner (decision D-6); 231 migrations, 314/6312                                                                           |
> | `a118c9a8…` / `fce789df…` | **Measurement runs.** Their CI failed inventory reconciliation _by design_; preserved as evidence and **never to be described as green** |
> | `5d66f04d…` / `467542d1…` | Green at 322/6503 and 323/6505, superseded by the independent-review corrections                                                         |
>
> ### What changed in the implementation since the second revision
>
> Three findings from the independent security, database and frontend reviews, each confirmed
> against the migration DDL before being accepted:
>
> 1. **Clearing the phone** on a customer with a validated identity is refused **on the field**,
>    because the server refuses it. Previously the form accepted it and the save failed at the
>    boundary.
> 2. **Re-spacing an already-validated number** is refused **on the field**, because the server
>    refuses it as a re-label.
> 3. **Refusals now carry the server's own sentence and status.** Permission, conflict and network
>    failures no longer arrive as a message about a phone country.
>
> These add steps **(j)** and **(k)** to §9 and a new **§1.4a**. They add **no new fixture**.
>
> ### Carried forward from the second revision, still true
>
> 1. CSV customer import runs inside a manager authorization (§11).
> 2. Eligibility history is visible to management; the "no history screen exists" limitation is
>    **withdrawn** (§4, §14).
> 3. Wave 2 refusals are mapped to real sentences; MSG-1, MSG-2 and MSG-3 no longer exist.
> 4. The Check out action is **withheld, not refused** (§3).
> 5. Editing a legacy customer is explicitly preserved, and a validated customer's recorded phone
>    country is shown instead of "Not recorded" (§9).
>
> ### Defects corrected in the document itself
>
> Seven execution defects the owner called out, all fixed in §1.3 and the scenario order: a rental
> required to be confirmed and draft at once; a deposit required to be refundable after it was
> waived; a rental required to be confirmed twice; a reserved rental required after every rental
> had been handed over; a checkout refusal expected as a toast from a button that is not offered;
> three unbudgeted drafts created without being named; and a regression check scheduled before the
> step it depends on. §1.5 walks the fixture lifecycle end to end.
>
> **Nothing in this revision deploys anything, and nothing in it is owner acceptance.**

---

## 0. Release boundary — read this first

**Wave 2 is NOT deployed. Wave 2 is NOT owner-accepted.** This guide describes what to do _after_
a separately authorized Wave 2 staging release, and it is not that authorization.

Wave 2 remains gated on all four of the following, in order, with no automatic continuation:

1. The successor is **committed** and certified by an **exact-SHA Verify run**.
2. A successful **Wave 1 staging release**.
3. **Targeted owner acceptance** of that Wave 1 release.
4. A **separate, explicit Wave 2 authorization** from the owner.

Further boundaries that apply throughout:

- **Staging only.** Do not run any of this against production (`ysnumxtzcgzyabrghxwq`). Staging is
  `yeklucfthspvejlkffln`.
- **Synthetic records only.** No real customer names, emails, telephone numbers or documents.
- **A green CI run is not acceptance.** A Verify run replays migrations and runs the unit and
  database suite. It deploys no Edge Function, exercises no Edge runtime, and performs no
  authenticated browser UAT. Neither does an HTTP 200.
- **Account closure and the E5 purge are out of scope** (§17). Do not initiate closure, do not run
  a purge, do not run `npm run smoke:live`.
- **Payments provider work is out of scope.** The billing webhook lineage is a separate candidate.

### Framing the testers must carry

- **A public booking request creates a LEAD, never a confirmed rental.** The car is not held. Only
  a staff conversion creates a reserved rental.
- **A downloaded signed agreement is REGENERATED from recorded evidence.** It is not an immutable
  stored signed artifact. The PDF is rendered at download time from the frozen contract snapshot
  plus the recorded signature, and carries the line _"Rendered from the recorded signature and
  issued terms"_. A byte-identical file across two downloads is not expected and not required.
- **Deposit money is a liability, not revenue.** Collecting, applying, releasing or refunding a
  deposit must never move the rental's invoice, credit, tax or balance figures.
- **The deposit gate measures AVAILABLE money, not collected money.** Deposit funds authorized for
  return are committed elsewhere and cannot also stand behind a handover. §3 proves this directly.

---

## 1. Preconditions for the whole run

### 1.1 Release preconditions (engineer, before the owner starts)

| #      | Precondition                                                           | Why it matters                                                                                                                                                                                                                  | How to confirm                                                                                                                                                                                                                             |
| ------ | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **P0** | The successor is **committed** and certified at that exact SHA         | Testing an uncertified tree, then releasing a different SHA, means the UAT evidence refers to nothing                                                                                                                           | **SATISFIED.** `a8335dec726c4915335d4735a4967beea394fe7b`, exact-SHA CI run `51676375340`, **11/11 jobs green**, 323 files / 6,512 tests, 0 failed, 0 pending, 0 todo. Gate: `533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`, run `51676486929` |
| P1     | All **233** migrations applied to staging                              | Staging holds 220, so **13** are pending — including the two new ones                                                                                                                                                           | `npm run setup:check`                                                                                                                                                                                                                      |
| P2     | **`customer-phone-identity` Edge Function deployed and ACTIVE**        | **New in Wave 2.** Manual customer create _and_ edit both route through it, and direct `INSERT` on `public.customers` is revoked from `authenticated`. If it is not deployed, **no one can create or edit any customer at all** | `npm run setup:site -- <domain>`                                                                                                                                                                                                           |
| P3     | **`public-booking` Edge Function redeployed**                          | Wave 2 changed it (country-qualified phone validation)                                                                                                                                                                          | same                                                                                                                                                                                                                                       |
| P4     | TOTP enforced; every test account enrolled                             | The phone-identity function refuses a session below AAL2. The mapped sentence is `Verify your second factor, then try again.`                                                                                                   | Sign in once per account                                                                                                                                                                                                                   |
| P5     | Project ref in `supabase/.temp/project-ref` equals the staging project | Guard against running on the wrong tenant                                                                                                                                                                                       | `npm run setup:check`                                                                                                                                                                                                                      |

| **P6** | **Do NOT pre-set an agency default deposit.** W2-01 step (a) sets it to **0** on purpose, and the guide moves it to **500.00** at step (c) itself | Deposit coverage is deliberately staged: zero-default compatibility in W2-01 (a)(b), positive-default **freezing** in W2-04 (f)(g) at **500.00**, and positive-requirement **checkout enforcement** in W2-02 at **300.00**. A default set in advance breaks step (b) | Leave the field as the agency has it; W2-01 (a) is where it is set |

If **P2 fails, stop.** Every customer-facing scenario below will fail for the wrong reason.

**P6 is a caution, not a task.** The deposit scenarios set every amount they need, in order. The risk it guards against is a tester "helpfully" configuring a default in advance and silently invalidating W2-01 step (b).

### 1.2 Accounts

Four signed-in accounts in **one** designated staging agency. Role identifiers and the labels the
product shows:

| Identifier | Shown as          | Needed for                                                                                          |
| ---------- | ----------------- | --------------------------------------------------------------------------------------------------- |
| `owner`    | **Owner**         | Do not rent, reinstatement from Do not rent, agency settings                                        |
| `admin`    | **Administrator** | Same authority as Owner for every Wave 2 boundary below                                             |
| `manager`  | **Manager**       | Deposit adjust/waive, eligibility transitions, Restricted approval, eligibility history, CSV import |
| `staff`    | **Staff**         | Negative controls — every refusal and every concealment below is checked as Staff                   |

A second agency ("tenant B") is needed once, in §13, for the isolation check.

### 1.3 Fixture budget — three rentals, four customers, two disposable drafts

Everything in §2–§15 runs on this set. Do not create more.

| Fixture                                   | Build it as                                                                                                                | Used by                  |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| **CUST-A** — ordinary **legacy** hirer    | Reuse an existing staging `Can rent` customer created **before** Wave 2, so it has **no** country-qualified phone identity | §2, §6, §9, §16.1, §16.3 |
| **CUST-B** — status walker                | New; walked `Can rent` → `Flagged` → `Restricted` → `Do not rent`                                                          | §4, §5, §7, §14          |
| **CUST-C** — refused hirer                | New; set to `Do not rent` in §6                                                                                            | §6, §12                  |
| **CUST-D** — international, **validated** | New; created in §8 with a country-qualified number, so it **has** an identity pair                                         | §8, §9, §10              |
| **R1** — deposit rental                   | Confirmed in §2 **while the agency default is 0**, hirer CUST-A                                                            | §2, §3                   |
| **R2** — eligibility rental               | Built as a **draft** in §2, confirmed in §5 **after the default is 500**, hirer CUST-B                                     | §2, §5, §6, §7           |
| **R3** — converted rental                 | Created **only** by converting the §12 booking lead                                                                        | §12, §13, §16.4          |
| **D1** — disposable draft                 | Created in §5 (second CUST-B draft); its hirer is reassigned to CUST-C in §6                                               | §5, §6                   |
| **D2** — disposable draft                 | Created in §6, CUST-A as hirer with CUST-C as an **additional driver**                                                     | §6                       |

**Why D1 and D2 exist, and why they are not a fourth and fifth rental.** The eligibility commitment
guard can only be exercised on a rental that **must never reach `reserved`** — proving a refusal
requires something to refuse. A draft holds no vehicle, carries no contract and moves no money, so
it is not a commitment; D1 and D2 are negative controls, each pressed once and left unconfirmed.
Cancel or delete both at the end of the run (§17). If either ever reaches `reserved`, that is the
failure the scenario was looking for.

**Two imported customers** are also produced, by the §11 CSV. They are import output, not designed
fixtures: keep the file to two rows and archive both records afterwards.

### 1.4 Message mapping — the previous "expect a generic sentence" rule is WITHDRAWN

The previous edition told testers to accept `You do not have permission to do that.` and `Some of
the values entered are not valid. Check the highlighted fields.` in place of the real sentence, and
to log the gap as MSG-1/2/3. **That is no longer correct.** `src/lib/supabase/errors.ts` now maps
every Wave 2 refusal this guide exercises.

**New rule for the whole run:** the refusal **and** its wording are both pass criteria. A correct
refusal that arrives as `You do not have permission to do that.` or as `Some of the values entered
are not valid…` is now a **regression in the message mapping** — record it as **MSG-n** and fail
the wording, while still passing the security behaviour if the operation was genuinely blocked.
Never pass a scenario because a good sentence appeared without the operation being blocked.

Sentences the owner should expect to see verbatim are quoted inside each scenario. The generic
fallback remains correct for anything **not** listed in a scenario — an unrecognised database
refusal still answers generically, deliberately, because an unmapped sentence must not leak
management reasoning.

#### 1.4a Refusals now carry the server's own sentence

Every refusal from the `customer-phone-identity` Edge Function used to reach the screen as one
sentence — _"The customer could not be saved. Check the phone country and number, then try again."_
— regardless of what had gone wrong. A billing-restricted agency, a user who had not completed the
second factor, and a colleague saving the same customer a moment earlier were all reported as a
telephone problem.

**That is corrected in this successor.** The function's own message and HTTP status now map through
to the error the screen shows:

| Server status | What the tester should now see                                                                     |
| ------------- | -------------------------------------------------------------------------------------------------- |
| 403           | _"You are not authorized to change customers in this agency."_ — **not** pinned to the phone field |
| 409           | _"Customer details changed. Refresh and review again."_                                            |
| 400           | the function's validation sentence, marked **on the phone field**                                  |
| unreachable   | a sentence naming the **connection**, not the phone                                                |

**Testers should record the exact wording** wherever a customer save is refused. A refusal that
still reads _"Check the phone country and number"_ when the cause was permission, a conflict or a
network failure is a **defect in this successor**, not a known limitation.

## 1.5 Fixture lifecycle — run the scenarios in this order

Each row's preconditions are produced by the rows above it. Running out of order breaks the run.

| §   | Scenario                                                     | State at the end of it                                                                                             |
| --- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| 2   | W2-01 Deposit configuration and freeze                       | Agency default **500**. R1 `reserved`, required **0**. R2 exists as a **draft**. CUST-B `Can rent`                 |
| 3   | W2-02 Deposit adjustment, availability and the checkout gate | R1 `active`, required **300**, collected **300**, handed over. R1 adjust controls gone                             |
| 4   | W2-03 Eligibility status, roles and history                  | CUST-B `Restricted`, two history entries, one with a confidential explanation                                      |
| 5   | W2-04 Restricted approval                                    | R2 `reserved`, required **500** (frozen at confirmation), **500 collected**. Approval consumed. D1 exists, refused |
| 6   | W2-05 Do-not-rent refusal                                    | CUST-C `Do not rent`. D1 and D2 both refused and still drafts. R2 still has CUST-B                                 |
| 7   | W2-06 Fulfilment of existing obligations                     | CUST-B `Do not rent`. R2 checked out, paid, returned, deposit refunded, **completed**                              |
| 8   | W2-07 International phone entry                              | CUST-D exists with a validated identity                                                                            |
| 9   | W2-08 Legacy editing and validated phone correction          | CUST-A and CUST-D both edited and saved; neither acquired an invented country                                      |
| 10  | W2-09 Duplicate and ambiguous identity                       | One extra separate-person record, saved with a reason                                                              |
| 11  | W2-10 CSV import authorization                               | Two imported customers; one refused non-manager attempt                                                            |
| 12  | W2-11 Public booking and conversion                          | R3 `reserved`, frozen at **500**, then **waived to 0**                                                             |
| 13  | W2-12 Availability, duplicate conversion, tenant isolation   | Exactly one rental from the lead                                                                                   |
| 14  | W2-13 Eligibility governance and confidential information    | Nothing changed; read-only checks                                                                                  |
| 15  | W2-14 Expenses breakdowns                                    | Nothing changed; read-only checks                                                                                  |
| 16  | Wave 1 regression checks                                     | R3 carries two agreement versions                                                                                  |

---

## 2. Scenario W2-01 — Automatic deposit configuration and confirmation-time freezing

**Preconditions.** P0–P5. A vehicle free for three future windows. CUST-A exists as a pre-Wave-2
`Can rent` record.

> ### ⚠ Deposit coverage note — read before step (a). NOT an instruction to change anything.
>
> **Do not set a positive default before step (a).** Step (a) sets the default to **0 deliberately**,
> and steps (b) and (d) depend on it. An earlier revision of this guide carried a precondition
> telling the tester to set $300 first. **That was wrong** — it would have broken step (b)'s
> expected empty state and collided with the 500.00 used at step (c). It is withdrawn.
>
> **Three different things are being proved, in three different places. Do not conflate them:**
>
> |                                               | What it means                                                                                         | Where it is proved                                                                                                                                                                            |
> | --------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
> | **Zero-default compatibility**                | A zero default is a _configured_ requirement of 0, not "unset", and it does not block anything        | **W2-01 (a)(b)** here, plus the pre-release live check: **0 of 12** reserved rentals carry a requirement, so no existing reservation is blocked by the new guard                              |
> | **Positive-default freezing**                 | A positive agency default is captured **at confirmation** and never backfills an existing reservation | **W2-01 (c)(d)** proves the non-backfill half — R1 stays 0 after the default moves to 500. **W2-04 (f)(g)** proves the freeze half — R2 confirms under the 500 default and freezes **500.00** |
> | **Positive-requirement checkout enforcement** | A rental with a positive requirement cannot be handed over while available funds fall short           | **W2-02 (b)(e)(f)(j)** — requirement **300.00**, `Check out` **withheld** at 100.00 available, permitted once 300.00 is available                                                             |
>
> **The owner-directed positive amount is already present in this guide.** The $300 figure appears
> as W2-02's adjusted requirement, and 500.00 as the frozen agency default in W2-01 (c) and
> W2-04 (g). Both are documented test amounts; no new figure is needed and none is introduced.
>
> **Zero-requirement compatibility is not proof of positive-deposit enforcement**, and this guide
> never relies on it being so. The pre-release check establishes only that **no existing
> reservation is blocked**. Everything about whether the deposit machinery _works_ is established
> by the positive amounts above.

**Exact navigation.**

- Agency default: sidebar **Agency → Settings** (`/settings`) → section rail **Contract terms**
  (`/settings#contract`) → card **Policies** → field **`Default security deposit (<CUR>)`**, hint
  _"Applied when a reservation is confirmed. Existing reservations stay unchanged; a manager can
  adjust or waive a confirmed requirement with a reason. Enter 0 when no deposit is required."_ →
  **`Save terms`**.
- Rental: **Operations → Rentals** (`/rentals`) → **New** (`/rentals/new`) → read-only field
  **`Default security deposit`** → create → open the rental (`/rentals/:rentalId`) →
  **`Confirm reservation`** → card **`Security deposit`**.

**Inputs.**

| Step | Actor       | Input                                                                                       |
| ---- | ----------- | ------------------------------------------------------------------------------------------- |
| a    | **Owner**   | Set `Default security deposit` to **0**, press `Save terms`                                 |
| b    | Staff       | Create **R1** for CUST-A, then press **`Confirm reservation`**                              |
| c    | **Owner**   | Set the default to **500.00**, press `Save terms`                                           |
| d    | Staff       | Re-open **R1** and read the `Security deposit` card                                         |
| e    | Staff       | Create **R2** for CUST-B (still `Can rent`) and **leave it as a draft — do NOT confirm it** |
| f    | Manager     | On **R2**, look for a `Set requirement` button                                              |
| g    | **Manager** | Open `/settings#contract`                                                                   |

**Expected outcome.**

- (a) toast **`Contract terms saved`** / _"New contracts will carry this wording."_
- (b) R1's `Security deposit` card shows the empty state _"No deposit is required on this rental,
  and none has been taken."_ Zero is a configured requirement, not "unset".
- (d) **R1 is unchanged. Still 0.** The settings change does not backfill a confirmed reservation.
- (e) R2 stays `draft`. **R2 is confirmed in §5, not here** — the eligibility approval card renders
  only while a rental is a draft, so R2 must survive §4 unconfirmed. This is the single most
  important sequencing rule in the guide.
- (f) **No adjust button exists on a draft.** `Set requirement` / `Change requirement` is rendered
  only when the rental is `reserved` **and** the account can manage deposits. Its absence here is
  correct, not a missing control.
- (g) Manager sees the field _disabled_, no save bar, and the info alert **`You have view-only
access`**.

**Role / authorization boundaries.**

| Action                                | Owner  | Administrator | Manager                   | Staff                     |
| ------------------------------------- | ------ | ------------- | ------------------------- | ------------------------- |
| Set the agency default deposit        | Yes    | Yes           | **No — view-only banner** | **No — view-only banner** |
| Create a rental and confirm it        | Yes    | Yes           | Yes                       | Yes                       |
| See the adjust control on a **draft** | **No** | **No**        | **No**                    | **No**                    |

**Required evidence.** The Settings field with its hint; R1's deposit card after (d); R2 showing
`draft` with no adjust control; the Manager view of `/settings#contract`.

**Pass.** R1 = 0 after the default moved to 500. R2 is still a draft. Manager and Staff cannot edit
the agency default.

**FAILURE looks like.** R1 shows 500 after step (c) — the setting backfilled a confirmed
reservation, which is a contractual term changed retroactively. A Manager can save the agency
default. R2 is confirmed at this point (it will make §5 untestable). A `Set requirement` button
appears on a draft.

---

## 3. Scenario W2-02 — Deposit adjustment, available funds, and the checkout gate

**Reuses R1 only. Creates nothing.**

**Preconditions.** §2 complete. R1 is `reserved`, requirement 0, agency default now 500.

**Exact navigation.** `/rentals/:R1` → card **`Security deposit`** → header button
**`Set requirement`** (it reads **`Change requirement`** once a requirement exists) → dialog
**`Change deposit requirement`**, caution banner **`Reason required`** / _"The adjustment is
recorded with the staff member and reason. It applies to this reservation only."_, amount field
**`Required deposit (<CUR>)`** hint _"Enter 0 only by selecting the waiver below."_, tick box
**`Waive the deposit requirement for this reservation`**, field **`Reason`**.
Handover is the rental header button **`Check out`** → dialog → **`Hand over`**.

**Inputs.**

| #   | Actor   | Input                                                                   |                              |
| --- | ------- | ----------------------------------------------------------------------- | ---------------------------- |
| a   | Manager | `Set requirement` → **300.00**, Reason **`ab`**                         | reason too short             |
| b   | Manager | Same dialog, Reason **`Long-stay corporate hire, reduced hold agreed`** | valid                        |
| c   | Manager | Re-open, enter **300.00** again                                         | same amount                  |
| d   | Staff   | Open the deposit card and look for `Change requirement`                 | must be absent               |
| e   | Staff   | Collect **100.00** via **`Collect $300.00`** → Record payment           | partial                      |
| f   | Staff   | Read the rental header and the alert above the financial card           | **do not press anything**    |
| g   | Manager | **`Authorize return`** of **50.00**                                     | proves available ≠ collected |
| h   | Manager | Cancel that authorization                                               | restores the position        |
| i   | Staff   | Collect the remaining **200.00**                                        |                              |
| j   | Staff   | **`Check out`** → fill handover → **`Hand over`**                       | must succeed                 |
| k   | Manager | Re-open the deposit card on R1                                          | adjust must be gone          |

**Expected outcome.**

- (a) inline critical alert **`Provide a reason between 3 and 1000 characters.`** Nothing saved.
- (b) card shows `Required` **300.00**, sub-hint _"Agreed on the contract"_, badge
  **`Not collected`**.
- (c) refused with **`The deposit requirement is already that amount.`**
- (d) **Staff sees no `Change requirement` button at all.** The gating is hidden, not disabled.
- (e) card shows `Collected` **100.00**, `Held` **100.00**, `Still to collect` **200.00**, badge
  **`Partly collected`**.
- (f) **The `Check out` action is WITHHELD — there is nothing to press and no error toast.**
  This is the correction that matters most in this scenario: the previous edition told the tester
  to press `Check out` and read a refusal. In this implementation the primary action is simply not
  offered, and a caution alert appears instead:

  > **Collect the deposit before handing the vehicle over**
  > 300.00 is required and 100.00 is available, leaving 200.00 outstanding. A manager can adjust
  > or waive the requirement instead.

  with a **`Collect deposit`** button beside it for an account that may take a payment. The rental
  stays `reserved`: no handover timestamp, no odometer write, no vehicle odometer change, no
  payment or schedule mutation.

- (g) **The alert must now read `300.00 is required and 50.00 is available, leaving 250.00
outstanding`, although 100.00 has been collected.** The card gains `Authorized to return` 50.00.
  This is the whole point of the gate keying on _available_: money promised back to the customer is
  committed elsewhere and cannot also stand behind the keys. `Collected` must still read 100.00 —
  it never falls.
- (h) the alert returns to _"…100.00 is available, leaving 200.00 outstanding"_.
- (i) card shows `Collected` 300.00, `Held` 300.00, no `Still to collect`.
- (j) the alert disappears, **`Check out`** appears, handover succeeds; toast **`Vehicle handed
over`** / _"The contract is now out with the customer."_
- (k) **`Change requirement` is absent** — R1 is `active`.
- Throughout: R1's **subtotal, discount, tax, total and balance due are unchanged by every deposit
  movement.** Deposit money never appears in invoice or revenue figures.

If a stale browser tab is used to press `Check out` while the deposit is short, the database still
refuses it and the mapped sentence is **`Collect the full required deposit before handing the
vehicle over. The deposit panel shows what is required, what is available and what is still
outstanding.`** This is a secondary check, not the primary one.

**Role / authorization boundaries.**

| Action                                                                         | Owner | Administrator | Manager | Staff                         |
| ------------------------------------------------------------------------------ | ----- | ------------- | ------- | ----------------------------- |
| Set / change / waive the requirement (while `reserved`)                        | Yes   | Yes           | **Yes** | **No — button not rendered**  |
| Collect a deposit                                                              | Yes   | Yes           | Yes     | **Yes** (deliberate)          |
| Apply to a charge / Authorize return / Record refund / Cancel an authorization | Yes   | Yes           | Yes     | **No — buttons not rendered** |
| Check out                                                                      | Yes   | Yes           | Yes     | Yes                           |

**Required evidence.** The dialog with the `Reason required` banner; the card at partial collection;
**the withheld-checkout alert naming 300.00 / 100.00 / 200.00**; the same alert after (g) naming
300.00 / 50.00 / 250.00; the card after handover; the Staff view of the card showing no manager
buttons; a before/after of R1's **Total** and **Balance due** proving deposit activity did not move
them.

**Pass.** The reason is mandatory and bounded. The adjustment is single-use and bound to this
rental. Checkout is withheld on available funds, not collected funds. Settlement totals are
untouched. The adjust control disappears at handover.

**FAILURE looks like.** `Check out` is offered while the deposit is short. The alert quotes
`Collected` where it should quote available — i.e. step (g) still says 200.00 outstanding after
50.00 was authorized for return. A reason under 3 characters is accepted. A Staff account sees
`Change requirement`. The requirement can still be changed after handover. R1's Total or Balance
due moves when a deposit is collected, applied, authorized or refunded.

---

## 4. Scenario W2-03 — Eligibility status, role permissions and the history record

**Preconditions.** CUST-B exists and is `Can rent`. R2 is a draft for CUST-B.

**Exact navigation.** **Operations → Customers** (`/customers`) → open CUST-B
(`/customers/:customerId`) → the **first card in the left column**, titled **`Rental eligibility`**,
described _"This status applies within this agency. Existing reservations and their return,
payment, refund and settlement operations remain in place."_ → button **`Manage status`** → dialog
**`Update rental eligibility`**. Below the badge and alert, management accounts also see the
section **`Eligibility history`**.

**Inputs.**

| #   | Actor     | Input                                                                                                                                                                                                                                                          |
| --- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a   | **Staff** | Open CUST-B and read the whole card                                                                                                                                                                                                                            |
| b   | Manager   | `Manage status` → Eligibility status **`Flagged`**, Reason category **`Conduct`**, Reason `Late return, verbal warning given`, confidential field left empty → **`Set Flagged`**                                                                               |
| c   | Manager   | `Manage status` → **`Restricted`**, category **`Safety`**, Reason `Two at-fault incidents in six months`, **Confidential management explanation** `Insurer notified; see broker email`, Related rental **R2**, Review date **+90 days** → **`Set Restricted`** |
| d   | Manager   | `Manage status` → open the **Eligibility status** list                                                                                                                                                                                                         |
| e   | Manager   | `Manage status` → `Restricted`, Reason **`ok`** (2 characters)                                                                                                                                                                                                 |
| f   | Manager   | Read the **`Eligibility history`** section                                                                                                                                                                                                                     |
| g   | **Staff** | Re-open CUST-B and look for `Eligibility history`                                                                                                                                                                                                              |

**Expected outcome.**

- (a) **Staff sees the card, the badge and the helper line, and nothing else.** No `Manage status`
  button, no `Reinstate customer` button, **and no `Eligibility history` section**. The operational
  status is visible; the management reasoning is not.
- (b) badge **`Flagged`** (caution tone) with the line _"Warning only; no extra approval is
  required."_ and the alert **`Review this customer`** / _"The team has recorded a customer
  warning. A flagged status does not add an approval step."_ Toast **`Eligibility updated`**.
  **Flagged introduces no approval step anywhere.**
- (c) badge **`Restricted`** (critical) with _"A manager must approve each new rental commitment."_
  and the alert **`Check eligibility before a new rental`** / _"Existing contractual obligations
  continue. This status affects new rental commitments and reassignment only."_
- (d) **`Do not rent` is not offered to a Manager.** The list contains only the statuses the
  customer is not already in, from `Flagged` and `Restricted`.
- (e) the confirm button stays **disabled** below 3 characters; nothing is written.
- (f) **New in the successor.** The history is a reverse-chronological list under the heading
  **`Eligibility history`**, each entry showing: a **previous → new** badge pair
  (`Can rent` → `Flagged`, then `Flagged` → `Restricted`), the **reason category** in bold followed
  by the **reason**, the **actor's display name**, the **timestamp**, and — for (c) — the related
  rental as **`Rental <reference>`** and **`Review on <date>`**. The confidential line appears with
  a padlock and the prefix **`Management only:`**. The section closes with _"This record cannot be
  edited or removed. A correction is recorded as a further decision."_
  There is **no edit and no delete** on any entry.
- (g) **Staff sees no history section at all** — not an empty one, not a locked one. The component
  is not rendered for a non-management role, and the row-level policy on the underlying table would
  return nothing even if it were.
- On `/customers`, CUST-B's row shows a badge. A `Can rent` customer shows **no badge at all** —
  that is correct, not a missing badge.
- A customer with no decisions yet shows the empty state **`No eligibility decisions recorded`** /
  _"Every change to this customer's rental eligibility is kept here, with who made it and why."_

**Role / authorization boundaries.**

| Operation                               | Owner   | Administrator | Manager | Staff                    |
| --------------------------------------- | ------- | ------------- | ------- | ------------------------ |
| View the status badge                   | Yes     | Yes           | Yes     | **Yes**                  |
| Set `Flagged` / `Restricted`            | Yes     | Yes           | **Yes** | **No**                   |
| Set `Do not rent`                       | **Yes** | **Yes**       | **No**  | **No**                   |
| Reinstate from `Flagged` / `Restricted` | Yes     | Yes           | **Yes** | **No**                   |
| Reinstate from `Do not rent`            | **Yes** | **Yes**       | **No**  | **No**                   |
| Enter a confidential explanation        | Yes     | Yes           | Yes     | **Not offered**          |
| **Read the eligibility history**        | Yes     | Yes           | **Yes** | **No — section absent**  |
| **Read a confidential explanation**     | Yes     | Yes           | **Yes** | **No — never requested** |

**Required evidence.** Each badge state with its helper line; the Manager's status list showing no
`Do not rent`; the Staff view of the card with no buttons and no history; the dialog showing
**`Reason`** (hint _"This is recorded in the management audit history."_) and **`Confidential
management explanation`** (hint _"Optional. Only managers, admins and owners can view this
explanation."_); the Manager's history with both entries and the `Management only:` line.

**Pass.** Every transition is reason-mandatory, role-correct and recorded. The history renders both
decisions with actor and timestamp. Staff sees the badge and nothing behind it.

**FAILURE looks like.** A Staff account sees `Manage status`, `Reinstate customer`, or any part of
`Eligibility history`. A confidential explanation is visible to Staff by any route, including a
page source or a network response. A Manager can select `Do not rent`. A status change saves with a
2-character reason. `Flagged` blocks a new rental. A history entry offers an edit or a delete. The
history is missing for a Manager after a transition was recorded.

---

## 5. Scenario W2-04 — Restricted-customer approval flow, and the 500 freeze

**Reuses CUST-B (now `Restricted`) and R2 (still a draft). Creates D1.**

**Preconditions.** §4 complete. **R2 is still a `draft`** with CUST-B as the primary hirer. The
agency default is 500.00.

> **Why R2 was left unconfirmed.** The approval card renders **only while the rental is a draft**.
> There is no path from `reserved` back to `draft`, so a rental confirmed in §2 cannot be used
> here. R2's confirmation is this scenario's step (d), and that same confirmation is where the
> **500.00 freeze** is proved.

**Exact navigation.** `/rentals/:R2` while `draft` → card **`Customer eligibility`** (it sits above
the financial overview) → button **`Review Restricted customer`** → dialog **`Approve this rental
commitment`**, field **`Approval reason`** hint _"This is stored in the management audit history."_
→ **`Record approval`**.

**Inputs.**

| #   | Actor   | Input                                                                                                              |
| --- | ------- | ------------------------------------------------------------------------------------------------------------------ |
| a   | Staff   | Press **`Confirm reservation`** on R2 with no approval recorded                                                    |
| b   | Staff   | Look for **`Review Restricted customer`** on R2                                                                    |
| c   | Manager | **`Review Restricted customer`** → `Approval reason` **`ok`** (2 characters)                                       |
| d   | Manager | Same dialog → `Approval reason` **`Manager approved: deposit doubled, named driver only`** → **`Record approval`** |
| e   | Manager | Press **`Review Restricted customer`** again before confirming                                                     |
| f   | Staff   | Press **`Confirm reservation`** on R2                                                                              |
| g   | Staff   | Read R2's **`Security deposit`** card                                                                              |
| h   | Staff   | Collect the full **500.00** deposit on R2                                                                          |
| i   | Manager | Create **D1**, a second draft for CUST-B, and press **`Confirm reservation`**                                      |

**Expected outcome.**

- Before approval the card shows the caution alert **`Manager approval required`** —
  _"&lt;name&gt; has a Restricted status. A manager must record approval for this rental before
  confirmation."_
- (a) **confirmation is refused and R2 stays `draft`.** The mapped sentence is **`This customer is
Restricted. A manager must approve the commitment before the rental is confirmed.`**
- (b) **Staff does not see the approval button.**
- (c) `Record approval` stays **disabled** below 3 characters.
- (d) toast **`Approval recorded`** / _"Confirm this rental to complete the commitment."_ The card
  then reads _"Manager approval is already recorded for this rental. Confirm the reservation to
  consume it."_ and the button is gone.
- (e) there is no button to press. If one is reached from a stale tab, the refusal is **`A manager
approval is already recorded for this customer on this rental. Confirm the rental to use it.`**
- (f) confirmation succeeds. The approval is **consumed**. The `Customer eligibility` card
  disappears entirely, because R2 is no longer a draft.
- (g) **R2's requirement is 500.00** — frozen from the agency default at the moment of
  confirmation, with the sub-hint _"Agreed on the contract"_ and badge **`Not collected`**. This is
  the second half of the §2 proof: R1 froze at 0, R2 froze at 500, and neither moved when the other
  was set.
- (h) card shows `Collected` 500.00, `Held` 500.00, badge changes away from `Not collected`.
  **This money is needed in §7 — do not waive, apply or refund it here.**
- (i) **D1 is refused and stays a draft.** The approval was one-time and bound to _this rental and
  this person_; it cannot be replayed, reused on another rental, or reused for another customer.
  The sentence is the same as (a).

**Role / authorization boundaries.** Record an approval: Owner / Administrator / Manager **yes**,
Staff **no** (**`Only a manager, administrator or owner can approve a Restricted customer for a
rental.`** if reached directly). Consume it by confirming: any role that can confirm a rental.
An approval reason submitted for a customer who is **not** Restricted is refused with **`An
approval reason applies only to a Restricted customer.`**

**Required evidence.** The card before approval; the dialog naming the restricted person; the card
after approval; the refusal at (a) with its exact sentence; R2's 500.00 deposit card after (g);
R2 after (h) showing 500.00 held; the refusal at (i); the Staff view with no button.

**Pass.** No commitment without an approval; exactly one commitment per approval; Staff cannot
self-approve; R2 freezes at 500.00 and holds 500.00.

**FAILURE looks like.** Confirmation succeeds at (a). A Staff account can record an approval. One
approval confirms two rentals. The approval survives confirmation and can be reused. R2's
requirement is 0 or blank after confirmation — the freeze did not run, and §7's refund has nothing
to refund.

---

## 6. Scenario W2-05 — Do-not-rent refusal across all three commitment paths

**Reuses CUST-A, CUST-C, D1 and R2. Creates D2.**

**Preconditions.** §5 complete. R2 is `reserved` with CUST-B and 500.00 held. D1 exists as a draft
with CUST-B as hirer.

**Exact navigation.** `/customers/:CUST-C` → `Rental eligibility` → `Manage status`.
Then `/rentals/:D1` and `/rentals/:D2` → drivers section → **`Confirm reservation`**.

**Inputs.**

| #   | Actor       | Input                                                                                                                                                  |
| --- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| a   | **Owner**   | CUST-C → `Manage status` → **`Do not rent`** → category **`Documentation`**, Reason `Licence presented could not be verified` → **`Set Do not rent`**  |
| b   | Staff       | On **D1**, reassign the primary hirer from CUST-B to **CUST-C**, press `Confirm reservation`                                                           |
| c   | Staff       | Create **D2** with **CUST-A** as hirer and **CUST-C as an additional driver**, press `Confirm reservation`                                             |
| d   | Staff       | On **R2** (already `reserved`), attempt to reassign the hirer to **CUST-C**                                                                            |
| e   | **Manager** | Open CUST-C and look for `Manage status` and `Reinstate customer`                                                                                      |
| f   | **Owner**   | CUST-C → `Reinstate customer` → category **`Identity verification`**, Reason `Original licence produced and verified at the counter` → **`Reinstate`** |
| g   | **Owner**   | Set CUST-C back to **`Do not rent`** with the same category and reason as (a)                                                                          |

**Expected outcome.**

- (a) badge **`Do not rent`** (critical) with the line _"New rental commitments are refused until an
  owner or admin reinstates this customer."_ Toast **`Eligibility updated`**.
- (b), (c), (d) **all three refused.** D1 and D2 stay drafts; R2 keeps CUST-B. The mapped sentence
  is **`This customer is marked Do not rent. An owner or agency administrator must reinstate them
before a new rental commitment.`**, and on a draft the eligibility card additionally shows the
  critical alert **`This rental cannot be confirmed`** — _"&lt;name&gt; is marked Do not rent. An
  owner or agency admin must reinstate the customer before a new commitment."_
- The additional-driver path (c) is enforced **independently of the hirer**: a clean hirer does not
  launder a Do-not-rent additional driver through.
- (e) **the Manager sees NO buttons at all on a Do-not-rent customer** — neither `Manage status`
  nor `Reinstate customer`. This corrects the previous edition, which told the tester to press a
  button and read a refusal. The badge, the helper line and the history are all a Manager gets.
  If the transition is reached directly, the sentence is **`Only an owner or agency administrator
can change a Do not rent status, and only by reinstating the customer.`** A Manager attempting
  the reinstatement specifically gets **`Only an owner or agency administrator can reinstate a Do
not rent customer.`**
- (f) succeeds; toast **`Customer reinstated`**; badge returns to **`Can rent`**, the warning alert
  disappears, and a third history entry is written (`Do not rent` → `Can rent`, marked
  **`Reinstatement`**).
- (g) returns CUST-C to `Do not rent` for §12. A fourth history entry is written.
- No public-facing surface ever discloses that CUST-C is restricted (§12).

**Role / authorization boundaries.** Declare `Do not rent`: **Owner / Administrator only.**
Reinstate from `Do not rent`: **Owner / Administrator only.** For a Manager and for Staff the
controls are **not rendered** in either direction. A Manager _can_ still reinstate from `Flagged`
or `Restricted` — that path is unchanged and is not tested here.

**Required evidence.** The refusal on each of the three commitment paths, with the exact sentence;
the Manager's view of CUST-C showing no action buttons; the Owner's successful reinstatement; the
badge before and after; D1 and D2 both still showing `draft`.

**Pass.** All three commitment paths refuse. Only Owner/Administrator can declare or lift it. A
Manager has no control to press.

**FAILURE looks like.** D1 or D2 reaches `reserved`. R2's hirer is successfully reassigned to
CUST-C. A Manager sees `Manage status` or `Reinstate customer` on a Do-not-rent customer, or clears
the status by any route including setting `Flagged`. A Staff account sees any of these controls.
The refusal arrives as `You do not have permission to do that.` (MSG regression).

---

## 7. Scenario W2-06 — Fulfilment of EXISTING obligations by a Do-not-rent customer

**This is the scenario that proves Wave 2 did not break the business.** It reuses R2 and CUST-B and
creates nothing.

**Preconditions.** R2 is **`reserved`** with CUST-B as hirer, confirmed in §5 under a valid
approval, with **500.00 collected and held**. CUST-B is `Restricted` from §4.

**Setup step, performed first.** As **Owner**, move CUST-B to **`Do not rent`** — category
**`Conduct`**, reason `Pattern of late returns; no further commitments` — **after** R2 was
confirmed and the deposit taken. Screenshot the badge with a visible timestamp before going on.

**Exact navigation.** `/rentals/:R2` → the ordinary lifecycle buttons **`Check out`**,
**`Record return`**, **`Record payment`**, **`Complete rental`**, plus the deposit card's
**`Authorize return`** and **`Record refund`**, and the **`Issue contract`** / download controls.

**Inputs.** With CUST-B at `Do not rent`, perform, in this order, on R2:

| #   | Actor   | Operation                                                                      |
| --- | ------- | ------------------------------------------------------------------------------ |
| a   | Staff   | **`Check out`** → fill handover → **`Hand over`**                              |
| b   | Staff   | **`Record payment`** against the rental balance                                |
| c   | Staff   | **`Record return`**                                                            |
| d   | Manager | Deposit card → **`Authorize return`** of the full 500.00 → **`Record refund`** |
| e   | Staff   | **`Complete rental`**                                                          |
| f   | Staff   | Download the signed agreement                                                  |
| g   | Staff   | Open the invoice and download it                                               |

**Expected outcome.** **Every one of (a)–(g) succeeds unchanged.** Eligibility affects _new
commitments and reassignment only_, exactly as the card on CUST-B's profile says: _"Existing
contractual obligations continue. This status affects new rental commitments and reassignment
only."_

Specifically:

- (a) checkout is **not** withheld: R2's deposit is fully collected, so the §3 gate is satisfied and
  no caution alert appears. Had the deposit been waived rather than collected, this step would
  prove nothing — which is why **R2's deposit was never waived**.
- The rental is **not** auto-cancelled, auto-flagged or blocked when CUST-B's status changes.
- (d) the deposit is genuinely refundable: 500.00 was collected in §5 and is still held.
- (e) completion succeeds **because the deposit was returned first.** If (d) is skipped, completion
  is correctly refused with **`A deposit is still being held on this contract. Refund it before
completing the rental.`** — that refusal is deposit integrity, not eligibility, and is not a
  defect.
- (f) the agreement still downloads, still carries its signature, and still shows the terms frozen
  at issue (see §16.4 on regeneration).
- A **new** rental for CUST-B is still refused (§6) — fulfilment and commitment are separate gates.

**Role / authorization boundaries.** Unchanged from ordinary operation: Staff may check out, record
a return and take a payment; a Manager is needed for deposit application, authorization and
refunds. **Eligibility status adds no role requirement to any of these.**

**Required evidence.** The timestamped screenshot of CUST-B's `Do not rent` badge taken _before_
the sequence, alongside each completed step on R2; the deposit card at 0 held after (d); the
completed rental; the downloaded agreement.

**Pass.** All seven operations complete with a Do-not-rent hirer.

**FAILURE looks like.** Any of (a)–(g) is refused **for an eligibility reason**. The rental is
cancelled, voided or moved by the status change. The deposit cannot be returned. The agreement
cannot be downloaded. Any eligibility message appears in the return, payment, refund or settlement
path. **This is a release blocker** — it means a status change can strand a customer's money and an
agency's vehicle.

---

## 8. Scenario W2-07 — International phone entry and country-qualified identity

**Creates CUST-D.**

**Preconditions.** P2 satisfied.

**Exact navigation.** **Operations → Customers** → **New** (`/customers/new`) → card **`Contact`**
→ fields **`Phone country`** (required, empty option **`Choose country`**) and **`Phone`**
(required, hint _"The original entry is kept; matching uses its E.164 form."_).

**Inputs.**

| #   | `Phone country`              | `Phone`                   |                                                |
| --- | ---------------------------- | ------------------------- | ---------------------------------------------- |
| a   | _(left as `Choose country`)_ | `07700 900123`            |                                                |
| b   | United Kingdom               | `07700 900123`            | valid national form → **this saves as CUST-D** |
| c   | United States                | `07700 900123`            | country mismatch                               |
| d   | Canada                       | `+1 212 555 0123`         | ambiguous `+1`, wrong country                  |
| e   | United Kingdom               | `+44 20 7946 0958 ext 22` | extension                                      |
| f   | Morocco                      | `0612345678`              | valid, non-local market                        |

Run (a), then (c), (d), (e) and (f) as **failed attempts on the same unsaved form** before finally
saving (b). Only (b) is saved; (f) is a validation check, not a second record.

**Expected outcome.**

- (a) validation on the **Phone** field: **`Enter a phone number and choose its country.`**
  Nothing saved.
- (b) **saves** as CUST-D. The stored original on the profile reads `07700 900123`.
- (c), (d), (e) each rejected on the **Phone** field with **`Enter a valid phone number for the
selected country.`** The country chosen must be the country the number actually belongs to.
  `+1` is **not** accepted for Canada when the number is a US number — the system does **not**
  guess.
- (f) passes validation (do not save it).
- **No normalized E.164 value is displayed anywhere, and none should be.** The profile shows only
  the typed original under **`Phone`**. The hint on the create form is the only owner-visible
  acknowledgement that a normalized form exists. **Do not record its absence as a defect**, and do
  not ask for it to be shown — a normalized identifier that nothing acts on does not belong on the
  screen. Normalization is proved indirectly, in §10.
- A direct write that bypasses the customer form is refused with **`Telephone details are saved
through the customer form, which checks the number against the country chosen for it.`**

**Role / authorization boundaries.** Create a customer: Owner / Administrator / Manager / Staff —
all four, subject to role permission (**`Your role cannot add customers to this agency.`** when
not). The Edge Function additionally requires an **active** membership in this agency and a
**verified second factor**; a session below AAL2 is refused with **`Verify your second factor, then
try again.`**

**Required evidence.** Screenshots of (a), (c) and (e) showing the exact validation text; the saved
CUST-D profile showing the typed original.

**Pass.** A country must be chosen; the number must genuinely belong to it; the typed original is
preserved unchanged.

**FAILURE looks like.** (c) or (d) saves. A country is auto-selected from the address, the
nationality, the browser language or the agency's own country. The typed original is overwritten
with the `+…` form. A valid number fails with _"The customer could not be saved. Check the phone
country and number, then try again."_ — that points at **P2**, not at the input.

---

## 9. Scenario W2-08 — Legacy customer editing and validated phone correction

**New in this edition.** Reuses **CUST-A** (legacy, no identity pair) and **CUST-D** (validated,
has an identity pair). Creates nothing.

**Why it is here.** The country-qualified rule exists to stop a _new_ identity being minted from an
ambiguous number. It is not a reason to freeze an agency's existing records. Most staging and
production customers predate Wave 2, and a member of staff correcting an address on one of them is
doing ordinary work. This scenario proves the create path and the edit path are genuinely different.

**Exact navigation.** `/customers/:customerId` → **`Edit`** → dialog **`Edit customer`**,
description _"Contracts already signed keep the details they were signed with."_ → card
**`Contact`** → **`Save changes`**.

**Inputs.**

| #     | Actor | Customer   | Input                                                                                                                                                         |
| ----- | ----- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a     | Staff | **CUST-A** | Open the edit dialog and read **`Phone country`** and **`Phone`**                                                                                             |
| b     | Staff | **CUST-A** | Change **only the address line**, leave the phone untouched, `Save changes`                                                                                   |
| c     | Staff | **CUST-A** | Change the **phone number** to another local number, leave `Phone country` as **`Not recorded`**, `Save changes`                                              |
| d     | Staff | **CUST-A** | Clear the phone entirely, `Save changes`, then put the original back                                                                                          |
| e     | Staff | **CUST-D** | Open the edit dialog and read **`Phone country`**                                                                                                             |
| f     | Staff | **CUST-D** | Change the number to `07700 900999`, set `Phone country` back to **`Not recorded`**, `Save changes`                                                           |
| g     | Staff | **CUST-D** | Same change with `Phone country` = **United States**                                                                                                          |
| h     | Staff | **CUST-D** | Same change with `Phone country` = **United Kingdom**, `Save changes`                                                                                         |
| i     | Staff | **CUST-A** | Read the panel at the top of the edit dialog, if any matches exist                                                                                            |
| **j** | Staff | **CUST-D** | **Clear the phone entirely**, `Save changes`                                                                                                                  |
| **k** | Staff | **CUST-D** | Retype the SAME number with different spacing (for example `07700900999` where it reads `07700 900999`), `Phone country` = **United Kingdom**, `Save changes` |

**Expected outcome.**

- (a) **`Phone country`** shows **`Not recorded`** and is **not** marked required; **`Phone`** is
  not marked required and carries **no** hint. Neither field is pre-filled with a guess.
- (b) **saves with nothing asked.** An untouched telephone obliges nobody to re-declare anything.
- (c) **saves.** A changed number on a **legacy** record with no identity pair stays a legacy
  number — the country is still not demanded, because there is no established identity to keep
  consistent. **This is the behaviour the owner asked to preserve.**
- (d) **saves both times.** CUST-A has no identity pair, so emptying a legacy number asks nothing
  and takes nothing away. Contrast with (j).
- (e) **`Phone country` shows `United Kingdom`, the country recorded in §8 — not `Not recorded`.**
  This is the correction: the profile read now carries the recorded country and whether an identity
  exists, so the form opens on the truth. The field also carries the hint _"Choose the country
  again if you change the number."_
- (f) **refused on `Phone country`** with **`Choose the country for the new number.`** A record that
  already has a validated identity may not have its number changed behind that identity.
- (g) **refused on `Phone`** with **`Enter a valid phone number for the selected country.`**
- (h) **saves.**
- (i) if any match is found, the panel appears in **read-only form**: body text _"These customers
  share contact details with this record. Nothing has to be done about it here."_ — with **no tick
  box and no reason field**. Confirm-and-explain controls exist **only while creating**. The record
  being edited **never appears in its own match list**.
- **(j) refused on `Phone`** with **`This customer has a validated phone identity, which cannot be
removed. Replace the number instead.`** The server refuses to drop an established identity
  (`20270113110000:84-88`); before the correction the form accepted this and the save then failed
  at the boundary with a message about a phone country.
- **(k) refused on `Phone`** with **`This is the same number that is already validated. Leave it as
it is, or enter a different number.`** Re-spacing reaches the server as a changed number behind an
  unchanged identity pair, which it refuses as a re-label (`20270113110000:90-96`). The form now
  says so on the box instead of letting the save fail.
- **Nothing anywhere infers a country** — not from nationality, not from the address, not from the
  preferred language, not from the agency's own country.

**Role / authorization boundaries.** Edit a customer: all four roles, subject to permission
(**`Your role cannot edit customers in this agency.`** when not). AAL2 is required, as in §8.
Editing unrelated profile fields — notes, archive, restore — does not pass through the phone
identity boundary at all.

**Required evidence.** The CUST-A edit dialog showing `Not recorded` and neither field required;
the successful save at (b) and at (c); **the CUST-D edit dialog showing `United Kingdom`**; the
refusals at (f) and (g) with their exact sentences; the read-only match panel at (i).

**Pass.** A legacy record stays editable with no country ever demanded or invented. A validated
record shows its recorded country and demands it again only when the number changes.

**FAILURE looks like.** CUST-D's edit dialog shows `Not recorded` although §8 recorded a country —
the original defect. Editing CUST-A's address is refused for a missing phone country. A country is
auto-filled on either record. CUST-A's changed number is refused. A tick box or reason field
appears on an edit. A customer matches itself. Secondary phone produces a match.

**Also a failure, and newly checkable:** (j) or (k) is _accepted by the form_ and then fails on save
with a generic sentence. The point of the correction is that the refusal arrives **on the field,
before Save**, naming the actual reason. A refusal that still reads _"Check the phone country and
number"_ for either step means the correction did not reach the deployed bundle.

---

## 10. Scenario W2-09 — Duplicate and ambiguous identity handling on create

**Reuses CUST-D.** Creates one extra customer at step (d).

**Preconditions.** CUST-D exists with a known email, a known country-qualified phone and at least
one identity document.

**Exact navigation.** `/customers/new` → the panel at the **top of the form**, headed **`This might
already be one of your customers`**.

**Inputs.**

| #   | Input                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------- |
| a   | A new customer with **CUST-D's email address** and a different name                                                   |
| b   | A new customer with **CUST-D's phone**, typed as `+44 7700 900123` with country United Kingdom                        |
| c   | A new customer with **CUST-D's passport number**                                                                      |
| d   | On (a): tick **`I confirmed this is a different person`**, reason `Shared family email, separate licences`, then save |
| e   | On (a): try to save **without** ticking the box                                                                       |
| f   | On (c): try to save                                                                                                   |
| g   | Put **CUST-D's secondary phone** on a new record                                                                      |

**Expected outcome.**

- (a) and (b) → **weak** match. Panel tone _info_, body _"These customers share contact details. If
  one is the same person, open that record. To create a separate record, confirm the difference and
  record a short reason."_ The match reason shows **`Same email address`** or **`Same phone
number`**.
- (b) is also **the proof that normalization is real and is used**: CUST-D was saved as
  `07700 900123` and this probe is `+44 7700 900123`. The two raw strings differ, so a match is
  only possible through the normalized identity. This replaces looking for a `+44…` on screen.
- (c) → **strong** match. Panel tone _caution_, body _"A customer with the same identification
  already exists. Open it instead of creating a second record."_
- (d) → saves. The different-person decision is persisted with the new record. **Nothing is
  merged.** The tick box and the reason are per match, and the reason field accepts up to 500
  characters and needs at least 3.
- (e) → blocked with **`Review each matching customer. Confirm and explain every separate-person
match before continuing.`**
- (f) → blocked with **`A customer with the same identification already exists. Open that record
instead of creating another.`** A strong match has **no** confirm-and-override path; the tick box
  is not even rendered for it.
- (g) → **no match.** Only the primary telephone is matched on. A hotel switchboard or a next of
  kin shared by two customers must not manufacture a duplicate.
- **Reuse** is the hyperlink on the matched customer's name, which opens `/customers/<id>`. There is
  no "reuse this customer" button on this panel — that is by design; reuse-at-conversion lives in
  §12.
- Matching is **tenant-scoped**: a customer in tenant B with the same email or phone must **never**
  appear in this panel.
- If the matches change while the form is open, the save is refused with **`The matching customers
changed while this was open. Refresh the customer check and review the matches again.`**

**Role / authorization boundaries.** The panel and the decision are available to every role that
can create a customer. Recorded decisions are readable within this agency only.

**Required evidence.** The weak panel at (a); **the weak panel at (b) proving the differently-typed
number matched**; the strong panel at (c); the blocked saves at (e) and (f); the saved record from
(d); the absence of a match at (g).

**Pass.** Weak matches warn and require an explicit, reasoned decision. Strong matches block.
Nothing merges silently. Matching crosses neither tenants nor secondary numbers.

**FAILURE looks like.** Two records are silently merged. A weak match saves without a reason. A
strong match can be overridden with a tick box. (b) raises no match — normalization is not being
written or not being used. A secondary phone produces a match. A customer from another agency is
listed.

---

## 11. Scenario W2-10 — CSV customer import under a manager authorization

**New in this edition.** Creates **two imported customers**, archived afterwards.

**Why it is here.** A customer imported from a spreadsheet has no country-qualified telephone
identity, which is the one exception to a rule the rest of the product enforces everywhere. In the
successor that exception is no longer implicit: it is an explicit, reasoned, time-boxed manager
authorization, opened before the first row and closed after the last. **The authorization belongs
to the person who opened it**, so a member of staff cannot import under a manager's window.

**Exact navigation.** `/customers` → toolbar **`Import`** → dialog **`Import customers`**,
description _"Bring an existing customer list in from a spreadsheet."_ → step **Choose a CSV file**
→ **`Select file`** → mapping step → **`Import <n> customers`**.

**Prepare one CSV**, two rows, with a `Name` column, an `Email` column and a `Phone` column holding
one local and one obviously non-local number, and **no country column**.

**Inputs.**

| #   | Actor     | Input                                                                                        |
| --- | --------- | -------------------------------------------------------------------------------------------- |
| a   | **Staff** | Open `Import` and read the first screen **before touching anything**                         |
| b   | **Staff** | Attempt to press **`Select file`**                                                           |
| c   | Manager   | Open `Import`, read the first screen, press `Select file`, choose the CSV                    |
| d   | Manager   | On the mapping step, map the columns and look for the reason field                           |
| e   | Manager   | Leave **`Why this import is authorized`** empty and look at the import button                |
| f   | Manager   | Type **`ab`** in the reason                                                                  |
| g   | Manager   | Type **`Migrating the list from the old booking system`** and press **`Import 2 customers`** |
| h   | Manager   | Read the result screen                                                                       |
| i   | Staff     | Open each imported customer and press **`Edit`**                                             |

**Expected outcome.**

- (a) **before a file is chosen**, Staff sees the caution alert **`A manager has to run a bulk
import`** — _"Importing a customer list needs a manager's authorization, and the authorization
  belongs to whoever opens it. Ask a manager, an administrator or the owner to run this import.
  Customers can still be added one at a time."_ This is deliberate: nobody should map fifty columns
  and then watch fifty rows fail one at a time.
- (b) **`Select file` is disabled.** `Download template` stays available.
- (c) the manager sees **no** such alert and reaches the mapping step.
- (d) the mapping step carries the required field **`Why this import is authorized`**, hint _"Kept
  with the manager authorization this import runs under."_, placeholder _"For example: migrating the
  list from the old booking system."_, capped at 500 characters. **The reason is asked for, never
  invented** — a hard-coded sentence would record that every import was done "by the import
  screen", which is the control defeating itself.
- (e) the **`Import 2 customers`** button is **disabled**.
- (f) inline error **`Give at least three characters.`**; the button stays disabled.
- (g) the import runs. Toast **`2 customers imported`**. Each imported record keeps its raw phone
  **exactly as written**, with **no country assigned** and no `+…` rewrite.
- (h) the result screen shows the positive alert **`2 customers imported`** / _"They are on file now
  and ready to put on a contract."_ If a row fails it is listed by line number with its own
  message, and a partial result is a real outcome, not a rollback. If the authorization could not be
  closed afterwards, a caution alert **`The import authorization is still open`** appears with the
  reason and _"It expires on its own; a manager can also open a new one, which supersedes it."_
  — report it, but it is a note, not a failure.
- (i) **both imported records are editable afterwards.** `Phone country` reads **`Not recorded`**,
  and an address change saves with nothing asked — the §9 legacy path, reached by a different
  route.
- If an import is somehow attempted without an open window, the sentence is **`Importing a customer
list without telephone numbers needs a manager's authorization. A manager, administrator or
owner has to run the import themselves.`** — which names the missing manager, not a missing
  phone number.

**Role / authorization boundaries.**

| Action                                     | Owner  | Administrator | Manager | Staff                                                                                  |
| ------------------------------------------ | ------ | ------------- | ------- | -------------------------------------------------------------------------------------- |
| Open the import dialog                     | Yes    | Yes           | Yes     | **Yes** (and is told why it will not proceed)                                          |
| Choose a file                              | Yes    | Yes           | Yes     | **No — `Select file` disabled**                                                        |
| Open an import authorization               | Yes    | Yes           | **Yes** | **No** — **`Only a manager, administrator or owner can authorize a customer import.`** |
| Import under somebody else's authorization | **No** | **No**        | **No**  | **No** — the window is claimed from the caller's own open sessions                     |
| Download the template                      | Yes    | Yes           | Yes     | Yes                                                                                    |

An authorization lasts one hour by default and is bounded to between one minute and eight hours
(**`An import authorization can last between one minute and eight hours.`**). A reason outside 3–500
characters is refused with **`Give a reason for this import, between three and 500 characters. It is
kept with the authorization.`**

**Required evidence.** The Staff first screen showing the caution alert **and** the disabled
`Select file`; the mapping step with the reason field and the disabled import button; the inline
`Give at least three characters.`; the result screen; one imported customer's edit dialog showing
`Not recorded`.

**Pass.** A non-manager is warned before choosing a file and cannot choose one. A reason between 3
and 500 characters is mandatory. The import writes raw phone values with no country invented. The
imported records stay editable.

**FAILURE looks like.** A Staff account reaches the mapping step or imports anything. The import
runs with an empty or 2-character reason. A reason is supplied automatically by the screen. The
import is rejected for a missing country column. A country is auto-assigned, or a raw value is
rewritten into `+…` form. Imported customers cannot afterwards be edited. The refusal reads as a
data problem ("a country-qualified phone is required") rather than naming the missing manager.

---

## 12. Scenario W2-11 — Public booking submission, conversion, and the waiver

**Creates R3. This is the third and last rental.**

**Preconditions.** The agency's public booking switch is **on**; at least one vehicle is opted in
(both default to off). P3 satisfied. CUST-C is `Do not rent` from §6(g).

**Exact navigation.**

- Public: `/book/<agency-slug>`, signed out, ideally in a private window.
- Staff: **Operations → Booking requests** (`/leads`), described _"Enquiries from your public
  booking page. A request does not hold the car."_

**Inputs — public side.**

| #   | Input                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------ |
| a   | Pick a car, choose **`Pick-up`** and **`Return`** dates, press **`Send request`** with `Phone country` empty |
| b   | Fill `Your name`, `Email`, `Phone country` = France, `Telephone` = `0612345678`, a note; **`Send request`**  |
| c   | Submit the **same request again** immediately                                                                |
| d   | Pick a car and dates **in the past**                                                                         |
| e   | Use **CUST-C's** name and email on a request                                                                 |

**Expected outcome — public side.**

- (a) critical alert **`Choose the phone country and enter a valid phone number.`** The form keeps
  everything the visitor typed.
- (b) the page replaces the form with the heading **`Your request has been sent`** and a definition
  list: **`Reference`** (a code of the form **`REQ-XXXXXXXX`**), **`Car`**, **`Dates`**,
  **`Estimate before tax`**; plus the info alert, verbatim:
  _"This is a request, not a confirmed booking. &lt;agency&gt; will be in touch to confirm. The car
  is not held in the meantime, and the price is an estimate until they confirm it."_
  Button **`Back to the cars`**.
  **No rental is created. No vehicle is held. The car remains bookable by anyone else.**
- (c) rate limiting may answer **`Please wait a little before sending another request.`** (429). An
  identical repeat may also return the **same reference** rather than a second lead — both are
  correct; a _second different_ lead for an identical submission is not.
- (d) **`Please choose a pick-up date and a return date in the future.`**
- (e) the public page says **nothing** about CUST-C's status. The request is accepted exactly like
  any other. **Any eligibility hint on the public surface is a privacy failure.**
- Other public sentences you may see, all generic by design:
  `This booking page is not available.` · `Please check the details and try again.` ·
  `That car is not available for those dates.` ·
  `This agency is not taking requests online at the moment.` ·
  `Something went wrong. Please try again shortly.`

**Inputs — staff side.** Convert the **(b)** request, not the (e) one.

| #   | Actor       | Input                                                                                                                                                       |
| --- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| f   | Staff       | `/leads` → the request shows status **`New`** → press **`Convert`**                                                                                         |
| g   | Staff       | In **`Convert this request`**: read `First name`, `Last name`, `Email`, and the disabled **`Request telephone`**                                            |
| h   | Staff       | Type two characters in **`Find an existing customer`**                                                                                                      |
| i   | Staff       | Search for and select **CUST-C**                                                                                                                            |
| j   | Staff       | Clear the selection, leave the search blank → **`Create customer and rental`**                                                                              |
| k   | Staff       | Read R3's **`Security deposit`** card                                                                                                                       |
| l   | **Manager** | On R3, `Change requirement` → tick **`Waive the deposit requirement for this reservation`**, Reason **`Owner-approved waiver for repeat corporate client`** |

**Expected outcome — staff side.**

- The lead list heading is **`Booking requests`**; columns `Who`, `Car`, `Dates`, `Estimate`
  (`as quoted`), `Status`. Statuses: `New`, `Contacted`, `Converted`, `Declined`, `Lapsed`.
- (g) **`Request telephone`** is disabled and hinted _"Country-validated when the request was
  submitted."_ A legacy request with no validated identity is hinted _"This legacy request has no
  validated phone identity."_ instead.
- (h) search results show each candidate's name, contact and **`Eligibility: <state>`** — this is
  staff-only and must never be on the public page.
- (i) **`Create customer and rental` is disabled**, and the dialog shows the critical alert
  _"This customer is marked Do not rent. An owner or agency admin must reinstate the customer
  before a new rental commitment."_ **Nobody can convert onto a Do-not-rent match — not Staff, not
  a Manager, not the Owner.** Clear the selection before going on.
- (j) conversion creates **one customer and one reserved rental (R3)**, marks the lead
  **`Converted`**, and navigates straight to `/rentals/:R3`. The closing note states it plainly:
  _"This creates a customer and a reserved rental, and marks the request converted. The car is held
  from that moment."_
- (k) **R3's deposit requirement is 500.00** — the agency default frozen at that moment. Conversion
  goes through the same freeze as any confirmation. This is the third independent proof of the
  freeze (R1 at 0, R2 at 500, R3 at 500).
- (l) toast **`The deposit requirement was waived.`**; R3's requirement becomes **0** and R3 can
  then be checked out with nothing collected. **The waiver is tested here, on R3, and never on R2**
  — §7 needs R2's deposit to be genuinely refundable, and a waived deposit cannot be refunded.
  The waiver dialog refuses an amount and a waiver together with **`Waiving a deposit sets the
requirement to zero. Either waive it or enter the new amount, not both.`**
- A new customer created by conversion requires the lead's **validated** phone identity. A legacy
  lead without one shows _"This older request has no validated international telephone. Select an
  existing customer to continue; a new customer cannot be created from this request until a
  validated phone update is available."_, and the direct refusal is **`Creating a customer from this
request needs a telephone number with its country. Select an existing customer instead, or have
the number validated first.`**
- If the agency has **more than one active tax**, the dialog requires a **`Base rental taxes`**
  selection; without it, **`This agency has more than one active tax. Choose which taxes apply
before converting this request.`**
- If the daily rate moved since the request, the caution **`The daily rate has changed since this
request`** appears with both figures. The owner must see the current price, not the stale quote.
- If the request's contact matches an existing customer and no selection is made, the dialog shows
  _"Potential matches were found for the request contact…"_ and requires a **`Different-person
reason`**; without it, **`Review the possible customer matches before converting this request.`**

**Role / authorization boundaries.** View leads and convert: Staff upward. Delete a lead: Manager
upward. Convert a **Restricted** match: Owner / Administrator / Manager only, and only with a
**`Manager approval reason`**; Staff sees instead _"A manager or higher must approve a new rental
commitment for this Restricted customer."_ Convert a **Do not rent** match: **nobody**. A
**Flagged** match converts normally, with the note _"This customer is Flagged. Review the warning;
no additional approval is required by this state."_ Waive a requirement: Manager upward, and only
while R3 is `reserved`.

**Required evidence.** The public confirmation screen including the "not a confirmed booking" alert
and the `REQ-` reference; the lead row; the conversion dialog; the disabled button on the CUST-C
match; R3 with its frozen 500.00; R3 after the waiver at 0.

**Pass.** A request is a lead and nothing more. Conversion is the only path to a rental, applies
eligibility and deposit policy, and discloses nothing publicly. The waiver sets the requirement to
zero with a mandatory reason.

**FAILURE looks like.** The public page creates or holds a reservation. The confirmation screen
implies a confirmed booking. The public response differs for a restricted person. R3 has no deposit
requirement at (k). A Do-not-rent match can be converted by anybody. A Staff account converts a
Restricted match without an approval reason. The waiver saves without a reason.

---

## 13. Scenario W2-12 — Availability, duplicate-conversion safeguards, and tenant isolation

**Reuses R3 and the §12 lead. Creates no rental.**

**Preconditions.** The §12 lead is `Converted`. Submit **one more** public request for the **same
vehicle and overlapping dates** before starting, so there is a second lead to collide with.

**Inputs.**

| #   | Input                                                                                               |
| --- | --------------------------------------------------------------------------------------------------- |
| a   | On the converted lead, press **`Convert`** again (or re-open the dialog in a stale tab and submit)  |
| b   | Convert the **second, overlapping** lead                                                            |
| c   | Archive or remove the vehicle, then convert a lead that referenced it                               |
| d   | Two staff accounts open the **same** lead's convert dialog and submit within a second of each other |
| e   | **Tenant B**: open `/customers/<CUST-B id>` and `/rentals/:R2` by direct URL                        |
| f   | **Tenant B**: open `/leads`                                                                         |

**Expected outcome.** These refusals are mapped and must appear verbatim:

| Input                | Exact message                                                                                                                           |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| a                    | **`That booking request has already been converted into a rental.`**                                                                    |
| b                    | **`That vehicle is no longer free for those dates. Somebody may have booked it since the request arrived.`**                            |
| c                    | **`That vehicle is no longer in the fleet, so this request cannot be converted.`**                                                      |
| missing lead         | **`That booking request could not be found.`**                                                                                          |
| overlapping contract | **`This vehicle is already committed to another contract that overlaps these dates. Choose a different vehicle or adjust the period.`** |

- (a) and (d) → **exactly one rental exists** for that lead. Check `/rentals` and the lead's
  `Converted` link. A second rental, a second customer, or a duplicated deposit requirement is a
  failure.
- (d) → the loser of the race gets the "already been converted" message, not a crash and not a
  partial record. **No orphan customer is left behind by the losing transaction.**
- The **`Convert`** button disappears entirely once a lead is `Converted`.
- The list shows the overlap warning **`Another request wants this car on these dates`** where two
  pending requests collide.
- (e) → both return a not-found style refusal: **`That customer could not be found in this
agency.`** and **`That rental could not be found in this agency.`** The same answer is given for
  an id that does not exist and for one belonging to another agency — distinguishing them would
  confirm that an identifier belongs to somebody.
- (f) → tenant B sees only its own requests, or the empty state **`No requests yet`**.

**Role / authorization boundaries.** Conversion requires an active membership in the lead's **own**
agency (Staff upward). Cross-tenant access is refused at the database, not only hidden in the UI.

**Required evidence.** The three verbatim refusals; `/rentals` filtered to the vehicle showing one
rental; the lead row after conversion; the tenant B refusals.

**Pass.** One lead converts exactly once. Availability is revalidated at the moment of conversion,
not at the moment of the request. Tenants cannot see each other.

**FAILURE looks like.** Two rentals from one lead. A double-booked vehicle. A generic "Something
went wrong" in place of a mapped sentence. An orphan customer from a lost race. Any tenant B
visibility of tenant A data, including an eligibility badge or a history entry.

---

## 14. Scenario W2-13 — Eligibility governance and confidential, management-only information

**Read-only. Changes nothing.** Reuses CUST-B, which by now carries four history entries, one of
them with a confidential explanation.

**Exact navigation.** `/customers` → **`Export`** · `/customers/:CUST-B` · the eligibility dialog
and the **`Eligibility history`** section.

**Inputs and expected outcome.**

| #   | Actor        | Check                                                | Expected                                                                                                                                                                                                                                                                                       |
| --- | ------------ | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a   | **Staff**    | Open CUST-B                                          | Badge and helper line visible. **No** `Manage status`, **no** `Reinstate customer`, **no** `Eligibility history` section, **no** confidential text anywhere on the page or in the page source                                                                                                  |
| b   | **Manager**  | Open CUST-B                                          | The full `Eligibility history`, including the `Management only:` line from §4(c), the actor name, the timestamp, `Rental <reference>` and `Review on <date>`                                                                                                                                   |
| c   | **Manager**  | Try to edit or delete a history entry                | **There is no control.** The record is append-only; a correction is a further decision, and the section says so                                                                                                                                                                                |
| d   | **Staff**    | Press **`Export`** on `/customers` and open the file | Columns are `Name, Type, First name, Last name, Company, Email, Phone, Secondary phone, Date of birth, Nationality, Address…, Licence…, Identity documents…, Rentals…, Outstanding…`. It must contain **no eligibility column, no reason, no reason category and no confidential explanation** |
| e   | **Owner**    | Press `Export`                                       | **Identical columns.** A role does not add a restricted column to a shared export file                                                                                                                                                                                                         |
| f   | **Manager**  | Open the eligibility dialog on any customer          | The field **`Confidential management explanation`** is present with the hint _"Optional. Only managers, admins and owners can view this explanation."_, capped at 4000 characters                                                                                                              |
| g   | Any          | Attempt a hard **delete** of CUST-B                  | Refused: **`This customer has eligibility history, which is kept. Archive the profile instead of deleting it.`** **Archive** remains available                                                                                                                                                 |
| h   | **Tenant B** | Any route to tenant A's eligibility history          | Nothing. No rows, no badge, no reason                                                                                                                                                                                                                                                          |

**What the owner can now verify directly, and what still needs an engineer.** The previous edition
recorded "no eligibility history screen exists" as a known limitation and sent the whole question to
a database check. **That limitation is withdrawn** — (a), (b) and (c) are now ordinary owner-visible
checks, and (b) is the positive control that makes (a) meaningful: Staff seeing nothing only proves
concealment if a Manager sees something.

One thing remains outside the UI: the confidential explanation is **not requested at all** for a
non-management role, so (a) proves the client does not ask for it, not that the server would refuse
if it did. Confirming the server-side refusal needs an **authorized read-only database check by an
engineer** against `customer_eligibility_events` and
`customer_eligibility_commitment_approvals` using a Staff-role session. Record that check
separately; do not sign the scenario off on the UI alone.

**Required evidence.** The Staff view of CUST-B with no history; the Manager view with the full
history and the `Management only:` line; both export files side by side; the delete refusal; the
engineer's database check result.

**Pass.** Confidential information is captured only by management, shown only to management, absent
from every export, and cannot be erased by deleting the customer.

**FAILURE looks like.** An eligibility, reason or confidential column appears in a customer export,
for any role. A Staff account can read or enter a confidential explanation by any route. A history
entry can be edited or deleted. Deleting a customer succeeds and takes the eligibility record with
it. Tenant B can read any of it.

---

## 15. Scenario W2-14 — Expenses category, allocation and supplier breakdowns

**Preconditions.** At least three recorded costs in the selected period, across at least two
categories, two allocations and two suppliers, with at least one cost having **no supplier**. Reuse
existing staging expenses where they exist — record new ones only to fill a missing dimension.

**Exact navigation.** **Finance → Expenses** (`/expenses`) → the card **`Expense breakdown`** above
the register.

> **Do not report the panel as missing when the period is empty.** The breakdown card renders only
> when the period has costs or a filter is applied. An empty, unfiltered period correctly shows the
> register at full width and no breakdown.

**Inputs and expected outcome.**

| #   | Input                                            | Expected                                                                                                                                                                                                           |
| --- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| a   | Read the panel                                   | `<h2>` **`Expense breakdown`**; the card header repeats it with the period label beneath                                                                                                                           |
| b   | Tabs                                             | Exactly three: **`Category`**, **`Allocation`**, **`Supplier`**, in a tablist labelled _"Break down expenses by"_. Left/Right/Home/End move between them                                                           |
| c   | Each tab                                         | A **ranked** ordered list: position number, label (archived rows suffixed **` (archived)`**), a proportional bar, the money, the share as a whole-number **`%`**. Highest amount first; ties broken alphabetically |
| d   | Totals                                           | Single currency → **`Total <amount>`**. Several currencies → one group per currency headed **`<CUR> · <amount>`**                                                                                                  |
| e   | Currency control                                 | Appears only with more than one currency: **`Currency`**, select `aria-label` **`Breakdown currency`**, first option **`All currencies separately`**                                                               |
| f   | Click a row                                      | The register below filters to that group; the row shows as pressed; **`Clear breakdown filter`** appears                                                                                                           |
| g   | Click the same row again                         | The filter clears (toggle), and so does the button                                                                                                                                                                 |
| h   | **`Clear breakdown filter`**                     | Resets category / supplier / allocation to unfiltered. **Other** toolbar filters, search and sort are untouched                                                                                                    |
| i   | A cost with no supplier, on the **Supplier** tab | Appears as its own row and filters correctly                                                                                                                                                                       |
| j   | Collapse                                         | The button reads **`Collapse expense breakdown`** when open and **`Expand expense breakdown`** when collapsed; `aria-expanded` follows. State survives a tab change                                                |
| k   | Empty period, with a filter applied              | **`No recorded operating costs in this period.`**                                                                                                                                                                  |
| l   | Mixed currencies                                 | Amounts of **different currencies are never added together**                                                                                                                                                       |
| m   | Unchanged surfaces                               | **`Record a cost`**, the expense detail page, **`Categories and suppliers`**, **`Import`**, **`Export`**, search, filters and sorting all behave exactly as before                                                 |
| n   | Responsive                                       | Desktop, tablet, mobile and **200% zoom**: no horizontal page scroll, bars and figures do not overlap, focus outlines visible                                                                                      |

**Role / authorization boundaries.** View expenses and the breakdown: **Staff** upward
(`expenses.view`). Record, edit or void a cost: **Manager** upward. Delete: **Administrator**
upward. The breakdown adds no new permission and must not expose a cost a role could not already
see.

**Required evidence.** One screenshot per tab; one with a row selected and the register filtered;
one collapsed; the mixed-currency view; the four responsive states.

**Pass.** Each view is correct and ranked, selection filters and clears cleanly, currencies stay
separate, the panel collapses accessibly, and nothing in the existing expense workflow regressed.

**FAILURE looks like.** Two currencies summed into one total. Percentages that do not sum to ~100%
within a currency group. `Clear breakdown filter` wiping unrelated filters, search or sort. The
no-supplier group missing. Horizontal page scroll at 200% zoom or on mobile. `Record a cost` or the
expense detail page behaving differently from Wave 1.

---

## 16. Essential Wave 1 regression checks — and only these

**You are not asked to repeat RNT-2026-00044, 00045 or 00046, nor the Wave 1 targeted retest
(A1–A5, B1–B2).** Those passed, and Wave 2 does not touch the amendment engine, individual tax
labels, battery-versus-fuel wording, the agreed-daily-rate print, or Fleet settlement terminology.

The four checks below are included **only because a named Wave 2 change creates a specific
regression risk on a Wave 1 path.** Each states that reason. Run them once; do not expand them.
**Run them in this order, after §15** — 16.4 depends on R3 existing and on the §12 waiver.

### 16.1 W1-R1 — Ordinary customer creation and editing still work _(risk: new Edge Function boundary)_

**Wave 2 reason.** Manual customer create and edit no longer write to the table. Both go through the
**new** `customer-phone-identity` Edge Function, and `INSERT` on `public.customers` has been
**revoked from `authenticated`**. An undeployed function breaks every customer workflow in the
product, including §8–§12 and rental creation.

**Do.** As **Staff**, create one plain domestic customer with a country and a valid number. Then
edit **CUST-A's** notes field and save.

**Pass.** Both succeed. **FAILURE:** either shows _"The customer could not be saved. Check the
phone country and number, then try again."_ with correct input — go back to **P2**. Note the notes
edit specifically: unrelated profile fields do **not** pass through the identity boundary, so a
failure there means the ordinary RLS update path has been disturbed.

### 16.2 W1-R2 — CSV import compatibility _(risk: import path rewritten twice)_

**Wave 2 reason.** Import was rerouted to a `security definer` RPC that deliberately **ignores** any
phone identity in the file and never infers a country — and, in the successor, additionally refuses
every row without an open manager authorization.

**Do.** This is already covered end to end by **§11**. Do not run a second import. Confirm only
that the §11 result screen reported both rows imported and that §11(i) showed both records
editable.

**Pass.** As §11. **FAILURE:** as §11.

### 16.3 W1-R3 — Ordinary reservation confirmation still works _(risk: two new BEFORE triggers)_

**Wave 2 reason.** Confirming a rental now passes through **two new database triggers** — the
deposit freeze and the eligibility commitment guard. A clean path must stay clean.

**Do.** This is already covered by **§2(b)**: R1 was confirmed for CUST-A, a `Can rent` customer, on
an unrestricted vehicle, and froze to the agency default of 0. **Do not confirm R1 again** — there
is no second confirmation of a `reserved` rental, and the previous edition's instruction to do so
was not executable. Re-read R1's history instead and confirm the record of that first confirmation.

If a fresh clean confirmation is wanted, use **D2** — it already exists, its hirer CUST-A is
`Can rent`, and it must first have CUST-C removed as an additional driver. Confirming D2 would make
it a fourth rental, so do this **only** if §2(b) was not cleanly evidenced, and cancel D2
immediately afterwards.

**Pass.** R1's confirmation shows no eligibility card warning and a deposit requirement frozen at
the agency default of that moment. **FAILURE:** an eligibility or approval message appeared for a
`Can rent` customer; the requirement was blank; confirmation needed a second attempt.

### 16.4 W1-R4 — The regenerated agreement reflects the recorded deposit terms _(risk: new frozen field on the document)_

**Wave 2 reason.** `deposit_minor` is now frozen into the rental at confirmation **and into the
contract snapshot**, and the agreement prints it. A manager waiver changes it mid-reservation.

**Do.** On **R3**, and only R3 — R2's deposit was collected and refunded in §7, and R1 was never
waived, so R3 is the one rental whose requirement genuinely moved from 500.00 to 0 while reserved.

The §12 order already produces what this needs, provided the agreement is issued **between (k) and
(l)**:

1. After §12(k), with R3's requirement at **500.00**: **`Issue contract`**, sign it, download it.
2. Apply the §12(l) waiver.
3. Issue a **new** version and download both.

If the waiver was already applied before an agreement was issued, this check cannot be run on R3
and must be recorded **NOT RUN** rather than approximated on another rental.

**Pass.**

- The **earlier** version still carries _"Refundable deposit 500.00, held separately and returned on
  settlement."_ and **its own** signature.
- The **new** version carries **no** deposit clause (the requirement is 0) and is **unsigned** until
  separately signed.
- Both carry _"Signed copy · &lt;agreement number&gt; · Version &lt;n&gt;"_ and
  _"Rendered from the recorded signature and issued terms"_.
- **Remember the framing:** each download is **regenerated** from the frozen snapshot plus the
  recorded signature. Two downloads of the same version are not expected to be byte-identical, and
  a differing file size or timestamp is **not** a defect. What must be identical is the **content**:
  the figures, the terms version, the signature mark and the signatory.

**FAILURE:** the superseded version's deposit clause changes to match the waiver — a signed document
rewritten after the fact; the new version arrives already signed; either version shows the other's
figures; a signed agreement loses its signature block.

---

## 17. Out of scope for this UAT, and clean-up

### Out of scope

- **Account closure activation and the E5 purge.** The owner-approved purge classification covers
  `customer_eligibility_commitment_approvals`, `customer_eligibility_events`,
  `customer_identity_decisions` and now **`customer_import_sessions`**, and only during an
  authorized final agency purge, subject to legal retention and holds. **Do not run a purge for
  UAT.** What you may verify, and should: ordinary agency use, suspension, subscription
  cancellation, customer archive and closure initiation **retain** those records. The implementation
  deliberately **fails closed** when it cannot establish hold/retention disposition; a refusal there
  is correct behaviour, not a defect. Any future authorized purge test uses a disposable agency.
- **Payments provider and billing webhook work** — a separate candidate.
- **`npm run smoke:live`, `supabase config push`, `supabase db reset --linked`** — developer tools
  for disposable projects only. Never against this agency.
- **Marketing and Broker** — on hold. **WP8** — gated.
- **Production** — unauthorized.

### Clean-up after the run

- Cancel or delete **D1** and **D2**. Neither should ever have reached `reserved`.
- Archive the two customers imported in §11 and the separate-person record created in §10(d).
- Leave R1, R2, R3, CUST-A, CUST-B, CUST-C and CUST-D in place as evidence until the result is
  signed off.
- Do **not** reinstate CUST-B or CUST-C. Their end state is part of the evidence.

---

## 18. Recording the result

For every scenario record: **PASS / PASS-with-defect / FAIL / NOT RUN**, the acting role, the
synthetic record references (`R1` / `R2` / `R3` / `D1` / `D2`, customer ids, `REQ-…`), the observed
figures against the expected figures, the **exact** on-screen sentence where a message is part of
the criterion, and a screenshot wherever presentation or a refusal is under review.

| Scenario | Title                                                                        | Result | Evidence ref |
| -------- | ---------------------------------------------------------------------------- | ------ | ------------ |
| W2-01    | Deposit configuration and confirmation-time freezing                         |        |              |
| W2-02    | Deposit adjustment, available funds, checkout gate                           |        |              |
| W2-03    | Eligibility status, roles and history                                        |        |              |
| W2-04    | Restricted-customer approval and the 500 freeze                              |        |              |
| W2-05    | Do-not-rent refusal across three commitment paths                            |        |              |
| W2-06    | Fulfilment of existing obligations (**blocker if FAIL**)                     |        |              |
| W2-07    | International phone entry                                                    |        |              |
| W2-08    | Legacy editing and validated phone correction                                |        |              |
| W2-09    | Duplicate and ambiguous identity                                             |        |              |
| W2-10    | CSV import authorization                                                     |        |              |
| W2-11    | Public booking, conversion and the waiver                                    |        |              |
| W2-12    | Availability, duplicate conversion, tenant isolation                         |        |              |
| W2-13    | Eligibility governance and confidential information                          |        |              |
| W2-14    | Expenses breakdowns                                                          |        |              |
| W1-R1    | Customer create/edit via the new Edge boundary                               |        |              |
| W1-R2    | CSV import compatibility (covered by W2-10)                                  |        |              |
| W1-R3    | Ordinary reservation confirmation (covered by W2-01)                         |        |              |
| W1-R4    | Regenerated agreement and frozen deposit terms                               |        |              |
| MSG-n    | Any Wave 2 refusal that arrived as a generic sentence                        |        |              |
| DB-1     | Engineer's read-only check of eligibility tables under a Staff session (§14) |        |              |

**A successful staging technical deployment is not owner acceptance.** Neither is a green CI run, a
migration applied, nor an HTTP 200. Close Wave 2 only after the authenticated scenarios above — and
the authorized read-only database check named in §14 — are recorded and accepted.

---

## 22 December 2026 | Current successor decision _(preserved from the previous edition)_

Supersedes earlier requests for remediation approval and old application release targets. Owner
approved the bounded fix and certification only. [Final certification and release
packet](PEVVY_FINAL_SECURITY_REMEDIATION_AND_RELEASE_READINESS_REPORT_20261222.md) records both
published successors. Wave 1 `6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2` passed Verify `51225313310`.
Undici 7.30.4 clears the 19 remaining npm rows. Neither successor is deployed or owner accepted.
Wave 1 remains blocked before isolation on provider and operational evidence. Fresh exact-source
authorization required. Wave 2 requires Wave 1 acceptance and separate clearance. Payments and new
scope remain deferred.

## 24 December 2026 | Candidate update — superseded within the same day

The first 2026-12-24 revision targeted `1909b4a20d1a76932edc2a5031120c5c7169d2f7` on
`integration/wave2-uat-remediation`, certified by exact-SHA Verify run `51497478550` (11/11 jobs,
231 migrations, 314 files / 6,312 tests). **That is no longer the implementation this guide
describes.**

## 24 December 2026 | Successor correction - the candidate this edition targets

**This edition targets the certified application successor
`a8335dec726c4915335d4735a4967beea394fe7b`** on `integration/wave2-successor` - tree
`f1c31ddb7bf6f207a90822ec7572f41fd09c2cc9`, **233 migrations** against staging's 220, a pending set
of **13**. Exact-SHA CI **11/11**, run `51676375340`, canonical inventory **323 files / 6,512
tests**, zero failed, pending or todo. The working tree is **clean and pushed**; an earlier
revision of this note described the successor as a base commit plus 42 uncommitted paths, which is
no longer true and should not be relied on.

Its maintenance-gate counterpart is `533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d` on
`integration/wave2-gate-successor`, CI **11/11**, run `51676486929`, **324 files / 6,514 tests**.
**That branch is never a promotion target.**

### What changed in the implementation since the previous edition

Three findings from the independent security, database and frontend reviews were confirmed against
the migration DDL and corrected. All three sit on the legacy customer-edit path, which is why
**section 9 (W2-08) gained steps (j) and (k)** and why **section 1.4a is new**:

1. Clearing the phone on a customer who has a validated identity is now refused **on the field**,
   because the server refuses it (`20270113110000:84-88`).
2. Re-spacing an already-validated number is now refused **on the field**, because the server
   refuses it as a re-label (`20270113110000:90-96`).
3. A refusal from the `customer-phone-identity` function now reaches the screen as **the sentence
   and the error kind the server actually sent**, instead of one message about a phone country
   shown for permission, conflict and network failures alike.

### Superseded candidate identities - do not test against any of these

| Commit                        | Status                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `1909b4a2...` / `70c10c40...` | Declined by the owner (decision D-6)                                                                          |
| `a118c9a8...` / `fce789df...` | Measurement runs. Their CI **failed inventory reconciliation by design** and must never be described as green |
| `5d66f04d...` / `467542d1...` | Green at 322/6503 and 323/6505, superseded by the corrections above                                           |

### Fixture budget is unchanged

The corrections added **no new fixture**. Steps (j) and (k) reuse **CUST-D**, which section 8
already creates. The run remains **three rentals, four customers and two disposable drafts**, in the
order set out in section 1.5.

---

**Wave 2 is still NOT deployed and NOT owner-accepted.** This guide is what to do _after_ a
separately authorized Wave 2 staging release. It is not that authorization, and nothing in it
should be read as one.
