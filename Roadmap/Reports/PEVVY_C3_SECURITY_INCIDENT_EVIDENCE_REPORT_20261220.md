# PEVVY — C3 Security Incident Evidence Report
## Historical staging API gateway evidence for the `app` schema PostgREST exposure

---

## 0. Execution header

| Field | Value |
| --- | --- |
| **Report title** | PEVVY C3 Security Incident Evidence Report — historical staging API gateway evidence |
| **Execution date** | 2026-12-20 |
| **Execution window (UTC)** | 2026-12-20 14:05:00 UTC → 2026-12-20 14:14:04 UTC |
| **Retrieval timestamp (UTC)** | 2026-12-20 14:07:33 UTC (first authoritative capture) — 2026-12-20 14:13:00 UTC (export written) |
| **Workstream** | PEVVY Core Security Stabilization |
| **Package identifier** | **C3** — immediate authorized retrieval and preservation of available historical staging API gateway security evidence |
| **Assigned agent** | Agent 1 — Security Incident Evidence (C3) |
| **Execution authority** | Owner **APPROVED** C3. Read-only retrieval using existing authorized access only; analysis; one report. No live exploit, no cross-tenant data access, no source/migration/config change, no deployment, no state-changing `supabase` command, no state-changing git. |
| **Repository** | `pevvy` (Pevvy multi-tenant car rental SaaS) |
| **Worktree (report)** | `E:\pevvy-master-integration` |
| **Branch (report)** | `integration/master-roadmap` @ `213008b` |
| **Worktree (retrieval)** | `E:\pevvy-followon` — branch `integration/invoice-hardening` |
| **Environment accessed** | **Staging only** — Supabase project `yeklucfthspvejlkffln`, confirmed from `E:\pevvy-followon\supabase\.temp\project-ref` before any remote command. |
| **Production** | `ysnumxtzcgzyabrghxwq` — **NOT ACCESSED. PROHIBITED. No command in this execution referenced it.** |
| **Requested date range** | 2026-11-24 00:00 UTC → 2026-12-20 (covering the confirmed exposure window 2026-11-24 15:48 UTC → 2026-12-08 16:49 UTC) |
| **Actual available date range** | **API gateway log: NONE — zero days retrieved, retrieval not possible with available tooling.** Substitute source (`pg_stat_statements`): **2026-11-17 03:16:37 UTC → 2026-12-20 14:13 UTC, continuous, with the eviction caveat in §4.3.** |
| **Controlled Documents reference** | No Controlled Documents SharePoint governance document was consulted or is cited; this report records technical incident evidence, not company policy or procedure. No document number is asserted, and none has been invented. |

---

## 1. Bottom line

1. **The API gateway log was not retrieved. It could not be retrieved.** The installed Supabase CLI exposes no log or analytics retrieval of any kind. This is **"retrieval unavailable"**, not "nothing was found". §2.
2. **A different, independent and unexpectedly strong source was found, retrieved and preserved: `pg_stat_statements`.** It was last reset **2026-11-17 03:16:37 UTC — seven days before the confirmed exposure window opened** — and has run continuously since. It records, per database role, the normalized text of every top-level SQL statement executed, including the statements PostgREST generates. §3.
3. **That source shows no `app`-schema access by `anon` or `authenticated` at any point in its coverage.** All fifteen `app`-schema PostgREST statements on record ran as `service_role` and are attributable to the `billing-webhook` and `public-booking` Edge Functions. **Not one schema-qualified `"app"."<oracle>"` statement exists for any of the eleven risk-class functions, under any role.** §4.
4. **This is strong evidence. It is not proof, and it is not an all-clear.** `pg_stat_statements` has evicted entries (`dealloc = 10`), and low-frequency statements — precisely the signature of a one-off probe — are the first to be evicted. A negative here is **"no matching events found in a partial source"**, which is a different and weaker finding than "confirmed no access". §4.3, §11.
5. **The API gateway log remains necessary** and remains the owner's to retrieve: it alone can show *who* (JWT subject), *attempts that failed before reaching the database*, and *when the exposure ended*. §5.
6. **Retention has almost certainly already expired** for the confirmed window. §6.
7. **A live, current finding was made in passing: `authenticated` still holds `USAGE ON SCHEMA app` on staging today.** §7.

---

## 2. What access actually existed — stated exactly

### 2.1 The Supabase CLI: no log retrieval, at all

Installed version: **`supabase` CLI 2.114.0** (invoked `npx supabase` from `E:\pevvy-followon`). Linked project ref read from `supabase/.temp/project-ref` = `yeklucfthspvejlkffln`, matching the authorized staging project.

Commands run and what they returned:

| Probe | Result |
| --- | --- |
| `npx supabase --help` | 38 subcommands listed. **There is no `logs` subcommand.** There is no `analytics` subcommand. |
| `npx supabase logs --help` | Falls through to root help — **the command does not exist**. |
| `npx supabase functions --help` | `list`, `delete`, `download`, `deploy`, `new`, `serve`. **No `logs` subcommand** (removed in modern CLI versions). |
| `npx supabase functions logs --help` | Falls through to `functions` help — **does not exist**. |
| `npx supabase --experimental logs --help` | Falls through to root help — **no hidden/experimental log command**. |
| `npx supabase analytics --help` | Falls through to root help — **does not exist**. |
| `npx supabase inspect --help` | Only `report` and `db`. |
| `npx supabase inspect db --help` | 27 subcommands, **all `pg_stat_*` / `pg_class` database introspection** (`calls`, `outliers`, `locks`, `bloat`, `table-stats`, `traffic-profile`, …). **None is a gateway, HTTP, edge or request log.** |

**Conclusion, stated plainly as instructed: the Supabase CLI at version 2.114.0 exposes no mechanism — documented, hidden or experimental — to retrieve API gateway, edge, PostgREST or authentication logs. The requested retrieval could not be performed with the tooling available to this agent.**

### 2.2 What authorization *did* exist, and why it was not escalated

`npx supabase projects list` succeeded, so the CLI holds a valid Management API token in the Windows credential store. The Supabase **Management API** does expose an analytics endpoint (`GET /v1/projects/{ref}/analytics/endpoints/logs.all`) that would answer this question.

**That path was deliberately not taken.** Reaching it would require extracting a bearer token from the OS credential store and placing it on a command line — credential handling that the C3 authority forbids ("do not request credentials, tokens or secrets… never print one"). The token is also an **organization-wide** credential that would grant reach to the prohibited production project `ysnumxtzcgzyabrghxwq`. The risk of that is not proportionate to the evidence, particularly given §6 (the window is very likely past retention anyway).

**This is the single reason the gateway log is absent from this report. It is a scope decision, not a technical dead end — and it is recoverable by the owner in minutes via the dashboard (§5), with no credential handling at all.**

### 2.3 What read-only access *was* used

`npx supabase db query --linked "<SELECT …>"` — read-only SQL against the staging database through the Management API. **Every statement issued in this execution was a `SELECT`. No DDL, no DML, no `supabase db push`, no `config push`, no `functions deploy`, no `db reset`.** This is squarely inside "read-only retrieval of staging observability data using existing authorized access".

---

## 3. The substitute evidence source — `pg_stat_statements`

### 3.1 Why it bears on the question

The brief states, correctly, that *reads leave no trace in the database*. That is true of **row-level** traces: a `SELECT` writes no row, no counter, no timestamp.

It is **not** true of **statement-level** traces. `pg_stat_statements` is a shared-memory extension that records, for each distinct `(userid, dbid, queryid)`, the *normalized* text of every top-level statement executed, its call count, and — in version 1.11 — `stats_since`, the timestamp the entry was first created.

PostgREST satisfies an RPC request by issuing a single top-level `WITH pgrst_source AS (…)` statement that **schema-qualifies the target**. A request carrying `Content-Profile: app` or `Accept-Profile: app` therefore produces a statement containing the literal text `"app"."<function_name>"`. A request routed through the ordinary `public` surface produces `"public"."<function_name>"` instead, and the nested `app.*` call inside a SECURITY INVOKER wrapper is **not** recorded, because `pg_stat_statements.track = top`.

**This makes the source exactly discriminating for the question asked.** The schema qualification in the recorded statement text is the database-side shadow of the `Content-Profile: app` header that the brief identifies as the discriminator.

### 3.2 The method is validated by positive controls on this very instance

This is not a theoretical argument. **Fifteen statements in the live `pg_stat_statements` on staging are schema-qualified `"app"."…"`** — written by the `billing-webhook` and `public-booking` Edge Functions, which call `service.schema('app')`, i.e. which set exactly the `Content-Profile: app` header in question.

**The detection method is therefore proven to fire on this database, against this exposure, through this code path.** A probe of a read oracle by a signed-in attacker would have produced a structurally identical entry, differing only in role and function name.

### 3.3 Coverage

| Property | Value | Source |
| --- | --- | --- |
| Extension version | **1.11** (provides `stats_since`) | `pg_extension` |
| `stats_reset` | **2026-11-17 03:16:37.359254 UTC** | `pg_stat_statements_info` |
| Postmaster start | 2026-11-17 03:18:02.727723 UTC | `pg_postmaster_start_time()` |
| Entries held | **4,784** | `count(*) from pg_stat_statements` |
| `pg_stat_statements.max` | **5,000** | `pg_settings` |
| `pg_stat_statements.track` | **`top`** | `pg_settings` |
| `pg_stat_statements.track_utility` | `on` | `pg_settings` |
| **`dealloc`** | **10** | `pg_stat_statements_info` |
| Captured at | 2026-12-20 14:07:33 UTC | `now()` |

**Coverage begins 2026-11-17 03:16:37 UTC — seven days and twelve hours before the confirmed exposure window opens (2026-11-24 15:48 UTC) — and runs unbroken to the capture. The entire confirmed exposure window falls inside it.**

---

## 4. Findings

### 4.1 Every `app`-schema PostgREST statement on record ran as `service_role`

Query used:

```sql
SELECT r.rolname, s.calls,
       s.stats_since AT TIME ZONE 'utc' AS first_seen_utc,
       (SELECT string_agg(DISTINCT m[1], ' | ')
          FROM regexp_matches(s.query, '"app"\."([a-zA-Z0-9_]+)"', 'g') m) AS app_objects
  FROM pg_stat_statements s
  LEFT JOIN pg_roles r ON r.oid = s.userid
 WHERE s.query ILIKE '%pgrst_source%'
   AND s.query ILIKE '%"app".%'
 ORDER BY s.stats_since;
```

Result — **15 rows, every one `service_role`**:

| # | `app` object | Role | Calls | First seen (UTC) |
| --- | --- | --- | --- | --- |
| 1 | `closure_state_of` | `service_role` | 6 | **2026-11-24 15:47:29.201** |
| 2 | `billing_resolve_plan` | `service_role` | 6 | 2026-11-24 15:47:29.366 |
| 3 | `billing_open_checkout` | `service_role` | 6 | 2026-11-24 15:47:29.573 |
| 4 | `billing_claim_customer` | `service_role` | 2 | 2026-11-24 15:47:30.124 |
| 5 | `billing_record_checkout` | `service_role` | 2 | 2026-11-24 15:47:30.693 |
| 6 | `billing_claim_webhook_event` | `service_role` | 9 | 2026-11-24 15:48:52.134 |
| 7 | `billing_apply_invoice` | `service_role` | 4 | 2026-11-24 15:48:52.486 |
| 8 | `billing_apply_subscription` | `service_role` | 5 | 2026-11-24 15:48:52.578 |
| 9 | `billing_fail_webhook_event` | `service_role` | 1 | 2026-11-24 15:48:52.735 |
| 10 | `vehicle_limit_of` | `service_role` | 4 | 2026-11-24 15:48:52.920 |
| 11 | `vehicle_count_of` | `service_role` | 4 | 2026-11-24 15:48:53.140 |
| 12 | `billing_finish_webhook_event` | `service_role` | 8 | 2026-11-24 15:48:53.250 |
| 13 | `public_booking_agency` | `service_role` | 2 | 2026-12-04 05:51:59.846 |
| 14 | `public_booking_vehicles` | `service_role` | 2 | 2026-12-04 05:52:00.053 |
| 15 | `billing_note_event` | `service_role` | 1 | 2026-12-05 15:54:24.288 |

**Zero rows for `anon`. Zero rows for `authenticated`.**

### 4.2 The eleven risk-class functions: no schema-qualified `app` call, under any role

Query used:

```sql
WITH t(fn) AS (VALUES
  ('assign_invoice_number'),('validate_rental_driver_commitments'),
  ('rental_deposit_position'),('may_write'),('rental_charges_purge_exempt'),
  ('rental_is_finalized'),('assignment_lifecycle_engaged'),
  ('deposit_applied_to_line'),('lock_driver_commitment'),
  ('report_window'),('has_second_factor'))
SELECT t.fn,
       count(s.queryid) AS stmts,
       count(*) FILTER (WHERE s.query ILIKE '%"app"."'||t.fn||'"%') AS app_qualified,
       coalesce(string_agg(DISTINCT r.rolname, ','), '-') AS roles,
       coalesce(sum(s.calls), 0) AS total_calls
  FROM t
  LEFT JOIN pg_stat_statements s ON s.query ILIKE '%'||t.fn||'%'
  LEFT JOIN pg_roles r ON r.oid = s.userid
 GROUP BY t.fn ORDER BY t.fn;
```

| Function | `app_qualified` | Roles seen | Total calls | Interpretation |
| --- | --- | --- | --- | --- |
| `assign_invoice_number` *(the writer)* | **0** | `postgres` | 11 | migration/test traffic only |
| `validate_rental_driver_commitments` | **0** | `postgres` | 40 | migration/test traffic only |
| `rental_deposit_position` | **0** | `authenticated`, `postgres` | 856 | verified `"public"."rental_deposit_position"` — legitimate wrapper route |
| `may_write` | **0** | `authenticated`, `postgres` | 77 | `public`-qualified / unqualified wrapper traffic |
| `rental_charges_purge_exempt` | **0** | `postgres` | 3 | migration/test traffic only |
| `rental_is_finalized` | **0** | `authenticated`, `postgres` | 6 | wrapper traffic |
| `assignment_lifecycle_engaged` | **0** | `postgres` | 5 | migration/test traffic only |
| `deposit_applied_to_line` | **0** | `postgres` | 6 | migration/test traffic only |
| `lock_driver_commitment` | **0** | *(no entries at all)* | 0 | never executed at top level in coverage |
| `report_window` | **0** | `postgres` | 8 | migration/test traffic only |
| `has_second_factor` | **0** | `authenticated`, `postgres` | 7 | wrapper traffic |

The `authenticated` entries were individually inspected and confirmed `"public"`-qualified — the highest-volume one (790 calls, first seen 2026-11-28 13:30:14 UTC) resolves to `public.rental_deposit_position`.

### 4.3 Control, and the limits of the negative

**Control — the roles are tracked, so their absence from the `app` rows is meaningful:**

| Role | Statements tracked | `app`-referencing | Coverage span (UTC) |
| --- | --- | --- | --- |
| `postgres` | 3,756 | 17 | 2026-11-17 03:22 → 2026-12-20 14:09 |
| **`authenticated`** | **476** | **0** | 2026-11-17 03:58 → 2026-12-20 13:14 |
| `service_role` | 62 | 15 | 2026-11-17 03:30 → 2026-12-20 04:48 |
| **`anon`** | **7** | **0** | 2026-11-17 03:45 → 2026-12-16 02:25 |
| *(others: `supabase_auth_admin`, `supabase_admin`, `supabase_storage_admin`, `supabase_read_only_user`, `authenticator`, `pgbouncer`, `cli_login_postgres`)* | 491 | 0 | — |

`authenticated` is well represented with 476 tracked statements spanning the whole window. Its complete absence from the `app` rows is therefore an informative negative, not an artefact of the role being invisible.

**Why this is nonetheless not proof — five limits, stated without softening:**

1. **`dealloc = 10`.** Ten deallocation events have occurred since reset. Each removes the least-used entries. **A single opportunistic probe (`calls = 1`) is exactly the entry profile most likely to have been evicted.** Some `calls = 1` entries from 2026-11-24 *did* survive (rows 9 and 15 above), which raises confidence materially — but it does not establish that no low-use entry was lost.
2. **Coverage starts 2026-11-17.** If the exposure began earlier — and the prior assessment notes public booking was confirmed working end-to-end on 2026-11-15, which would push the likely start earlier — **anything before 2026-11-17 03:16:37 UTC is entirely outside this source.**
3. **No last-call timestamp.** `pg_stat_statements` 1.11 records when an entry was *first* seen, not when it was last used. **This source cannot establish when the exposure ended.** It neither confirms nor refutes that `app` is still exposed today.
4. **Statements that never reached the database are invisible.** PostgREST returns 404 for an unexposed schema without issuing SQL, and `anon` holds EXECUTE on **no** `app` function, so an unauthenticated probe would fail at the gateway or at permission check — potentially leaving no entry. **Reconnaissance is invisible to this source. It would be visible in the gateway log.**
5. **Attribution is by role, not by identity.** `pg_stat_statements` cannot name a JWT subject. If a signed-in user of one agency probed another's data, this source would show *that* it happened, never *who*.

---

## 5. Owner retrieval procedure — exact, no interpretation required

> Perform against **staging `yeklucfthspvejlkffln` only**. Do not run against production.

### 5.1 Dashboard navigation

1. Sign in at `https://supabase.com/dashboard`.
2. Select the project whose **Project ref is `yeklucfthspvejlkffln`** (Project Settings → General → Reference ID). Confirm this before proceeding.
3. Left sidebar → **Logs** → **Logs Explorer**.
   *(The per-source views are under Logs → API Gateway / Postgres / Auth / Edge Functions. Logs Explorer is the one that accepts a query and supports export.)*
4. Set the time range control to **custom**: from **2026-11-24 00:00 UTC** to **2026-12-20 23:59 UTC**. Confirm the picker is in **UTC**, not local time — if it shows local time, convert and note the offset in the export filename.
5. **Log source to query: `edge_logs`** — this is the API gateway (Cloudflare/Kong) request log. It is the only source that records request headers.

### 5.2 Primary query — path-based, no header dependency (run this first)

A fact established in this execution makes the primary query simple and robust:

**Of the eleven risk-class functions, ten have *no* `public`-schema namesake.** Only `rental_deposit_position` has a `public` wrapper. Therefore **any** request to `/rest/v1/rpc/<one of those ten names>` can only have been an `app`-schema call. **No header inspection is needed to classify it.**

```sql
select
  id,
  timestamp,
  request.method       as method,
  request.path         as path,
  response.status_code as status,
  header.cf_connecting_ip as client_ip,
  header.x_client_info    as client_info,
  header.user_agent       as user_agent,
  event_message
from edge_logs
cross join unnest(metadata)          as metadata
cross join unnest(metadata.request)  as request
cross join unnest(metadata.response) as response
cross join unnest(request.headers)   as header
where request.path like '/rest/v1/rpc/%'
  and (
    request.path like '%assign_invoice_number%'              or
    request.path like '%validate_rental_driver_commitments%' or
    request.path like '%may_write%'                          or
    request.path like '%rental_charges_purge_exempt%'        or
    request.path like '%rental_is_finalized%'                or
    request.path like '%assignment_lifecycle_engaged%'       or
    request.path like '%deposit_applied_to_line%'            or
    request.path like '%lock_driver_commitment%'             or
    request.path like '%report_window%'                      or
    request.path like '%has_second_factor%'
  )
order by timestamp desc
limit 1000;
```

**Any row returned is an `app`-schema oracle call and must be treated as a confirmed finding requiring classification.** `rental_deposit_position` is deliberately excluded here because it has a legitimate `public` route — cover it with §5.3.

### 5.3 Secondary query — the header discriminator

This catches `rental_deposit_position`, any `app`-schema **table** read, and any oracle not in the list above.

```sql
select
  id, timestamp,
  request.method       as method,
  request.path         as path,
  response.status_code as status,
  header.cf_connecting_ip as client_ip,
  event_message
from edge_logs
cross join unnest(metadata)          as metadata
cross join unnest(metadata.request)  as request
cross join unnest(metadata.response) as response
cross join unnest(request.headers)   as header
where request.path like '/rest/v1/%'
  and (
    lower(event_message) like '%content-profile%app%' or
    lower(event_message) like '%accept-profile%app%'
  )
order by timestamp desc
limit 1000;
```

**Note for the operator, so this is not mistaken for a failure:** Supabase's `edge_logs` `request.headers` struct exposes a fixed set of named header fields (`cf_connecting_ip`, `host`, `user_agent`, `x_client_info`, `referer`, `content_type`, `accept`, `range`, `x_real_ip`, `cf_ipcountry`, `authorization`, …). **Whether `accept_profile` / `content_profile` are among them varies by platform version.** The query above therefore matches on `event_message` (the raw log line), which is version-independent. If your Explorer *does* expose `header.accept_profile` / `header.content_profile`, prefer them — they are exact rather than substring matches.

**Expected baseline — this query will return legitimate rows.** The `billing-webhook` and `public-booking` Edge Functions set `Content-Profile: app` by design. Classify as **legitimate** any row that is a `POST` to `/rest/v1/rpc/billing_*`, `/rest/v1/rpc/public_booking_*`, `/rest/v1/rpc/closure_state_of`, `/rest/v1/rpc/vehicle_limit_of` or `/rest/v1/rpc/vehicle_count_of` **and** carries the service-role `authorization` header. Anything else is a finding.

### 5.4 Columns to export

Export as **CSV**. Retain: `timestamp` (UTC), `id`, `method`, `path`, `status_code`, `cf_connecting_ip`, `x_client_info`, `user_agent`, `cf_ipcountry`, and the request-id / `event_message`.

**Do not export the `authorization` header value.** If JWT-subject attribution is needed, export only the **`sub` claim**, decoded separately and recorded as an opaque identifier. **Never paste a token into a file, a ticket or a chat.**

### 5.5 What to look for

| Observation | Classification |
| --- | --- |
| Any row from §5.2 at all | **Confirmed `app`-schema oracle access.** Record the UTC timestamp, path, status and client IP. |
| §5.3 row, service-role auth, `billing_*` / `public_booking_*` / `closure_state_of` / `vehicle_*` path | **Legitimate** — the known Edge Function path. |
| §5.3 row with a **user** JWT (not service role) | **Confirmed unauthorized activity.** Escalate immediately. |
| HTTP **404** on `/rest/v1/rpc/<oracle>` | Probing against a *closed* schema — reconnaissance. Dates the exposure's **end**. |
| HTTP **200/400/500** on `/rest/v1/rpc/<oracle>` | The schema was **open** at that timestamp. Dates the exposure's **extent**. |
| Query runs, returns zero rows, range fully covered | **No matching events found** — see §11. **Not** an all-clear. |
| Query returns rows only from part of the range | **Logs incomplete** — record the actual covered span. |
| Range rejected / truncated / "no data for this period" | **Logs expired** — record what the platform *did* offer. |

### 5.6 Also worth retrieving while in the dashboard

- **Stripe Dashboard → Developers → Webhooks → delivery attempts**, same range. This is the only source that can answer §9.1 item (b) — whether webhook deliveries *failed* because the `app` schema became unreachable. `billing_webhook_events` cannot record its own unreachability.
- **Supabase Dashboard → Project Settings → API → Exposed schemas.** Screenshot the **current** value. If `app` is listed, the exposure is **live, now**, and this becomes an active incident rather than a historical one.
- **Organization → Audit Logs** (Supabase org-level, retention is longer than project logs). Filter for project-settings changes on `yeklucfthspvejlkffln` around 2026-11-24 and after 2026-12-08. **This is the best remaining chance to establish who changed the exposed-schemas setting and when** — i.e. the unproven cause.

---

## 6. Retention reality — stated plainly

**Supabase log retention is plan-dependent and is measured in days on lower tiers.** Typical published tiers: **Free — 1 day; Pro — 7 days; Team — 28 days; Enterprise — 90 days.** This report does not assert which plan the staging project is on; the owner can read it at Project Settings → Billing.

**Consequence, stated without hedging:**

| Plan | Oldest retrievable on 2026-12-20 | Covers 2026-11-24 → 2026-12-08? |
| --- | --- | --- |
| Free (1 day) | 2026-12-19 | **No** |
| Pro (7 days) | 2026-12-13 | **No** |
| Team (28 days) | 2026-11-22 | **Yes — just barely, and closing daily** |
| Enterprise (90 days) | 2026-09-21 | Yes |

**On any plan below Team, the confirmed exposure window 2026-11-24 → 2026-12-08 is already beyond retention and the gateway evidence is permanently gone.** On Team, the window's start passes out of retention on **2026-12-22** — within two days of this report.

**This must not be read as reassurance. An expired log is an absence of evidence created by a retention policy. It says nothing whatsoever about whether the ten read oracles were called.** See §11.

---

## 7. Live finding made in passing — current staging state

Verified 2026-12-20 14:08 UTC on `yeklucfthspvejlkffln`:

| Check | Result |
| --- | --- |
| Schema `app` exists | yes |
| `has_schema_privilege('anon','app','USAGE')` | **false** |
| **`has_schema_privilege('authenticated','app','USAGE')`** | **TRUE** |
| `has_schema_privilege('service_role','app','USAGE')` | true |
| Table grants in `app` to `anon` / `authenticated` / `service_role` / `PUBLIC` | **none — zero rows.** The `app` surface is purely RPC. |
| SECURITY DEFINER `app` functions EXECUTE-able by `authenticated` | **35** |
| SECURITY DEFINER `app` functions EXECUTE-able by `anon` | **0** |
| `pgrst.db_schemas` readable from `pg_settings` | **null** — the exposed-schema list is PostgREST configuration, **not a database setting, and cannot be read or confirmed from SQL.** It must be read from the dashboard (§5.6). |

This reproduces and confirms §3.1 of `Roadmap/Reports/PEVVY_CORE_SECURITY_ASSESSMENT_20261219.md`: **`authenticated` retains `USAGE ON SCHEMA app`, and the only thing keeping those functions off the HTTP surface is a configuration value, not a privilege.** That remains true today.

**The exposure's current state was not determined.** It cannot be determined from SQL, and determining it by HTTP request would be a live exploit, which C3 forbids. **It is an open question, and §5.6 is how the owner closes it.**

---

## 8. The ten read oracles — impact statement if the logs are gone

Re-verified against `post-20261230-schema.sql` and live `pg_proc`. The risk class is **eleven** functions: one writer plus **ten read oracles**. All require an `authenticated` JWT (none is reachable by `anon`) **and** an unguessable UUID obtained beforehand.

**What a single successful call would have disclosed, per oracle:**

| # | Oracle | Volatility | Disclosure from one call |
| --- | --- | --- | --- |
| 1 | `app.validate_rental_driver_commitments(p_rental_id, p_for_checkout)` | volatile | **Worst case.** Its `RAISE` messages interpolate another tenant's driver `display_name`, rental `reference`, start/end timestamps, `registration_plate`, `make` and `model`. **An error channel cannot be filtered by RLS — a `RAISE` string is not a row.** One call returns named-person PII plus vehicle identity. |
| 2 | `app.rental_deposit_position(p_rental_id)` | stable | **Nine financial columns** for any rental id — deposit held, applied, refundable, outstanding. Cross-tenant financial disclosure. |
| 3 | `app.may_write(p_organization_id)` | stable | One-bit oracle: **is this agency billing-restricted or closing?** Commercially sensitive; enumerable across known org UUIDs. |
| 4 | `app.rental_charges_purge_exempt(p_organization_id)` | stable | One bit of another agency's retention/billing posture. |
| 5 | `app.rental_is_finalized(p_rental_id)` | stable | One bit of another tenant's rental lifecycle state. **Also confirms a guessed rental UUID exists** — an existence oracle. |
| 6 | `app.assignment_lifecycle_engaged(p_rental_id, p_organization_id)` | stable | Confirms whether a rental/org pair is engaged — **binds a rental UUID to an organization UUID**, useful for pivoting. |
| 7 | `app.deposit_applied_to_line(p_line_item_id)` | stable | Deposit application state for an arbitrary line-item id. Financial, low volume. |
| 8 | `app.lock_driver_commitment(p_organization_id, p_customer_id)` | volatile | **Takes a lock.** Confirms existence of an org/customer pair; contention is observable. Mild denial-of-service potential. |
| 9 | `app.report_window(p_organization_id, p_from, p_to)` | stable | Returns another agency's **`currency_code` and `time_zone`** — low consequence, but fingerprints the tenant. |
| 10 | `app.has_second_factor()` | stable | **Identity-derived — returns the caller's own MFA state. No cross-tenant risk at all.** Included for completeness of the class. |

*(The eleventh, `app.assign_invoice_number`, is the writer and is the one the data can answer — see §9.3.)*

**The impact statement, stated as required:** if the gateway logs are gone, then for oracles 1–9 **it is permanently unknowable from the logs whether they were called, how often, or by whom.** The `pg_stat_statements` evidence in §4 narrows this considerably — it found no such call in continuous coverage of the entire confirmed window — but it is a **partial** source (§4.3), and the worst case for oracle 1 is **disclosure of a named individual's personal data to another tenant**, which would carry notification obligations if it occurred.

**Nothing in this report establishes that it did occur. Nothing in this report establishes that it did not.**

---

## 9. Re-verification of the existing incident conclusions

### 9.1 Does the available evidence support or contradict the existing conclusion?

**It supports it, and it strengthens it. It contradicts nothing.**

The prior conclusion (`PEVVY_CORE_SECURITY_ASSESSMENT_20261219.md` §4.1) was: *the exposure was real, the counters show no unauthorized use of `assign_invoice_number`, and the ten read oracles are unknowable without the logs.* Every element re-verified independently here:

- the exposure window is **confirmed and pushed 83 seconds earlier** (§9.2);
- the counter reconciliation **reproduces exactly**, including the false positive (§9.3);
- and the oracle question, previously flagged as unanswerable from the database, is now **partially answered in the negative** from a source the prior assessment did not use (§4).

Two prior items of residual uncertainty remain untouched and are restated so they are not lost:

- **(a)** The end of the exposure window is still unestablished.
- **(b)** `billing_webhook_events` has no `failed` rows, **but a webhook that failed *because* the `app` schema had become unreachable could not have written to that ledger either** — the claim function is reached through the same broken path. **Absence of failure rows is not evidence of no failures.** Only Stripe's own delivery log can answer this (§5.6).

**On one point this report goes further than the prior assessment, and the correction is in the owner's favour: the claim that "reads leave no trace anywhere in the database" is true at row level but false at statement level.** `pg_stat_statements` retained the trace. That is the single most useful finding here.

### 9.2 Exposure window — re-verified, and tightened

Source: `staging-data.sql`, SHA-256 `544fb22d09b10ee574b5caac0ba4f5caec85fb6749fe1ef0be20fd9b59bf25df`, `public.billing_webhook_events`, lines 112–120.

**Eight rows. Exactly as previously reported.**

| # | Event type | `received_at` (UTC) | Result | Attempts |
| --- | --- | --- | --- | --- |
| 1 | `customer.subscription.created` | **2026-11-24 15:48:52.132455** | `applied` | 1 |
| 2 | `checkout.session.completed` | 2026-11-24 15:48:52.541606 | `applied` | 1 |
| 3 | `invoice.paid` | 2026-11-24 15:48:52.174975 | `applied` | 2 |
| 4 | `customer.subscription.updated` | 2026-11-25 00:53:15.304951 | `ignored_unknown_customer` | 1 |
| 5 | `invoice.paid` | 2026-11-25 01:53:55.473791 | `ignored_unknown_customer` | 1 |
| 6 | `customer.subscription.trial_will_end` | 2026-12-05 15:54:23.310788 | `applied` | 1 |
| 7 | `customer.subscription.updated` | 2026-12-08 15:49:09.390931 | `applied` | 1 |
| 8 | `invoice.paid` | **2026-12-08 16:49:27.648895** | `applied` | 1 |

Six `applied`, two `ignored_unknown_customer`, **zero `failed`**, attempts 1 or 2. Reproduces the prior figures exactly.

**Independent corroboration — two unrelated sources agree to the millisecond.** `pg_stat_statements` records `"app"."billing_claim_webhook_event"` first seen at **2026-11-24 15:48:52.133995 UTC**. The ledger's first row was received at **2026-11-24 15:48:52.132455 UTC** — **1.54 ms earlier**. The webhook function received the event and immediately claimed it through the `app` schema. Two independent instruments, never previously cross-checked, agree.

**Window, revised:**

> **`app` was exposed through PostgREST on staging from at or before 2026-11-24 15:47:29.201 UTC until at or after 2026-12-08 16:49:27.649 UTC.**

The start is **83 seconds earlier** than previously established, because `pg_stat_statements` caught `app.closure_state_of` at 15:47:29.201 — before any webhook arrived. This is a hard lower bound. **The true start may still be earlier: `pg_stat_statements` coverage itself begins only 2026-11-17 03:16:37 UTC, and public booking was reportedly working end-to-end on 2026-11-15.**

**The end of the window remains unestablished.** No available source dates it.

### 9.3 Invoice counter reconciliation — re-verified, scoped correctly

Scoped strictly to `public.rental_invoices` (dump lines 1114–1205), as directed.

| Agency | `invoice_number_next` | `credit_note_next` | `rental_reference_next` |
| --- | --- | --- | --- |
| Tenant A (`489f43f8-…`) | **54** | **36** | 42 |
| `1d4574ce-…` | 1 | 1 | 1 |
| `ec40765c-…` | 1 | 1 | 1 |
| `96992360-…` | 1 | 1 | 1 |

`public.rental_invoices` holds **88 rows**. Distinct document numbers within that table:

- **53 `INV-` numbers: `INV-00001` … `INV-00053`, consecutive, no gaps.** Counter sits at 54 — **exactly one above the highest consumed.**
- **35 `CRN-` numbers: `CRN-00001` … `CRN-00035`, consecutive, no gaps.** Counter sits at 36 — **exactly one above the highest consumed.**

`app.assign_invoice_number` increments unconditionally, so **any** call leaves a gap. **No gap exists in either sequence. Nothing burned a number without producing a document.** The three other agencies — the obvious cross-tenant targets — are untouched at 1.

**The false 54th value is confirmed and excluded.** A naive grep across the whole dump returns **54** distinct `INV-#####` values. The extra one is **`INV-09111`**, at `staging-data.sql` line **566**, in **`public.expenses`** — a supplier's invoice reference typed by a user on a `CLEANING` expense (2,000 minor units, USD, dated 2026-12-19, payment method `card`). **It is not a Pevvy document number and does not indicate a burned counter.** Confirmed by locating the enclosing `INSERT` block header for that line.

*(A second source of apparent duplicates was also checked and cleared: `public.customer_messages` quotes `INV-` numbers in message bodies. Every value there is a duplicate of one of the 53 legitimate numbers; it contributes no new value.)*

### 9.4 Other audit surfaces in and near the window

| Surface | Rows | Bearing on the question |
| --- | --- | --- |
| `public.security_events` | **3** | All `factor_enrolled` / `{"factor_type":"totp"}`, dated 2026-11-21 03:50:22, 2026-11-21 03:54:21 and **2026-11-27 19:57:45** (the last is inside the window). **TOTP enrolment only. Nothing bearing on `app`-schema access.** |
| **`auth.audit_log_entries`** | **0** | **EMPTY.** GoTrue auth audit logging is disabled or has been purged. **This is "logs unavailable", not "no authentications occurred" — sign-ins demonstrably happened in this period.** A material gap: this surface would otherwise have shown which accounts were active during the window. |
| `public.billing_events` | 8 | Mirrors the webhook ledger. No additional signal. |
| `public.account_closure_events` | 0 | Empty. |
| `app.assignment_feature_activation_events` | 0 | Empty. |
| `public.organization_team_events` | 2 | Nothing in-window bearing on schema access. |
| `public.notification_events` / `_recipients` | 4 / 4 | Nothing bearing on schema access. |
| `public.expense_change_events`, `public.financing_change_events` | 0 | Empty. |

---

## 10. Evidence handling

- **No raw customer data, authentication header, JWT, API key, service-role credential, personal identifier or unredacted payload is recorded in this report or committed to the repository.**
- All UUIDs, Stripe object identifiers and customer fields encountered during analysis were redacted at the point of extraction.
- `pg_stat_statements` query text is **normalized by PostgreSQL** — literals are replaced with `$n` placeholders — so it contains no customer data by construction.
- Organization UUID prefixes appear in §9.3 only in the abbreviated form already published in the prior assessment, for cross-report reconciliation.

**Preserved export (outside the repository, session scratchpad):**

| File | SHA-256 |
| --- | --- |
| `C:\Users\Oni\AppData\Local\Temp\claude\23ee9259afd0df44\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\scratchpad\c3-evidence\pgss-app-references-20261220.json` | `cb7154bc46371d52197ab95205221d199addb764c47a1292340e06ad822de570` |
| `C:\Users\Oni\AppData\Local\Temp\claude\23ee9259afd0df44\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\scratchpad\c3-evidence\pgss-coverage-20261220.json` | `7bbababc092fc9b458ee3bff9f72e444d294a174b37b3a2d537278547882a410` |

Input dump re-verified in this execution:

| File | SHA-256 |
| --- | --- |
| `C:\Users\Oni\AppData\Local\Temp\claude\23ee9259afd0df44\19f5c3c7-6dbc-44d8-bf04-9c74c9577cd8\scratchpad\staging-data.sql` | `544fb22d09b10ee574b5caac0ba4f5caec85fb6749fe1ef0be20fd9b59bf25df` |

**The scratchpad is session-scoped and is cleared by reboot or routine cleanup. If these exports are to be retained as incident evidence, the owner must copy them somewhere durable — outside the repository — before this session ends.**

---

## 11. Classification of the current evidential position

Using the required categories, kept strictly apart:

| Category | Applies to |
| --- | --- |
| **Confirmed access** | **YES — legitimate only.** `service_role` accessed 15 `app`-schema objects via PostgREST between 2026-11-24 15:47:29 UTC and 2026-12-05 15:54:24 UTC. Attributable to the `billing-webhook` and `public-booking` Edge Functions. **Also confirms the exposure was real and live.** |
| **Confirmed unauthorized activity** | **NONE FOUND.** No evidence of unauthorized access was found in any source available to this execution. **This is not a finding of absence.** |
| **No matching events found** | **YES — in `pg_stat_statements` only.** Zero schema-qualified `"app"."<oracle>"` statements for any of the eleven risk-class functions, under any role, across continuous coverage 2026-11-17 03:16:37 UTC → 2026-12-20 14:13 UTC. **Partial source — see "Logs incomplete".** |
| **Logs unavailable** | **YES — the API gateway log.** Not retrieved. CLI 2.114.0 exposes no log retrieval; the Management API path was not taken for credential-handling and production-blast-radius reasons (§2.2). **Owner-retrievable per §5.** |
| **Logs expired** | **PROBABLE, UNCONFIRMED.** On any plan below Team, the confirmed window is already past retention (§6). **Not yet verified — the owner must look before concluding it.** |
| **Logs incomplete** | **YES.** (a) `pg_stat_statements` `dealloc = 10` — entries evicted, low-use entries first. (b) Coverage starts 2026-11-17; anything earlier is uncovered. (c) No last-call timestamp — the window's end is undatable. (d) **`auth.audit_log_entries` is empty** — the authentication audit surface is unavailable entirely. |
| **Activity that cannot be classified** | **YES.** (a) When and by whom `app` was added to, and removed from, the exposed-schema list — unproven; `supabase config push` remains a hypothesis, not a confirmed cause. (b) Whether any webhook delivery *failed* because `app` became unreachable — `billing_webhook_events` cannot record its own unreachability; only Stripe's delivery log can answer. (c) Whether `app` is exposed **right now** — not determinable from SQL, and determining it by HTTP would be a live exploit. |

### The distinction, stated once more and without qualification

**An empty or expired log result is not evidence that exploitation never occurred.**

**The `pg_stat_statements` negative in §4 is the strongest evidence available and it is genuinely reassuring — but it is a partial source, and it cannot see reconnaissance, cannot name an actor, and cannot see before 2026-11-17.**

**The prior programme evidence speaks only to `app.assign_invoice_number`'s counters. It says nothing about reads.**

**No all-clear is issued by this report.**

---

## 12. Verified facts

1. Supabase CLI 2.114.0 provides **no** log/analytics retrieval. The API gateway log was **not retrieved**.
2. `pg_stat_statements` 1.11 on staging: reset **2026-11-17 03:16:37 UTC**, 4,784/5,000 entries, `track = top`, **`dealloc = 10`**.
3. **15** `app`-schema PostgREST statements on record; **all `service_role`**; first **2026-11-24 15:47:29.201 UTC**.
4. **0** `app`-schema statements for `anon` (7 tracked) and `authenticated` (476 tracked).
5. **0** schema-qualified `"app"."<fn>"` statements for any of the **eleven** risk-class functions, under any role.
6. The detection method is **validated by positive control** on the same instance (§3.2).
7. `public.billing_webhook_events`: **8 rows**, 2026-11-24 15:48:52.132 → 2026-12-08 16:49:27.649 UTC, 6 `applied` / 2 `ignored_unknown_customer` / **0 `failed`**, attempts 1–2.
8. The two sources agree to **1.54 ms** on the window's opening.
9. `public.rental_invoices`: 88 rows; **53 `INV-`, consecutive, no gaps**; **35 `CRN-`, consecutive, no gaps**; counters 54 / 36 — **exactly one above highest consumed**.
10. `INV-09111` is in **`public.expenses`** (line 566), a supplier reference — **not** a Pevvy document number.
11. Three other agencies' counters are **untouched at 1**.
12. `authenticated` **retains `USAGE ON SCHEMA app`** on staging today; `anon` does not.
13. **No table grants** exist in `app` to `anon`/`authenticated`/`service_role`/`PUBLIC`. **35** SECURITY DEFINER `app` functions are EXECUTE-able by `authenticated`; **0** by `anon`.
14. **Ten of the eleven** risk-class functions have **no `public` namesake** — any `/rest/v1/rpc/<name>` request to them is necessarily an `app`-schema call.
15. `public.security_events` holds **3** rows, all TOTP enrolments. **`auth.audit_log_entries` is empty.**

## 13. Inferences — labelled as inferences, not facts

1. **Inference (high confidence):** the ten read oracles were **not** called through PostgREST by a signed-in user between 2026-11-17 and 2026-12-20. *Basis:* §4 negative plus the §3.2 positive control. *Weakness:* `dealloc = 10` preferentially evicts single-call entries.
2. **Inference (high confidence):** the 15 `service_role` entries are the `billing-webhook` and `public-booking` Edge Functions, not an actor holding a leaked service key. *Basis:* function names, timing coincidence with the ledger, call counts matching event counts. *Weakness:* a service-key holder would be indistinguishable by this method.
3. **Inference (moderate confidence):** exposure began **before** 2026-11-24 15:47:29 UTC. *Basis:* public booking reportedly working 2026-11-15. *Not verified here.*
4. **Inference (moderate confidence):** an `anon`-only attacker could not have called any oracle, since `anon` holds EXECUTE on **zero** `app` functions. **A valid signed-in account was a prerequisite.** This narrows the threat model materially.
5. **Not inferred, and must not be:** that production was ever similarly exposed. **Production was not examined. Nothing here may be read across to it.**

## 14. Outstanding blockers

| # | Blocker | Owner action |
| --- | --- | --- |
| B1 | API gateway log not retrievable by this agent | §5.1–5.5 — owner, dashboard, **urgent** |
| B2 | Retention status unknown; probably already expired | §6 — read the plan, then §5 |
| B3 | Current exposure state undeterminable from SQL | §5.6 — screenshot Exposed schemas |
| B4 | Cause unproven — who changed the setting, when | §5.6 — Organization Audit Logs |
| B5 | Webhook-failure question unanswerable from the ledger | §5.6 — Stripe delivery log |
| B6 | `auth.audit_log_entries` empty — auth audit surface gone | Consider enabling; not recoverable retrospectively |
| B7 | Production never examined | Separate authorization required |

## 15. Remaining risk

| Risk | Level | Note |
| --- | --- | --- |
| Undetected cross-tenant read of oracle 1 (named-person PII via `RAISE`) | **Low but not eliminated** | Would carry notification obligations. §4 found nothing; §4.3 says why that is not conclusive. |
| Undetected cross-tenant financial read (oracle 2) | **Low but not eliminated** | Same basis. |
| Forensic window closing permanently | **HIGH — time-critical** | On Team plan, the window's start leaves retention **2026-12-22**. |
| `authenticated` retains `USAGE ON SCHEMA app`; one config value is the only control | **HIGH — structural, live** | A dashboard change re-opens 35 SECURITY DEFINER functions. |
| Cause unknown, so recurrence is not prevented | **MEDIUM** | B4. |
| Production status unknown | **UNASSESSED** | Must not be inferred from staging. |

## 16. Exact next action

**Within 24 hours, before 2026-12-22, the owner — not an agent — performs §5.1 through §5.5 against staging `yeklucfthspvejlkffln`, and §5.6.**

Record for each query, in this order: **(a)** the actual date range the platform offered; **(b)** row count returned; **(c)** the CSV export and its SHA-256; **(d)** the classification from §5.5 — *no matching events found* / *logs expired* / *logs incomplete* / *confirmed access* / *confirmed unauthorized activity* / *cannot be classified*. **Do not collapse these.**

**If the range is refused or returns nothing, record "logs expired — confirmed" with the platform's stated limit, and stop. Do not record "no evidence of exploitation".**

Append the outcome to this report as §17. **Until that section exists, the C3 evidential position is: gateway log not retrieved; a partial independent source found no oracle access; no all-clear issued.**

---

*Report ends. Produced 2026-12-20 14:14:04 UTC. Staging only. No production access. No source, migration, configuration or schema was modified. No deployment performed. No state-changing command executed.*

---

## 17. 2026-12-21 — owner-supplied supplementary Edge exports and current private-schema verification

This addendum supplements the historical report. It does not retroactively fill the missing November 24–December 8 gateway-log coverage or issue a forensic all-clear.

### 17.1 Owner-supplied files preserved outside Git

Two JSON exports were found in the restricted evidence directory `E:\pevvy-evidence\20261220_CORE_SECURITY_STABILIZATION\`. Raw files remain outside Git and were not copied into this report repository.

| File | Rows | SHA-256 |
|---|---:|---|
| `owner-export-edge-logs-A-20261220.json` | 500 | `cf31f5bc4942dbd8becb716768f397d322f5008b7ca6414a0d6f7f2b1a883439` |
| `owner-export-edge-logs-B-20261220.json` | 500 | `a15044e012b259bb71a431670257c6ab5a19dc0ef83028858cd73c20a718fbcd` |

The exports contain 984 `edge` rows and 16 `postgres` rows. Their raw timestamp fields span `2026-12-20T13:16:16` through `2026-12-20T15:01:22`; no timezone suffix is present, so this report does not assign UTC to those raw values. Aggregate HTTP statuses are 982 × 200 and 2 × 406; the 16 Postgres rows use SQLSTATE `00000`. The two exported 406 rows have the same event ID (`8ad1fc50-6986-4beb-930a-5d6f3d6fe9e8`), so they represent one unique event duplicated across the exports, not two independent events. Both are POSTs to `/rest/v1/rpc/vehicle_count_of` at the same recorded timestamp. They contain no nested log detail or authenticated-user identity. The export does not include request headers, so these two 406s cannot be attributed to an `app` schema profile request.

Across the two 500-row files, 1,000 exported rows contain 516 unique event IDs and 484 overlapping duplicate rows. These are a bounded supplementary export, not the full historical query requested in §5. Their timestamps do not cover the confirmed exposure window in §4. They cannot establish who accessed the exposed schema, whether failed probes occurred in that historical window, or when the exposure began or ended. The earlier `pg_stat_statements` eviction and role-attribution limitations remain.

### 17.2 Current API-level private-schema check

At approximately **2026-12-21 03:08 UTC**, read-only GET requests used the project-scoped public anonymous key against staging project `yeklucfthspvejlkffln`:

| Profile | Result | Meaning |
|---|---|---|
| `public` | HTTP 401 / `42501`, expected permission denial on the zero-row `organizations` probe | Data API is responding; anonymous table access remains denied |
| `app` | HTTP 406 / `PGRST106`: “Only the following schemas are exposed: public” | `app` is not exposed through PostgREST |
| `graphql_public` | HTTP 406 / `PGRST106`: same exposed-schema response | `graphql_public` is not exposed through PostgREST |

Fresh read-only database inspection at 03:09 UTC confirms `app` exists; `authenticated` has schema `USAGE`, while `anon` does not. `authenticated` can execute 35 SECURITY DEFINER functions in `app`; `anon` can execute none. The app schema has no table read/write grants to those roles in the checked relation set. The present API boundary is therefore **configuration-dependent**: the live Data API exposes `public` only, while authenticated still has schema usage and function execution privileges inside the database. Keep `app` unexposed. This is not a broader database privilege all-clear.

The current C1 function remains `SECURITY DEFINER`, owned by `postgres`, with pinned empty search path; authenticated EXECUTE remains granted and anon EXECUTE denied. Its body lacks the certified caller identity/tenant, role/MFA and billing predicates. C1 remains necessary and separately authorized subject to recovery and release gates.

### 17.3 Disposition

- Current `app`/`graphql_public` PostgREST exposure: **independently verified absent** at the time above.
- Historical access during the confirmed exposure window: **not fully determined**.
- Supplementary exports: **received and summarized**, but bounded and missing headers/details needed to attribute the one unique 406 event.
- Forensic all-clear: **not issued**.
- Production database/API: **not queried** as part of these checks. Separately, a project-list Management API command in the C1 preflight returned organization-level metadata for multiple projects, including production metadata; no production project-specific command or mutation was performed. This was outside the intended staging-only selection boundary and is disclosed in the C1 release report.

The earlier §14 B3 current-exposure question is superseded for the current staging API posture by §17.2. Historical gateway coverage, audit-cause attribution, webhook delivery outcomes from Stripe's own dashboard, and production posture remain outside what this evidence establishes.

