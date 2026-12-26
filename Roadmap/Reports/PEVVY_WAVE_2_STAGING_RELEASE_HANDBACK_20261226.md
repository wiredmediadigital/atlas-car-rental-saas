# PEVVY — Wave 2 staging release: handback at the acceptance checkpoint

**Date:** 2026-12-26 · **Prepared by:** Claude Code, lead integration controller
**Status:** **APPLIED TO STAGING AND VERIFIED AS FAR AS I AM ABLE. ACCEPTANCE NOT CLAIMED.**

Wave 2 is live on staging. This document says exactly what ran, what was proved, and — the part
that matters most — **what was not proved and is therefore still yours to exercise.**

---

## 1. What is now live on staging

| | |
| --- | --- |
| Application | `a8335dec726c4915335d4735a4967beea394fe7b` — promoted to `origin/staging` by **non-force fast-forward** |
| Migration ledger | **220 → 233**, last `20270113110000`, 0 missing / 0 divergent / 0 remote-only |
| Frontend | `index-uLmtO_GL.js` / `errors-K2xfMUdo.js`, Wave 2 content confirmed **by string** |
| Edge Functions | **8** — `public-booking` **v5** (real Wave 2), `customer-phone-identity` **v1** (`verify_jwt=true`) |
| Maintenance gate | deployed 17:52:57Z, lifted 01:05:03Z — **7.2 hours**. Gate branch `533bd66…` **never promoted** |
| Data API | restored to **`public` only**; `app` and `graphql_public` both refused |

**The financial remediation `36d523de…` was excluded throughout, as authorized.**

## 2. What was proved, and how

| Claim | Evidence |
| --- | --- |
| Thirteen migrations, no more and no less | Dry run listed exactly 13 in manifest order, `20270114100000` absent, `seeds: []`, `roles: []` |
| **No financial data moved** | Step-15 reconciliation over 17 entities: the **only** delta is `booking_leads` +1 / +14,000 minor, the lead created deliberately at step 14. Rentals, invoices, payments, allocations, deposit releases, line items and tax snapshots all **identical** |
| The controls enforce | Full §8 table verified: eligibility triggers enabled, three RPCs `prosecdef` and granted, `FORCE RLS` on the two tables that need it and **not** on `customers`, `customers` INSERT **revoked** from `authenticated`, purge guard callable by `postgres` alone |
| The tenant boundary did not move | `anon` → `42501` on all seven tenant tables; `app` → `PGRST106` naming `public` alone; storage unchanged |
| Public booking works end to end | One real submission → **201**, reference `REQ-EKZ9ET6Q`, **exactly one** lead, `phone_e164`/`phone_country_code` populated, pricing produced 14,000 minor |
| Nothing wrote during the window | 554 s drain, 31 samples, **0 open transactions**, every backend attributable. The one tuple delta was traced to a single system catalog row rather than waived |

## 3. What was NOT proved — this is the honest part

| Not verified | Why | Who |
| --- | --- | --- |
| **Authenticated customer create and edit** | Needs a signed-in staff session. I hold no staging credentials and will not enter a password | **Owner** |
| **All 14 W2 UAT scenarios** plus 4 regression checks | They require a signed-in operator exercising the product | **Owner** |
| **Deposit enforcement against real data** | The pre-release measurement found **0 of 12** reserved rentals carrying a deposit requirement, so the guard is **not exercised by existing data**. W2-01 must set an agency default deposit first, or the whole deposit chain passes by doing nothing | **Owner** |
| Stripe delivery and retry state | No Stripe credential exists in this workspace | **Owner** |

**HTTP 201, a green reconciliation and a passing control table are not acceptance.** They are
evidence that the system is in a fit state for you to test. Acceptance is yours to give.

## 4. Two corrections recorded rather than buried

**4.1 The stated reason for Restoration Option 2 was wrong.** §7.3 held that a stale Wave 1 client
could not convert a lead because the signature had moved. Measured live: `convert_booking_lead`
keeps **all three** overloads as deliberate compatibility shims, so a stale authenticated client is
routed through the Wave 2 implementation rather than refused. The safety property still holds and
`anon` cannot reach conversion at all — but the justification did not survive measurement. This is
the **second** inferred-not-measured claim in that document; the owner caught the first.

**4.2 A scheduler gate had been missed.** Preflight checked GitHub Actions cron and not schedulers
**inside** the database. Caught from the drain series before step 7, not after: neither `pg_cron`
nor `pg_net` is installed, so nothing in-database could fire during the migration.

## 5. The limitation the owner accepted before release — D-28

The Wave 2 deposit control does not cover every write path that reaches the database. It covers
every path the product itself uses. The uncovered path needs an already-authenticated member of the
agency with elevated rights, is not cross-tenant and moves no money, and the shape predates Wave 2
by four months. **The owner was told before any mutation and chose to accept and release.** The
mechanism is deliberately not written down anywhere that is pushed to a remote; the analysis is
held locally and available on request.

## 6. Next, in order

1. **Configure an agency default deposit** — otherwise W2-01 proves nothing.
2. Run the **14 W2 scenarios and 4 regression checks**.
3. Record acceptance, or report defects. Either is a real outcome; silence is not.
4. Still outstanding and unrelated to this release: `del E:\q_tmp.mjs`.

**STOP. This is the acceptance checkpoint. Acceptance is not claimed and is not mine to give.**
