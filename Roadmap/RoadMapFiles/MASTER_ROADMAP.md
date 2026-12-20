# Master roadmap

## 2026-12-19 (planning) — Edge Function quality gate: two routes measured, both lose

**Planning only. Nothing implemented.**

The exclusion is narrower than it sounds. Across all ten entrypoints the **only** external specifier
is `jsr:@supabase/supabase-js@2`, once per file — no `deno.land`, no `npm:` — and the only Deno
globals are `Deno.serve` and `Deno.env`. `_shared` has zero external imports, which is exactly why it
fits inside the existing tsconfig.

Two obvious routes were **measured, not assumed**, and both fail:

- **Removing the ESLint ignores alone lints nothing.** It yields ten
  `Parsing error: … was not found by the project service`, because `projectService` needs the files
  inside a tsconfig. ESLint coverage and tsconfig coverage are one problem, not two.
- **A tsconfig `paths` entry keyed on the `jsr:` specifier does not work** — `TS2307` in all ten
  files. A clean program needed an ambient module declaration *plus* a deprecated `baseUrl` wildcard
  *plus* a hand-written `Deno` shim — and it then checks against the **npm** supabase-js types rather
  than the jsr build the runtime loads, so it can be green while production is wrong.

So `deno check` strictly dominates: a ten-line config, and it resolves `jsr:` natively.

**It must start advisory, and the reason is the interesting part.** Day one it produces **10 errors
in 3 files**, but only **three are real defects** — a null header typed as `string`, a dead import,
an unused parameter — each a one-line fix. The other **seven are typing friction** in
`gps-provider`, where an untyped `.rpc().maybeSingle()` yields `{}`. Seven of ten failures being
friction rather than bugs is precisely why the gate cannot open blocking.

### Defects found, all pre-existing

Verified by `git blame`: every one pre-dates the recent work. **The wrapper commit and the MFA commit
introduced nothing.** Three were re-verified by hand here:

- `public-booking` constructs its client with `?? ''` fallbacks **before any guard and outside any
  try/catch**, so a missing environment variable becomes an unhandled rejection. `billing` checks all
  three and returns a clean `not_configured` — booking is the inconsistent one.
- `billing-webhook` imports `normalizeSubscription` and never uses it; one occurrence in the file,
  the import itself, left behind when the logic moved into `_shared`.
- `team-invitations`'s `rpcFailure` returns `error.message` **verbatim for unmapped codes** — the only
  message-leak path found. A raw constraint name or hint reaches an authenticated caller; a tenant
  member, not the public.

Also recorded: `customer-messages` discards the error on its outcome write *after* a customer email
has been sent, which can allow a re-send; `billing-webhook`'s `resolveOrganization` still drops its
error, leaving the tenant-column fix incomplete; and two HIGH false-success defects in `gps-provider`
of the same shape as the `reconcile` bug — **not deployed**, so no live impact.

### The right fix for the discarded-error class is not a gate

Nine sites discard a `{ data, error }`. No test can reach them — the entrypoints call `Deno.serve` at
module scope with no export — and no lint rule fires, because `error` was never destructured in the
first place. But **two entrypoints already carry the right primitive**, a `must<T>()` helper. Lifting
one into `_shared`, where it is typechecked and testable, and adopting it at the nine sites closes
the class at its source. A permanent lint gate is the wrong tool for a problem a shared helper solves
outright, so that refactor is named as the fix and deliberately **not** folded into this proposal.

**Recommended against:** per-function smoke tests (Docker, a live database and secrets — or a
refactor contradicting the stated design that an entrypoint stays a shim) and the tsconfig/ESLint
route above. **Nearly free and worth taking:** a test asserting every function has an explicit
`verify_jwt` block or sits on a documented inherits-the-default list. Today that flags `billing`
(rationale present, but as a dangling comment rather than a block) and `gps-provider` (no block, no
comment) — and it guards a setting `deno check` can never see.

---


## 2026-12-19 (certified, undeployed) — Invoice number allocation hardening

`integration/invoice-hardening` at **`2c4def5666582f2edd61794f0aa58e9091ddb796`**, certified by remote
run **50575306232**, eleven gates green, `require_staging_build=true`.

| Field | Value | vs `6f9299d` |
| --- | --- | --- |
| Migrations | 216 · inventory `9d7e924c2bb0deaee12bfc54cfe78a4cef15f49e2a06348b2663c150625f6d20` | +1, hash changed as it must |
| Test inventory | 303 files · 6,219 tests | +1 file, +21 cases |
| Guarded build | 222 files · `f281a748b0c0a9b00e61fbb8ae9723493d8985382d1c11d3fee136184a79faf3` | **byte-identical** — a database-only change |

**Not deployed, and deliberately not covered by the `6f9299d` authorization.** It returns as a
separate candidate.

### The obvious fix was wrong, and that is the finding

The instruction given to the workstream was to *prefer* revoking `execute` from `authenticated`, on
the reasoning that if every caller were `SECURITY DEFINER` the revoke would remove the surface and
change nothing. **That reasoning was mine and it was wrong.** All three legitimate callers —
`public.rental_invoice_issue`, `public.rental_credit_note_issue` and `public.rental_credit_allocate` —
are **SECURITY INVOKER**, verified against the deployed schema rather than taken from the migration's
own comment saying so. EXECUTE is therefore checked against the signed-in role, and the revoke would
have broken every invoice issue, every credit note and every credit allocation in the product.

So the boundary went inside the function instead, as its first statement:

    if current_setting('role', true) = 'authenticated'
       and (not app.has_min_role(p_organization_id, 'staff'::public.org_role)
            or not app.billing_may_write(p_organization_id)) then
      raise exception 'You cannot issue a document for this agency.' using errcode = '42501';
    end if;

That guard is the house convention — **five existing migrations already use it** — and it scopes the
check to the browser-facing role, leaving `service_role`, `postgres`, triggers and definer frames
byte for byte unchanged. `staff` is the lowest rank in `public.org_role`, so it is the weakest
predicate that still ties `p_organization_id` to the caller's membership, which was the entire defect.
Signature, owner, volatility, `SECURITY DEFINER`, empty `search_path`, both counter branches, the
P0002 on a missing settings row and the grants are all unchanged.

The migration ends with a block that refuses to apply unless the boundary holds **and** each of the
three callers is still not `SECURITY DEFINER` — pinning the premise the grant rests on, so a future
change to a caller cannot silently invalidate it.

### The twenty-one cases

The ones that carry the weight assert cross-tenant invocation refused on **both** the invoice and
credit-note counters **with the counter asserted unmoved** — testing the defect itself rather than a
proxy for it. Also covered: authorized issuance; refusal for an aal1 session, a billing-restricted
agency and `anon` at the grant; legitimate internal invocation including the `SECURITY DEFINER`
`rental_invoice_reissue_confirm` path; concurrent issuance; rollback on both a successful issue and a
refusal; a draft taking no number, a void keeping its number, an idempotent retry burning none; and
the numbering invariants per agency. The definer property and the `authenticated`/`anon` privileges
are read directly from `pg_proc`.

### Left alone deliberately

`public.rental_credit_allocate` is granted to `authenticated, service_role`, but
`app.assign_invoice_number` is granted to `authenticated` only — so a `service_role` call would
already fail at the nested EXECUTE, before and after this change. Pre-existing. Widening a grant as a
side effect of a security fix would be exactly the wrong move, so it is recorded for decision rather
than quietly changed.

### Not verified

No real-PostgreSQL concurrency run was made for this change specifically; PGlite has one connection,
so genuine two-session contention is unreachable there. The locking statement is byte-identical to
before, so contention behaviour cannot have changed, and the repository's own
`supabase/tests/concurrency/invoice-numbering.concurrency.test.ts` covers it against real PostgreSQL
in the dedicated CI job, which passed.

---


## 2026-12-19 (planning) — Account closure integration and two-phase MFA recovery proposals

Both are **planning only**. Neither is implemented, and neither is authorized for implementation.

### Account closure integration — smaller than it looked

The two lineages diverged at `5e4d1d3`. The certified closure isolation is `08d0adf`, reached through
`b4a06c8` (the environment label) and `1f42d26` (the isolated staging runner workflow), and it is an
ancestor of `integration/master-roadmap` only — **not** of staging and **not** of the certified
security candidate. `resolveEnvironmentLabel` appears **zero** times in
`integration/security-remediation`'s `_shared/closure-notice.ts`, which is the gap stated as a fact
rather than a worry.

A three-way merge was **simulated read-only** with `git merge-tree --write-tree`, not performed. The
result corrects an earlier expectation:

    Auto-merging supabase/functions/account-closure-notice/index.ts     <- CLEAN, no conflict
    CONFLICT (content): Merge conflict in scripts/test-baseline.json    <- the only conflict

The two sides touch that Edge Function in different regions — the closure side adds an import and one
`environment:` line in `Deno.serve`, the security side rewrites four `.rpc` call sites inside
`buildDeps` — so git reconciles them without help. **The only conflict is the canonical baseline**,
which is centrally owned and could never have been auto-merged anyway, because the two numbers are
not addable.

Exact arithmetic for the integration:

| | Files | Tests |
| --- | --- | --- |
| `integration/master-roadmap` (closure) | 277 | 5,687 |
| `integration/security-remediation` | 302 | 6,198 |
| Test files unique to the closure lineage | **1** — `supabase/tests/closure-notice-environment.test.ts` | **11** cases |
| Test files unique to the security lineage | 26 | — |
| **Combined** | **303** | **6,209** |

So the proposal is: merge the closure lineage into the security lineage, hand-resolve exactly one
file to 303/6,209 with a full accounting, re-certify, and only then may the two closure Edge
Functions be deployed — with the environment isolation intact. **No merge, no deployment and no
schedule activation is authorized here.**

### Two-phase MFA recovery — proposed architecture

The correction already shipped stops the lie. It does not remove the ordering defect: factors are
deleted, and a later failure can still leave the trail missing. The durable fix is to make the
*intent* survive the destructive step.

**The governing rule, and the reason for the design:** a record written before deletion must not
assert that deletion happened. So the pending row records that an **authorized operation started** —
never that factors were removed.

**Data model** — one new table, tenant-scoped, append-mostly:

| Column | Purpose |
| --- | --- |
| `id` | the operation identifier; idempotency key for retries |
| `organization_id` | null on the self path; set on the owner path |
| `subject_user_id`, `actor_user_id` | who was reset, by whom |
| `mode` | `self` \| `member` |
| `state` | `pending` \| `completed` \| `failed` \| `unresolved` |
| `factor_ids` | captured **before** deletion — opaque ids only |
| `factors_expected`, `factors_removed` | expected at start; actual on settle |
| `started_at`, `settled_at`, `failure_category`, `attempts` | lifecycle |

No recovery code, no factor secret and no authenticator material is stored — only opaque ids, counts
and timestamps.

**State transitions.** `pending` is written after authorization succeeds (the recovery code consumed,
or the owner's active-owner role verified) and **before** the first deletion. Then: all factors
deleted and all per-agency events written → `completed`; nothing deleted → `failed`, and the account
is untouched; anything in between, including "deleted but not recorded" → `unresolved`.

**Reconciliation** is what makes `unresolved` finite. A sweep lists operations left `pending` or
`unresolved` beyond a threshold and compares the recorded `factor_ids` against the subject's
**actual current factors** through the GoTrue admin API — verifying real authentication state rather
than trusting either record. None of the recorded factors remaining means the deletion did happen:
settle `completed` and write the missing events. Some remaining means a human decides.

**Concurrency and idempotency.** A unique partial index on `(subject_user_id)` where
`state = 'pending'` makes a second concurrent reset for the same subject impossible rather than
merely unlikely; the loser joins the existing operation or is refused. The existing
authorise-before-delete order is unchanged.

**Authorization.** Unchanged in character: decided in TypeScript, because `app.has_min_role` requires
aal2 and the people using this path are exactly those who cannot produce a second factor. The table is
written only through service-role RPCs reached by a `public` wrapper, per the private-schema
invariant.

**Agency visibility.** Owners keep seeing the per-agency `security_events` fan-out they see today;
the operation table is the reconciliation surface, RLS-scoped by `organization_id` on the same
pattern.

**Two constraints that bind the migration.** The new table carries `organization_id`, so
`app.organization_purge_tables()` will **refuse the migration** unless it is registered in the purge
or keep list — the same self-check that guards DR-A's tables. And retention must be decided
explicitly, because this is security-audit evidence.

**Certification scenarios:** successful recovery; recording failure after deletion settling to
`unresolved` and then reconciling; deletion failure with nothing removed leaving the account intact;
partial deletion; two concurrent requests yielding one pending operation; an unauthorized request
writing no row at all; reconciliation against real factor state; tenant isolation on the visibility
query; and purge registration.

**What this does not do, stated plainly:** it does not restore deleted factors. Nothing can. It makes
the loss of the audit trail recoverable instead of permanent, and it never claims a deletion that did
not happen.

---


## 2026-12-19 (planning) — DR-A architecture, grounded in what the code actually does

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

---


## 2026-12-19 (deployment) — Security remediation deployed to staging; closure functions held

`origin/staging` moved `c64f674 → 6f9299d` as a fast-forward. The release was applied in dependency
order — migration first, then the three authorized Edge Functions — and each component was verified
against the running system.

### Migration

`20261230100000_edge_function_public_wrappers` was the only pending migration, confirmed before
application (**214 applied, 1 pending, 0 mismatched**) and again by `--dry-run`. It is purely
additive: the pre-application capture contains **zero** objects bearing any of the 27 wrapper names,
so nothing was replaced and recovery is an exact inverse — a 27-statement drop, written before the
migration ran.

The grant ledger is the evidence that the boundary held: **1276 → 1330 lines, 54 added, none
removed, and not one of them to `anon` or `authenticated`.** All 27 wrappers verified individually:
present in `public`, **none `SECURITY DEFINER`**, `search_path` pinned to `''` on every one, owner
`postgres`, and all **259** `app` functions still present and untouched.

Staging now carries **215** applied migrations with nothing pending.

### Edge Functions

| Function | Version | verify_jwt | Status |
| --- | --- | --- | --- |
| `billing` | 6 → **7** | true | ACTIVE |
| `billing-webhook` | 3 → **4** | false | ACTIVE |
| `mfa-reset` | 2 → **3** | true | ACTIVE |

**`account-closure` and `account-closure-notice` remain NOT deployed**, as required. The live
inventory confirms seven deployed functions and neither closure function among them.

### Verification, by measurement

    Content-Profile: app                 ->  PGRST106  "Only the following schemas are exposed: public"
    public.closure_state_of              ->  42501     permission denied   (exists, anon refused)
    public.vehicle_count_of              ->  42501     permission denied
    public.mfa_consume_recovery_code     ->  42501     permission denied
    public.billing_fail_webhook_event    ->  42501     permission denied
    public.organization_has_live_subscription -> 42501 permission denied

`42501` rather than `PGRST202` is the discriminator: the function exists in the exposed schema with
the declared signature, and `anon` is refused. The private schema stays private.

    GET  public-booking?slug=pevvy-qa-tenant-a  ->  200   (unaffected)
    GET  public-booking?slug=does-not-exist     ->  404
    POST billing        (no auth)               ->  401   UNAUTHORIZED_NO_AUTH_HEADER
    POST mfa-reset      (no auth)               ->  401   UNAUTHORIZED_NO_AUTH_HEADER
    POST billing-webhook (unsigned)             ->  400   invalid_signature

The webhook line matters most: signature verification runs before any database call and is intact, so
the deployment did not weaken it.

### The frontend did change, and the earlier wording could mislead

The directive recorded the guarded frontend build as "reportedly unchanged". That is true **against
`48ea50f`** — and it was my own phrasing — but it is **not** true against what was running. The
deployed build was `9c36d89a…` (from `c64f674`); the candidate is `f281a748…`. Promoting the branch
therefore also shipped the certified **CSV round-trip** change, which adds the
`Pevvy export format 1` marker line to every Fleet, Customers and Expenses export so that an export
re-imports without its banner being deleted by hand.

That change is inside the authorized candidate and carries 89 passing tests, and the alternative —
leaving the branch at `c64f674` while its Edge Functions came from `6f9299d` — would have created
exactly the branch-versus-function mismatch the verification step exists to catch. It is recorded
here because "unchanged" and "unchanged relative to a candidate that was never deployed" are not the
same statement.

### Verification limits, stated

The probes above prove deployment, the JWT gates, signature verification and that the wrappers exist
and are locked down. They do **not** prove an end-to-end authenticated billing or MFA operation —
that needs a signed-in session or a genuine signed Stripe event, neither of which is authorized to
fabricate. Stripe may now deliver a backlog of retried events that were failing before; that is the
expected consequence of fixing the webhook and not a new risk.

---


## 2026-12-19 (late night) — Schema exposure assessed, MFA ordering corrected, two lineages found diverged

### Certified: `integration/security-remediation` at `6f9299d`

Remote run **50569166220**, eleven gates green, `require_staging_build=true`. 215 migrations
(inventory `ff6d301c7bce4afcbe0569e78a13d30e1edaace1d0f9f74d76a280d0b8df34ff`); `all 302 test files
ran, 6198 tests executed, report consistent, baseline accounted for`; guarded staging build 222
files, `f281a748b0c0a9b00e61fbb8ae9723493d8985382d1c11d3fee136184a79faf3`.

`48ea50f` is preserved untouched and its certification evidence stands; this is a fresh run against
changed source, not the old run reused. Two differences are worth recording because they are
evidence rather than bookkeeping: the **migration inventory hash is identical**, which proves the
correction added no migration and altered none, and the **guarded build hash is byte-identical**,
because the change lives entirely in `supabase/functions/`, which is not part of the frontend
artifact. The baseline was reconciled centrally at 6186 + 12 = 6198 before the run, and CI returned
6198.

Deployment manifest for owner approval: migration `20261230100000`, then `billing`,
`billing-webhook` and `mfa-reset`. **`account-closure` and `account-closure-notice` are held** --
see the stranded-fix entry below. Live inventory read from the project: seven functions deployed and
ACTIVE, three not deployed (`account-closure`, `account-closure-notice`, `gps-provider`).

### The private schema is now an invariant, not a decision

Recorded in `CLAUDE.md`: the `app` schema is private and must never be exposed through
PostgREST, and the exposure must not be restored to recover billing, webhook, MFA or public
booking. `supabase/config.toml` declares `schemas = ["public", "graphql_public"]` — and **`"app"`
has never appeared in that file on any branch**, confirmed by `git log --all -S'"app"' --
supabase/config.toml` returning nothing. The exposure was therefore never declared in source and
must have been applied out of band. The same fact supplies a strong candidate for its removal:
`supabase config push` would rewrite the setting from this file and silently drop `app`. That is a
hypothesis with a mechanism, not a confirmed cause, and `CLAUDE.md` forbids running that command.

### The historical exposure, assessed

Of the 68 `app` functions granted to `authenticated` (0 to `anon`, out of 259 total):

| Class | Count | Reachable risk |
| --- | --- | --- |
| Returns `trigger` — Postgres refuses direct invocation | 9 | None, grants inert |
| Pure arithmetic / enum mapping | 12 | None |
| Identity-derived, answers only about the caller | 9 | None |
| `security invoker` readers, RLS applies | 18 | None cross-tenant |
| `security definer` mutators that re-derive the org **from the row** | 7 | None cross-tenant |
| `security invoker` mutators, RLS applies | 2 | None cross-tenant |
| **`security definer` with no authorization of its own** | **11** | **the risk class** |

**One of the eleven mutates: `app.assign_invoice_number(uuid, invoice_kind)`.** Verified directly —
`SECURITY DEFINER`, and its body contains no `has_min_role`, no `is_org_member`, no `auth.uid`, no
`require_*`; its first statement is `update public.organization_settings`. While the schema was
exposed this was a genuine cross-tenant write primitive: it would increment another agency's
statutory invoice counter and return that agency's number prefix. The authorization for it lives in
its three callers, which is sound inside the database and fatal once the schema is an HTTP surface.

**The counters say it was never fired.** This is the one risk the data can speak to, because the
function increments whether or not a document is produced, so any out-of-band call leaves a gap.
Measured independently against the staging dump:

- Tenant A: `invoice_number_next` 54, `credit_note_next` 36, `rental_reference_next` 42.
- Documents issued: `INV-00001` … `INV-00053`, **53 distinct, every number present, no gaps**;
  `CRN-00035` with 35 distinct.
- The other three agencies sit at **1** on all three counters — the obvious targets, untouched.

Every counter is exactly one above the highest number consumed. Nothing burned a number without
producing a document.

The remaining ten are read oracles of decreasing consequence. Two deserve naming:
`app.validate_rental_driver_commitments` interpolates another tenant's customer name, rental
reference, dates and registration plate into a `RAISE` message — error-channel disclosure that no
RLS policy can filter, because `RAISE` text is not a row. `app.rental_deposit_position` returns nine
financial columns for any rental id. Both need an unguessable UUID first.

**Executability is not exploitation.** Reads leave no trace, and nothing in the database can show
whether an oracle was called. Only the project's API gateway logs can, and the discriminator is the
`Content-Profile: app` header — an ordinary application request never sets it. That retrieval is the
owner's, and retention is short.

### MFA ordering: a reset that happened, reported as one that did not

`removeAllFactors` in `supabase/functions/_shared/mfa-reset.ts` deletes every factor through the
GoTrue admin API and then writes the security event. That write was unguarded, so a deletion that
fully succeeded followed by a failed write threw out of the module, the entrypoint caught it, and
the caller was told "The reset could not be completed." The factors were already gone, and no
`security_events` row said otherwise — on the owner path, every agency the subject works in silently
failed to learn that its member's protection had been removed.

Until the wrappers land this is not an edge case: the recording call addresses the unexposed `app`
schema, so **every reset takes this path today**.

What was considered and rejected, because the reasoning is the decision:

- **Fail closed.** Not available. The factors are deleted before that line is reached and cannot be
  put back, so reporting failure undoes nothing — it only misdescribes what happened.
- **Record before deleting.** Trades a missing row for a false one, asserting a removal that may
  still fail. For an audit trail of a destructive act, that is worse.
- **Two-phase pending/settled record.** Needs a migration and changes what agency owners see, which
  is a commercial decision and not a plumbing fix. Left for the owner.

So the order is unchanged and only the misreporting is corrected. The outcome carries
`auditRecorded`, the entrypoint logs loudly when it is false, and the response body is unchanged —
the user's position is identical either way. A half-written trail on the owner path reports
incomplete rather than complete. The branch that was always right is untouched: when the **deletion**
fails, the reset genuinely did not complete and the caller still sees that.

**The ordering defect itself is still there**, and fires whenever the RPC genuinely fails for another
reason. What is fixed is that it no longer fires on every single reset, and no longer lies.

### ★ The two integration lineages have diverged, and a security fix is stranded

Not recorded anywhere before now. `integration/master-roadmap` and `integration/follow-on-remediation`
split at `5e4d1d3` and neither is an ancestor of the other. Verified:

    git merge-base --is-ancestor 08d0adf origin/staging                    -> NO
    git merge-base --is-ancestor 08d0adf integration/follow-on-remediation -> NO
    git merge-base --is-ancestor 08d0adf integration/master-roadmap        -> YES

So the **account closure environment isolation** safeguard (`08d0adf`, certified by run
50508775380) — the one that stops a staging closure notice being mistaken for a production one — is
on neither staging nor the certified candidate. `git show 48ea50f:supabase/functions/_shared/closure-notice.ts`
contains **zero** occurrences of `CLOSURE_NOTICE_ENVIRONMENT`.

**Consequence for the release:** deploying `account-closure` and `account-closure-notice` from this
candidate would ship them *without* that isolation. They are therefore held out of the deployment
manifest, which is consistent with account closure remaining separately gated. The two lineages also
both modify `account-closure-notice/index.ts`, so merging them is a deliberate security merge with a
real conflict, not a fast-forward.

### Two gaps in the gates, stated precisely

`supabase/functions/<name>/index.ts` is in **no** tsconfig `include` **and is explicitly listed in
`eslint.config.js`'s ignore list**. The Edge Function entrypoints are covered by **Prettier only** —
not the typecheck, not ESLint. `supabase/functions/_shared` **is** covered by both, which is why the
reconcile logic was moved there to be testable. Eleven green CI gates do not cover those five
entrypoint files.

### Proposed workstreams — recorded, NOT started

**Platform Administration.** PEVVY has no platform administration portal. Proposed scope: dedicated
platform authorization, MFA, audit, agency management, subscription oversight, operational
monitoring, controlled support, and Global Vehicle Catalogue management. The private-schema invariant
binds it: a platform portal gets its own authorization surface, never the `app` schema.

**Vehicle Intelligence.** Proposed scope: a 75-feature equipment catalogue, an internal global vehicle
catalogue, dynamic make/model/year/trim selection, automatic specification population, vehicle
duplication, and controlled reference dataset imports. VIN decoding and external vehicle data APIs
remain deferred.

Neither is authorized and neither has been started.

---


## 2026-12-19 (night) — Follow-on remediation certified, not deployed

`integration/follow-on-remediation` at **`48ea50f`**, certified by run **50565815634**, eleven gates
green. 215 migrations (inventory `ff6d301c7bce4afcbe0569e78a13d30e1edaace1d0f9f74d76a280d0b8df34ff`);
`all 302 test files ran, 6186 tests executed, report consistent, baseline accounted for`; guarded
staging build 222 files, `f281a748b0c0a9b00e61fbb8ae9723493d8985382d1c11d3fee136184a79faf3`.

The baseline was reconciled centrally from the per-file counts each workstream reported — 299 + 1 + 2
files and 6130 + 36 + 20 tests — and CI returned exactly 302 and 6186, so the arithmetic was a
prediction before it was a result.

**Migration `20261230100000`** adds 27 wrappers covering `billing` (ten distinct app functions, not
the nine first identified — `closure_state_of` is shared with account closure), `billing-webhook`,
`mfa-reset`, `account-closure` and `account-closure-notice`. Same discipline as `20261229100000`:
invoker rights, `search_path` pinned, revoked from public/anon/authenticated, granted to
`service_role` alone, and a block that refuses to apply unless all 27 hold that shape.

**Eight error-discarding sites were fixed, not two.** Beyond `reconcile`'s false HTTP 200, two were
worse than they looked: `ensureCustomer` would have created a second Stripe customer with no mapping
row, leaving every later webhook resolving to no organization, and `checkout` would have opened a
second session. `reportPlatformState` deliberately logs rather than throws, because it is called
outside the request's try/catch and reporting must not be why a customer cannot fix their card.

**The MFA ordering defect is only partly addressed, deliberately.** Today every reset hits the
destructive path — factors deleted, 500 returned, no audit row. The wrapper fixes the common case;
the ordering bug still fires whenever the RPC genuinely fails. Correcting it is a behavioural change
in an MFA path and is the owner's decision.

**A pre-existing gap, recorded:** `supabase/functions/<name>/index.ts` is in no tsconfig `include`, so
the five entrypoints carrying the call-site changes are not typechecked — only linted and inspected.
Structural, since they are Deno modules with URL imports, and the reason the reconcile logic moved
into `_shared` to be testable.

**CSV round trip** (`1ed929c`): the exporter writes `Pevvy export format 1` in cell 0 of line 1 and
the importer matches that exact string and nothing else. Absent or mangled, a file parses from line 1
exactly as before. Older exports still need hand-editing, and a vehicle in maintenance is still
refused on re-import because operational status is not an editable field.

Nothing here is deployed. Deploying it means one migration plus **five** Edge Functions — two of
which (`account-closure`, `account-closure-notice`) are not currently deployed at all — and account
closure remains separately gated. **No production access occurred.**

---


## 2026-12-19 (late) — CORRECTION: the Edge Function breakage is a configuration regression with a date

An earlier entry, and the integrity audit it summarised, described `billing`, `billing-webhook` and
`mfa-reset` as carrying a code-level defect. That framing is **wrong**, and the correction matters
because it changes what the owner should investigate.

### The measurement that overturned it

`public.billing_platform_state` on staging holds `stripe_configured = true`, `stripe_mode = 'test'`,
`reported_reason = 'Stripe is configured.'`, `reported_at = 2026-12-18 16:38:24 UTC`. The migration
that creates the table seeds `(true, false, 'No Stripe configuration has been reported by the
server.')` with `on conflict do nothing`, and the **only** writer anywhere in the codebase is
`app.billing_report_platform_state`, called from `billing/index.ts:145` through
`service.schema('app')`. That row could not hold those values unless the call succeeded.

`public.billing_webhook_events` holds eight rows with both `received_at` and `processed_at`
populated, dated 2026-11-24, 2026-11-25, 2026-12-05 and **2026-12-08**. `billing_claim_webhook_event`
is a `.schema('app')` call and is the *first* store call on every webhook: had the schema been
unreachable, there would be no rows at all.

`.schema('app')` has been in `billing` and `billing-webhook` since **2026-11-03** (`d22431e`).

### What is true today

Measured directly against staging PostgREST:

    Content-Profile: app     -> PGRST106  "Only the following schemas are exposed: public"
    Content-Profile: public  -> 42501     "permission denied for function public_booking_is_open"

So `app` is **not** exposed now, and the second line is a bonus: it is live confirmation that the new
`public` wrapper correctly refuses `anon` — permission denied, not "function not found".

### The conclusion

The `app` schema **was** exposed to PostgREST and is no longer. The exposure was still working at
**2026-12-18 16:38 UTC** and was gone by 2026-12-19. Public booking, `billing`, `billing-webhook` and
`mfa-reset` did not independently break; they all depended on that exposure and stopped together when
it was removed.

**This does not change the remediation — it justifies it.** While `app` was exposed, **68 of its 259
functions are granted to `authenticated`**, which made every one of them a directly callable REST
endpoint for any signed-in user of any agency (`anon` was granted none). Re-exposing the schema would
restore billing in one setting change and reopen that hole at the same time. The wrappers restore the
four functions without it.

### What the owner needs to decide

1. **Who changed the project's Exposed Schemas setting, and when.** PEVVY's migrations do not set it;
   it is a project API setting. If it was deliberate hardening, the wrappers finish the job. If it was
   accidental or a platform default change, it still should not be reverted.
2. **Whether the historical exposure needs an assessment.** For the window in which `app` was exposed,
   any authenticated user could call 68 internal primitives directly, among them
   `assign_invoice_number`, `allocate_rental_assignment_sequence` and `complete_rental_assignment`.
3. **Billing has been failing silently since the change.** Stripe retries a 500 for three days; events
   after 2026-12-08 left no rows because the claim fails first. Subscriptions, invoices and
   customer-deletion events have not reached the projection.

Two code defects survive the configuration story and are fixed separately, because wrappers alone
would leave them: `billing` `reconcile` discards the RPC error and returns HTTP 200
`{ok:true, state:'reconciled', applied:0}`, and the `mfa-reset` member path deletes every MFA factor
before the recording step that fails, so the factors are gone, the caller is told it failed, and no
`security_events` row is written.

---


## 2026-12-19 (evening) — Fleet UAT remediation promoted to staging; public booking works; Edge Function audit opened

**The remediation is deployed and the P0 is fixed.** `origin/staging` moved `89ba78d → c64f674` as a
fast-forward. All three components of a coordinated release were applied in dependency order and
each was verified rather than inferred.

### The migration

`20261229100000_public_booking_public_wrappers` was the only pending migration, confirmed against the
remote inventory before application (213 applied and matched, one pending) and again by `--dry-run`.
It is **purely additive**: the pre-application capture contains zero objects named
`public.public_booking_*`, so nothing was replaced and recovery is an exact inverse (drop five
functions). The grant ledger either side of the migration is the strongest evidence here —
**1266 grant lines before, 1276 after, ten added, none removed**:

    GRANT ALL ON FUNCTION "public"."public_booking_*" TO "service_role";   (x5)
    REVOKE ALL ON FUNCTION "public"."public_booking_*" FROM PUBLIC;        (x5)

`anon` and `authenticated` gained nothing anywhere in the database. Each wrapper was verified
individually: invoker rights (none is `prosecdef`), `search_path` pinned to `''`, owner `postgres`,
`service_role` only. The five `app` originals are untouched and remain `REVOKE ALL FROM PUBLIC` /
`GRANT ALL TO service_role`.

One runtime risk the test suite could not see was checked before deployment: an invoker-rights
wrapper calling `app.*` needs `service_role` to hold USAGE on the `app` schema, which
`has_function_privilege` does not test. `20260821100500` grants it. Without that the wrappers would
have deployed green and booking would still have been broken.

### Public booking, measured

The failure the owner reported is gone, and the proof is the request that should never have failed:

    GET ?slug=definitely-not-an-agency-xyz   ->  HTTP 404   (was 503)

A 503 for a slug that does not exist was the signature of failing before slug resolution. It now
resolves. The enabled agency returns HTTP 200 with four vehicles; `pevvy-qa-tenant-b`, which has the
switch off, returns 404 — indistinguishable from an unknown agency, as designed.

**Opt-in is enforced and measurable:** Tenant A owns **30** vehicles, **4** are opted in, and exactly
those four are returned. One of them (`DEMO-019`) is in maintenance and comes back
`isAvailable: false`. The payload carries twenty-four customer-facing fields and **no registration
plate, VIN, odometer, acquisition figure, financing, note, maintenance record or customer data**.

Browser-verified anonymously on the Hostinger-served app: direct navigation, refresh, the equipment
filter strip, body type and drivetrain on every card, the per-kilometre pricing model rendered in
full, and no console errors.

### The frontend is the certified artifact

`VehicleDetailPage-BcD8LpoK.js` served from Hostinger contains "Record summary", "No active or
upcoming contracts", "No supporting documents recorded" and "Rental history". The staging-branch CI
run reproduced the **same** guarded build hash as certification,
`9c36d89abf06ad022e46a122a4b080bb3b436410f32dd392f2d4dc086a10a9a9` over 222 files, with the same 214
migrations and the same 299 files / 6,130 tests. Certified and deployed are the same bytes.

### Rental history fixtures, from the real data

Both UAT vehicles have **only completed contracts and nothing active or upcoming** — exactly the case
the old tab reported as "No contracts booked":

| Vehicle | Contracts |
|---|---|
| `DEMO-009` Mazda Mazda3 (Tenant A) | `RNT-2026-00002`, `RNT-2026-00011` — both completed |
| `EV-DEMO-006` Volkswagen ID.4 | `RNT-2026-00041` — completed |

A second vehicle also plated `DEMO-009` exists in Tenant B with no contracts. The UAT fixture is the
Tenant A one.

### The audit found more than the grep did

The starting evidence was 24 `.schema('app')` occurrences across three functions. The real count is
**35 across five**: `account-closure` (7) and `account-closure-notice` (4) were missed because
`account-closure/index.ts:73` binds the helper once as `const app = () => service.schema('app')` and
a grep for the call shape never sees the six uses.

Two findings were re-verified by hand rather than taken on trust:

1. **`billing` `reconcile` reports success while doing nothing.** Line ~679 destructures only
   `data` from `billing_apply_subscription`; the error is discarded. The action returns HTTP 200
   `{ok:true, state:'reconciled', applied:0}`. An operator reconciling a stuck subscription is told
   it worked. Wrappers alone would not fix this — the discarded error is a separate defect.
2. **`mfa-reset` member path fails open, destructively.** `removeAllFactors` deletes every factor
   through the GoTrue admin API and only *then* calls `record(removed)`, outside the catch. Recording
   goes through `.schema('app')` and throws, so the factors are gone, the caller is told the reset
   failed, and **no `security_events` row is written**. The audit trail of an MFA removal is lost.

Stripe webhook signature verification is **unaffected** — it runs on the raw body before any client
exists. Event idempotency is broken but **fails closed**: `claimEvent` is the first store call, so no
event is ever falsely deduplicated or double-applied; every webhook simply fails and retries.

Three local functions are **not deployed** at all: `account-closure`, `account-closure-notice`,
`gps-provider`.

### Still gated

The Edge Function remediation (migration `20261230100000`) and the CSV provenance round-trip are
implemented on separate branches and certified independently. **No follow-on staging promotion is
authorized.** No DR-D scenario is accepted; A1 still waits on the owner confirming sign-in and TOTP.
Account closure stays separately gated with `ACCOUNT_CLOSURE_RUNNER_SECRET` untouched. Document
Integrity, DR-A and WP8 remain gated; Marketing on hold. **No production access occurred.**

---


## 2026-12-19 (later still) — Fleet promoted to staging; UAT remediation integrated; public booking root cause found

**The combined Fleet package is deployed to staging.** `origin/staging` moved `2bf0ff7 → 89ba78d`
as a fast-forward, 213 migrations applied, and the new code was confirmed inside the served bundles
rather than inferred from a green build: `VehicleDetailPage-C39BQRM5.js` carries "No equipment
recorded" and `VehiclesPage-C6qAJMku.js` carries the import dialog's accepted-values reference. The
staging-branch CI run reproduced the **same** guarded build hash as the certification run,
`c30f8ce078e9bd9978c83dbf81b3be6fffc9a4f3dc99877cbeeaeafdd611f7f0`, which is what makes "the thing
certified is the thing deployed" a measurement rather than an assertion.

Grants were byte-identical either side of the migration and `anon` holds nothing on the affected
objects — the drop-and-create of `app.public_booking_vehicles` restored its boundary exactly. RLS
untouched at 144 policies across 75 tables.

### Public booking was never a configuration problem

The owner reported public booking not working. It is not the agency switch (Tenant A has it on,
with two vehicles opted in — one available, one correctly excluded for maintenance), not routing
(every path returns the app shell), and not a missing deployment (the function is ACTIVE).

Every request answered **HTTP 503, including a slug that does not exist**, which should have been a
404. That is the signature of a failure before slug resolution, and PostgREST named it:

    PGRST106  Invalid schema: app
    hint:     Only the following schemas are exposed: public

The function calls `service.schema('app').rpc(...)` for all five of its database operations. **The
frontend never calls `.schema('app')` — zero files** — which is exactly why Fleet and Vehicle
Details work perfectly while booking does not. Three other deployed functions do call it: `billing`
(12), `billing-webhook` (10) and `mfa-reset` (2). They are broken on staging at the same layer, for
the same reason.

**The schema was not exposed to fix this, and should not be.** 68 functions in `app` are granted to
`authenticated` — `assign_invoice_number`, `allocate_rental_assignment_sequence`,
`complete_rental_assignment` among them. They are internal primitives meant to run inside a guarded
transaction. Exposing the schema turns every one of them into a directly callable endpoint for any
signed-in user. `20261229100000` adds five thin wrappers in `public` instead, the pattern
`public.fleet_status_counts` and `public.vehicles_import_batch` already use. They carry **invoker
rights, not definer**: `service_role` already holds execute on each `app` function, so the existing
grants stay the only gate, and the migration refuses to apply unless anon and authenticated can
execute none of the five.

### Rental history: the tab was showing a quarter of the truth

The Rentals tab read only `current_rental_*` / `next_rental_*` from the fleet read model, so a
vehicle's history vanished the moment it came back. `EV-DEMO-006` read "No contracts booked" above a
footer admitting one contract referenced it, without naming it or linking to it.

Two sections now. Current and upcoming keeps its logic untouched; Rental history lists every
accessible contract against `rentals.vehicle_id` through the existing `rental_board_deposits` view
and `fetchRentals` — the same predicate the tab badge counts and the Contracts vehicle filter uses,
so three numbers are one fact. Server-side pagination, deterministic ordering, status/date/search
filters, and contract numbers that open the existing contract page.

**Limitation recorded rather than hidden:** a contract whose vehicle pointer has moved is listed
under the vehicle it ended on, not the one it was planned on. Reassignment-aware history needs a
view or RPC, which is a migration and a separate decision.

### Three findings nobody was looking for

1. **The staging sample would have failed.** `EV-DEMO-001`…`010` already exist on staging, so every
   plate in the shipped ten-vehicle sample collides. Imported as-is, all ten would be held back by
   the duplicate guard and it would look like the feature had failed. An `EV-SPEC-###` variant was
   checked against the data dump and is free.
2. **The inspection expiry date was being dropped in silence.** The export writes
   `Inspection expires`; the importer's alias list held every spelling but that one, while insurance
   and registration both carried theirs. Re-importing a fleet export lost every inspection date
   without a word. One alias, now added, with the test that pinned the defect flipped to assert the
   fix.
3. **"A fleet export imports back without being edited first" was overstated**, and the correction
   belongs in the record. Every export opens with a BOM and five provenance lines before the header,
   so `parseCsv` reads the banner as the header row. The certified pricing correction makes the
   *values* round-trip and the tests prove that by stripping the banner. Handed straight to the
   import dialog, a raw export still needs those rows deleted. Recorded, not quietly fixed: skipping
   arbitrary leading lines is a parser heuristic that deserves its own decision.

### The integrated remediation candidate, certified

`integration/fleet-uat-remediation` at **`c64f674`**, certified by remote run **50548833741**,
eleven gates green. 214 migrations replayed (inventory SHA-256
`f1c1d5372dceb67e3fd0cc93fc9f5f3727e0b5ea46600d975e7ed3e84cbbc079`); `Reconciled 6 shards: all 299
test files ran, 6130 tests executed, report consistent, baseline accounted for`; guarded staging
build 222 files, SHA-256 `9c36d89abf06ad022e46a122a4b080bb3b436410f32dd392f2d4dc086a10a9a9`.

It is NOT frontend-only: it needs migration `20261229100000` **and** a `public-booking` function
redeploy. The wrappers are inert until the function calls `public.*`, and the function stays broken
until the wrappers exist, so the two ship together or not at all.

### Still gated

Nothing above is deployed except the Fleet package. The remediation candidate needs one migration
(`20261229100000`) and a `public-booking` function deploy, neither authorized. No DR-D scenario is
accepted; A1's pricing criteria are visually confirmed but formal acceptance still waits on the
owner confirming sign-in and TOTP. Account closure stays independently certified and undeployed, its
production scheduler isolation intact and `ACCOUNT_CLOSURE_RUNNER_SECRET` untouched. Document
Integrity, DR-A and WP8 remain gated. Marketing remains on hold, five references preserved. **No
production access occurred.**

---

## 2026-12-19 (later) — Fleet candidate FROZEN; account closure environment isolation certified; TEAM_APP_URL resolved

**The Fleet candidate is frozen at `0361ab2` and nothing from this wave entered it.** Its SHA was
re-checked after every commit below. Tree `2e42ed966e30ecfa1383d3b9abec816f29f26abe`, 211
migrations, CI `50457023971`. The migration hash and both DR-D R4.3 blob hashes were re-verified
against the candidate today rather than carried forward from the previous entry.

### Promotion applies exactly one migration — read, not inferred

`npx supabase migration list --linked` returns all 210 recorded migrations matching local to
remote, applied tip `20261225100000`. The candidate carries 211. The delta is
`20261226100000_fleet_vehicle_doors_read_model.sql` and nothing else: a single
`create or replace view public.vehicle_fleet`, a `comment on view`, and the existing
`revoke`/`grant` pair. **No table DDL, no data migration, no index build, no backfill.**

The view gains one column at the end, so it is additive for every existing reader: the bundle
currently served on staging keeps working against the new view, and the new bundle needs it.
**Migration first, deployment second** — the reverse order gives a window where every fleet list
request fails. `create or replace view` is not self-reversing, so `pg_get_viewdef` must be
captured before anything is applied; a rollback is a new, later-dated migration, never an edit.

Noted for whoever promotes: the local `staging` branch is **205 commits behind** `origin/staging`.
Promote against `origin/staging`.

### Account closure can no longer confuse staging with production

`integration/master-roadmap` is now `08d0adf`, certified by run **`50508775380`**; the isolated
branch was certified first by **`50508278979`** at `e5b3035`, eleven gates green, **277 files and
5687 tests** reconciled. The guarded staging build came back **216 files, SHA-256
`7fc5283b0a4c01ff897baffd4b8f2817033e0be64a93347c21dff4660f0e3bb6`** — byte for byte the bundle
this lineage already built, which is the expected result and the evidence that none of this work
enters the frontend.

The environment comes from `CLOSURE_NOTICE_ENVIRONMENT`, a function secret, resolved once in the
shim and passed down as config. **Never from the request body**: a caller who could name its own
environment could ask production to send a notice marked TEST ONLY so a real closure is ignored.
Unset, blank and `production` in any casing all resolve to null, which is the message production
has always sent; the two accepted closure test files were pinned to `environment: null` so they
keep asserting production's wording. Anything else is non-production, so **a typo marks a
deployment as a test environment rather than promoting it to production**.

Off production the subject carries `[<ENV> - TEST ONLY]`, every message leads with a banner
forbidding customer and subscription operations, and the operator message **replaces** the Stripe
instruction rather than prefixing it — an operator who skims to the instruction never reads a
banner.

**Run `50507629301` failed first, and correctly**: the inventory reconciliation refused 277 files
against 276 recorded, because a test file had been added without accounting for it in
`scripts/test-baseline.json`. The baseline was updated with the reason and the run repeated. A
gate that catches the integration controller is a gate that works.

### Scheduler isolation — verified against the actual configuration

`SUPABASE_FUNCTIONS_URL` is **production** (`ysnumxtzcgzyabrghxwq`), `ACCOUNT_CLOSURE_RUNNER_SECRET`
is production's and runs nightly, and **zero GitHub environments exist**. One name for each, so
driving staging would have meant reusing them. Safe isolation was possible and is built:
`.github/workflows/account-closure-staging.yml`, its own concurrency group,
`STAGING_ACCOUNT_CLOSURE_RUNNER_SECRET` and `STAGING_SUPABASE_FUNCTIONS_URL`. **No schedule**, and
the purge step is off unless a dispatcher ticks it. It refuses twice before the first call if the
staging URL equals the production variable or names the production ref. `account-closure.yml` is
unchanged, byte for byte.

Staging cannot reach production structurally: there is **no hardcoded Supabase URL anywhere in
`supabase/functions/`**, so every client is built from the platform-injected URL of the project the
function is deployed in.

### TEAM_APP_URL — RESOLVED, by digest, without reading a secret

Supabase's secret listing returns a SHA-256 of each value. The algorithm was validated by hashing
`SUPABASE_URL`, whose value was independently known, and matching the digest exactly. Then:

| Secret | Established value | Verdict |
|---|---|---|
| `TEAM_APP_URL` | `https://quantum-lavenderblush-buffalo-97.hostingersite.com` | staging, exact |
| `BILLING_APP_URL` | identical digest, so the same staging origin | staging |
| `CLOSURE_OPERATOR_EMAIL` | `hello@pevvy.io` | as approved |

No variant of `pevvy.io` matches. **A staging invitation, members email or leads link cannot
direct anyone into production.** P8 is closed.

`TEAM_APP_URL` has three consumers, not one. `account-closure-notice` and `team-invitations` both
go through `resolveAppOrigin`; **`public-booking` does not** — it concatenates the raw variable,
skipping the https-only, no-credentials and no-query checks. Not exploitable today because the
value is correct; recorded as **P18**, a missing guard rather than a live defect.

Staging's Auth Site URL and redirect allow-list are dashboard settings with no read-only CLI
command, so they remain an owner dashboard read. `supabase/config.toml` carries
`site_url = "http://localhost:5173"`, which is the local value and what `config push` would write.
Nobody should run that against staging.

### Document integrity — the signature model is the larger finding

Inspecting the signature model directly turned up something not in the brief: **the signature never
reaches the document.** The rendered PDF prints `renter.display_name` from the snapshot into a blank
ruled box; it does not print `renter_signature_name` and embeds no image. A contract re-rendered
after signing is indistinguishable from the same contract re-rendered before signing.

Signing is a staff-operated counter form: a typed name, an optional drawn PNG, an optional
countersigner name, and **a timestamp from the browser clock**. No signer user id, no email, no IP,
no user agent, no audit row. The UI already says it is not a qualified electronic signature.

`app.guard_contract_immutability()` **silently restores** ten columns rather than raising, and its
only hard refusal is `signed -> issued`. Every signature column and every `pdf_*` column is freely
rewritable by any staff member through PostgREST. `agency_signature_path` is **dead** — never
written, because there is no agency signature pad. `pdf_sha256` is written and never compared.
Thirteen modules sit on the render path and nothing records which renderer version produced a
document.

Proposal: **R1** retrieve the original and verify it against the recorded hash, showing a mismatch
as a mismatch and never silently serving a re-render as the original — **no migration**. **R2**
make the signature and `pdf_*` columns append-once, after R1, one new migration. No versioning
subsystem, no fabricated evidence, no change to the historical Fuel label. Invoices and credit
notes do not share the weakness: recommended ruling **no change, by design**. The null-`pdf_path`
cohort is still unmeasured and that measurement should precede authorization.

### Two scoping corrections that matter for scheduling

**`HandoverDialog.tsx` is 1,139 lines only on the Fleet lineage.** On `origin/staging` and
`integration/master-roadmap` it is 790 and already under the ceiling. The decomposition item belongs
to `integration/fleet-candidate`. Proposed split reaches ~630 lines; `submit` stays whole as a named
exception; the governing risk is that `acceptedQuoteToken` is withdrawn from **eight** write sites
and dropping one silently breaks the R4.3 fingerprint guarantee. No test asserts that typing into
the reading boxes withdraws an accepted quote — only the copy path — so those two tests come first.

**Tab accessibility is worse than previously recorded.** `role="tabpanel"` appears **zero times** in
the mainline: not one of the five tablists has a panel at all, so `aria-controls` and
`aria-labelledby` cannot exist either. All five are hand-rolled; there is no tabs primitive and no
Radix tabs dependency. `VehicleTabs` exists only on the Fleet candidate. Recommended fix is a
**behaviour-only** shared component, because the five are two visual families, done on the Fleet
lineage after the merge by promoting `VehicleTabs`.

### Housekeeping

44 screenshots, 6 harness generators and **29 generated scene files** preserved at
`E:\pevvy-evidence`; the scene files and Vite screenshot config had not been preserved before.
`E:\pevvy-shots`, `E:\pevvy-shots-before`, `E:\e\pevvy-fleet-details`, `E:\e\pevvy-fleet-readings`
and `E:\e` removed after confirming by `git merge-base --is-ancestor` that all four commits are
already in `0361ab2`. Both agent branches kept; only the checkouts are gone.

**A near miss worth recording:** both shots worktrees had `node_modules` as a **directory junction
pointing at the main checkout's real `node_modules`**. A recursive delete would have followed the
junction and destroyed the main dependency tree; `git worktree remove` refusing them is what saved
it. Each junction was deleted as a link, the target confirmed intact, and only then the directories
removed. Two stale Vite servers from the screenshot harness were stopped by PID after confirming
each command line named `pevvy-shots`; eight unrelated node processes were identified and left
running.

### Still gated

Fleet promotion is **NOT AUTHORIZED** and was not performed. Closure function deployment to staging
is **NOT AUTHORIZED** — the hard blocker on the closure acceptance run. DR-A (eight decisions) and
WP8 (four) remain gated. `gps-provider` remains undeployed. **No production access occurred.**
`origin/staging` remains at `2bf0ff7`.

---

## 2026-12-19 — Consolidated Fleet UI and vehicle lifecycle package CERTIFIED; CI architecture integrated; two new security blockers

**`integration/fleet-candidate` at `0361ab2` is fully certified, locally and remotely.** Remote
run **`50457023971`**, all eleven gates green, reconciling **"all 284 test files ran, 5818 tests
executed, report consistent, baseline accounted for."** Guarded staging build: **219 files,
SHA-256 `634a28cf28fcddb8f427f93b2d173e1891c6d04c96f3fc4551112a1b2192aa32`**.

**It is NOT promoted.** Core retains the staging slot through DR-D owner acceptance, and Fleet
promotion is separately authorized. `staging` remains at `2bf0ff7`.

### The CI architecture is now in the central lineage

`feat/ci-certification-architecture` merged at `5e4d1d3` on `integration/master-roadmap`
(certified by run `50444706118`) and propagated to the fleet candidate. **The five-file
formatting exception is retired, not extended** — the mechanical commit came with the merge, and
its claim to be mechanical was verified rather than trusted: stripping whitespace and prettier's
wrap-induced trailing commas, the token stream of each of the five files hashes identically
before and after. `format:check` exits 0 and the remote static-analysis gate is green.

### Inventory, measured not assumed

|            | Before | Now       |
| ---------- | ------ | --------- |
| Test files | 280    | **284**   |
| Tests      | 5,719  | **5,818** |

Accounted exactly: four new test files (27 + 21 + 20 + 19 = 87 cases) plus `energy.test.ts`
growing 11 → 23 as the shared presentation helper gained the icon choice and an exhaustive sweep
of the fuel-type enum (+12). 87 + 12 = 99. Migrations unchanged at **211**, strictly ordered,
nothing renumbered. **Both DR-D R4.3 migration blobs re-checked by hash after every merge and
unchanged.** `src/types/database.ts` untouched by either workstream.

### What was built

**Vehicle Details** was restructured from one 2,032px page into a tabbed 1,260px one — a 38%
reduction in the default view with four operational metrics added above it. Six tabs, a compact
identity header, an icon-based specification grid carrying **Doors**, and a two-column Overview.

**The authoritative readings module** answers what a desk could not see before: the last recorded
odometer and Fuel/Battery percentage, each with its own timestamp and provenance. The odometer
is `public.vehicles.odometer`, maintained in the same transaction as every event that moves a
car. The percentage is **the most recent RETURN reading, never a pickup** — because
`rental_swap_vehicle` moves `rentals.vehicle_id` to the replacement while leaving
`pickup_fuel_percent` holding the reading taken on the vehicle that broke down. Verified in the
migration, not assumed. **No schema was added.**

**The checkout dialog's misleading defaults are gone.** The percentage box showed a greyed-out
`100` — which on a screen reads as a value already there — and the odometer box opened pre-filled
with a historical reading, so the fastest way through was to confirm a number nobody had looked
at. Both removed. What was last written down is a note; what is true now is typed, or copied
across deliberately through an action that **will not overwrite something already typed without a
second, explicit press**.

**The agreement still says Fuel.** Zero occurrences of "Battery" in the template, and the
regression pin is green.

### Two new security blockers, on account closure

1. **A staging operator notice is indistinguishable from a production one.** Subjects come from a
   fixed `PRODUCT_NAME` constant; there is no environment concept anywhere in the Edge Function
   surface. The body tells the operator to cancel a Stripe subscription, so **a tester's notice
   could cost a real customer their subscription.** Two corrections proposed, neither
   implemented.
2. **`TEAM_APP_URL`'s origin on staging could not be determined.** It becomes the "Open Settings
   to restore" link in the members email; if it is the production site, a staging test links a
   tester into production.

Both staging secrets were configured on staging Supabase only, verified by digest round-trip and
never printed. The runner secret is **unrecoverable by design**, so staging is configured but
undriveable — fail-safe. `account-closure` and `account-closure-notice` remain **undeployed**, the
single hard blocker on the acceptance run.

### Document Integrity — the weakness is missing retrieval, not missing versioning

An issued agreement is re-rendered from its snapshot on every view, and the stored PDF is **never
read back by anything**. Three findings beyond the brief: no signed artifact exists as a file
anywhere (both signature-path columns are write-only); the template-drift surface is ten modules,
not one file; and the lazy backfill stamps today's render with an issue-time-looking hash.
Invoices and credit notes do not share this — they store nothing, deliberately. Full assessment
in `PEVVY_DOCUMENT_INTEGRITY_ASSESSMENT.md`. Not authorized, not implemented.

### Findings recorded rather than fixed

- **`HandoverDialog.tsx` is now 1,139 lines**, over the project's 800-line soft ceiling. Splitting
  it would refactor the file carrying every DR-D R4.3 safeguard, in the same change as a feature.
  Bounded follow-up.
- **Five of the six tablists in this codebase keep no keyboard contract.** Only the new
  `VehicleTabs` implements arrow-key navigation, `aria-controls`, a `tabpanel` and roving
  `tabIndex`; the other five declare `role="tab"` and then do nothing when a screen-reader user
  presses an arrow. Pre-existing. The new component is the model for lifting them.

### Still gated

DR-A (eight decisions) remains **NOT AUTHORIZED**; WP8 (four) remains **GATED**. `gps-provider`
remains undeployed and deliberately unscheduled. **No production access occurred.**

---

## 2026-12-18 — Fleet integration candidate certified locally; agreement immutability resolved

### Agreement immutability — REVERTED, and why

The owner's ruling was: use an existing immutable-rendering or template-version mechanism if
one exists; otherwise revert the agreement label change and keep the operational UI
correction; and do not build a versioning subsystem for a one-word improvement.

**No such mechanism exists, and the investigation found something sharper than its absence.**
An issued agreement is **re-rendered from its snapshot on every view**. `ContractPanel.generate()`
renders the PDF first, uploads it only when `pdf_path` is still empty, and hands the user the
freshly rendered bytes every time. Nothing in `src/` ever reads `pdf_path` back — the only
references are the `!contract.pdf_path` guard, the write in `storage.ts`, and type declarations.

So a word changed in `contract-document.tsx` changes the wording of every agreement **already
issued and already signed**, and desynchronises it from the `pdf_sha256` recorded at issue —
which `storage.ts` documents as the way to answer "is this the document we issued?".

Four candidate mechanisms were examined and all rejected: `rental_contracts.version` is an
amendment counter; `terms_version` tracks an agency editing its own terms text, so gating on it
would flip the label arbitrarily per agency; `app.current_terms_version()` is the platform's
Terms-of-Service date for acceptance tracking; and `ContractSnapshot` freezes facts including
`vehicle.fuel_type` but carries no template or presentation version field.

**Disposition: reverted.** `contract-document.tsx` is restored to its `2bf0ff7` state. The
operational UI corrections are kept in full — the handover and return dialog, the rental detail
inspection rows, and the vehicle doors row. Battery remains for `electric` and
`plug_in_hybrid` only.

No test asserted the PDF label, so nothing had to be deleted. **One was added** that renders an
electric vehicle's agreement and asserts the page says Fuel and never Battery, so the next
attempt at this must answer the immutability question rather than rediscover it.

**A latent issue found and deliberately not fixed:** `pdf_sha256` is recorded at issue and never
checked against anything, and the download path never serves the stored file, so the checksum
does not currently answer the question it exists to answer. Serving the stored PDF — with a
fallback for contracts where `pdf_path` is null — would be the real fix for agreement
immutability, and would make "new agreements say Battery" achievable later. That is bounded,
schedulable work, not something to do under a one-word label change.

### The integration candidate

|                 |                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Branch          | `integration/fleet-candidate`, worktree `E:\pevvy-fleet-integration`                                                            |
| Tip             | `005e8d1`                                                                                                                       |
| Cut from        | `a5ed4bd` on `integration/master-roadmap`                                                                                       |
| Merge           | **clean, no conflicts**; 19 files, +866/-3                                                                                      |
| Feature branch  | `feat/fleet-doors-and-battery-label`, now `d2028a2` after the revert                                                            |
| Fleet migration | `20261226100000_fleet_vehicle_doors_read_model.sql`, SHA-256 `6cf2d754b517115e4930337667a4ea61cc26b4903d68f05a7dc3e66cb8023e3f` |

### DR-D R4.3 preservation, verified rather than assumed

- The two R4.3 migrations are **byte-identical** to central — git blob hashes compared directly,
  not inspected by eye. The only migration added is `20261226100000`; ordering
  `…1224 → …1225 → …1226` is intact and nothing was renumbered.
- `useRentalCommencement` still returns true for both `active` and `completed`.
- `20261225100000` is self-asserting: it rewrites the guard and then **fails outright** unless the
  active-or-completed predicate is present, the stale active-only predicate is absent, and both
  the cancelled-rental and audited-correction bypasses survive. It is unmodified and replayed
  green on fresh PostgreSQL.
- Behavioural evidence from `supabase/tests/optional-products.test.ts` (26/26), which replays
  every migration — including the completed case, the active case, the timeline, the authorized
  correction pathway and the cancellation settlement.

### Certification — full canonical standard, locally

| Check                | Result                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Canonical inventory  | **280/280 files ran, 5,719/5,719 tests passed**, 0 failed, 0 pending, 0 todo                                                                                  |
| Inventory accounting | the repository's own `test-files-ran-lib.mjs` applied to the merged six-shard report — every file ran, none silent, report self-consistent, no baseline drift |
| TypeScript           | exit 0                                                                                                                                                        |
| Lint                 | exit 0 — 0 errors, 14 warnings, all pre-existing in kind                                                                                                      |
| Formatting           | fails on **exactly** the five known pre-existing files and nothing else; run twice with identical results                                                     |

**One re-run, disclosed rather than buried.** The first batched run exited 1 on batch 6 — _not_
a test failure. Vitest reported `Failed to start forks worker … Timeout waiting for worker to
respond`, with that shard showing 45 files passing and one file never started. The machine had
3.7 GB free of 32 GB, and the pressure was not from this workstream. Shard 6 was re-run alone
with an identical invocation and the same environment: 46 files, 848 tests, all passing. Shards
1–5 were untouched and green on the first pass. The accounting is over all six reports, using
the repository's own standard.

### Shared resources, centrally reconciled

- `scripts/test-baseline.json` → **280 files, 5,719 tests**, measured rather than assumed.
  Arithmetic: 276 + 4 new test files; 5,676 + 39 (four new files) + 3 (`view-contract.test.ts`
  4 → 7 cases) + 1 (the agreement-immutability guard). Cross-checked independently by globbing
  `TEST_INCLUDE` against disk, which counts 280. The previously reported "+42" is confirmed as
  39 + 3; the extra test is the one added during the revert.
- `src/types/database.ts` — exactly one addition, `doors: number | null` on `VehicleFleetRow`,
  and nothing else in the file.

### A scope note worth recording

The branch added a `>= 1` floor to the shared `optionalWholeNumber` helper. That is correct for
`doors`, but it **also newly refuses `0` for `seats`** — a second field's validation changing in
a doors change. It is defensible, because `vehicles.seats` carries the same `between 1 and n`
check so `0` previously reached PostgreSQL and returned an unreadable constraint string. It is
recorded here rather than left to be discovered.

### Remote certification — blocked on a lineage decision, not on the work

`integration/fleet-candidate` carries the **old 70-line `verify.yml`**, because it was cut from
the integration lineage and the validated certification architecture lives only on
`feat/ci-certification-architecture`. GitHub runs a workflow from the pushed ref's own files, so
pushing the candidate would run the old workflow, not the validated one.

Certifying the candidate remotely therefore requires bringing the CI workflow into the
integration lineage. Cherry-picking only the workflow and its scripts would not work either: the
five pre-existing formatting failures would turn the static-analysis gate red, so the formatting
commit must come with it. That is one merge, and it is a release-controller decision rather than
something to do silently.

The candidate is certified locally to the full canonical standard in the meantime, which is what
`run-tests-batched.mjs` exists to make possible.

### Not done

Nothing pushed. No migration applied — `20261226100000` exists only as a file. No promotion to
the staging deployment branch; Core retains that slot through DR-D owner acceptance. No Doors
CSV import column, because `vehicles_import_batch` would silently discard the values; teaching
the RPC that column is a bounded follow-up needing its own migration identifier.

## 2026-12-18 — CORRECTION: account closure is live on production, and one prior recommendation is unsafe

This entry corrects two statements made earlier **today** in this same programme. Both
corrections arise from evidence that was not available when the earlier statements were made,
and both matter operationally.

### Correction 1 — account closure IS running, on production, daily

**What was said earlier (and is wrong as stated):** that account closure never purges, that
the twelve-month booking-lead retention never executes, and that two published privacy
commitments are therefore not operative. That was presented as a finding about the product.

**What is actually true:** those statements are true **of staging only**. Production has been
running the closure pipeline daily and successfully.

Observed read-only through the GitHub API — production itself was **not** contacted:

| Evidence                                     | Value                                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Repository variable `SUPABASE_FUNCTIONS_URL` | `https://ysnumxtzcgzyabrghxwq.supabase.co/functions/v1` — the **production** project, set 2026-11-11 |
| Workflow `account-closure.yml`               | `state: active`, cron `17 3 * * *`                                                                   |
| Recent scheduled runs                        | **every one `success`**, daily through 2026-12-18                                                    |
| Workflow behaviour on failure                | any non-2xx from either function fails the step                                                      |

Because the workflow fails on any non-2xx and has succeeded every day, both
`account-closure-notice` and `account-closure` **are deployed and answering on production.**

**Epistemic status, stated precisely:** production's function list, versions and secrets were
**not** read — production is out of bounds for this programme and was not accessed. That the
functions are deployed there is a strong inference from twenty consecutive green runs against
the production functions URL, not a direct observation. Whether any production purge has
actually _executed_ (as opposed to the endpoint merely answering) is also unverified: the
runner prints its report body only on failure.

**What remains true:** the four functions are undeployed **on staging**, and the staging
environment therefore does not honour those retention promises. `mfa-reset` has since been
deployed to staging; `account-closure`, `account-closure-notice` and `gps-provider` have not.

### Correction 2 — do NOT set the GitHub repository secret to a staging value

`Roadmap/Reports/PEVVY_UNDEPLOYED_EDGE_FUNCTION_SECURITY_AND_PRIVACY_PACKAGE.md` recommends,
at **R7 / OA-3**, setting the GitHub repository secret `ACCOUNT_CLOSURE_RUNNER_SECRET` to the
same value as the Supabase one. **That recommendation is unsafe as written and is superseded
by this entry.**

That report recorded the GitHub side as unverified — its own finding **D-9**. It is now
verified, and the verified state changes the answer: the existing GitHub secret is
**production's** runner secret, paired with a live production deployment and in daily use.
Overwriting it with a staging value would make production answer `401` the next morning —
closures suspended but never purged, operator notices never retried, and the daily run going
red with no self-healing.

**The existing GitHub value also cannot be reused** for staging, for an independent reason:
GitHub Actions secrets are write-only. `gh secret list` returns a name and a timestamp, the
run log masks the value, and there is no read API.

**Corrected procedure.** "Both sides must match" still holds, but **per environment**. A fresh
secret must be generated and set on **staging Supabase only**. The GitHub repository secret
must be left exactly as it is. Staging has no scheduler of its own; the recommended way to
drive it for acceptance is by hand, which changes nothing in GitHub.

### The enforced floor, verified

`MIN_RUNNER_SECRET_LENGTH = 32` characters in `supabase/functions/_shared/account-closure.ts`.
`isAuthorizedRunner` fails **closed** below it — refusing everyone, including the legitimate
scheduler. The comparison is constant-time: the loop always runs over the configured secret's
length, and the length mismatch is XORed into the same accumulator. The header must be exactly
`Authorization: Bearer <secret>`.

### Configuration set today, and why it carries no publication risk

Two repository configuration names were added today for the CI guarded-build gate: variable
`VITE_SUPABASE_URL` (staging) and secret `VITE_SUPABASE_PUBLISHABLE_KEY`. The closure workflow
variable `SUPABASE_FUNCTIONS_URL` still points at production, which is correct and was left
alone.

A concern was raised that staging-pointed `VITE_` values could cause a production site to be
published against the staging database. **That cannot happen, for three independent reasons,
each verified:**

1. **GitHub Actions variables are not visible to Hostinger.** Hostinger builds from the branch
   using its own environment configuration; it does not read this repository's Actions
   variables.
2. **There is no publication path in this repository.** `gh api repos/.../hooks` returns
   **zero** webhooks and `gh api repos/.../deployments` returns **zero** deployment records,
   ever. No workflow contains a deploy, publish, rsync, scp or ftp step.
3. **The build script refuses by construction.** `scripts/staging-build-guard.mjs` requires
   `VITE_SUPABASE_URL` to equal the approved staging URL **exactly**, or the build fails with
   `approved-staging-url-required`.

**A related observation, pre-existing and recorded rather than acted upon:** in `package.json`,
`build` and `build:staging` are the **same command** — both run
`node scripts/build-staging.mjs`. There is therefore no production build command in the
repository, and `npm run build` cannot produce a production-wired bundle. `origin/main` has not
moved since 2026-11-16, so nothing has been published from it in that time. This is noted for
the owner's attention; it was not changed.

### Further findings worth recording

- **Storage bucket lists match** — the TypeScript list and `app.organization_collect_objects`
  both cover the same ten buckets. But unlike the table lists, which have a tripwire that
  raises _before deleting anything_ if they disagree, **the bucket lists have no such
  tripwire**. A future bucket added in only one place means an agency is reported closed with
  its files still in Storage, permanently.
- **The operator notice channel is deliberately uncapped**, unlike the members channel, which
  stops after three failed attempts. A wrong operator address reddens the run daily, for ever,
  with no self-healing. This is why the address must be a shared, monitored mailbox.
- **`booking_leads` is absent from `docs/security/data-retention.md` entirely**, despite being
  one of only two numeric public retention promises.
- **The privacy policy says nothing about backups**, while its deletion language is
  categorical. A point-in-time restore would resurrect rows **without** their Storage objects,
  since Storage is not in the database backups.
- **Only `checkout` refuses a closing agency; `change_plan` does not**, and there is no
  database backstop — the migration says in terms "BILLING IS NOT NARROWED", so the Edge
  Function is the only thing holding that line.
- Deployed staging `billing` v5 was downloaded through the supported API and read: it **does**
  contain the closure checkout refusal. But it is from the billing-remediation lineage, not
  this worktree, and it imports a module calling `public.billing_report_platform_state_service`
  — an RPC that is **not in any migration in this branch**. Whether that RPC exists in
  staging's schema was not determined; if it does not, staging `billing` may be failing
  end-to-end. This is a reason not to redeploy `billing` from this worktree without a decision.

### Disposition

`account-closure` and `account-closure-notice` remain **undeployed on staging** and are **not**
authorized for deployment. Destructive scheduled processing has **not** been activated. No
secret was generated or set. The workflow was neither enabled nor triggered. Production was not
contacted.

## 2026-12-18 — `mfa-reset` deployed to staging; remote CI CERTIFIED

Two remote changes, both authorized, both recorded here with their evidence.

### `mfa-reset` Edge Function — DEPLOYED to staging

|                    |                                                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project            | `yeklucfthspvejlkffln` (Pevvy-Staging), confirmed before the command                                                                                |
| Command            | `npx supabase functions deploy mfa-reset` — that slug alone, no `--no-verify-jwt`, no `config push`                                                 |
| Result             | `mfa-reset` **v1, ACTIVE, `verify_jwt: true`**                                                                                                      |
| Function inventory | 10 local, **7 ACTIVE** (was 6), **3 undeployed**: `account-closure`, `account-closure-notice`, `gps-provider`                                       |
| New secrets        | **None.** It reads only `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`, all three already present among the 16 staging secrets |
| Migration          | **None.** No `db push`; the ledger stays at 210 applied / 0 pending                                                                                 |

**Why this was the first function deployed.** Mandatory TOTP is enforced in the database and
applied on staging. With no `mfa-reset`, a user who loses their authenticator has no route
back from inside the product, and an owner cannot reset a member either. It is the highest
severity of the four undeployed functions and the lowest cost — it needed no new secret and
no schema change.

### Security preflight — GO WITH CONDITIONS

No authentication bypass, no tenant-isolation break, no privilege-escalation path. Verified
rather than assumed:

- `verify_jwt = true` is set explicitly for this function in `supabase/config.toml`, and the
  function does not rely on that alone — it re-derives the caller from the verified session.
- **Tenant isolation holds at the implementation, not only at the call site.** The real
  `findMembership` keeps **both** `.eq('organization_id', …)` and `.eq('user_id', …)` filters,
  and runs twice against the same organization — once for the actor, once for the subject.
  This was checked directly because no test asserts it: a single dropped filter would be a
  cross-tenant reset with every unit test still green.
- The request body supplies only `mode`, `recoveryCode`, `subjectUserId` and
  `organizationId`. An `aal` or `role` field in the body is ignored — assurance level comes
  from the verified JWT, role from the database row.
- Authorise-then-delete ordering holds on both paths.
- 64/64 existing unit tests pass.

**Live, non-destructive probes after deployment** — no real account was touched:
`POST` with no `Authorization` → **401**; `POST` with a garbage bearer token → **401**;
`GET` → **405**. Reachable, and refusing.

### Conditions carried forward, stated plainly

1. **C1 — measure post-reset session behaviour on staging before any production
   consideration.** The function removes factors but performs **no session revocation**: an
   access token already minted at `aal2` keeps that claim until it expires. Whether GoTrue
   re-elevates to `aal2` across a token _refresh_ once the factor is gone could not be settled
   from this repository — it is GoTrue's internal behaviour. If it does, the exposure window
   is unbounded rather than one token lifetime, and that would be a **production blocker**
   requiring re-review. Do not promote to production on an assumption here.
2. **C2 — failed attempts are not recorded.** `invalid_code`, `not_permitted` and `no_factor`
   write nothing. Only successes leave a trace, so a grinding campaign and a hostile owner
   probing their roster are both silent. A follow-up change, not a gate on staging.
3. **C3 — a reset is not a revocation.** Any interface copy must not imply that resetting a
   member's factor ends their access. It does not sign them out. Suspension or removal is the
   mechanism for that.
4. **C5 — before production, put a platform or WAF rate limit in front of this route.** Not
   because the codes are grindable, but to bound database CPU amplification.
5. **C6 — a user who enrolled but never generated recovery codes has none**, so self-service
   recovery will always refuse for them. That is a recovery-availability gap, not a security
   one, and it is what pushes people to the owner path.

**On rate limiting, the judgement in full.** There is no application-level rate limiting, and
a wrong code is not consumed. Both confirmed. Quantified: ten codes per user, each ten
Crockford base32 characters over an unbiased 32-symbol alphabet — **50 bits**, a search space
of 32^10, expected guesses around 1.1 x 10^14. The grinder must _already hold the victim's
session_, because self-mode derives the subject from the verified JWT. The recovery code is
the second factor in that scenario and 50 bits is not the weak link. The real cost of the gap
is database CPU amplification and, combined with C2, invisibility. Accepted for staging
without reservation — the alternative is no recovery at all.

### Remote CI — CERTIFIED

Run `50383902605`, commit `fe27bff`, `workflow_dispatch` with `require_staging_build=true`.
All 11 jobs green in 3m18s.

| Gate                                             | Result                                                                                          |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Static analysis — TypeScript, lint, formatting   | success                                                                                         |
| Canonical suite, six shards                      | success                                                                                         |
| Inventory reconciliation                         | `all 276 test files ran, 5676 tests executed, report consistent, baseline accounted for`        |
| PostgreSQL concurrency and full migration replay | success — 8/8 files, 69 tests                                                                   |
| Guarded staging build                            | success — 216 files, SHA-256 `7fc5283b0a4c01ff897baffd4b8f2817033e0be64a93347c21dff4660f0e3bb6` |
| Certification gate                               | `FILES_ON_DISK: 276`, `FILES_RAN: 276`, `TESTS_EXECUTED: 5676`, `STAGING_SATISFIED: true`       |

Two repository configuration names were set to make the guarded build gate run:
variable `VITE_SUPABASE_URL` and secret `VITE_SUPABASE_PUBLISHABLE_KEY`, both the approved
staging values, verified before configuration to be the staging project and a
`sb_publishable_` browser key rather than a service-role or secret key. No value was printed.
`VITE_SUPABASE_ANON_KEY`, `PEVVY_STAGING_BUILD_INTENT` and all four database URL names were
confirmed to remain unset.

**Artifact identity, stated precisely.** The CI artifact hashes to `7fc5283b…`, which is
**not** the `d788bd6e…` of the artifact deployed to staging. That is expected and is not a
fault: the CI branch builds from `fe27bff`, which carries the formatting commit, and two of
those five reformatted files are under `src/` and enter the browser bundle; the CI build also
runs on Ubuntu with Node 22 against a local Windows build. Two differences at once, so from a
single run neither can be isolated. What this run establishes is that a clean runner produces
a valid, guard-passing 216-file staging artifact from `fe27bff`. It does **not** establish
byte-equality with the deployed artifact, and could not — the sources differ. The deployed
artifact's identity rests on the local bit-identical reproduction recorded in the promotion
entry.

Two maintenance notes: the runner now warns that `actions/checkout@v4` and
`actions/setup-node@v4` target the deprecated Node 20, and those actions remain pinned to
mutable major tags rather than commit SHAs.

### Disposable PostgreSQL cluster — released

The cluster on port 5444 was verified to belong exclusively to this workstream — its process
ran with `-D .../scratchpad/pgdata-r43` — then stopped with `pg_ctl … -m fast` and its data
directory removed (71.9 MB). Port 5444 is free. The user's `postgresql-x64-17` service on
port 5432 is a different process, was never touched, and is still Running. PrintTap, Docker
and WSL were not touched.

### Not done, and not authorized

No production access. No `account-closure`, `account-closure-notice` or `gps-provider`
deployment. No migration applied. No real customer or agency owner MFA factor was reset. The
synthetic-account acceptance plan for `mfa-reset` is written but has not been executed.

## 2026-12-18 — DR-D R4.3 promoted to staging; Wave 1 workstreams activated

**DR-D R4.3 is deployed to staging and is NOT accepted.** The two authorized migrations
`20261224100000` and `20261225100000` were applied to `yeklucfthspvejlkffln`, taking the
staging ledger to **210 applied, 0 pending, 0 remote-only**, and the certified candidate
`2bf0ff7` was promoted to the `staging` branch by non-force fast-forward from `eb94c5c`.
The guarded artifact rebuilt bit-identically at 216 files and SHA-256 `d788bd6e…b44503`.
Full release evidence is in
`Roadmap/Reports/PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md`.

Targeted owner UAT remains outstanding. Deployment is not acceptance, and no production
action is authorized. Production `ysnumxtzcgzyabrghxwq` was not accessed.

**Four analysis packages are now recorded as authoritative documents**, replacing the
situation in which these registers existed only in session transcripts:

| Document                                                                         | What it settles                                                                                  |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `Roadmap/Reports/PEVVY_DR_A_COMMERCIAL_POLICY_DECISION_REGISTER.md`              | Fifteen DR-A questions, eight of them blocking. DR-A implementation remains NOT AUTHORIZED.      |
| `Roadmap/Reports/PEVVY_WP8_ACCOUNTING_DECISION_REGISTER.md`                      | Twelve WP8 decisions, four of them blocking. WP8 remains GATED.                                  |
| `Roadmap/Reports/PEVVY_FLEET_GAP_ANALYSIS.md`                                    | The fleet backlog narrowed to two items, with exclusions stated.                                 |
| `Roadmap/Reports/PEVVY_UNDEPLOYED_EDGE_FUNCTION_SECURITY_AND_PRIVACY_PACKAGE.md` | Ten local Edge Functions, six active, four undeployed — the fourth identified as `gps-provider`. |

**One correction to the Edge Function record.** The fourth undeployed function was
previously unnamed in this roadmap. It is **`gps-provider`**, confirmed independently by a
live `supabase functions list` against staging and by three historical documents. The four
undeployed functions are `account-closure`, `account-closure-notice`, `gps-provider` and
`mfa-reset`. None was deployed; deploying them is not authorized.

**Two privacy commitments are published but not operative on staging**, because the code
that would honour them is correct and simply not running: account closure never purges, and
the twelve-month booking-lead retention never executes. These are missing deployments, not
implementation defects, and they are recorded in the Edge Function package with the exact
privacy-policy wording they fail to meet.

**`mfa-reset` is the highest-severity gap.** Mandatory TOTP is enforced in the database and
applied on staging, and `mfa-reset` is the only route back for a user who loses their
authenticator. It requires no new secret to deploy.

### Wave 1 branch register

Head values are as at the end of 2026-12-18. Only the CI branch has been pushed.

| Branch                               | Worktree                      | Head          | State                                                                                                                  |
| ------------------------------------ | ----------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `integration/master-roadmap`         | `E:\pevvy-master-integration` | see `git log` | Central record and shared-resource owner. **Not pushed** — the deployed staging tip stays the verified `2bf0ff7`       |
| `integration/fleet-candidate`        | `E:\pevvy-fleet-integration`  | `005e8d1`     | Fleet merged onto the central lineage; **certified locally** at 280 files / 5,719 tests; unpushed, migration unapplied |
| `feat/fleet-doors-and-battery-label` | `E:\pevvy-fleet-doors`        | `d2028a2`     | Source branch for the candidate; agreement PDF label reverted                                                          |
| `feat/ci-certification-architecture` | `E:\pevvy-ci-infrastructure`  | `fe27bff`     | **Pushed.** Remote run `50383902605` is **CERTIFIED**. Must not merge to `staging` without release-controller approval |
| `docs/owner-acceptance-campaign`     | `E:\pevvy-acceptance`         | `0142a37`     | 40-item campaign plus the DR-D A–E owner sequence; unpushed                                                            |
| `integration/marketing-m1-4a-r1-5`   | Marketing worktree            | `7b75274`     | Untouched and preserved                                                                                                |

The central branch head is deliberately not pinned in this table: it advances with every record
entry, and a pinned value here goes stale the moment the next one lands.

**Shared-resource change requests awaiting the central owner:**

- `scripts/test-baseline.json` — **resolved on the fleet candidate**: measured at
  **280 files, 5,719 tests** (not the 5,718 first reported — the agreement-immutability guard
  added during the revert accounts for the difference). It remains at 276 / 5,676 on the central
  branch, correctly: raising it there before the candidate merges would make the canonical suite
  fail on files that do not exist on that branch.
- `src/types/database.ts` — the fleet branch adds a single non-optional `doors: number | null`
  to `VehicleFleetRow`. Non-optional on purpose: an optional key is how the type and the view
  disagreed undetected in UAT-001.
- Migration identifiers — `20261226100000` is allocated to the fleet view. The certified DR-D
  sequence ends at `20261225100000` and is untouched.

### Workstream status after this entry

| Workstream                    | Status                                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| DR-D R4.3                     | Deployed to staging; owner UAT outstanding; not closed                                                                                          |
| CI certification architecture | Isolated on `feat/ci-certification-architecture`; remote validation authorized; must not merge to `staging` without release-controller approval |
| Fleet (two items)             | Implementation package being prepared on an isolated branch; migration identifier `20261226100000` allocated centrally                          |
| Owner acceptance campaign     | Being consolidated against the 210-migration candidate                                                                                          |
| DR-A                          | Decision package recorded; implementation NOT AUTHORIZED                                                                                        |
| WP8                           | Decision package recorded; GATED                                                                                                                |
| Edge Function deployment      | Four undeployed; deployment NOT AUTHORIZED                                                                                                      |
| Marketing                     | Untouched and on hold; candidate preserved at `7b75274`                                                                                         |

## 2026-12-18 — Roadmap reconciliation against verified source

**Scope: documentation correction only.** No code, migration, deployment, staging or
production action accompanies this entry. It corrects statements in the historical
sections below that no longer describe the repository. Those sections are preserved as a
record and are not rewritten; where this entry and an earlier section disagree, **this
entry is current**. Every status below is marked either _verified in source in this
worktree_ or _claimed by a named document_.

### What this supersedes

| Superseded statement                                   | Where it still appears                     | Corrected position                                                                                                                                                                                                                                                  |
| ------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Roadmap functional completion: 4 of 10 work packages" | lines 329, 384, 409, 441, 474 of this file | **Stale and must not be quoted.** It predates the December completion program, which built WP6 through WP10. A current count is not asserted here, because no work package past WP5 has an owner acceptance record.                                                 |
| "WP5 closure and **WP8 activation**" (2026-12-06)      | the dated section at line 477              | **Revoked.** Lines 500 and 508 of this file, both written 2026-12-11, state that the WP8 activation text is historical and does not authorize execution. **WP8 is GATED** and needs separate owner authorization. There is no ambiguity: no WP8 work is authorized. |

### Built and deployed, not accepted

| Work package                       | Status                                                                              | Verified in this worktree                                                                                                                                                                                           | Deployment evidence                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **WP9 — Rental Exceptions**        | **BUILT AND DEPLOYED TO STAGING — OWNER ACCEPTANCE OUTSTANDING**                    | `supabase/migrations/20261203101000_rental_exception_kinds.sql` and `supabase/migrations/20261203101100_rental_exceptions.sql` both present                                                                         | Claimed by `PEVVY_MASTER_EXECUTION_STATE.md` (primary checkout, last updated 2026-12-05): hosted ledger 183/183, last applied `20261205120000`, which is later than both WP9 timestamps. Not re-verified against live staging here; this worktree is read-only for this entry.                                                                                                                                                          |
| **WP10 — Customer Communications** | **BUILT AND DEPLOYED — OWNER ACCEPTANCE OUTSTANDING, WITH ONE QUALIFICATION**       | `supabase/migrations/20261203101200_customer_communications.sql`, `supabase/migrations/20261203101300_deposit_release_message.sql`, `supabase/functions/customer-messages/index.ts`, `src/features/communications/` | Same ledger. `PEVVY_MASTER_EXECUTION_STATE.md` records `customer-messages` deployed 2026-12-04 **and inert** — no runner secret, so it answers 401 to every caller. WP10 acceptance is therefore a **message-log** exercise, not a delivery exercise.                                                                                                                                                                                   |
| **Public booking**                 | **IMPLEMENTED AND DEPLOYED — NO LIVE END-TO-END SUBMISSION HAS EVER BEEN EXECUTED** | `supabase/functions/public-booking/index.ts`, `supabase/migrations/20261113100400_public_booking_request.sql`, `src/features/booking/`                                                                              | Two independent documents agree the live submission is unexecuted: `PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md` §1.8 step 4 and its "Outstanding acceptance scenarios" table row 1, and `PEVVY_MASTER_EXECUTION_STATE.md` ("Live public booking submission unexecuted — yes"). The automated verification ran the deployed functions inside a transaction that was rolled back, so no request was submitted and no acknowledgement was sent. |

### Deferred, proposed and gated — unchanged, restated so they are unambiguous

- **WP8 — Fleet Profitability and Reporting: GATED.** No activation. See the superseded row above.
- **DR-C2 jurisdictional financial-document compliance: DEFERRED, NOT STARTED.** Consistent with lines 605 and 685 of this file. No implementation exists.
- **Customer analytics: PROPOSED BACKLOG, NOT AUTHORIZED.** It appears in neither this file nor the feature tracker. Its only source is `../Reports/PEVVY_POST_MP026_ROADMAP_AND_ARCHITECTURE_ASSESSMENT.md:441`, which records the absence of booking-channel, day/hour and lifetime-value reporting as a proposal. Nothing authorizes it.
- **MP026-DR-A, Marketing, production:** unchanged — DR-A deferred, Marketing ON HOLD, production UNAUTHORIZED.

### Production obligations register — carried forward, none remediated

Recorded at line 500 of this file on 2026-12-11 and still outstanding:

1. React Router security advisories.
2. **Four undeployed Edge Functions.** Ten deployable functions exist locally in this worktree — `account-closure`, `account-closure-notice`, `billing`, `billing-webhook`, `customer-messages`, `gps-provider`, `mfa-reset`, `pricing`, `public-booking`, `team-invitations` (`supabase/functions/_shared` and `supabase/functions/tests` are not deployables) — against six reported active on staging. The local count of ten is verified here; the staging count of six is a remote figure and was not re-read for this entry.
3. Build-command separation (staging guard versus production build contract).
4. Artifact provenance: Hostinger rebuilds from the branch, so whole-site byte equivalence with a certified artifact is not claimed.
5. `noindex` is not access protection.
6. Fourteen pre-existing ESLint warnings.
7. `scripts/**` sits outside the Prettier contract.

### Fleet `doors` — the documented claim is wrong

`../Reports/PEVVY_POST_MP026_ROADMAP_AND_ARCHITECTURE_ASSESSMENT.md` lines 390 and 441
record `doors` as a vehicle attribute that was not found. **That is incorrect.** Verified
in this worktree:

- The column exists: `doors smallint check (doors is null or doors between 1 and 9)` at `supabase/migrations/20260813090300_fleet.sql:34`.
- It is surfaced in the public-booking read models: `supabase/migrations/20261113100300_public_booking_reads.sql` and `supabase/migrations/20261202100500_public_booking_pricing_terms.sql`.
- It is consumed by the public page: `src/features/booking/api.ts`, `src/features/booking/components/VehicleCard.tsx`, and typed in `src/types/database.ts`.

**The real gap is the staff-facing interface.** The staff fleet feature is
`src/features/vehicles/` — there is no `src/features/fleet/` directory at all, so an
earlier spot-check phrased against that path was searching a directory that does not
exist. Searched directly, `src/features/vehicles/` contains **zero** references to
`doors`, including `VehicleForm.tsx` and `VehicleTable.tsx`. A stranger on the public
booking page can be shown a door count that no member of staff can enter or edit. The
remedy is a staff UI field, not a migration.

### Gating artefacts recovered

`PEVVY_OWNER_MANUAL_ACCEPTANCE_PLAN.md` and `PEVVY_PRODUCTION_RELEASE_PACKAGES.md` are
**not missing**. Both are untracked files in the protected primary checkout at
`E:\pevvy-car-rental-saas-main\Roadmap\Reports\MasterCompletionProgram\`, dated
2026-12-05. They are in **no commit on any branch**, so they cannot be recovered from git
history and must be read at that path. `Roadmap/` is entirely untracked on `main`, the
branch the primary checkout sits on; `integration/master-roadmap` does track 124 `Roadmap/`
files, five of them under `Reports/MasterCompletionProgram/`, but these two were never
added to it. This supersedes the "two gating artefacts are missing"
statement in `../Reports/PEVVY_CORE_PRODUCT_EXECUTION_CHECKPOINT_20261209_MP026.md` lines
46 and 131.

## 2026-12-18 — MP026-DR-D R4.3 final certification

**PEVVY DR-D R4.3 — CONSOLIDATED REMEDIATION IMPLEMENTED; LOCAL CERTIFICATION INCOMPLETE — CANONICAL INVENTORY, REPOSITORY LINT AND GUARDED STAGING BUILD OUTSTANDING.** Supersedes the consolidated remediation entry below. Migration inventory 209 to 210.

Certification found a regression inside R4.3 and corrected it: commitment gated on `status = 'active'` stopped applying once a rental was completed, so protection and commenced services could be removed from a completed rental by ordinary reversal. `20261225100000` makes handover mean the active and completed states together, in the reversal guard and in the timeline flag the interface reads. Existing cancellation settlement semantics, the audited correction bypass, frozen service facts and the addition rules are unchanged. Deployment remains unauthorized; Marketing ON HOLD; WP8 GATED; DR-A deferred.

## 2026-12-18 — MP026-DR-D R4.3 consolidated remediation

**PEVVY DR-D R4.3 — CONSOLIDATED REMEDIATION IMPLEMENTED AND LOCALLY CERTIFIED — STAGING PROMOTION AND FINAL OWNER ACCEPTANCE PENDING.** Implementation and local certification only; no staging mutation, remote migration, push, deployment or production access. Migration inventory 208 → 209.

Findings A, B, C, D, E and F are remediated; G is deferred by direction. The owner's commercial policy now governs optional product lifecycle: before actual handover every eligible product, protection included, may be added and removed on every pricing basis; after handover protection is locked, a standard product is committed once its own service has begun, prospective standard products may still be added, and the audited correction pathway remains. One additive migration aligns the reversal guard, the timeline commitment flag, posting, preview, frozen fact capture and the manual insurance path, and moves invoice replacement eligibility into the authoritative preview while leaving the confirm-time gate untouched.

Frontend eligibility mirrors the reversal guard through one shared helper, so the interface no longer hides removals the database would accept. The early handover preview separates base hire from all charges before tax. Returned-but-not-completed rentals stop reading as vehicles still out, on the rental and on the customer, without any change to the lifecycle, availability or reservation conflict policy. DR-D is not closed. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-17 — MP026-DR-D R4.2 owner UAT reconciliation

**PEVVY DR-D R4.2 — OWNER UAT RECONCILIATION COMPLETE — FINAL REMEDIATION SCOPE AND FORMAL ACCEPTANCE PENDING.** Investigation only. No implementation change, migration, staging mutation, deployment or production access. Local HEAD `a5af36f483aa7724b863f05bbf55d2e8fcdadd23`, clean; staging `eb94c5cc11861917b5526a54d65691f967224241`, verified live.

Owner UAT accepted the DR-D financial contract on two fixtures covering both early-handover pricing paths, together with extensions, completion, invoicing, contract reissue, historical Reserved product eligibility and the historical tax attribution refusal. Nine R4.1 findings move to accepted. Two new confirmed defects are recorded: the R4.1 product commencement boundary moved on the add side but not in `app.guard_optional_product_reversal()` or `public.rental_optional_product_timeline`, leaving protection unremovable on a Reserved rental before handover; and `public.rental_invoice_reissue_preview` establishes historical tax attribution only at confirm, offering an action that cannot succeed. A third defect is the early-handover preview labelling base hire as the full tax-exclusive subtotal — correct figures, wrong label.

Closure needs two commits: one additive migration (reversal guard, timeline commencement flag, reissue preview eligibility probe, confirm-side gate retained) and one frontend-only label correction. Four presentation improvements are deferred as a batch: custody copy, financial-overview grid auto-placement, service-period annotation and agreement rate disclosure. Outstanding evidence, not converted to passes: driver-specific early-handover refusal not owner-observed; pre-handover product removal on a Reserved rental undemonstrated; signature pagination accepted for one fixture only. DR-D is not closed. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-17 — MP026-DR-D R4.2 frontend-only staging promotion

**DR-D R4.2 — FRONTEND-ONLY STAGING PROMOTED AND OPERATIONALLY VERIFIED — TARGETED OWNER UAT PENDING.** Staging moved `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` → `eb94c5cc11861917b5526a54d65691f967224241` by non-force fast-forward on `wiredmediadigital/atlas-car-rental-saas`. Both the previous and the new remote SHA were read with authenticated `git ls-remote`, not from a cached tracking reference. The promoted commit carries an application tree byte-identical to the certified application commit `f90c924a44c9e2a80613dc86d1cd5797494fa3d6`; its only extra files are four roadmap documents and `scripts/test-baseline.json`, neither of which enters the bundle.

Frontend-only was established by diff, not asserted: against the deployed baseline there are zero changes under `supabase/` outside `supabase/tests/`, and zero in `.github`, the build scripts, `package.json`, `package-lock.json`, `vite.config.ts`, `index.html` or `.env.example`. Only `src/lib/supabase/errors.ts` and `src/features/rentals/components/HandoverDialog.tsx` reach the browser. The migration-first Data API isolation and Storage barrier procedure was deliberately not repeated, because with no schema change there is no window in which a new schema could meet an old bundle. Data API stayed enabled, signups and anonymous sign-in stayed disabled, no Storage barrier was created, no migration applied, no grant, RLS policy, RPC or Edge Function changed, and no Stripe activity was suspended or replayed.

Fresh live migration parity before and after the push: **208 applied, 0 pending, 0 divergent, 0 remote-only**, latest `20261223100000`. Hostinger builds from the branch, so the hosted bundle is a rebuild of the same source rather than the certified artifact file-for-file, and whole-site byte equivalence is not claimed; the error-mapping chunk `errors-DAT7Fx7Z.js` and the environment chunk `env-B5obPimh.js` do byte-match the certified artifact exactly, and every R4.2 string is present in the served rental-detail chunk. Anonymous REST returns `42501`, the `app` schema returns `PGRST106`, signups and anonymous sign-in are off, and `noindex, nofollow, noarchive` is served. The earlier claim that robots disallows crawling is accurate only for Googlebot; the hosted file allows other agents by design so the noindex directive is readable. DR-D is not closed and targeted owner UAT remains outstanding. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-17 — MP026-DR-D R4.2 consolidated remediation, locally certified

**DR-D R4.2 — CONSOLIDATED REMEDIATION FULLY LOCALLY CERTIFIED — FRONTEND-ONLY STAGING PROMOTION AUTHORIZATION PENDING — FORMAL OWNER ACCEPTANCE OUTSTANDING.** The failed early-handover acceptance is root-caused. The authenticated staging response was SQLSTATE **23P01**, a driver availability conflict raised by `app.validate_rental_driver_commitments`; this supersedes the earlier inferred 23514 for that request. The refusal is legitimate — an early handover pulls the rental start back to the present, so the driver is checked against a period nobody booked — and the server behaviour is unchanged. The defect was presentational: `src/lib/supabase/errors.ts` mapped no DR-D domain refusal at all, so every early-handover, quote, extension, invoice-replacement and driver-availability sentence was replaced by a SQLSTATE fallback. A second, independently confirmed deficiency is that nothing client-side refused a future-dated early handover although the server does.

Corrections are frontend, test and documentation only: no migration, no backend behavioural change, and no relaxation of any availability, pricing, tax, protection, credit, invoice, payment or deposit rule. Twenty-four domain mappings plus reconstruction of the driver conflict's authorised context; field-level refusal of a future-dated amendment with a re-read clock; a refused preview now hides stale figures, withdraws the accepted quote and keeps confirmation disabled. Thirty-four targeted regressions were added. Certification was re-executed sequentially after an earlier attempt was stopped by the environment under memory pressure: canonical **276/276 files and 5,650/5,650 tests** single-worker with the inventory guard accounted for at the updated 5,650 baseline, native PostgreSQL concurrency **7/7 files and 52/52 tests** in an isolated disposable `postgres:17` container, complete ordered **208-migration replay** with no new or modified migration, TypeScript, repository-wide ESLint at **0 errors and the 14 pre-existing warnings**, changed-file formatting and whitespace. The guarded staging artifact is **216 files, SHA-256 `0ec677c0a7de8863def295bb9f7c44c3367f04e1a2661d3f82990c93205c757e`**, manifest project `yeklucfthspvejlkffln`, carrying `noindex, nofollow, noarchive` and no production reference. Remote branch identity and live migration parity are **not** claimed: they were read from a cached tracking reference and require fresh authenticated verification before promotion. No staging RPC was invoked, no staging record or configuration changed, nothing was pushed or deployed, and production was not accessed. DR-D is not closed. Marketing ON HOLD; WP8 GATED; DR-A deferred; advisory handover readiness deferred; production unauthorized.

## 2026-12-17 — MP026-DR-D R4.1 final post-restoration verification

**DR-D R4.1 — STAGING DEPLOYED AND OPERATIONALLY VERIFIED — TARGETED OWNER UAT PENDING.** The exact certified source `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` remains on `origin/staging` for project `yeklucfthspvejlkffln`. Live migration parity is 208 applied through `20261223100000`, zero pending/divergent/remote-only. Data API restoration is owner-confirmed and read-only verified; anonymous REST receives expected `42501`, Auth settings show signup disabled and anonymous users false. Storage is available, RLS is enabled, policy count remains 30, and the three release barriers are absent. The webhook ledger has 8 rows (6 applied, 2 ignored for unknown customer) with zero pending/processing/failure-marked; Stripe dashboard state and backup/recovery availability are owner-attested, while invocation logs and Hostinger deployment records were inaccessible. Hosted entry/style and relevant DR-D chunks return HTTP 200; root and robots remain available and protected by noindex/nofollow/noarchive. Scoped asset comparison does not establish whole-site byte equivalence.

The private early-handover quote table has RLS disabled under the private-schema pattern; an explicit live REST `Accept-Profile: app` request returned `PGRST106` (“Invalid schema: app”), direct privileges are absent for API roles, and only checked security-definer preview/confirm paths access it. Rental and actor foreign keys provide purge cascades. Review found no unauthorized access path and no additional security migration is required. Authenticated integrated owner UAT and actual database-backed rendered-PDF inspection remain mandatory before DR-D closure. See the implementation report for detailed evidence and qualifications. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-17 — MP026-DR-D R4.1 final local certification

**DR-D R4.1 — LOCAL TECHNICAL CERTIFICATION COMPLETE — CONTROLLED STAGING PROMOTION AUTHORIZATION REQUIRED — TARGETED OWNER UAT PENDING.** Final source candidate `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` on `integration/master-roadmap`; prior R4 staging source remains `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`. The early-handover quote now binds an explicitly accepted base-hire rate and returns an authoritative original/revised settlement preview. The final candidate passes canonical 276/276 files and 5,616/5,616 tests, inventory guard, native PostgreSQL concurrency 7/7 files and 52/52 tests, TypeScript, lint (0 errors / 14 existing warnings), changed-file formatting, whitespace and guarded staging build. The 216-file artifact SHA-256 is `b4958eddbfb97575892bf33a848219e76302bce2cc701bbef8042f38247958cf`.

Three local forward-only migrations are pending relative to the previously verified R4 staging baseline of 205 through `20261220100000`: `20261221100000_mp026_dr_d_r4_1_reserved_product_eligibility.sql`, `20261222100000_mp026_dr_d_r4_1_customer_actual_returned.sql`, and `20261223100000_mp026_dr_d_r4_1_early_handover_rate_quote.sql`. No fresh live staging parity check was authorized or performed; no hosted migration, shared staging financial mutation, push or deployment occurred. Authenticated integrated browser acceptance and actual database-backed rendered PDF inspection remain targeted owner UAT items. See the consolidated DR-D report for checksums and evidence. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-17 — MP026-DR-D R4 controlled staging release

**DR-D R4 — STAGING DEPLOYED AND OPERATIONALLY VERIFIED — INTEGRATED OWNER UAT PENDING.** Five approved migrations are applied to staging `yeklucfthspvejlkffln` (205 through `20261220100000`, zero pending/divergent/remote-only), and exact certified source `cc82cd343e76a6a7a290aef0970ceadef85bb5ea` is current on `origin/staging`. The owner restored Data API ON; a read-only request reaches PostgreSQL with expected anonymous `42501` denial and no `PGRST002`. Signup disablement is independently observable; anonymous sign-in remains owner-attested OFF. Temporary Storage barriers are absent, Storage RLS and original policy counts are intact, and updated hosted assets retain staging indexing protections. Authenticated owner UAT and actual database-backed PDF review remain open. This supersedes the 2026-12-16 local-only R4 status below. MP-026 taxation remains complete and accepted; Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-16 — MP026-DR-D R4 final local certification status

MP-026 International Taxation remains **COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED**. DR-D R4 is local-only; separate controlled staging promotion authorization is required. Final source candidate `cc82cd343e76a6a7a290aef0970ceadef85bb5ea` builds on accepted staging source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`; approved project `yeklucfthspvejlkffln`. Five forward-only migrations remain unapplied to staging.

R4 financial replacement, early-handover and quote/commit implementation is locally certified. Native PostgreSQL exposed that extension after pre-service repricing skipped the active frozen per-day product by following its reversed original line. The additive migration `20261220100000_mp026_dr_d_r4_repriced_product_extension.sql` makes existing repricing and extension operations follow the active frozen line and permits protection extension facts only within a verified quote. The sequential early-handover-plus-extension case passes. Final native PostgreSQL: 7/7 files, 49/49 tests, complete 205-migration disposable chain. TypeScript and lint pass; guarded staging build passes. Final canonical suite and inventory guard pass 274/274 files and 5,603/5,603 tests. Two earlier worker-start retries are superseded by this final complete run. Exact evidence is in the implementation report.

The owner-approved deferral of local authenticated integrated browser and rendered database-backed PDF visual acceptance is not a local technical blocker. Both remain mandatory for controlled staging UAT before DR-D formal closure. No staging migration, financial mutation, push, deployment or production access occurred. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized. See the R4 section of the existing implementation report for coverage matrices, release prerequisites and UAT.

## 2026-12-16 — MP026-DR-D R3 historical disposition (superseded)

MP-026 International Taxation remains COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED. DR-D R3 is **BLOCKED — EXACT TECHNICAL REQUIREMENTS REMAIN**, local-only source `d814d0d3f95ae6c26dd4c8d0f9f139d8b078b8dc` on `integration/master-roadmap`. Owner-approved standalone-credit settlement and early-handover policies are recorded and partially implemented. The local migration `20261217100000_mp026_dr_d_r3_customer_credit_intent.sql` is unapplied; R2 migration `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` is also unapplied. Accepted staging source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` remains unchanged. No staging financial mutation, push, deployment or production access occurred.

R3 added durable credit intent/provenance, adjusted rental obligation and refund projections, historical unknown-credit preservation, separate deposit-position consumption, server-backed credit preview facts, accurate optional-product pricing-basis labels, and fail-closed lifecycle reversal controls. Standalone-credit invoice replacement remains fail-closed because current immutable snapshots cannot preserve the concession. Remaining blockers are a safe concession-preserving replacement invoice and preview, atomic early-handover pricing/schedule/product/availability coordination, and a server-bound extension quote/commit preview. R3-specific authenticated browser and rendered PDF acceptance are unavailable. Final canonical regression and inventory guard passed 274 files / 5,596 tests; real PostgreSQL concurrency passed 7 files / 31 tests; TypeScript passed; lint 0 errors / 14 existing warnings; changed-source formatting and whitespace passed. The guarded staging build was blocked before compilation by missing process-environment values `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. See the R3 section of the existing DR-D report. Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

## 2026-12-16 — MP026-DR-D R2 historical disposition

MP026-DR-D R1 remains deployed to the approved staging environment, with prior owner UAT preserved. The R2 local-only remediation is **BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED** and has not been promoted. R2 includes explicit booking keep/reprice sequencing, agreement issuance after successful booking/pricing operations, negotiated-rate preservation on vehicle substitution, explicit credit-note scope, clearer locked-product feedback and accurate product pricing-basis timeline labels. Local migration `20261216100000_mp026_dr_d_r2_pricing_sequence.sql` remains unapplied.

Release blockers: financial settlement needs an owner-approved credit intent that distinguishes standalone customer-obligation reductions from replacement credits and rental charge corrections; early handover's impact on agreed duration and prospective product periods needs owner clarification; extension preview requires a server-authoritative quote/commit contract. The handover/completion readiness indicator remains advisory design only; no new operational gate is authorized. R2 local certification passed 273 files / 5,580 tests, inventory guard, 7-file/31-test PostgreSQL concurrency, typecheck, lint (14 existing warnings), formatting, whitespace and guarded staging build. Authenticated browser and fresh visual/PDF acceptance remain unavailable. Full evidence is in the existing DR-D implementation report. MP-026 taxation remains closed; Marketing ON HOLD; WP8 GATED; DR-A deferred; production unauthorized.

**R2 status when recorded (historical):** MP-026 International Taxation remains COMPLETE / STAGING DEPLOYED / OWNER UAT ACCEPTED. DR-D R1 source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` remains deployed, with owner UAT evidence preserved. R2 was blocked at local source `bf44cb1bd90be36b1b907575ca0b50d8114bb1e1`; its migration was unapplied. The R2 owner-policy blockers were subsequently resolved by the R3 directive, while the R3 technical blockers are listed above. No staging change occurred. Production NOT AUTHORIZED; Marketing ON HOLD; WP8 GATED; DR-A deferred.

## 2026-12-06 — MP-026 invoice lifecycle remediation

MP-026 is implemented on the integration branch and migration
`20261206100300_mp026_invoice_eligibility.sql` is applied to staging. The
existing one-live-invoice/replacement invariant remains protected; duplicate
issuance now has actionable domain handling, the invoice ledger drives
settlement presentation, and Credit/Void eligibility is enforced at the RPC
boundary. Post-change regression passed all 261 files and 5,463 tests with
built-in reconciliation, real PostgreSQL concurrency is certified at 23/23
plus MP-026 3/3, and the guarded frontend artifact passed provenance checks.
Responsive browser certification, staging runtime provenance and owner
acceptance remain open. Continue directly to WP8 after technical closure.
Production remains unauthorized.

## Work Package 3 — Maintenance Management

Implemented on isolated branch `feat/maintenance-management-20261125` from
`origin/staging` at `112cc994acaef9dc9f0904c719de4d277d696db3`. The candidate
adds tenant-scoped maintenance records, manager-gated lifecycle RPCs,
rental/availability conflict protection, maintenance expense linkage, and Fleet
navigation. Billing, Incident Management, driver availability, rental lifecycle,
fleet, and withdrawn vehicle-swap behavior are preserved.

Gates: focused PGlite maintenance/fleet validation 105/105 PASS; corrective
staging dry-run and migration application PASS; normal staging push PASS at
`977e32e`; local guarded build remains blocked because approved browser
configuration is unavailable; live authenticated acceptance remains pending.
Rental Financial Adjustments remains next.

## Maintenance acceptance remediation — 2026-11-26

Development moved from Codex to Claude Code on 2026-11-25. Work was done in
`E:\pevvy-maintenance-acceptance-20261125` on
`fix/maintenance-manual-acceptance-20261125`, cut from `977e32eb` after the
remote was verified not to have advanced.

Gates: full PGlite database suite 1962 of 1966 passing, against 1887 of 1937 on
the baseline — fourteen pre-existing failures fixed and none introduced; the
four that remain all failed before this branch. Frontend suite 1762 of 1762.
TypeScript clean, ESLint at the baseline count, Prettier clean for the first
time. Staging migration dry run PASS; the push itself was refused by the
execution environment and staging is unchanged. Rental Financial Adjustments
remains next and was not started.

## Maintenance Management — staging deployed, acceptance outstanding (2026-11-26)

Staging now runs the remediated Maintenance Management at `caf6cd1` with migration
`20261125130000` applied. The next step is **owner manual acceptance of the 26 scenarios
on hosted staging**, starting with scenario 22, the standard rental regression.

Maintenance remains **production NO-GO** until that acceptance is recorded. Driver
Availability keeps its owner manual acceptance of 9/9. Rental Financial Adjustments has
not been started.

Blocking anything hosted beyond maintenance: six of nine Edge Functions are not deployed
to staging, so public booking, account closure, MFA reset and team invitations cannot be
accepted there. Deploying them needs its own owner approval.

## Maintenance Management — FUNCTIONALLY ACCEPTED, CLOSED (2026-11-26)

The owner confirmed final manual acceptance on hosted staging: **28 scenarios, 28 passed,
0 failed, 0 pending, no observations.** Scenario 19 (preventive servicing) and scenario 28
(Maintenance Management dashboard) were the last two, both PASS.

Accepted as functionality: the authoritative service plan architecture, the Maintenance
Management dashboard, maintenance expense integration, and fleet availability integration.

**Scope is frozen.** Maintenance Management is not reopened for enhancements,
architectural changes or further testing unless an actual regression is identified.

**Functional acceptance is not production deployment authorization.** Maintenance remains
**production NO-GO**, and every gate in `PRODUCTION_RELEASE_CHECKLIST.md` stands —
including the six undeployed Edge Functions, the unreproducible deployment artifact hash
and independent concurrency verification.

Driver Availability keeps its owner manual acceptance of 9/9. Next is the **Incident
Management dashboard enhancement**, using the accepted Maintenance dashboard as its design
reference; owner acceptance of that is requested before Rental Financial Adjustments,
which remains not started.

## Incident Management dashboard — staging deployed, acceptance outstanding (2026-11-26)

Staging runs the Incident Management dashboard at `b163cc6`, built on the accepted
Maintenance dashboard and deployed with **no migration**. Verified by content on the
deployed bundle.

Acceptance is recorded as **scenario 29** and is outstanding. No previously accepted
incident functionality was reopened, and Maintenance Management stays closed at 28/28.

**Rental Financial Adjustments remains not started.** Per the owner's instruction,
acceptance of the Incident dashboard is requested before it begins. Maintenance and
Incidents both remain production NO-GO; every gate in the production release checklist
stands.

## Incident Management — FUNCTIONALLY ACCEPTED, CLOSED (2026-11-26)

The owner confirmed **scenario 29 — Incident Management dashboard: PASS**, with **13/13**
verification items and no observations. Incident Management, **including its dashboard
enhancement**, is **FUNCTIONALLY ACCEPTED — CLOSED** and its scope is frozen.

Three areas are now closed and none supersedes another: Maintenance Management 28/28,
Incident Management scenario 29 at 13/13, and Driver availability / conflict prevention
9/9, whose independent concurrent-session evidence remains a release gate.

**Functional acceptance is not production deployment authorization.** Production remains
**NO-GO** and every remaining gate in `PRODUCTION_RELEASE_CHECKLIST.md` stands.

Next is **Rental Financial Adjustments**, which has not been started and for which no work
package has yet been supplied. The owner's approved Maintenance downtime caption
correction is committed and deliberately held unpushed, to travel with that package's
deployment rather than prompt one of its own.

## Work Package 4 — Rental Financial Adjustments — 2026-11-27

Commissioned as an enhancement and verification assignment, not a new financial system.
No parallel adjustment ledger, payment ledger, pricing engine, tax engine or customer
credit system was built, and the Charges / Money / Agency costs architecture is unchanged.

The brief required the existing delete action on rental charge lines to be investigated
rather than assumed unsafe. It was unsafe: the delete was a direct PostgREST `DELETE`
whose only backend control was a policy that said nothing about the state of the rental,
so a staff member could destroy a charge after the contract was issued, after payment and
after completion. The only lifecycle gate was in the browser.

Migration `20261126130000_rental_charge_integrity.sql` closes it. Corrections after a
rental is committed are posted as mirrored reversal lines that preserve the original,
carry an operator, a timestamp and a reason, and cannot be posted twice. The base hire is
covered by the same protection; repricing and extension continue to restate it through
`public.rental_extend` and `public.rental_reprice`, now privileged functions carrying the
tenant, role, billing and state checks that row-level security previously applied on their
behalf. Public RPC signatures are unchanged. Cancellation settles by reversal with its
pricing outcome unchanged.

The migration is applied to **staging only** — 142 local / 142 remote, zero drift — and
the applied statements were compared against the approved checksum rather than trusted
from a ledger row. Production has not been accessed and remains NO-GO.

Rental Details is now four tabs — Overview, Financials, Inspections, Documents, and
deliberately no Activity tab — with an authoritative financial overview strip whose six
figures are all read from the database rather than recomputed in the browser. Reversing a
charge is a manager's authority. Destructive actions on finalized charges are gone.

**Not accepted.** Scenarios 30–34 in
`Reports/PEVVY_RENTAL_FINANCIAL_ADJUSTMENTS_ACCEPTANCE.md` are the owner's pass, and the
acceptance gate closed for Maintenance (28/28) and Incident Management (scenario 29) is
open again for this package. One requirement is declared **incomplete in advance**:
a confirmed reservation repriced before any contract is issued leaves no record of the
previous hire amount, which needs a further migration and its own authorization.

Maintenance Management (28/28), Incident Management (scenario 29) and Driver availability
(9/9) are preserved and not reopened.

## Work Package 4 — financial amendment history remediation — 2026-11-27

The outstanding requirement from the Rental Financial Adjustments implementation. A
confirmed reservation repriced before any contract had been issued lost its previous
hire amount; where a contract existed, the superseded version preserved it.

Issuing a contract to preserve history was investigated and rejected on evidence.
`rental_issue_contract` irreversibly supersedes every live version, surfaces a document
awaiting signature and PDF, permanently flips `app.rental_is_finalized`, and makes
rescheduling refuse. There is also no reusable snapshot builder — the pricing jsonb is
built inline and reachable only by inserting a contract row. More fundamentally,
issuance is a manual act, so any design routing history through it leaves history
depending on whether somebody pressed a button.

Migration `20261127100000_rental_pricing_amendment_history.sql` adds
`public.rental_pricing_amendments`, shaped after the existing `expense_change_events`:
one row per act, two headline amounts as columns, everything else as `{from, to}` in
`changes`. Nobody holds insert, update or delete on it; a privileged recorder writes it
and a deferred constraint trigger refuses to commit a restated finalized hire that left
no record. Both pricing functions were restated from their effective definitions with
the per-organization assignment gate preserved word for word.

**Created and locally tested only. Not applied to any hosted database.** Ledger 143
local, 142 remote. Hosted application needs the owner's authorization. Production
remains NO-GO.

Scenario 35 is added to the consolidated acceptance register and cannot be run until the
migration is applied. Scenarios 30–34 keep their status, which is not yet run.

## Work Package 4 — financial and lifecycle integrity closure — 2026-11-27

The owner accepted the amendment history architecture in principle and held hosted
application pending focused checks. Three things came out of them.

**One real gap, found by the owner asking the right question.** The deferred constraint
matched on rental and transaction only, so a single amendment row satisfied every hire
restatement in that transaction. Proved with a failing test, then closed by matching the
evidence to the specific mutation — rental, organization, charge line, and the before and
after of every field that qualifies a change.

**One reported defect that was not real.** The obsolete session-GUC wording in
`rental_substitute_vehicle` and `rental_reschedule` exists in migration `20261120220000`
but is corrected by `20261124100000`, which re-runs the rewrite. Queried against the
effective schema, no function carries it. The earlier report asserted it from reading
migration files; that was wrong, and is corrected rather than acted on. A regression test
was added instead.

**One vulnerability broader than reported.** A direct PATCH on `public.rentals` could
change the day rate, tax rate, currency, deposit, billable days, return date and customer
of a completed rental, and erase its hand-over record. `app.guard_rental_pricing_inputs`
closes it, exempting the table owner — which required first establishing that most
lifecycle RPCs are SECURITY INVOKER and write only status, the hand-over timestamps and
`original_ends_at`.

All three corrections were folded into the existing unpublished migration, which is now
798 lines, SHA-256 `d0d9ca39…3890`. **Still created and locally tested only; 143 local,
142 remote.** Hosted application needs the owner's authorization. Production remains
NO-GO.

## Work Package 4 — staging deployment — 2026-11-27

The owner applied `20261127100000` and authorized deployment. Both were verified rather
than assumed: the applied statements were compared against the approved file (30
statements, identical once the CLI's stripped separators are normalised), and the
deployed bundle was crawled and checked by content rather than by hash or HTTP status.

33 catalog checks and 24 behavioural checks against the live staging schema, all passing,
the behavioural ones inside a transaction that was rolled back with no residue. 11 of 11
deployed-content checks. 400 of 400 focused regression tests on the deployment candidate.

**IMPLEMENTED AND DEPLOYED TO STAGING — OWNER ACCEPTANCE PENDING.** Scenarios 30–35 are
the owner's pass and have not been run. No responsive check has been verified visually by
the implementer; that is the owner's, in scenarios 34 and 35g. Production remains NO-GO.

Two production hardening requirements are recorded open and unresolved: one-to-one
correspondence between finalized financial mutations and their amendment records, and a
targeted verification that the SECURITY INVOKER lifecycle architecture cannot be bypassed
by direct client mutation of `status`, `picked_up_at`, `returned_at` and
`original_ends_at`.

## Production hardening — 2026-11-27

Ten items reproduced first, then corrected. Four were confirmed defects, one was partly
real, one gate was closed by verification, three were not defects at all, and one was an
owner decision.

Two findings corrected the record rather than the code. The four "baseline database
failures" were not four defects: three were tests still asserting contracts the migration
history had superseded or deliberately withdrawn, and the fourth was the billing bypass
counted twice. And the assignment activation default had silently inverted on 2026-11-24
— an agency nobody switched on had been getting the lifecycle ever since.

Five forward migrations were developed and tested locally: rental lifecycle
authorization, the billing authorization matrix, one-to-one amendment evidence,
maintenance expense integrity, and the restored default-off activation with its drainage
mechanism. **None is applied.** The consolidated authorization package is
`Reports/PEVVY_PRODUCTION_HARDENING_STAGING_MIGRATION_AUTHORIZATION.md`.

Work Package 4 is **FUNCTIONALLY ACCEPTED — CLOSED** on the owner's scenario results.
**Roadmap functional completion: 4 of 10 work packages.** Work Package 5 has not begun.
Production remains NO-GO.

---

## The remaining work packages — 2026-11-27

Recorded here **in full** at the owner's instruction, because the earlier message carrying
them was truncated and the definitions existed nowhere in the repository. These are
roadmap-level scope definitions, **not authorization to implement them**. Each work package
will receive its own detailed implementation instruction.

The owner has approved completing all ten work packages in staging before any staged
production release.

### WP5 — Security Deposit Management

Deposit collection records, held balances, partial and full deductions, releases, refunds,
immutable history, authorization and financial reconciliation.

### WP6 — Rental Invoicing

Invoice generation, numbering, tax breakdown, immutable issued documents, credit notes, PDF
output and invoice status.

### WP7 — Payment Reconciliation

Payment allocation, partial payments, refunds, outstanding balances, reconciliation and
transaction history.

### WP8 — Fleet Profitability and Reporting

Vehicle revenue, maintenance and operating costs, profitability, utilization, financial
summaries and accounting-compatible exports.

### WP9 — Rental Exceptions

No-shows, exceptional rental handling, breakdowns, theft, recalls, tolls, traffic violations
and other approved exception workflows. **Reuse Incident Management and existing rental
workflows** rather than building a parallel subsystem.

### WP10 — Customer Communications

Booking confirmations, rental reminders, return reminders, payment notifications, approved
email templates and delivery history.

### Constraints that apply across all six

- **Do not invent external payment processing requirements.**
- **Preserve the separation between rental payments and Pevvy subscription billing.** They
  are different money: what an agency's customer pays for a hire, and what the agency pays
  Pevvy. Nothing in WP5–WP10 should blur them.

### Status

**Roadmap functional completion: 4 of 10 work packages.** Work Package 5 has **not** begun.

Work Package 5 cannot sensibly begin until the five hardening migrations are applied to
staging and verified: it builds on rental financial structures that currently exist only in
a local replay.

## WP9 candidate requirement recorded — 2026-11-28

**Manager-authorized, auditable correction of incorrectly entered return information.**

Closing the duplicate check-in removed the only informal way to fix a mis-keyed return
reading, and no replacement was built during hardening — deliberately, since inventing a
correction subsystem was out of scope. The owner has recorded the need as a **candidate
requirement under WP9 — Rental Exceptions**.

It should be designed against the amendment architecture that already exists for pricing
rather than beside it: a recorded, attributed restatement, not an overwrite.

**Candidate, not a commitment. WP9 has not begun.**

## Production hardening released to staging — 2026-11-28

The five hardening migrations are applied to hosted staging and the application is
deployed. 73 hosted verification checks passed; no owner acceptance record was altered.

**Roadmap functional completion remains 4 of 10 work packages** — hardening is not a work
package, it is the correction of defects found across the first four.

Outstanding before WP5 can be called clear: the six owner manual checks in
`Reports/PEVVY_PRODUCTION_HARDENING_FINAL_DEPLOYMENT_CLOSURE.md` §6.

**Next authorized package: WP5 — Security Deposit Management. Not begun.**

## WP5 — Security Deposit Management, implementation complete — 2026-11-28

**Implemented and verified locally. Not applied, not deployed, not accepted.**

Most of WP5 already existed and was left alone: deposits stopped being revenue in August
2026, the held balance is recomputed as a full aggregate by trigger, over-refund is refused
under a row lock, and payments are voided rather than deleted. **No duplicate deposit
ledger was built.**

What was added:

- **applying a held deposit to a charge** — one transaction, two linked payment rows, so
  every existing aggregate stays correct by construction. The charge line and its tax are
  untouched;
- **the gross figures** — collected, applied, refunded, held, outstanding, pending release
  and available, all derived from the payment rows;
- **refund authorization separate from an actual refund**, with reserved funds excluded
  from what can be spent;
- **eleven derived settlement statuses**, stored nowhere;
- **the deposit panel** in the existing Financials tab, and the PaymentDialog correction.

Five forward migrations. Ledger 153 local / 148 hosted. 209 test files / 4,377 tests. 8
concurrency scenarios, 27 of 27 assertions.

**Roadmap functional completion remains 4 of 10.** WP5 is not complete until the migrations
are applied, the branch deployed and the owner has accepted it.

### Recorded for WP8

Whether a deposit applied to a charge should be recognised as **revenue** on an accrual
basis. Today Pevvy's period reports are a cash measure and exclude internal transfers,
reporting the applied figure separately. That is a classification, not an answer, and the
accrual question belongs to profitability reporting.

### Recorded for WP7

Per-charge payment **allocation**. WP5 limits a _deposit_ deduction per charge exactly,
because every deduction records which charge it settled, but Pevvy still cannot say how an
ordinary card payment was allocated. Nothing in WP5 claims otherwise.

## WP5 — deployed to staging — 2026-11-28

**IMPLEMENTED — DEPLOYED TO STAGING — AWAITING OWNER ACCEPTANCE.**

Five migrations applied, **153 / 153, zero drift**. 47 of 48 structural checks and **33 of
33 behavioural checks** passed on the live database, driven as real signed-in roles.
Published to `origin/staging` as `86542e6`; `origin/main` untouched at `31383a9`. The
deployed site carries all six WP5-only release markers across 174 genuinely-served files.

**One finding, recorded not fixed:** `authenticated` holds unused write grants on
`rental_deposit_releases`. RLS denies every write — verified live — so the exposure is nil,
but the grant is redundant surface. It needs a one-line `revoke` in the next authorized
migration window; only five migrations were authorized here.

**No visual verification has been performed by anyone.** It is retained for owner
acceptance, scenario 10.

**Roadmap functional completion remains 4 of 10.** WP5 is not complete until the owner
accepts it.

## 2026-12-06 — WP5 closure and WP8 activation

The historical WP5 status above is superseded by the owner acceptance recorded in the
Master Completion Program: MP-025, WP6A and WP7A are accepted PASS on staging, with
owner test records preserved. Technical closure completed at 261 test files / 5,463
passing tests, and the financial write-boundary closure migration is applied to staging.

**WP8 — Financial Reporting and Vehicle Profitability is now the active next phase.**
The existing implementation is an extend-and-reconcile surface, not greenfield: fleet
performance, distance revenue, utilisation, operating costs, business summaries,
financial series and accounting-compatible exports already exist and passed the focused
WP8 certification (4 files / 155 tests). The next WP8 work must preserve the existing
cash-versus-internal-transfer distinction and resolve the recorded accrual classification
question for applied deposits. No production deployment is authorized.

## 2026-12-11 — MP-026 formal owner closure

MP-026 is **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS**. The accepted staging application SHA is `22bffd9f0442e710d432e3f114d71da941415266`, on the `integration/master-roadmap` workstream and approved Supabase project `yeklucfthspvejlkffln`. The owner completed seven final staging tests: six PASS and one QUALIFIED PASS for credit-note presentation/compliance scope.

The overpaid replacement invoice PDF scenario is accepted as **PASS**. `public.invoice_ledger.settled_minor` is the authoritative document settlement, while `rental_paid_minor` remains the rental-level receipt total; the PDF adapter consumes the document settlement. For `RNT-2026-00019` / `INV-00029`, the accepted values are `$240.00` rental receipt, `$100.00` invoice total and settlement, `$0.00` outstanding and `$140.00` customer credit. Existing regression coverage remains authoritative; no financial record or ledger semantics were changed during closure.

Closure-register deferred requirements (not new work-package authorization): `MP026-DR-A` — read-only Customer Rental Eligibility / Do Not Rent architecture assessment, proposed for the WP9 Rental Exceptions backlog or a separately authorized work package; `MP026-DR-B` — configurable cancellation/no-show fee taxation, future WP6 Rental Invoicing/tax-compliance work; `MP026-DR-C` — credit-note tax breakdown and document compliance, future WP6/document-compliance work. No implementation is authorized by this record.

The prior WP8 activation text above is historical and does not authorize execution under the current directive. WP8 remains **GATED** pending separate owner authorization. Marketing promotion remains **ON HOLD**; production remains **UNAUTHORIZED**. Outstanding obligations include React Router advisories, four undeployed Edge Functions, build-contract alias review, hosted provenance limitations, optional exact PDF byte-level coverage, multi-currency/tenant-isolation qualifications, noindex versus access protection, existing lint warnings and production certification.

## 2026-12-11 — Post-MP-026 roadmap reconciliation and architecture assessment

The read-only assessment is recorded in `Reports/PEVVY_INTERNATIONAL_TAX_PRODUCTS_AND_FINANCIAL_ARCHITECTURE_ASSESSMENT.md`. MP-026 remains **CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS** at accepted staging application SHA `22bffd9f0442e710d432e3f114d71da941415266`. The accepted settlement architecture and `RNT-2026-00019` / `INV-00029` overpaid attribution are preserved without redesign.

The current deferred register is now `MP026-DR-A` through `MP026-DR-D`: A customer rental eligibility/Do Not Rent architecture; B **International Tax Configuration & Charge Tax Integration**; C **Financial Document Tax Compliance**; D **Agency Products & Fees Catalogue** built on the existing rental line ledger. All four remain **not implemented** and **not authorized**. The prior independent cancellation/no-show tax-settings proposal is superseded.

Recommended next separately authorized package: **MP026-DR-B**, followed by D and C under the coordinated financial-foundation sequence and independent acceptance boundaries; A should precede any expansion of new-rental entry points that needs restriction enforcement. Customer-facing selectable catalogue items are **Optional Products**. Marketing remains **ON HOLD**, production **UNAUTHORIZED**, and WP8 **GATED**. The historical WP8 activation text above remains superseded by the current owner directive and does not authorize WP8 execution.

## 2026-12-11 — MP026-DR-B1 local certification reconciliation

The prior deferred-register language above is historical as of the architecture assessment.
The owner separately authorized and the local worktree completed `MP026-DR-B1 International
Tax Foundation`. B1 is **implemented and locally technically certified**; it is not a
staging deployment and does not implement the remaining DR-B2 charge-level selection or
ordinary/cancellation/no-show tax integration.

The implementation report is
`Reports/PEVVY_MP026_DR_B1_INTERNATIONAL_TAX_FOUNDATION_IMPLEMENTATION_REPORT.md`.
The local evidence is 264/264 test files and 5,496/5,496 tests PASS, 8 focused files and
247 tests PASS, 5 disposable PostgreSQL concurrency files and 26 tests PASS, TypeScript
PASS, targeted ESLint PASS and guarded-build refusal for missing approved staging
credentials. The source candidate is preserved locally; no push, hosted migration,
production action, Marketing change or WP8 action occurred.

Current governance status: MP-026 remains **CLOSED / OWNER ACCEPTED WITH DOCUMENTED
QUALIFICATIONS**; DR-B1 is locally certified but **staging deployment remains BLOCKED / NOT
AUTHORIZED**; DR-B2, DR-B3 and DR-D remain deferred and require separate owner
authorization. Marketing remains **ON HOLD**, production remains **UNAUTHORIZED** and WP8
remains **GATED**.

## 2026-12-11 — MP026-DR-B2 local charge-tax integration certification

The separately authorized DR-B2 package is implemented locally on
`integration/master-roadmap` at source candidate
`e9ab3adad07fea920e0b16acd07eb78f212ce566`. It integrates agency-selected,
server-resolved tax components into the existing rental line ledger for ordinary
charges, new rentals, cancellation/no-show fees, amendments and reversals. Immutable
tax snapshots preserve historical rates and no second financial ledger was added.

Local evidence: 265/265 test files and 5,500/5,500 tests PASS; DR-B2 4/4 PASS;
focused compatibility/security/permission/purge 211/211 PASS; disposable PostgreSQL
concurrency 5 files/26 tests PASS; TypeScript PASS; ESLint 0 errors/14 existing
warnings; changed-file formatting and whitespace PASS. The guarded build remains
blocked by missing approved staging URL and browser publishable key inputs.

DR-B2 status is **LOCALLY CERTIFIED / STAGING BLOCKED AND NOT AUTHORIZED**. Live
`origin/staging` remains `22bffd9f0442e710d432e3f114d71da941415266`; no push, hosted
migration, frontend or Edge deployment, production action, Marketing change or WP8
action occurred. The implementation report is
`Reports/PEVVY_MP026_DR_B2_CHARGE_TAX_INTEGRATION_IMPLEMENTATION_REPORT.md`.

## 2026-12-12 — MP026-DR-B3 local implementation and certification

Under the owner-authorized DR-B3 recovery directive, source candidate `5ca78d4`
implements authoritative multi-tax document facts across rental presentation,
invoice and contract snapshots, PDF render inputs, booking-lead conversion and
historical credit-note handling. The implementation preserves the existing
invoice-ledger settlement contract and fails closed for partial multi-tax credit
allocation pending an approved DR-C policy.

Local technical certification is **PASS**: 266/266 test files and 5,509/5,509
tests, DR-B3 database integration 4/4, real-PostgreSQL DR-B3 concurrency 2/2,
TypeScript PASS, ESLint 0 errors/14 warnings, touched-file formatting and
whitespace PASS, and a guarded local staging artifact of 211 files with SHA-256
`1c030265b106a05f8e0d1c41a8a9d5cc82707d86a32c55b46d4bce039852d27d`.

Coordinated staging readiness remains **BLOCKED / NOT AUTHORIZED** pending the
hosted migration, authenticated staging verification, browser/manual acceptance,
and owner release decisions. MP-026 remains **CLOSED / OWNER ACCEPTED WITH
DOCUMENTED QUALIFICATIONS**; Marketing remains **ON HOLD**, production remains
**UNAUTHORIZED**, WP8 remains **GATED**, and DR-D remains deferred. No push,
hosted migration, deployment or production action occurred. See
`Reports/PEVVY_MP026_DR_B3_INTERNATIONAL_TAX_DOCUMENT_INTEGRATION_AND_CERTIFICATION_REPORT.md`.

## 2026-12-12 — MP026-DR-B3-R1 review remediation reconciliation

Source commit `34315f1` records the independent-review remediation. The final
local gate is **PASS for the exercised scope**: 266/266 test files and
5,518/5,518 tests, all files accounted for, DR-B3 integration 12/12, TypeScript
PASS, ESLint PASS, and supported-file formatting/whitespace PASS. The release
candidate hardens mutation-helper access, tenant-scopes tax reads, validates
credit-note source boundaries, preserves historical tax facts through
amendment/reversal paths, corrects multi-tax previews, and deletes dependent
tax snapshots safely.

Full DR-B3 certification remains **PARTIAL / BLOCKED** because only 2/10
DR-B3 concurrency families were exercised and browser, raster-PDF, hosted
migration, authenticated staging acceptance and owner authorization remain
open. Staging is **BLOCKED / NOT AUTHORIZED**; no push, hosted migration,
deployment or production action occurred.

## International taxation clearance — 12 December 2026

**BLOCKED** at local source 2b203f9ea8c5964d8e465fb3138f86a1460952c1. Replacing a previously partially credited invoice exhausted gross value without attributable tax. DR-C owner decision and retest required. The partial multi-tax refusal remains mandatory. Five migrations pending, no promotion or hosted change. See Roadmap/Reports/PEVVY_INTERNATIONAL_TAXATION_FINAL_STAGING_RELEASE_CLEARANCE_REPORT.md.

MP-026 CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS. Marketing ON HOLD. WP8 GATED. DR-D deferred. Production UNAUTHORIZED.

## 2026-12-12 · MP026-DR-C1 credit allocation and replacement

MP-026 remains CLOSED / OWNER ACCEPTED WITH DOCUMENTED QUALIFICATIONS. DR-B1, DR-B2 and DR-B3 are locally implemented. C1 source `b464391448b91ac77fdb64ee7519801af2627109` supports positive line allocation, successive partial credits and exact residual replacement. Canonical 267 files / 5526 tests and separate PostgreSQL concurrency 6 files / 28 tests passed. Guarded local staging build passed. Six migrations remain pending.

**BLOCKED — OWNER POLICY DECISION OR TECHNICAL REMEDIATION REQUIRED**. Historical partial credits without original tax attribution still prevent ordinary replacement. Signed and zero-net handling requires owner direction. Final review and authenticated UAT remain release gates. See `Roadmap/Reports/PEVVY_MP026_DR_C1_CREDIT_ALLOCATION_AND_REPLACEMENT_INTEGRITY_REPORT.md`.

DR-C2 financial document compliance deferred. DR-D Products & Fees Catalogue deferred until the taxation release checkpoint. Terminal 2 and Marketing ON HOLD. WP8 GATED. Production UNAUTHORIZED. No push, hosted migration, deployment or staging acceptance. Await separate controlled staging authorization.

## DR-C1 staging operational clearance — 2026-12-12

Restricted synthetic staging policy accepted by owner for historical unattributed credits and unsupported signed/zero-net partial allocation. Owner counts show 20 unattributed-credit invoices are credit-exhausted, zero remaining balance. Twelve negative-line invoices have remaining credit balance, while all 34 line snapshots fail the conservative completeness/reconciliation screen. Currency-specific query required to classify accurately. No previous restore validation evidence was recovered. Daily backups reported by owner; restoration testing and recovery operator remain unverified. Temporary database-wide write protection required and awaits authorization. See `../Reports/PEVVY_MP026_DR_C1_FINAL_OWNER_POLICY_AND_STAGING_CLEARANCE_REPORT.md`.

## Final DR-C1 staging financial assessment — 2026-12-13

Owner reports six USD negative-line invoices with remaining balance (151000 minor units; original tax 18500), no prior credits, and missing line/tax-selection facts. Two tax-component flags remain unclassified. Previous broad 12-record screen must not be conflated with the six confirmed negative-line cohort. Payment/deposit totals include voids and do not establish balances. Staging recovery and global write-isolation gates remain unresolved. See final owner clearance report. **BLOCKED pending owner decisions and operational controls.**

## 2026-12-13 — final DR-C1 clearance continuation

Source remains certified candidate `b464391448b91ac77fdb64ee7519801af2627109`; documentation HEAD before this continuation was `9c987d744944bd6f10f26608d267ff134674ec89`. Retained certification remains 267 regression files / 5,526 passing tests, 28 PostgreSQL concurrency tests, guarded staging build PASS, and six pending migrations. No source, tests, build, hosted query, or hosted control was changed or repeated.

Financial classification remains partial: six actual USD negative-line invoices have 151000 minor units remaining and original tax 18500; two component-tax flags cannot be resolved from aggregate facts; the other six records in the broader 12-record screen are not proven negative-line invoices. A privacy-tokenized standalone SQL classification query is prepared for owner execution. No historical tax component may be reconstructed; partial signed-line allocation is refused without original attributable facts, and full/residual correction remains limited to fully attributable original facts.

Synthetic staging recovery proposal: scheduled daily physical backups, no paid PITR, explicit acceptance of loss since the selected point and Storage API object exclusion; prior restore validation is unverified. Named recovery operator, current backup evidence, and explicit owner acceptance are outstanding. Production recovery requirements remain separate.

Infrastructure review identifies Supabase's reversible Data API disable control as the smallest candidate write barrier. It blocks generated REST/RPC requests independently of grants/RLS while the direct Postgres migration connection is a separate path. Before use, an authorized operator must verify live project settings, Edge Function/database paths, cron and external schedulers, and absence or pause of direct writers; then test stale authenticated, anonymous, public booking, service-role, migration, and reopen paths. Hostinger auto-deployment pause only prevents new deployments and is not a runtime write barrier. No control was activated.

**FINAL VERDICT: BLOCKED / NOT AUTHORIZED FOR STAGING DEPLOYMENT.** Owner query results, recovery operator/risk acceptance, live infrastructure inventory, authorized isolation verification, hosted UAT, and separate controlled deployment authorization remain required. Terminal 2 ON HOLD; Marketing ON HOLD; WP8 GATED; Production UNAUTHORIZED. See `../Reports/PEVVY_MP026_DR_C1_FINAL_OWNER_POLICY_AND_STAGING_CLEARANCE_REPORT.md`.

## 2026-12-13 — final owner policy acceptance and infrastructure findings

Owner approval is recorded for the 12-invoice staging classification and bounded historical correction restrictions, and for synthetic staging recovery using scheduled daily physical backups without paid PITR, accepting loss after the selected point and Storage API object exclusion. Prior restore validation remains unverified; owner operator permissions and current backup point are still to be verified. The two component-tax flags remain unresolved and are not described as reconciled or confirmed defects. Preserve issued financial facts; refuse unsupported partial allocation; full credit/replacement requires established original attribution. No historical mutation is authorized.

Read-only checks confirm approved Supabase ref `yeklucfthspvejlkffln`, six active deployed Edge Functions, six migrations pending, and absence of installed pg_cron/pg_net and application `cron.job` entries. The active GitHub account-closure schedule has an unresolved target; deployed function source parity and all external/direct writers are not established. Supabase Data API OFF is a candidate REST/RPC barrier, not a complete freeze of Edge Functions, Auth, Storage, direct PostgreSQL or external side effects.

Hostinger account controls, deployed commit, auto-deploy, exact certified-artifact promotion, rollback, cache invalidation and owner permissions remain unverified because dashboard credentials were unavailable. The final owner clearance report contains the runbook and consolidated dashboard checklist. **BLOCKED / NOT AUTHORIZED for staging deployment** pending operational verification, separate isolation/deployment authorization, six migrations, hosted UAT and formal acceptance. Certified source remains `b464391448b91ac77fdb64ee7519801af2627109`; existing test/build certification is retained. No hosted setting, migration, backup, restore, deployment or push occurred. Terminal 2 ON HOLD; Production UNAUTHORIZED; Marketing ON HOLD; WP8 GATED.

## 2026-12-13 — controlled taxation staging deployment preflight

Owner has authorized the controlled staging release. Essential preflight confirmed the certified source and exact fast-forward path from staging baseline, approved project ref, six pending migrations, latest completed physical backup (2026-12-12 07:29:32.527Z), and non-staging target for the active account-closure workflow. Five deployed Edge Function bundles match local source; `billing` has a narrow hosted platform-state wrapper/error-path divergence. A read-only live frontend fetch returned 200 but did not expose the served Supabase project ref. Auth signup and authenticated Storage object writes are independent of Data API OFF; the latter are allowed by current Storage RLS policies. No dashboard control was changed and no migration, push or deployment occurred. Release remains **BLOCKED before isolation** pending owner control operation/verification and Hostinger project-ref confirmation. See the final clearance report for the consolidated owner actions and UAT checklist.

## 2026-12-13 — controlled taxation staging release update

Six migrations are applied and in parity. Three named restrictive Storage policies are active; Data API remains OFF under owner control; anonymous API and Storage write probes plus a synthetic public-booking isolation probe failed before any lead/notification, and no database transaction was active. Schema, RLS, grants and key RPC privileges passed targeted read-only checks. The exact certified source `b464391448b91ac77fdb64ee7519801af2627109` was non-force pushed from `22bffd9f0442e710d432e3f114d71da941415266`; `origin/staging` now equals `b464391448b91ac77fdb64ee7519801af2627109`. Hostinger auto-deployment serves a new 211-file artifact with the approved project ref and noindex metadata; confirm the exact deployment SHA in hPanel. Authenticated smoke tests and formal owner UAT await controlled Data API reopening. Keep temporary policies until UAT passes. **Release deployed; taxation acceptance remains open.** Terminal 2 ON HOLD; Production UNAUTHORIZED; Marketing ON HOLD; WP8 GATED.

## 2026-12-13 — final taxation UAT remediation

Local, unpromoted remediation covers tax configuration validation/archive restore, compact charge tax selection and default reset, per-tax quote presentation, authoritative cancellation/no-show settlement copy and credit-dialog guidance. New migration: `20261213100000_mp026_restore_archived_tax.sql`. INV-00019 full-credit eligibility remains BLOCKED: C1's existing full-only branch does not establish original component attribution from the supplied aggregate facts. Require a server-side gate and disposable-fixture atomicity test before staging promotion. Do not reopen completed certification or expand scope; Optional Products remains the next planned product phase. Taxation is not formally accepted.

## 2026-12-13 — historical credit integrity gate (local candidate)

The full-only C1 planner accepted aggregate-only historical tax facts when line allocation was unavailable. The additive migration `20261213110000_mp026_historical_credit_tax_attribution_gate.sql` wraps the existing planner and requires complete frozen original tax components for taxed full credits and replacements across preview, issuance and replacement. Unsupported historical partial credits remain refused by the existing line-allocation rules. INV-00019 was checked read-only and is ineligible: its frozen snapshot has no tax document/components. No staging financial records were changed.

Disposable tax-document regression now covers unsupported partial/full/replacement refusal and atomicity, supported legacy full credit, versioned full/partial credits, successive rounding and replacement after an earlier partial credit. PGlite B3 suite: 19/19 passed. Existing real PostgreSQL concurrency suite: 28/28 passed; the new focused historical refusal/atomicity case is running separately. Pending migrations in exact order: `20261213100000_mp026_restore_archived_tax.sql`, `20261213110000_mp026_historical_credit_tax_attribution_gate.sql`. Candidate remains local and unpromoted. Taxation acceptance remains open; DR-D Optional Products is next. Terminal 2 ON HOLD; production unauthorized.

## 2026-12-13 — final historical credit remediation verification

Local remediation checks are complete. Full automated suite passes **268 files / 5,537 tests**; test baseline and all-files inventory gate match. Disposable tax-document tests pass 19/19. Real PostgreSQL full suite passes 28/28 and focused invoice lifecycle passes 4/4, including atomic historical refusal and unchanged payment/deposit attribution. Typecheck, lint (0 errors, 14 existing warnings), changed-file formatting, and guarded staging build pass. Build artifact: 211 files, SHA-256 `50de1f6bd3b905ab6ac17c2eb6ef1511df2fa98791a48e4f1943283915da9f64`.

Five unchanged repository-wide format findings remain; all six original findings were confirmed present at the remediation start commit, and the in-scope PostgreSQL test file was formatted. Read-only staging confirms INV-00019 has no frozen tax document/components, the three temporary Storage policies are absent, and the exact pending migrations are archived-tax restore followed by historical credit attribution gate. Authenticated hosted browser UAT was not available. Candidate is local only; separate staging authorization, migration-first promotion, owner UAT and formal acceptance remain. Terminal 2 ON HOLD; production unauthorized; DR-D Optional Products next.

## 2026-12-13 — final authorized taxation staging promotion

Candidate `7c1723975c8f19ef2c2d498331d60686db9375e3` was promoted non-force from baseline `b464391448b91ac77fdb64ee7519801af2627109`; `origin/staging` resolves to the exact candidate. The two authorized migrations, archived-tax restore then historical credit attribution gate, applied in order and the linked database is up to date with zero pending migrations. Current completed physical backup: `2026-12-13T07:29:25.983Z`; approved synthetic-staging PITR policy unchanged.

Catalog checks confirm expected RPCs, protected planner permissions and existing RLS. INV-00019 remains ineligible: no frozen tax document/components; read-only partial and full previews refuse. No financial rows were changed. The certified INV-00037/CRN-00024/25/26/INV-00038/payment/balance scenario was rechecked unchanged. No temporary write controls were introduced; Storage freeze policies remain absent.

Hostinger served the new 211-file artifact with HTTP 200, correct staging project reference, the archived-tax and no-show UI chunks, and `noindex, nofollow, noarchive` metadata. Dashboard source commit is not exposed in response headers; `origin/staging` is the exact candidate. Owner UAT remains open and is required before formal acceptance. Terminal 2 ON HOLD; production unauthorized; DR-D Optional Products next.

**2026-12-14 — focused taxation UAT remediation (local only):** Read-only staging facts confirm INV-00039 has full immutable multi-tax line and invoice attribution. The false VAT warning came from presentation code interpreting the migrated `legacy` tax code as missing attribution; no financial-path change or migration is required. Local PDF/overview copy, registration presentation, two tax-selector labels/hints and tax-configuration spacing are corrected with targeted tests. No financial records changed. Await local release checks, then separate staging promotion authorization and concise owner verification; MP-026-DR-D Optional Products remains next.

**2026-12-14 local release candidate — source `1e2961ada62b9ec714753556e12850c3c693fcb1`:** Read-only staging verification confirms INV-00039 has full frozen tax attribution; a migrated compatibility code caused the false warning. Implemented only renderer/presentation and selector-copy changes; no schema or financial posting change, no migration, hosted mutation, push, or deployment. Full suite 269/5,542 passed with inventory guard, TypeScript passed, lint had 0 errors / 14 existing warnings, changed-file formatting passed, and guarded staging build passed (211 files; artifact SHA-256 `6ec45bdc73afd327cc5bba7ae72eb526676769189839419d9ee0111601d2d160`). Await separate staging promotion authorization and focused owner UAT; no need to repeat accepted credit/payment/deposit flows. MP-026-DR-D Optional Products remains next.
**2026-12-14 — authorized targeted taxation remediation promotion:** Exact candidate `1e2961ada62b9ec714753556e12850c3c693fcb1` was non-force pushed to `origin/staging` from baseline `7c1723975c8f19ef2c2d498331d60686db9375e3`; live remote SHA matches. Hostinger still serves old `/assets/index-C_mEOSFQ.js`; candidate entry `/assets/index-BfU6Cx3o.js` falls back to SPA HTML. Site HTTP 200, noindex metadata and the served environment chunk's approved staging project reference are verified, but candidate deployment and remediation behavior are not. No migrations or hosted data/config changes. Retained local checks: 269/269 test files, 5,542/5,542 tests; TypeScript; ESLint 0 errors/14 existing warnings; formatting; guarded build SHA-256 `6ec45bdc73afd327cc5bba7ae72eb526676769189839419d9ee0111601d2d160`. **Status: branch promoted; Hostinger deployment verification pending; owner UAT pending.** Owner must confirm the completed Hostinger deployment source SHA, then perform only the five focused UAT checks in the clearance report. No formal taxation acceptance. Terminal 2/Marketing ON HOLD; WP8 GATED; production unauthorized; DR-D awaits separate authorization.
**2026-12-14 — MP-026 document correction candidate:** Read-only INV-00040 snapshot confirms subtotal 30,000 + extras 10,000; tax 14,893 and total 54,893 are correct. Fixed PDF subtotal mapping to include frozen extras and moved deduplicated frozen tax registration values to agency headers on invoices, credits and agreements, including long-value wrapping. No financial data, historical document, or schema change. Generated PDF tests passed; full suite 269/269 files, 5,546 tests, and test inventory guard passed after deliberate baseline update. TypeScript and changed-file formatting pass; ESLint has 0 errors / 14 existing warnings; guarded staging build passes (212 files; SHA-256 `0f6976c69e045f03e0cc7a27353365731853e9ede25430e0f180e91011588b2f`). Local source `ee6653a`; no push or hosted mutation. Public cache-busted staging verification still sees older hashed assets despite Hostinger dashboard evidence; staging ref/noindex remain correct. Await separate promotion authorization and focused corrected-document owner UAT. Taxation remains open; Terminal 2/Marketing ON HOLD; WP8 GATED; production unauthorized; DR-D separately gated.
**2026-12-14 — final document correction staging promotion:** Exact source `ee6653a8175f295a4c236824215049b04b96eb83` was non-force promoted from the verified `1e2961ada62b9ec714753556e12850c3c693fcb1` baseline. Authenticated remote verification matches the candidate; linked staging migrations are in parity with zero pending. Fresh Hostinger HTML is HTTP 200 with noindex/nofollow/noarchive and the approved staging project reference. Active invoice/agreement routes reference served PDF chunks that match the local certified document assets byte-for-byte (SHA-256 values and detailed evidence are in the taxation clearance report). No database migration, hosted data mutation, or production access. **Status: DEPLOYED TO STAGING — FINAL TARGETED OWNER DOCUMENT ACCEPTANCE PENDING.** Owner verification is limited to a fresh synthetic invoice subtotal/total and fresh invoice, credit note and agreement registration-header checks. Historical INV-00040 artifacts remain unchanged. Terminal 2 Marketing ON HOLD; WP8 GATED; DR-D is next but not authorized.
**2026-12-14 — MP-026 international taxation owner acceptance:** Owner completed targeted manual UAT against deployed staging source `ee6653a8175f295a4c236824215049b04b96eb83`, project `yeklucfthspvejlkffln`. All eight targeted document requirements PASS; zero failures, outstanding targeted tests, or new defects. RNT-2026-00027 charge/reversal/selective-tax and extension results, INV-00041/42, and fresh RNT-2026-00028 / INV-00043 invoice, agreement and CRN-00028 acceptance are recorded in the consolidated owner UAT report. INV-00042's registration behavior is owner-observed only; no DB verification claimed. **MP-026 CLOSED — INTERNATIONAL TAXATION COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED. Production NOT AUTHORIZED.** Terminal 2 Marketing ON HOLD; WP8 GATED; DR-D awaits separate owner authorization.

## 2026-12-14 — post-taxation Master Roadmap reconciliation

MP-026 and International Taxation are **CLOSED / COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED** on source `ee6653a8175f295a4c236824215049b04b96eb83`; final targeted owner acceptance is 8/8 PASS. See the final UAT acceptance report and the post-MP-026 architecture handoff. Earlier pre-acceptance blockers in this file are historical and are superseded by the December 14 acceptance record. Production remains **NOT AUTHORIZED**.

| Workstream                                             | Current disposition                                                        | Next boundary                                                                                                                                                                                                                |
| ------------------------------------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MP026-DR-D` Optional Products                         | **NEXT PLANNED — ARCHITECTURE RECONCILED — IMPLEMENTATION NOT AUTHORIZED** | Agency-configured active/archive catalogue, with selection through existing new/existing rental paths and the current line/tax ledger. Owner pricing, currency, tax override and lifecycle decisions must be recorded first. |
| `MP026-DR-A` Customer Rental Eligibility / Do Not Rent | **DEFERRED / PROPOSED — NOT IMPLEMENTED**                                  | Separate WP9-aligned operational package; define statuses, authorities, reasons, duration and all rental-entry enforcement before implementation.                                                                            |
| WP8                                                    | **GATED**                                                                  | No activation or reporting-semantic changes.                                                                                                                                                                                 |
| WP10 public booking integration                        | **EXISTING REQUEST FLOW; FUTURE CATALOGUE INTEGRATION DEFERRED**           | Separate pricing/tax/eligibility and public quote authorization.                                                                                                                                                             |
| DR-C2 and platform/release obligations                 | **DEFERRED / SEPARATE GATES**                                              | Keep jurisdictional financial-document, security, backup, dependency, Edge Function, tenant, currency and production-readiness obligations separate from DR-D feature work.                                                  |

DR-D Phase 1 must reuse the existing Settings → Contract area, charge categories, rental lines, tax snapshot engine, invoices, credits and agreements. Keep optional items unselected by default; selecting one prefills configured description, price basis, quantity rule and taxes and lets the existing server path compute/store the charge. Preserve the manual custom-charge fallback. Do not add a second ledger/workflow, product tax engine, public booking flow, mandatory products, percentages, bundles, stock tracking or dashboard suite. The Post-MP-026 assessment contains the detailed gap matrix, owner decisions, dependencies and test sequence. No implementation is authorized by this roadmap update.

Terminal 2 Marketing remains ON HOLD; WP8 remains GATED; DR-D awaits separate owner implementation authorization.

## 2026-12-15 — MP026-DR-D Phase 1 local implementation

Owner authorization now covers local DR-D Phase 1 implementation, additive migration development and technical certification only. A local Optional Products catalogue and staff rental selection path have been implemented on the integration branch using the existing rental ledger, tax snapshots, invoice and agreement adapters. Additive migration `20261214100000_mp026_dr_d_optional_products.sql` is the only local migration and is still pending on staging. The linked project remains `yeklucfthspvejlkffln`; read-only parity is zero through `20261213110000` and `origin/staging` remains at accepted MP-026 source `ee6653a8175f295a4c236824215049b04b96eb83`.

The detailed owner policy, implementation and certification record is `../Reports/PEVVY_MP026_DR_D_PHASE_1_IMPLEMENTATION_AND_CERTIFICATION_REPORT.md`. The implementation remains **PARTIAL** pending final verification and lifecycle/financial fixture coverage; no DR-D owner browser acceptance is claimed. No hosted migration, push, deployment, staging financial mutation or production access occurred. Preserve Marketing worktrees untouched; Terminal 2 Marketing ON HOLD; WP8 GATED; DR-A and other roadmap packages not activated. Optional Products is not authorized for staging promotion.

## 2026-12-15 — DR-D Phase 1 R1 local certification update

This update supersedes the preceding PARTIAL technical status. Local source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` closes the focused pricing, lifecycle and correction-security verification gaps. Canonical validation passed 270/270 test files and 5,564/5,564 tests; real PostgreSQL passed 7 files/31 concurrency tests; focused Optional Products DB tests passed 17/17; TypeScript, lint (0 errors/14 existing warnings), formatting and guarded staging build passed. Two local migrations are pending in order: `20261214100000_mp026_dr_d_optional_products.sql`, `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`. Staging remains at accepted source `ee6653a8175f295a4c236824215049b04b96eb83`; no hosted migration, push or deployment occurred. DR-D owner UAT remains pending; authenticated browser visual checks were unavailable. Marketing ON HOLD; WP8 GATED; production unauthorized; DR-A and other packages remain deferred.

## 2026-12-15 — DR-D R1 controlled promotion preflight

Preflight verified the authorized source and documentation identities, clean worktree, source ancestry, and authenticated remote baseline `ee6653a8175f295a4c236824215049b04b96eb83`. The linked project is `yeklucfthspvejlkffln`; dry-run reports exactly the two approved pending migrations in order. A completed physical backup at `2026-12-15T07:29:24.300Z` was visible; PITR is disabled. The served staging page is HTTP 200 with noindex/nofollow/noarchive directives. Promotion is **BLOCKED BEFORE HOSTED MUTATION** until owner dashboard evidence confirms recovery operator/restore target, current Hostinger deployment controls and rollback target, owner permissions, and no competing release. No control, migration, push or deployment was changed. See the implementation report for evidence and the consolidated owner checklist. MP-026 taxation remains CLOSED / OWNER ACCEPTED; Marketing ON HOLD; WP8 GATED; production unauthorized.

## 2026-12-15 — R1 owner blocker clearance and live migration reconciliation

Owner confirmation clears recovery-operator, Hostinger-control and competing-release questions. Live read-only migration history now matches the expected baseline: 198 applied through `20261213110000`, two authorized migrations pending, zero remote-only/divergent versions. Zero open transactions and no installed `pg_cron`/`pg_net` were observed; temporary Storage freeze policies are absent and six Edge Functions are active. Effective write isolation remains unverified, so release is **BLOCKED BEFORE ISOLATION / HOSTED MUTATION** pending temporary Storage and API/Auth controls plus verified containment or harmlessness of service-role Edge Function/external writers. No setting, migration, push or deployment has changed. See the DR-D report for the consolidated owner action checklist.

## 2026-12-15 — MP026-DR-D Phase 1 R1 staging release

The owner’s final isolation clearance supersedes the preceding blocked preflight. Exactly the two approved migrations (`20261214100000_mp026_dr_d_optional_products.sql`, then `20261215100000_mp026_dr_d_phase1_certification_fixes.sql`) are applied; migration history reconciles at 200 through `20261215100000`, with zero pending/divergent versions. Certified source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c` is the non-force-pushed `origin/staging` SHA. Hosted checks observed fresh HTTP 200 entry and feature/document assets, approved staging project reference, and noindex/nofollow/noarchive protection. See the DR-D implementation report for asset comparison qualifications, recovery evidence and isolation details.

The approved temporary Storage policies were removed and verified absent, with unrelated policies unchanged. Data API remains OFF pending owner restoration to ON; signup and anonymous sign-ins remain OFF. The 400-second-plus request drain observed no active database transactions or queries; invocation logs were unavailable, and the documented owner/source safeguards define the observation boundary. **MP026-DR-D Phase 1 R1 — STAGING DEPLOYED — DATA API RESTORATION PENDING; OWNER UAT PENDING.** Formal closure requires restored API verification and authenticated owner acceptance, including actual product-specific invoice and agreement PDFs. Production remains NOT AUTHORIZED; Marketing ON HOLD; WP8 GATED; DR-A and other packages remain unauthorized.

## 2026-12-15 — DR-D R1 final operational verification

The owner restored Enable Data API to ON. A valid-key read-only REST request reaches PostgreSQL and returns the expected anonymous `42501` privilege denial, confirming API availability while anonymous table access remains restricted. Signup is independently reflected as disabled by the Auth settings endpoint; anonymous sign-ins remain OFF by owner confirmation. Authenticated application access could not be verified because no authorized browser session or user credential is available.

Read-only Storage version and bucket-list requests return HTTP 200; all three temporary release policies are absent, Storage RLS remains enabled, and original policy counts are unchanged. No object was created. The staging webhook ledger has zero unprocessed and zero failed rows (8 records total; last recorded December 8). External Stripe delivery queues and function invocation logs are not available; no payment or webhook test was run. Migration parity remains 200/200, zero pending/divergent, latest `20261215100000`; `origin/staging` remains the exact certified source `b0048d49319c2bb6aea21af6fb7c572e4ff8902c`.

**MP026-DR-D PHASE 1 R1 — DEPLOYED TO STAGING — OWNER UAT PENDING.** This supersedes the preceding Data API restoration-pending entry. Product-specific authenticated application and PDF acceptance remain. See the DR-D report for the concise owner checklist and $485.00 / $642.73 fixture. MP-026 taxation remains accepted; production NOT AUTHORIZED; Marketing ON HOLD; WP8 GATED; DR-A deferred.

## 2026-12-16 — DR-D R4 final local certification status

| Requirement                                                  | Current state                                                                                                                   | Evidence / next boundary                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MP-026 International Taxation                                | **COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED**                                                                            | Preserved and unchanged.                                                                                                                                                                                                                                                                                           |
| MP026-DR-D R4                                                | **LOCAL TECHNICAL CERTIFICATION COMPLETE — CONTROLLED STAGING PROMOTION AUTHORIZATION REQUIRED — INTEGRATED OWNER UAT PENDING** | Candidate `cc82cd343e76a6a7a290aef0970ceadef85bb5ea`; concession-preserving replacement, server-bound quotes, atomic early handover, and frozen product extension following handover.                                                                                                                              |
| Canonical and inventory                                      | **PASS WITH RUNNER QUALIFICATION**                                                                                              | Baseline 274 files / 5,603 tests. Retained full 274/5,603 + guard pass; latest revalidation omitted one worker-start file (273/274, 5,592) and that file passed separately 11/11. A preceding revalidation's omitted file passed separately 15/15. Latest aggregate guard accurately reported the worker omission. |
| Real PostgreSQL                                              | **PASS**                                                                                                                        | Complete disposable chain 205/205; concurrency 7/7 files, 49/49 tests.                                                                                                                                                                                                                                             |
| Build and static checks                                      | **PASS**                                                                                                                        | TypeScript PASS; ESLint 0 errors / 14 existing warnings; formatting/whitespace PASS; guarded staging artifact 216 files, SHA-256 `3bd2d83686cf03b636a6f2a06fee2d6e9e57cc0fcb9c2e7f3e7006556c2992c2`.                                                                                                               |
| Integrated browser and database-backed PDF visual acceptance | **OWNER-APPROVED STAGING UAT DEFERRAL**                                                                                         | Six synthetic adapter PDFs inventoried and text-checked; no local authenticated integrated browser or permitted PDF rasterizer. These remain required before formal DR-D closure.                                                                                                                                  |
| Staging promotion                                            | **NOT AUTHORIZED**                                                                                                              | No staging migration, push, deployment, or financial mutation in R4. Five local migrations remain pending against the owner-supplied 200-migration staging baseline; live staging was not checked.                                                                                                                 |
| MP026-DR-A                                                   | **DEFERRED**                                                                                                                    | No implementation.                                                                                                                                                                                                                                                                                                 |
| WP8                                                          | **GATED**                                                                                                                       | No activation.                                                                                                                                                                                                                                                                                                     |
| Terminal 2 Marketing                                         | **ON HOLD**                                                                                                                     | Isolated Marketing worktrees remain untouched.                                                                                                                                                                                                                                                                     |
| Production                                                   | **NOT AUTHORIZED**                                                                                                              | No production access.                                                                                                                                                                                                                                                                                              |

This status supersedes the prior R4 interim `FINAL CERTIFICATION BLOCKED` label and R3 local blocker summary without changing accepted R1 staging or granting deployment authority. Five local migrations are pending against the owner-supplied 200-version staging baseline; their exact names and SHA-256 checksums are in the DR-D report. The R1 frontend is incompatible with the R4 database state. Any later separately authorized promotion must use the established isolation/recovery procedure and migration-first sequence; frontend rollback is not database rollback. Never rewrite historical financial rows.
