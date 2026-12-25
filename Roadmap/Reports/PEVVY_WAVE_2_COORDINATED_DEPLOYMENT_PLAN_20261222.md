# Wave 2 Coordinated Deployment Plan

> ## ⚠ SUPERSEDED FOR THE EXECUTION SEQUENCE - 2026-12-25
>
> The controlled deployment sequence, the restoration order, the preflight gate status and the
> proposed maintenance window now live in
> **`PEVVY_WAVE_2_EXECUTION_DIRECTIVE_20261225.md`**, which resolves the interaction between the
> replacement `public-booking` function and Data API availability. Where this document and that one
> differ on ordering, **that one is authoritative**.
>
> Candidates are unchanged: `a8335dec726c4915335d4735a4967beea394fe7b` and
> `533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`. The Wave 2 boundary is still **220 to 233, exactly
> thirteen migrations**; the financial remediation `36d523de5044af2524d96acd9c5fb2b07829cc1c`
> (234 migrations) is **excluded**.

# ⚠ CURRENT WAVE 2 RELEASE FACTS - READ FIRST (2026-12-24, second revision)

**Instructions elsewhere in this plan are obsolete where they conflict with this block.** This
block itself replaces the first revision, whose candidate identities and migration counts were
superseded by the corrections of 2026-12-24.

|                                          |                                                                                                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Certified application successor**      | **`a8335dec726c4915335d4735a4967beea394fe7b`** on `integration/wave2-successor` - tree `f1c31ddb7bf6f207a90822ec7572f41fd09c2cc9`, **233 migrations**, **323 files / 6,512 tests**, exact-SHA CI **11/11** (run 51676375340)        |
| **Certified maintenance-gate successor** | **`533bd66ec7c10ff84972b7bb6fdedb83cfa8ab3d`** on `integration/wave2-gate-successor` - tree `ed1e8accf94e2e6de3cf84e0a972b6d5cfc5e04c`, **324 files / 6,514 tests**, exact-SHA CI **11/11** (run 51676486929)                       |
| **Migration boundary**                   | Staging stands at **220 applied**. Wave 2 applies the **220 to 233** set: **thirteen** migrations, `20270103100000` through `20270113110000`. Per-file checksums and characteristics: `PEVVY_WAVE_2_MIGRATION_MANIFEST_20261224.md` |
| **Frontend artifact**                    | 226 files, SHA-256 `8a20146777b83cfba4839d7f6c42742a2111d6d0ef3b4417154fe3dddfa5c7cf` - **identical on both successors**, which is what proves the gate changes nothing in the browser bundle                                       |
| **Wave 1 prerequisite**                  | Deployed to staging 2026-12-24 at `8fcc1aca481f5c697229f3020550224a174f1434` and **formally accepted by the owner (decision D-1)**                                                                                                  |

## Superseded identities - do not deploy or build from any of these

| Commit                                                                                  | Why it is withdrawn                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `1909b4a20d1a76932edc2a5031120c5c7169d2f7`                                              | Previous Wave 2 candidate. **Owner declined it (decision D-6).** 231 migrations, 314/6312 - both figures now wrong                                                                                           |
| `70c10c405c6145308d46deebac10dcb2d6ebb5d4`                                              | Gate built on that declined candidate                                                                                                                                                                        |
| `a118c9a84d88b7f8cfcbf6534807a8a9be404080` / `fce789df72546223d17aa7bd41e3c058831bebd1` | Measurement-run ancestors. Their CI runs (51616198495, 51616244276) **failed inventory reconciliation by design** and are preserved as evidence. **They were never green and must not be described as such** |
| `5d66f04d180ffa8106ad50f36e1cfc8e87634e88` / `467542d149a006466558b6f7adc147ff16a33f0d` | Green at 322/6503 and 323/6505, but superseded by the independent-review corrections                                                                                                                         |
| `5bcc1006...` on `codex/wave2-public-booking-maintenance-gate`                          | Wrong lineage, CI **FAILED** 9/11                                                                                                                                                                            |

**Gating, unchanged:** Wave 2 remains undeployed and requires **separate explicit Wave 2 release
authorization naming both exact SHAs**. Wave 1 acceptance does not transfer.

## Three properties that govern sequencing

1. **The maintenance gate is not a runtime switch.** It replaces the public booking entrypoint
   wholesale, and the only way off it is deploying the real function over it.
2. **Its Edge runtime registration and gateway CORS behaviour remain unverified.** A live 503 with
   `Retry-After` must be observed **from the real endpoint before any Wave 2 database mutation**,
   because `20270109100000_wave2_public_booking_wrapper_contract.sql` performs a bare
   `drop function` on the 9-argument wrapper that the currently deployed function still calls.
3. **The gate branch must never be promoted to the staging application branch.** It is a descendant
   of the application successor, so **a fast-forward from `staging` would succeed silently** and
   leave public booking permanently at 503. The gate tree carries
   `DO-NOT-PROMOTE-THIS-BRANCH.md` for exactly this reason.

> **Recovery rule, from the correction recorded in the authorization package:** if gate deployment
> or verification fails, redeploy the **Wave 1** function archived at `8fcc1aca`. **Never deploy the
> Wave 2 eleven-argument function against the Wave 1 database**, including as recovery.

## The gate is the LAST thing removed - corrected ordering

An earlier revision of this plan removed the maintenance gate immediately after deploying the Edge
Functions, **before** the frontend was promoted. That would have reopened public booking to real
visitors while the bundle Hostinger was still serving was the Wave 1 one.

**The gate stays effective until all five of these hold, in order:**

|     | Condition                                                                                                                                                                        |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | All **thirteen** migrations applied and verified; live ledger reads **233**                                                                                                      |
| 2   | **`customer-phone-identity` deployed and verified** ACTIVE with `verify_jwt = true`                                                                                              |
| 3   | The **exact application successor** promoted: `origin/staging` reads `a8335dec726c4915335d4735a4967beea394fe7b`                                                                  |
| 4   | **Hostinger has completed its rebuild from the branch** (a local chunk name is not evidence)                                                                                     |
| 5   | **Served frontend and staging configuration verified** - Wave 2 content present by string, assets served as JavaScript not the SPA fallback, Data API exposing **`public` only** |

Only then is the real `public-booking` function deployed over the gate. That deployment **is** the
reopening; there is no switch.

## ⚠ CORRECTION, 2026-12-25 - the containment claim below was wrong

An earlier revision of this document said Edge Functions "bypass PostgREST entirely" because they
hold the service role, and concluded Data API isolation could not contain them. **Verified against
the code: that is false.** All eleven Edge Functions use `jsr:@supabase/supabase-js@2`
`createClient(SUPABASE_URL, SERVICE_ROLE_KEY)` and reach the database only through `.from()` and
`.rpc()`, which are **HTTP calls to PostgREST**. **No function imports a PostgreSQL driver.** The
service-role key bypasses **RLS**, not PostgREST.

**Disabling the Data API therefore does stop every Edge Function's database reads and writes.**

What it does **not** cover, and what still needs its own control: **direct PostgreSQL connections**
(the database CIDR is `0.0.0.0/0` with SSL enforcement off - that part of the original claim
stands), **Storage** (`public-booking` fetches signed URLs; no database write), and **Auth/GoTrue**
(`mfa-reset` uses `auth.admin`).

Authoritative detail: `PEVVY_WAVE_2_EXECUTION_DIRECTIVE_20261225.md` §7.1.

## Data API isolation is NOT containment (SUPERSEDED - see the correction above)

**Verified on staging, 2026-12-24, read-only:**

| Path                                    | Status                                           |
| --------------------------------------- | ------------------------------------------------ |
| Database network restriction            | **`0.0.0.0/0` and `::/0`** - open to the world   |
| SSL enforcement on the database         | **off**                                          |
| Edge Functions holding the service role | **7 deployed**, all bypassing PostgREST entirely |

Turning the Data API off stops PostgREST and **nothing else**. Containment during the window means,
separately and all at once: Data API isolation, the gate answering 503 on the public surface, no
unsequenced Edge Function deployment, and a drained-connection check before the migrations. Record
each one on its own; never let one stand in for another.

The authoritative step-by-step sequence is section 7 of
`PEVVY_WAVE_2_FINAL_RELEASE_AUTHORIZATION_PACKAGE_20261224.md`, which supersedes the historical
sequence below.

--- | --- |
| **Certified Wave 2 candidate** | **`1909b4a20d1a76932edc2a5031120c5c7169d2f7`** — tree `617d3ba2adfb66fbe0117bd37c86dd3276c1dcbe`, 231 migrations, 314 files / 6312 tests, exact-SHA CI **11/11** (run 51497478550) |
| **Migration boundary** | Staging now stands at **220 applied** following the Wave 1 release of 2026-12-24. Wave 2 therefore applies the **220 → 231** set: the eleven `20270103100000` … `20270112100000` migrations |
| **Maintenance gate** | **`70c10c405c6145308d46deebac10dcb2d6ebb5d4`** on `integration/wave2-maintenance-gate`, built on `1909b4a`, baseline 315/6314, exact-SHA CI **11/11** (run 51502760925) |
| **Superseded gate commit** | `5bcc1006…` on `codex/wave2-public-booking-maintenance-gate` — wrong lineage, CI **FAILED** 9/11. **Do not deploy or build from it.** |
| **Wave 1 prerequisite** | Deployed to staging 2026-12-24 at `8fcc1aca481f5c697229f3020550224a174f1434`. **Owner acceptance NOT yet given** |

**Gating, unchanged:** Wave 2 remains undeployed and requires formal Wave 1 owner acceptance plus
separate explicit Wave 2 release authorization.

**Two properties that govern sequencing:** the maintenance gate is **not a runtime switch** — it
replaces the public booking entrypoint wholesale, and the only way off it is deploying the real
function over it; and its **Edge runtime registration and gateway CORS behaviour remain unverified**,
so a live 503 with `Retry-After` must be observed from the real endpoint **before any Wave 2
database mutation**, because `20270109100000_wave2_public_booking_wrapper_contract.sql` drops the
old public wrapper that the currently deployed function still calls.

---

**Date:** 2026-12-22  
**Candidate:** `a1279822a1aa8a7330ccb4cee05a528431f0cbaa` (`integration/wave2-final-certification`)  
**Status:** Exact-SHA certified; not deployed. This is a read-only deployment-sequencing plan, not a release authorization.

## Certified source and migration boundary

Wave 2 descends from corrected Wave 1 `476f6e1ab2cd1bfd436d03b000722ce2993398fa`; the expected current staging source is `2c4def5666582f2edd61794f0aa58e9091ddb796`. Exact-SHA GitHub Verify run `51091730008` passed 11/11 jobs: 311/311 canonical files, 6,291/6,291 tests, inventory guard, 229-migration disposable native PostgreSQL replay, 11/11 native concurrency files / 86/86 tests, static analysis and formatting, and guarded build of 226 files with content SHA-256 `efd7eef33cbee2a64ba8304497dafadb477143dcf25feb9943dcad44626f9ea4`.

The live database remains at 216. Wave 1 contributes two migrations, then Wave 2 contributes 11, ending at 229. Exact hashes:

| Order | Migration                                                    | SHA-256                                                            |
| ----: | ------------------------------------------------------------ | ------------------------------------------------------------------ |
|     1 | `20270101100000_wave1_deposit_integrity.sql`                 | `2CEC8831B9C4CF1AB277238049E2892400C35D53D64A8497579BB553373BB996` |
|     2 | `20270102100000_wave1_nested_derived_guard.sql`              | `B938AFA79D688C590E3FBD5B05F97C84CDC39B8D0F74111E1A1D017256991AD1` |
|     3 | `20270103100000_wave2_deposit_policy.sql`                    | `F724AD7C80CC92BB4C195B2E8635795E7B2A3CD0BCF98252BBA2283E3EE19C6B` |
|     4 | `20270104100000_wave2_customer_eligibility.sql`              | `CD5A6C999169DA3CE5D09E5CF8DDB61228124A18517FF8793E3F7F5AEF077BDB` |
|     5 | `20270105100000_wave2_phone_identity.sql`                    | `8AFA439446F5063D3771BC0B574E440B83EA0411D6EA29E4C71607D6363A8AB3` |
|     6 | `20270106100000_wave2_customer_phone_server_boundary.sql`    | `1F5D1B6C83D1F2673101C63885C004A07FBB1C39E9982647AA9A44A7A9E50B4A` |
|     7 | `20270106150000_wave2_booking_lead_phone_boundary.sql`       | `61D7E4E52113A1E0332AFBF59B702DC2A7D05274D3B93E56024E2CAA1868686C` |
|     8 | `20270107100000_wave2_booking_conversion.sql`                | `79DC50E912263DA84B3D61CA93584B5398BF38C2C9D836D07F8278FA58726287` |
|     9 | `20270108100000_wave2_deposit_draft_guard_compatibility.sql` | `10C9613E2FB4B5642D316215653D5AEEC3D9F58F061CA045723FDDC4B984E714` |
|    10 | `20270109100000_wave2_public_booking_wrapper_contract.sql`   | `92861FBDA7290B3E48EBDDF6C016C4A2D2F4FAA3D75C14558C30762B191BB04E` |
|    11 | `20270110100000_wave2_legacy_customer_import_policy.sql`     | `17EDD5251D00112D834F76754FAC3A853694A1D9005FF81340113398528A54A4` |
|    12 | `20270111100000_wave2_eligibility_billing_gate.sql`          | `F18D7FDE6C7149F9712C557D53688CE1B5DE97CCF1BBDF94929049131978CB8D` |
|    13 | `20270112100000_wave2_eligibility_closure_guard.sql`         | `CB1D1447001E72710BCF33322C9D11AA4D060D1E47591915D36734FB658D5021` |

## Deployed function observations

The current read-only function inventory returned seven active functions. Relevant deployed records:

| Slug                | Version | `verify_jwt` | Observed source digest / note                                                                                              |
| ------------------- | ------: | -----------: | -------------------------------------------------------------------------------------------------------------------------- |
| `public-booking`    |       3 |        false | `d994c7acf875fbc6d392fd4325334911e73432659646c7615abbd7d1e004812e`; old 9-argument RPC caller                              |
| `billing-webhook`   |       4 |        false | `f84cffd4fbe3dc1d40bf1a6b64369649efc27c9a8f924ff64a291a951b128b20`; separate high-severity remediation, not part of Wave 2 |
| `billing`           |       7 |         true | Existing deployment, no Wave 2 function change                                                                             |
| `customer-messages` |       2 |        false | Existing deployment, no Wave 2 function change                                                                             |
| `pricing`           |       6 |        false | Existing deployment, no Wave 2 function change                                                                             |
| `team-invitations`  |       2 |        false | Existing deployment, no Wave 2 function change                                                                             |
| `mfa-reset`         |       3 |         true | Existing deployment, no Wave 2 function change                                                                             |

Wave 2 adds `customer-phone-identity` (default JWT verification applies; the local configuration has no explicit function section) and replaces the `public-booking` implementation. Wave 2's public-booking remains public (`verify_jwt=false`) by design. Deployment of Edge Functions is not included in the Hostinger frontend build or the GitHub Verify workflow. No Edge Function was deployed during this work.

## Compatibility matrix

| Frontend | Database     | Outcome                                                                                                                                                                                             |
| -------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wave 1   | Wave 1 (218) | Compatible; exact Wave 1 candidate is certified for this pair                                                                                                                                       |
| Wave 1   | Wave 2 (229) | Incompatible. Wave 2 revokes authenticated direct customer inserts and removes the old 9-argument public-booking wrapper. Stale Wave 1 sessions can fail customer creation and public booking calls |
| Wave 2   | Wave 1 (218) | Incompatible. Wave 2 frontend expects the phone identity RPC/new customer boundary and new public-booking RPC/schema contract not installed in Wave 1 DB                                            |
| Wave 2   | Wave 2 (229) | Intended compatible candidate pair; automated exact-candidate certification passed. Authenticated integrated browser acceptance remains outstanding                                                 |

| Public-booking function                                                                 | Wave 1 DB (218)                      | Wave 2 DB (229)                            |
| --------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------ |
| Deployed old function v3, 9-argument RPC                                                | Compatible                           | Incompatible after wrapper replacement     |
| Certified Wave 2 function, 11-argument RPC                                              | Incompatible before Wave 2 migration | Intended compatible after Wave 2 migration |
| Temporary maintenance gate (local candidate `5bcc100630191ee428cccfd135ba8c630f707bbb`) | Safe 503 / no DB calls               | Safe 503 / no DB calls                     |

The Wave 2 wrapper migration explicitly drops the old public wrapper. The phone/customer migrations add a stricter phone invariant and revoke authenticated direct insert; Wave 2's frontend uses the new phone-identity function for interactive customer writes and preserves the approved import RPC path. Billing function contracts are unchanged, but billing remains independently high severity because of existing webhook failures.

## Disposable rehearsal

A PGlite contract rehearsal replayed the repository chain at 216, Wave 1 at 218, and Wave 2 at 229, with synthetic data only. It confirmed:

- At 216 and 218, the old 9-argument booking wrapper exists and the 11-argument wrapper / phone-identity RPC are absent; authenticated direct customer insert remains available under the old contract.
- At 229, the old wrapper is absent, the 11-argument wrapper and phone-identity RPC exist, and direct authenticated customer insert is denied.

This confirms the intermediate incompatibility structurally. It is not native PostgreSQL, Edge runtime, authenticated browser, or production-like external integration evidence. The exact candidate CI has native PostgreSQL database and concurrency evidence, but not integrated authenticated browser UAT. Local Docker is unavailable, and no staging mutation was performed.

## Coordinated rollout sequence (proposal only)

1. **Separate owner authorization for Wave 1.** Complete fresh recovery, writer, scheduler, Stripe and Hostinger preflight. Isolate Data API, drain, apply only the two Wave 1 migrations, verify 218, promote exact Wave 1 source, verify Hostinger, then restore. Stop for owner Wave 1 UAT. Do not continue automatically.
2. **Separate owner authorization for Wave 2 after Wave 1 acceptance/authorization.** Obtain a fresh suitable backup and release window. Establish all writer and external-effect controls. Keep API exposure, Auth settings and other controls unchanged except approved temporary isolation.
3. **Before touching Wave 2 migrations, deploy the temporary public-booking maintenance gate** to the existing `public-booking` slug. It returns 503 with `Retry-After` for non-OPTIONS calls, answers CORS preflight without DB access, and has no DB/network/environment dependency. Verify active version/digest and that public requests are being refused. `verify_jwt=true` alone is insufficient for a public endpoint because a public API key may satisfy gateway JWT verification.
4. Turn off Data API only after identity/control confirmation and effective barriers. Drain in-flight requests for >400 seconds with interval database activity checks. Confirm direct database/service-role writers, scheduled processes, Edge Function callers and external integrations are contained. Data API OFF alone does not stop Edge Function or direct PostgreSQL writers.
5. Apply Wave 1 remainder only if not already present, then the 11 Wave 2 migrations in the order above. Verify all 229 and schema/grants/RLS/function contracts before code restoration.
6. Deploy `customer-phone-identity` and the exact certified Wave 2 `public-booking` function. Preserve `verify_jwt=true` for customer-phone identity and `verify_jwt=false` for the public endpoint. Verify source identity, JWT mode, RPC contracts and safe public-booking behavior while API isolation remains effective. Do not deploy unrelated Edge Functions.
7. Promote exact Wave 2 source through the approved non-force staging procedure, verify full remote SHA and Hostinger completion/served assets. Ensure the hosted frontend references the approved staging project. Restore Data API with only `public` exposed, private `app` and `graphql_public` unexposed; keep sign-up and anonymous sign-in disabled.
8. Restore only specifically paused schedulers/controls. Independently verify API/Auth/Storage as permitted, public request and conversion paths, phone identity, checkout/deposit/eligibility paths, indexing restrictions, migration parity and absence of queued/competing side effects. Then stop for the Wave 2 authenticated owner UAT.

The shortest safe rollout cannot omit the public function gate, because the endpoint is public and its old RPC contract is removed. Browser-held old clients also matter: API isolation prevents their REST writes during the schema transition; after restoration, stale client failures must be checked and the new source must be verified. No broad API-key rotation or schema exposure is proposed. Supabase documents the gateway authorization-header behavior and deploy procedure separately ([authorization headers](https://supabase.com/docs/guides/functions/auth-headers), [deploying Edge Functions](https://supabase.com/docs/guides/functions/deploy)); the public function remains intentionally unauthenticated at the application level, so a temporary `verify_jwt` flip is not treated as the maintenance control.

## Temporary maintenance gate evidence

Because the only otherwise proposed pause was JWT enforcement, and that does not establish a reliable public pause, a release-only local candidate was prepared in a separate worktree:

- Branch `codex/wave2-public-booking-maintenance-gate`
- Commit `5bcc100630191ee428cccfd135ba8c630f707bbb`
- Focused local tests: 2/2 pass (503/retry response; OPTIONS without DB or external service)
- ESLint, Prettier and `git diff --check`: pass for helper and test; the Edge entrypoint is intentionally ignored by ESLint configuration
- Not pushed; no remote CI; no full canonical/native database certification; no hosted deployment

This is a short-lived operational control candidate, not a permanent Wave 2 source change. Its exact source still needs appropriate release review/certification and owner authorization before any deployment. Remove it by deploying the certified Wave 2 `public-booking` implementation only after the final database contract is present and verified.

## Stop conditions and release boundaries

Stop before migration if checksum, inventory, project, backup, isolation, drain, writer or compatibility checks fail. Stop after any partial or unexpected migration state and preserve the actual state. Keep public booking paused and Data API isolation effective if the DB moved but compatible Edge/frontend deployment is not verified. No destructive rollback, historical rewrite, migration-history repair, production access, Stripe replay, billing mutation, E5 purge, C2 activation, Marketing or Broker work is authorized. A frontend rollback is not database rollback.

**Wave 2 disposition:** exact candidate technically certified, coordinated rollout technically specified, not staged, and separate owner authorization still required.

## 2026-12-22 release backlog addendum

The current targets supersede the original application pair above. Wave 1 is b111b7b1a5230f7c7219eebb3d966f2d11191858 and Wave 2 is b1065fcdd82c9ba0884eb5e725c869e4b19a4b57 (Verify 51186159954). The latter differs from a127982 only in npm manifests, test inventory and router tests. The migration manifest and compatibility matrix still apply. The hardened pair differs in two Edge entrypoints, their respective shared helpers and tests only within the functions directory.

Local release-only gate verification passed for 5bcc100630191ee428cccfd135ba8c630f707bbb. Git bytes matched the checked files. SHA-256 for public-booking/index.ts was 35829818ecbb06670c1184c3caaebec0797844e630332e2697774b27189e1836 and for _shared/public-booking-maintenance-gate.ts was f9a7a0053ae012fe2df3133a5feb0de9f2dbd3037d7a1671a37836462a2f7568. Inspection found no database, environment or external service dependency. Node 22.23.5 captured the registered handler with fetch refused and passed 140/140 synthetic calls. Deno 2.5.6 type checking passed. A separate Deno HTTP rehearsal bound the same handler to an ephemeral loopback port with network permission limited to 127.0.0.1. All 70 concurrent requests passed across GET, POST with malformed body, PUT, PATCH, DELETE, HEAD and OPTIONS. OPTIONS returned 204, all others 503 with Retry-After 3600 and no-store. CORS origin was checked on all responses. These are local gate results only. Remote CI on the temporary branch, Supabase gateway verification and integrated authenticated acceptance remain unproven.

Release remains blocked pending Wave 1 acceptance and separate approval. After fresh recovery and writer checks, isolate traffic and verify the temporary public-booking gate with the existing public JWT configuration. Contain other writers and stale sessions, drain and confirm the 218 baseline. Apply only rows 3–13 above. Verify the 229 ledger, grants and RPC signatures before enabling customer-phone-identity with authenticated access. Keep public booking paused until the compatible frontend is verified. Restore the b1065fc public-booking handler with its matching helper under isolation, verify deployment identity, then restore public-only API access and check stale sessions, deep links and traffic before batched UAT. Keep containment on partial failure. The temporary branch supplies only the two gate files and must never replace the application branch. No release operation was performed.

## 2026-12-22 independent gate review and remote certification

This addendum supersedes the earlier unpublished status. The temporary function has a single local import and responds before request body parsing, authentication, logging, RPCs, email or storage access. Its preflight permits the standard client headers. The one-hour retry hint does not queue submissions or guarantee clients will retry. It pauses this slug only. It cannot contain other service-role callers, old in-flight handlers or direct writers.

The exact source was published by new non-force ref codex/wave2-public-booking-maintenance-gate. Verify was manually dispatched. Both certification branches are outside the main, staging and integration push filters. Verify has read-only repository access, disposable database checks and a guarded build. Account closure has schedule and manual triggers only and was not invoked. Neither branch should be used as the application deployment source.

Run 51217507576 on 5bcc100630191ee428cccfd135ba8c630f707bbb failed inventory reconciliation. The downloaded six-shard report confirms 312/312 files and 6,293/6,293 tests passed with no skips. Its sole reconciliation error was the unchanged parent expectation of 311/6,291. The only added test file is supabase/functions/tests/public-booking-maintenance-gate.test.ts with two cases. Separate certification branch codex/wave2-gate-inventory-ci at ea9f59219f0a4189d24d9c4f4ce91fea845ab266 changes only scripts/test-baseline.json to count that file and its two cases. No assertion, skip list, workflow, function or migration changed. The original gate commit retains its own failed run.

### Final Edge source manifest

These hashes are SHA-256 of Git bytes under supabase/functions at b1065fcdd82c9ba0884eb5e725c869e4b19a4b57. Compare the source files separately from the provider bundle digest. Preserve secrets and the existing application configuration. Record actual resolved dependencies and version identifiers at future deployment. Both handlers use jsr:@supabase/supabase-js@2 and npm:libphonenumber-js@1.13.19. Use the two temporary file hashes above only during the gate interval.

| File                               | SHA-256                                                          |
| ---------------------------------- | ---------------------------------------------------------------- |
| public-booking/index.ts            | ca162cab3ea46debf3530301d2a6ea6ca883c1ce39da2c31ff3225ea3424ce10 |
| _shared/booking-lead-email.ts      | bc4da24ba8ddbb5525e07c03c5cd365491b82bf868c062c05887eabc6c304b3c |
| _shared/email-layout.ts            | 902f1182b88429ed9bab6302e80e12975214175682c0f4b12e75e5661152fd2a |
| _shared/team-email.ts              | fa49074493fef18477ef23cbababdbccae926b55115332e5ea592c9aab00e9cb |
| _shared/public-booking-rates.ts    | 8c16b67bc7596e66671d1286972318425b42fa31f04361345a8628ab9db8c62c |
| _shared/public-booking.ts          | 10e0bda995019214d516f398efde37e3ffbc75ca8626ba003f78bd30b7cf4435 |
| customer-phone-identity/index.ts   | 346d5937e60bab89e5e18342f4a3183211f809c4860ebee6b9b55f3c52a61f63 |
| _shared/mfa-reset-request.ts       | ea90e9348beb5913d63dce1d7e36f4b17d99c7ef324a6f97834f3d42275a4c8c |
| _shared/customer-phone-identity.ts | 27e9c853b94e8f557b57c68571ce9fb076928ba10344a107175db012a252df57 |

The December 22 backlog addendum supersedes the earlier order of steps 6–7. Keep the temporary gate in place through frontend revision and static asset checks. Confirm JWT verification enabled for customer-phone-identity and disabled for public-booking. Verify the final booking handler under containment before reopening. If the database is unchanged, verify the archived prior handler and compatible frontend before restoring access. If any migration has applied, retain containment until the actual database and both caller versions agree. No frontend rollback substitutes for database recovery.

### Final certification disposition

Verify 51218020311 on ea9f59219f0a4189d24d9c4f4ce91fea845ab266 passed all 11 jobs including static analysis, guarded build, full migration replay and 11/11 native files with 86/86 tests. The reconciled artifact confirms 312/312 canonical files and 6,293/6,293 tests with zero pending or todo. Both revisions have identical supabase/functions Git tree b7aed1c93bda32a5137141520f23c49c4f4a8749. Verify 51217507576 on the original gate failed inventory and aggregate certification despite passing all six shards, native replay and 86 tests, static analysis and build. Inventory artifacts are under E:\pevvy-evidence\20261222_WAVE2_GATE_CERTIFICATION in directories named by run ID. Future approval should name the passing inventory successor for the temporary two-file gate only. Its application snapshot predates dependency hardening and must remain excluded from frontend promotion. The remote staging branch remained 2c4def5666582f2edd61794f0aa58e9091ddb796. Hosted gateway and stale-session behavior require controlled acceptance after separate authorization.

## 22 December 2026 | Current successor decision

Supersedes earlier requests for remediation approval and old application release targets. Owner approved the bounded fix and certification only. [Final certification and release packet](PEVVY_FINAL_SECURITY_REMEDIATION_AND_RELEASE_READINESS_REPORT_20261222.md) records both published successors. Wave 1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2 passed Verify 51225313310. Wave 2 6bc89ad54ee7317aa237e51e628a4142f1f90adb passed Verify 51225313423. No inventory or migration changes. Undici 7.30.4 clears the 19 remaining npm rows. Neither successor is deployed or owner accepted. Wave 1 remains blocked before isolation on provider and operational evidence. Fresh exact-source authorization required. Wave 2 requires Wave 1 acceptance and separate clearance. Payments and new scope remain deferred.

## 22 December 2026 EST | Controlled staging decision and pre-isolation checkpoint

The owner explicitly authorized Wave 1 only, codex/undici-wave1 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2, Verify 51225313310, project yeklucfthspvejlkffln. Authority covers the certified pair from 216 to 218, temporary staging Data API and if needed PevvyStaging sandbox isolation, non-force promotion and restoration. Supersedes earlier requests for fresh Wave 1 approval. **Authorized, held before isolation on current operational checks. Neither wave has been deployed or accepted.**

Temporary owner risk acceptance applies only to this staging programme. Hostinger Node and embedded Undici version and backport verification, provider rescan, scanner revision, paths, workload and residual infrastructure uncertainty remain OPEN and deferred. Do not wait for support or reintroduce this gate solely for Wave 2. No exception for new material application vulnerabilities or production. All recovery and operational controls remain mandatory. No Payments, C2, purge, billing deployment, replay, Marketing or Broker activity.

Wave 2 6bc89ad54ee7317aa237e51e628a4142f1f90adb on codex/undici-wave2, Verify 51225313423, remains certified only. Exact successor ancestry and 11 additional migrations to 229 confirmed. After Wave 1 owner acceptance request separate authority. Refresh operational safeguards. Use only the reviewed public-booking entrypoint and maintenance helper from ea9f59219f0a4189d24d9c4f4ce91fea845ab266, verify the 503 barrier, isolate and drain, then apply rows 3–13 of the coordinated plan. Verify database and authenticated customer-phone-identity. Keep booking paused through compatible frontend verification. Restore the matching public-booking implementation under containment, public-only access and stale-session checks before separate UAT. No Wave 2 operations now.

---

# CORRECTION — maintenance gate status (lead, 2026-12-24)

**Two statements earlier in this plan are false and must not be relied on for sequencing.** This
plan records the public booking maintenance gate as _"Not pushed; no remote CI."_ Both halves were
untrue at the time of writing and remain untrue.

## What is actually the case

|                                             |                                                                                                                                                             |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The gate **has been pushed**                | `codex/wave2-public-booking-maintenance-gate` exists on `origin`                                                                                            |
| Its exact-SHA remote CI **ran, and FAILED** | Run 51217507576 on `5bcc1006…`, **9 of 11** — Canonical inventory reconciliation and Certification gate both red                                            |
| Cause of that failure                       | Bookkeeping, not behaviour: the commit adds one test file with two tests and leaves `scripts/test-baseline.json` at 311/6291                                |
| It was cut from the **wrong lineage**       | Parent `a127982` predates the Wave 1 UAT remediation; `8fcc1ac` is not an ancestor, so diffing it against Wave 2 shows both Wave 1 migrations being removed |

## Current certified position

The gate has since been certified **on the correct lineage**, without modifying either frozen
candidate:

|                             |                                                |
| --------------------------- | ---------------------------------------------- |
| Branch                      | `integration/wave2-maintenance-gate`           |
| Head                        | **`70c10c405c6145308d46deebac10dcb2d6ebb5d4`** |
| Base                        | `1909b4a` (Wave 2 candidate), unmodified       |
| Test baseline               | 315 files / 6314 tests                         |
| **Exact-SHA GitHub Verify** | **11/11 green — run 51502760925**              |

## Properties that govern its use, unchanged by certification

- **It is not a runtime switch.** It replaces `supabase/functions/public-booking/index.ts` wholesale
  with a three-line entrypoint. Its only positions are "not deployed" and "fully on", and the only
  way off it is deploying the real Wave 2 function over it.
- **Actual Edge runtime registration and gateway CORS behaviour remain unverified.** Certification
  proves the code builds, lints and passes two in-process tests; it does not prove `Deno.serve`
  registration, `../_shared/` bundle resolution, or real-gateway CORS. That evidence can only come
  from a deployment.
- **A future Wave 2 deployment must verify the effective maintenance gate — a live 503 with
  `Retry-After` from the real endpoint — BEFORE any Wave 2 database mutation**, because
  `20270109100000_wave2_public_booking_wrapper_contract.sql` drops the old public wrapper while the
  currently deployed function still makes the old call.

**This correction authorizes nothing.** Wave 2 and the maintenance gate both remain undeployed, and
Wave 2 stays gated on formal Wave 1 owner acceptance plus separate explicit release authorization.

---

# ⚠ SUPERSEDING AMENDMENT — 2026-12-24 (authorization package is now authoritative)

`Roadmap/Reports/PEVVY_WAVE_2_FINAL_RELEASE_AUTHORIZATION_PACKAGE_20261224.md` **supersedes the
sequencing in this plan.** Three facts were verified since it was written and change the design:

1. **The maintenance gate branch must NEVER be promoted.** Its tree carries a **5-line 503 stub** in
   place of `public-booking/index.ts` (322 lines on the candidate). Because the gate is a
   _descendant_ of the candidate, fast-forwarding `staging` to `70c10c40…` would leave public
   booking permanently at 503. **The gate is deployed as an Edge Function only; the promotion target
   is `1909b4a20d1a76932edc2a5031120c5c7169d2f7`.**
2. **The contract break is real and measured.** The deployed Wave 1 function calls
   `public_booking_create_lead` with **9 arguments**; the Wave 2 function uses **11**; migration
   `20270109100000` **drops the 9-argument overload**. Public booking is broken from migration until
   the new function is deployed — which is exactly what the gate covers.
3. **`customer-phone-identity` is a NEW slug that has never been deployed.** Until it is, **every
   staff customer create and update fails at runtime**. It must be deployed **before**
   `public-booking`, or booking reopens while customer creation is still broken.

**Two of the eleven migrations are non-idempotent** (`20270109100000` bare `drop function`;
`20270111100000` raises if the gate already exists). Forward single application only — never re-run
a partially applied set.

Staging now stands at **220 applied** after the Wave 1 release of 2026-12-24, so Wave 2 is the
**220 → 231** step.
