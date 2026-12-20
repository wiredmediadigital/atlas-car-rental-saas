# Core Security Remediation and Staging Deployment

Covers the controlled staging deployment of the certified `6f9299d` candidate, the assessment of the
historical `app`-schema exposure, and the independently certified invoice number allocation
hardening. Written against measurements taken from the running system, not from the preceding
narrative. Every figure here was re-derived rather than carried forward.

## 2026-12-19 — Security remediation deployed to staging; closure functions held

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

## 2026-12-19 — The private schema invariant and the historical exposure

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

## 2026-12-19 — Invoice number allocation hardening (certified, undeployed)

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
