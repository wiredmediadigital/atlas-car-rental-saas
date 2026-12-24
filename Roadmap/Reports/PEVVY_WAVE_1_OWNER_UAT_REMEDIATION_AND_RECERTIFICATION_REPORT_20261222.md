# Wave 1 owner UAT remediation and recertification

## Continuation checkpoint — 2026-12-23

**IN PROGRESS — INTERRUPTED WORK RECOVERY AND REMEDIATION.** Local-only authorization remains. No hosted operation occurred.

### Baseline

Wave 1 SHA: 6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2. Wave 2 SHA: 6bc89ad54ee7317aa237e51e628a4142f1f90adb, descended from Wave 1. Pre-existing dirty main-worktree roadmap documents preserved. RNT-2026-00044 and RNT-2026-00046 successful owner evidence remains valid. RNT-2026-00045 remains a workaround pass.

### Recovery archive

Interrupted worktrees a, b and c have status, refs, HEAD, staged and unstaged patches, and untracked files copied under E:\pevvy-evidence\uat-1222\recovery-20261223. SHA256.csv records hashes and sizes. No tracked deletions were found. Original worktrees remain untouched.

### Partial implementation

- E:\pevvy-uat1222-a, codex/uat1222-a: API parser and extension changes, unreviewed.
- E:\pevvy-uat1222-b, codex/uat1222-b: proposed migration 20270102120000_wave1_document_evidence.sql, unreviewed and not accepted.
- E:\pevvy-uat1222-c, codex/uat1222-c: tax and Fleet text changes, unreviewed.
- E:\pevvy-uat1222-w1: clean local Wave 1 integration base.
- E:\pevvy-uat1222-w2: clean Wave 2 base.

No changes are integrated, tested, independently reviewed or certified. No PDF or browser evidence has been generated.

### Findings

UAT-01 has unsafe taxes.map consumers in handover and extension with an unchecked RPC cast. Nullable product tax arrays are plausible but historical failing response is unconfirmed. UAT-03 partial trace indicates component tax detail is lost before a single-label fallback. UAT-04 metric represents rental-charge settlements grouped by payment time, including deposit and account applications. Rename only after verifying related labels. UAT-02/05/06 need full document lifecycle review and actual PDF verification. Proposed migration requires signature-RPC, tenant, storage, purge and transaction review.

### Environment and next actions

Docker PostgreSQL engine was unavailable. Windows PostgreSQL 17 is installed. An isolated cluster initialization was started under E:\pevvy-evidence\uat-1222\pgdata at loopback port 58479. Inspect logs/process before using it. Python Playwright and browser binaries exist.

Continue by validating PostgreSQL, reviewing migration and partial patches, implementing/tests for six findings, generating PDFs and browser evidence, independent review, integration, full canonical/native certification and non-deployment exact-SHA CI. Then apply reviewed lineage to Wave 2 and recertify.

Current status is blocked pending implementation and certification. Staging is unchanged. No production access, hosted DB mutation, staging promotion, Edge deployment, C2 activation, purge or billing replay occurred.


## December 23 implementation checkpoint

Transferred the three recovered amendment files into E:/pevvy-uat1222-w1. Both 20261218 preview functions use a scalar jsonb_agg on frozen tax rows, yielding SQL NULL for an untaxed product. The browser cast it as an array. Historical payload unavailable. Removed a submit-time fallback that could obtain an unaccepted quote. Prior targeted command had an invalid path, then the fork worker timed out before running tests. Native baseline run 94124 underway. Earlier report failures arose from JavaScript template literal quoting. Python append and readback now verified.


UAT-01 test fixture added for null and empty taxes, mixed taxes, malformed data, repricing and extension. SQL 20261211110000 stores base separately from extras and discounts. Validate gross against settlement and delta, never add tax directly to the stored base subtotal. Local fork and thread startup timeouts yielded zero tests on the first attempts. Native baseline passed the invoice, payment and product lifecycle files. Complete result pending.


## Non-deployment checkpoints
Wave 1 branch codex/uat1222-w1, 1b81a28 superseded by cfd87e358df3424c51a4fa0505d691f334fea0e1, [Verify 51409068971](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51409068971). Four added parser tests in one file, expected 306 files / 6246. UI test startup timed out twice locally. Chromium dev server cold-start timeout, switching to bundled fixture. Financial presentation source in 968982393b8f8352068a29fd9f7c2803cde5cec0 pending integration. Document migration under review. Native test data and logs under E:/pevvy-evidence/uat-1222. Next verify actual RPC shape and retry Chromium before certification.


---

# Engineering ownership transfer — remediation record

**Assumed:** 2026-12-23 · **Lead:** Claude Code (integration lead)
**Candidate branch:** `integration/wave1-uat-remediation` (non-deployment)
**Status vocabulary:** *implemented* / *integrated* / *tested* / *independently reviewed* /
*certified* / *deployed* / *owner accepted* are distinct here and are not used loosely.
**Nothing in this section is deployed, and nothing is owner accepted.**

## 1. Recovered implementation inventory

The work existed on two branches and in three worktrees. Mapping it first mattered, because the
worktree copies and the committed copies were not the same thing.

| Source | Position | Disposition |
| --- | --- | --- |
| `codex/uat1222-w1` @ `673eb13` | 4 commits above deployed staging `6e202a1b` | **Integrated.** UAT-01, 03, 04 |
| `codex/uat-doc-finish` @ `ff14fce` | 1 commit, 16 files, not an ancestor of w1 | **Integrated.** UAT-02, 05, 06 |
| `codex/uat1222-w1` @ `cfd87e35` | pushed, CI green 11/11 | ancestor of `673eb13`; superseded but preserved |
| worktrees `a`, `b`, `c` (uncommitted) | base `6e202a1`, drafts last written **2026-12-22 23:36** | **Superseded.** Preserved untouched |
| `E:\pevvy-evidence\uat-1222\recovery-20261223` | archive + `SHA256.csv` | **Preserved.** Not modified |

The three worktree drafts differ from the committed files, so they could not be dismissed on
inspection alone. Timestamps settled it: every commit is dated **2026-12-23 13:37–13:42**, about
fourteen hours *after* the drafts were last written. The committed branches are the later work.
Nothing was discarded; the worktrees still hold their changes.

Integration merged cleanly. Migration count **218 applied on staging → 219 in the candidate**, the
single addition being `20270102120000_wave1_document_evidence.sql`.

## 2. A defect the integration itself exposed

The two lineages were developed apart and had never been compiled together. Type checking the merge
failed at `src/features/invoices/invoice-document.tsx:417`, and the failure was not cosmetic.

`dailyHireDisclosure` declared `quantity?: number | null`. `quantity` is a Postgres numeric, so it
reaches the browser as a **string** whenever it will not round-trip as a JS number — which is why
`InvoiceLine` types it `number | string | null`. The compiler caught the mismatch. The runtime
consequence was the quieter half: a string `days` fails `days !== rental.billable_days` on type
alone, so the function returned `null` and **the agreed daily rate silently did not print** — the
exact defect UAT-05 exists to fix.

Fixed by coercing once, in `hire-disclosure.ts`, with every comparison left strict so a malformed
quantity still disqualifies the disclosure. Had the two branches shipped separately, this would have
reached the owner as "UAT-05 is fixed" and then intermittently not been.

## 3. UAT findings — root cause and disposition

### UAT-01 — non-taxed product crashes the amendment · **root cause confirmed and reproduced**

Located at `supabase/migrations/20261218100000_mp026_dr_d_r4_invoice_concession_carry.sql:462`.
The **outer** `optional_products` array is coalesced to `'[]'`. The **inner per-product `taxes`**
aggregate is not. `jsonb_agg` over zero rows is SQL NULL, so a product with no tax rows arrives as
`"taxes": null`, and `.map()` on it throws exactly
`TypeError: Cannot read properties of null (reading 'map')`.

This is **reproduced, not inferred**: an end-to-end run against native PostgreSQL returns
`Airport Delivery | amount 5000 | taxes None`.

**The original historical RPC payload remains unavailable.** The mechanism above produces the
owner's error exactly; that the owner's specific payload was this one is **not** established and is
not claimed.

Fix retained as the parser in `src/features/rentals/amendment-preview.ts`, which treats the null as
the legitimate "no tax rows" signal and normalises it to `[]` while still rejecting a malformed
collection. The SQL is **not** changed: a second fix for one defect would be divergent, and the
boundary parser is the right place to validate.

Verified financial outcome, against real PostgreSQL:

| | Original | Revised | Expected (§8) |
| --- | --- | --- | --- |
| Base hire (preserved) | 19500 | **19500** | preserved |
| Net charges | 32000 | **32500** | $320.00 → $325.00 |
| GST | 780 | **780** | unchanged at $7.80 |
| VAT | 4800 | **4900** | $48.00 → $49.00 |
| Gross | 37580 | **38180** | $375.80 → $381.80 |
| Change | — | **600** | $6.00 |

Airport Delivery stays on the rental and stays untaxed. Only the Booster Seat moves, because it is
the only per-day item. Carried through confirm, the persisted rental **and** the agreement snapshot
(both 38180), invoice replacement (38180), and extension (46580 over five days).

### UAT-02 — missing signature in the downloaded agreement · **implemented, tested, visually verified**

Agreement PDFs were generated and **inspected as images**, not merely text-extracted:

- **Drawn** — the actual ink stroke renders on page 2 beneath "Signed copy · ATL-2028-00042 ·
  Version 2", with signer, recorded timestamp and countersignatory.
- **Typed** — the typed name renders as the signature mark in a script face, with no embedded image.
- **Issued** — no signature block at all.

The suite asserts `/Subtype /Image` is present **only** in the drawn variant, so "the signature is
in the file" is a checkable claim rather than an impression. Artifacts:
`E:\pevvy-evidence\w1-remediation-pdfs\{issued,typed,drawn}.pdf`.

`contract-evidence.ts` verifies the version binding, the path pattern bound to the contract id, and
the SHA-256 of both the issued file and the signature image before rendering, and decodes the PNG
first because react-pdf drops an unreadable image silently — which is the precise shape of the
reported symptom.

**Stated plainly:** there is no stored *signed* artifact. The issued original is stored and
verified; the signed copy is **regenerated** from the frozen snapshot plus the recorded signature,
and the document says so on its face. That is a faithful rendering of recorded evidence, not an
original signed artifact, and it is not represented as one. No claim of legal enforceability or
cryptographic digital-signature compliance is made or supported here.

### UAT-03 — combined tax labelled as one tax · **implemented, tested**

`quoteFromRows` now builds a per-component breakdown and applies a **reconciliation guard**: the
breakdown is used only if every component produced a row *and* the rows sum exactly to
`total_tax_minor`. Otherwise it falls back to empty. A partial breakdown therefore can never wear
the whole tax's name. `taxRateBps` is zeroed so one rate cannot stand in for two, and the aggregate
row is labelled **Total tax**.

### UAT-04 — misleading Fleet terminology · **implemented, tested; semantics verified, arithmetic unchanged**

The metric represents **rental-charge settlements grouped by payment time**, including deposits
applied to charges and customer-account allocations. The calculation is correct and is preserved
unchanged. Only the naming moves: "Rental revenue" → **"Rental settlements"**, "Revenue less direct
costs" → **"Settlements less direct costs"**, with explanatory text stating that settlements include
sales tax where charged and internal allocations.

$250.95 remains $250.95. It was never revenue in the accounting sense, and is no longer called that.
**No accrual model, revenue-recognition policy or tax-recoverability assumption has been
introduced**, and none should be inferred from this change.

### UAT-05 — missing explicit daily hire rate · **implemented, tested, visually verified**

The agreement and invoice now print `4 days × $105.00 = $420.00` from frozen pricing. Confirmed in
the rendered PDF. The catalogue rate ($65.00) is **not** consulted, and a retained fixed hire amount
is **never** divided by an amended duration — a dedicated test asserts `$105.00` does **not** appear
when the duration is amended under a retained price. See section 2 for the string-quantity defect
that silently disabled this.

### UAT-06 — EV battery labelled Fuel · **implemented, tested, visually verified**

The rendered agreement for the Nissan Leaf fixture reads **Battery 55%**. A separate test preserves
the original "Fuel" label in legacy snapshots. The agency's written terms may still contain a clause
headed "Fuel"; that is policy text, not a vehicle reading, and is correctly left alone.

## 4. Migration review — `20270102120000_wave1_document_evidence.sql`

Reviewed on its merits rather than accepted as drafted. **Accepted, with findings recorded.**

**In its favour.** It adds **no table**, reusing existing `rental_contracts` columns, so it raises no
tenant-purge registration obligation. Its functions are revoked from `public, anon, authenticated`.
Evidence paths are bound to the contract id and version. It verifies the storage object exists
before recording a path, and sets `signed_at` server-side with `clock_timestamp()` rather than
trusting a client value. All twelve columns it assumes exist, and its stated ordering dependency on
`rental_contracts_immutable` holds — that trigger exists and sorts before
`rental_contracts_protect_evidence`.

**Finding 1 — the restrictive storage policies are within-tenant protection only.** Their subqueries
read `public.rental_contracts`, which is itself under RLS, so for a path belonging to another tenant
the subquery returns nothing and `not exists` is vacuously true. Cross-tenant writes are nonetheless
blocked, by the **pre-existing** policies that scope on
`app.organization_id_from_storage_path(name)`. The new policies are defence in depth within a
tenant, not the cross-tenant boundary. Recorded so nobody later mistakes them for it.

**Finding 2 — a test for these policies proved nothing as written** (see section 5). Now corrected,
and the protection is confirmed real.

**Finding 3 — agency signature *images* are unsupported by design.** Both the trigger and
`contract-evidence.ts` reject a non-null `agency_signature_path`; only agency signature *names* are
carried. Intentional, and noted so it is not rediscovered as a bug.

## 5. Three test defects found and corrected

Each was a test that **could not have failed for the right reason**, which is worse than a missing
test because it reads as coverage.

1. **The evidence-deletion test ran as the table owner.** The restrictive storage policies are
   declared `to authenticated`, and such a policy does not constrain the owning role the harness
   connects as by default. The delete simply succeeded, so the assertion that the artifact survives
   could never hold. Re-run as a signed-in user, RLS refuses the delete by matching no rows, and the
   object is still present — the protection the migration was written to provide, now actually
   demonstrated.

2. **The billing structural invariant counted RESTRICTIVE policies.** The new
   `contract_evidence_added_after_issue` tripped a scan asserting every write policy on a tenant
   data table carries `billing_may_write`. A restrictive policy is ANDed and can only *narrow* a
   write, never grant one; the permissive `rental_contracts_insert` and `_update` still carry the
   gate. Scoped the scan to permissive policies, which is the invariant it was always trying to
   state. **The teeth are unchanged** — every policy that can grant a write must still carry the
   gate. Requiring it on a restrictive policy would assert nothing, and would read as though the
   evidence rule applied only while the agency was paying.

3. **The recovered end-to-end test asserted a field that means something else.** It read
   `subtotal_minor` as base-plus-products (32000/32500). The RPC returns the **hire** subtotal,
   19500 on both sides, and never promised otherwise. Net charges are now asserted where they are
   genuinely expressed, as total less tax, so the $320.00 → $325.00 movement stays pinned.

## 6. Certification environment

Docker is unavailable, and the concurrency harness calls `docker run` directly, so that suite could
not run as configured. The harness does provide a native path — `PEVVY_PG_TEST_URL` — which creates
and drops a disposable database inside a supplied local cluster.

The instance at **127.0.0.1:58479** was verified before use, as instructed, rather than assumed:
**PostgreSQL 17.12**, bound to **loopback only**, passwordless, with its own data directory at
`E:\pevvy-evidence\uat-1222\pgdata`. That is disposable local infrastructure; **hosted staging was
not substituted for it at any point**.

The previous local concurrency run (75 assertions, two cleanup errors) is **not** counted as passed
and is not relied on here.

## 7. Independent review

Two independent reviews were run against the candidate — a security review of the migration and
the evidence layer, and a TypeScript review of the whole change set. Both were briefed with the
code and the scope and **not** with my conclusions, so their reading would not be anchored on mine.
Neither found a CRITICAL issue. Neither is treated here as authoritative on its own: the findings
that mattered were checked against the database before being accepted or rejected.

### 7.1 Accepted, verified and fixed — signed agreements were destroyable

The security review raised, as its only HIGH finding, that `public.rental_contracts` carries
`on delete cascade` to `public.rentals` while `rentals_delete` permits any **manager** to delete any
rental whatever its status, and that no `BEFORE DELETE` guard exists on rentals. It stated plainly
that it had only grepped for guards and asked for a database test.

**The test was run, and the finding is correct.** With a signed contract in place, deleting the
rental as a signed-in owner returned `before=1, rowsDeleted=1, after=0` — the signed agreement was
gone.

This defeated the requirement that historical signed evidence is preserved, and it defeated it
twice over: once the contract row is gone, the stored PDF and signature image are referenced by
nothing, so the new restrictive storage policies stop protecting those too and a manager can delete
them as well. Everything `20270102120000` protects silently assumes the row still exists.

Fixed by `20270102130000_wave1_signed_agreement_delete_guard.sql`, deliberately narrow: it refuses
only when a contract has actually been **signed**, so a reservation raised in error — including one
that reached an issued but unsigned agreement — remains deletable. A regression test covers both
halves.

**The account purge was checked, not assumed.** `app.organization_purge_tables()` empties children
before parents and lists `rental_contracts` ahead of `rentals`, so no contract rows remain by the
time it deletes a rental. The closure suites pass unchanged (49 tests). The guard therefore needs no
`service_role` exemption and is not given one — a closure that legitimately removes an agency's data
still works, while nothing else can quietly erase a signature.

### 7.2 Rejected on evidence — the "derived subtotal" finding

The code review rated as HIGH that `HandoverDialog` displays "All charges before tax" as
`total_minor - tax_minor` rather than the schema's `original_subtotal_minor` / `revised_subtotal_minor`,
and recommended reconciling the two.

**That recommendation is wrong, and acting on it would have introduced a false failure.**
`subtotal_minor` is the **hire** subtotal, not the pre-tax total. The live RPC returns:

```
original_subtotal_minor: 19500      original_total_minor: 37580
revised_subtotal_minor:  19500      original_tax_minor:    5580
```

19500 is the base hire, held across the amendment because the agreed price is preserved.
37580 − 5580 = **32000**, the pre-tax total including the optional products. The two fields answer
different questions, and asserting `subtotal + tax == total` would fail on correct data.

The derived figure the dialog displays is the right one. This is recorded because the same
assumption had already been made once, in the recovered end-to-end test, where it caused a genuine
failure before being corrected (section 5).

### 7.3 Accepted as real, recorded, not acted on in this candidate

None of these are regressions introduced by this work, and each would change behaviour beyond the
six UAT findings. They are the owner's to schedule.

| Ref | Finding | Why it is left |
| --- | --- | --- |
| SEC-M1 | `pdf_sha256`, `pdf_byte_size` and `pdf_generated_at` are client-asserted; the trigger checks the object exists and the hash is *shaped* like a digest, but never hashes the stored bytes | The client verifies both the size and the SHA-256 before rendering, so a mismatch is detected at the point it matters. Closing it server-side means hashing storage bytes in a trigger |
| SEC-M3 | A direct PostgREST INSERT can still create a contract row with an arbitrary snapshot, back-dated `issued_at` or an impersonated `issued_by` | Pre-existing, and not introduced here. The real fix is to revoke direct insert and force issuance through the issuer function |
| SEC-M4 | A staff user can move a `signed` contract to `voided` or `superseded` with no reason recorded; `superseded_at` and `supersede_reason` are unguarded | Pre-existing. The signature columns themselves stay frozen |
| SEC-M5 | The database accepts a signed contract with a name and no signature image and no PDF | **Deliberate** — the signature pad is optional in the UI, so a typed name is a valid signature by design. Whether that should remain true is a business decision, not a defect |
| SEC-M2 | A signed upload URL minted before a path is referenced might allow a later overwrite, because Storage evaluates RLS at mint time | The reviewer explicitly did not verify this against the deployed Storage version. Needs a staging test, which is outside this authorization |
| CODE-H1 | The **extension** preview schema reconciles gross against hire plus products, but never reconciles `additional_tax_facts.total_tax_minor` against its components — the handover schema does | Tightening validation can reject payloads that are currently accepted and displayed. Worth doing, with its own regression evidence |
| CODE-H3 | The recorded-tax guard on the rental detail page compares only `total_tax_minor` to `rental.tax_minor`, so a component mix that changes while the total stays equal passes | Fails safe on mismatch (falls back to "Total tax"); the hole is coincidental equality |
| CODE-M6 | The signature timestamp prints as a raw UTC ISO string while every other date in the same agreement is formatted in the agency's timezone and locale | Real inconsistency in a legal document, but changing document presentation is beyond the six findings |
| CODE-M4 | In `hire-disclosure.ts` only `quantity` is coerced; the other numerics are compared strictly | The database types say `number` for those, so this is robustness rather than a confirmed defect. Noted because `quantity` was exactly this failure (section 2) |
| SEC-L1 / CODE-L1 | Legacy signature paths (the short 12-hex form) carry no embedded digest, so they render unverified | The new path format binds a SHA-256; legacy rows predate it and cannot be retrofitted without the original bytes |

### 7.4 What the reviews confirmed

Recorded because a review that only lists problems is easy to misread as a verdict on the whole.

- **No cross-tenant exposure, and no change to schema exposure.** The security review traced the
  cross-tenant guarantee to the **pre-existing** permissive storage policies scoping on
  `app.organization_id_from_storage_path(name)`, and confirmed the new restrictive policies add
  same-tenant protection only — which matches the finding recorded independently at section 4.
- `supabase/config.toml` is unchanged and still reads `schemas = ["public", "graphql_public"]`. The
  private `app` schema remains unexposed.
- The new functions are SECURITY INVOKER, pin `search_path`, and are revoked from
  `public, anon, authenticated`.
- Trigger ordering holds: `rental_contracts_immutable` → `rental_contracts_protect_evidence` →
  `rental_contracts_set_updated_at`.
- `signed_at` comes from the database trigger's `clock_timestamp()`, not from the client.
- A failed signature or PDF upload cannot leave a record that falsely presents a completed
  signature: the status update is guarded both by `.eq('status','issued')` and by the trigger.
- In `pricing.ts`, a partial or non-reconciling tax breakdown cannot be presented as complete; the
  summation is integer-only, so there is no rounding drift.
- In `amendment-preview.ts`, the nullable product-tax collection correctly maps SQL NULL to an empty
  list while rejecting `{}`, `false`, `42` and malformed components.

## 8. Certification results

Both candidates are certified locally **and** on exact-SHA remote CI. Neither is deployed, and
neither is owner accepted.

| | Wave 1 remediation | Wave 2 reintegration |
| --- | --- | --- |
| Branch | `integration/wave1-uat-remediation` | `integration/wave2-uat-remediation` |
| Head | **`8fcc1aca481f5c697229f3020550224a174f1434`** | **`1909b4a20d1a76932edc2a5031120c5c7169d2f7`** |
| Migrations | 220 | 231 |
| Canonical suite | **307 files / 6258 tests, 0 failures** | **314 files / 6312 tests, 0 failures** |
| Coverage accounting gate | passes (6258 recorded = 6258 run) | passes (314 / 6312) |
| Dependency audit, full and production | — (shared modules) | **0 vulnerabilities** |
| Type check · lint · format | clean · 0 errors · clean | clean · 0 errors · clean |
| Guarded staging build | 222 files, SHA-256 `17c2277925a5de556427be9fa1586e6e856f2cfa9cbd405f0e26d093bfa4f163` | via CI |
| Browser regression | **17/17** against the locally built artifact | via CI |
| PDF generation and visual inspection | typed, drawn and issued — **inspected as images** | n/a |
| Native PostgreSQL end-to-end amendment | **pass** (PostgreSQL 17.12, loopback) | inherits |
| **Exact-SHA remote CI** | **11/11 green** — [run 51491924200](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51491924200) | **11/11 green** — [run 51497478550](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51497478550) |

Migration inventory, Wave 1: ordered-name SHA-256
`c19bcdee9ef1388d16865f87eeac578b43bae39ba29f26c5a168decb36e711a4`.

The Wave 2 test baseline was resolved to 314 files and 6312 tests as the sum of each side's
contribution over the shared 305/6242 base. The measured run returned exactly that, so the
resolution is confirmed by measurement rather than left as arithmetic.

Upgrade path from the deployed state: **218 applied → `20270102120000` → `20270102130000` → eleven
Wave 2 migrations → 231.** No reordering was required; the two remediation migrations are dated
ahead of the Wave 2 sequence, which begins at `20270103100000`.

### 8.1 Two CI failures, both mine, both of the same kind

Recorded rather than quietly fixed, because the pattern is the point.

The first push, `a3398be`, failed CI on one job of eleven. The cause was not behaviour:

```
ENOENT: no such file or directory, open 'E:/pevvy-evidence/uat-1222/real-preview.json'
```

When the end-to-end scenario was recovered from the `uat1222-w1` worktree, its debug
instrumentation came with it — including a hard-coded `E:/` path that exists on this machine and
cannot exist on a Linux runner. **A passing scenario went red for a reason unrelated to the
behaviour under test.** Fixed by gating the write behind `PEVVY_CONCURRENCY_EVIDENCE`, the way the
PDF suites already gate their artifacts, with a failure to write unable to decide whether the test
passed.

The same defect was then pushed a second time, on Wave 2, because that branch had been merged from
`a3398be` **before** the fix existed. Caught by checking the merged tree rather than by waiting for
the second red build, and merged forward as `1909b4a`.

### 8.2 What that red build also established

The failing job otherwise passed: **75 of 76 concurrency assertions green against real Docker
PostgreSQL.** Two consequences, both of which correct earlier positions in this report's own
lineage:

1. The **two cleanup errors** recorded against the previous local concurrency run **did not
   reproduce** in CI. A local hypothesis — that `dropdb` fails without `--force` when a session
   lingers — is therefore **unsupported, and was not acted on.**
2. The concurrency suite is runnable in two ways: with Docker, as CI does, and natively through
   `PEVVY_PG_TEST_URL` against a disposable local cluster, as was done here. Docker being
   unavailable on this machine is a local constraint, not a gap in the suite.

### 8.3 One run that is not counted

A Wave 1 suite run at 20:22 reported 305 files / 6237 tests with two worker start-up timeouts
(`Failed to start forks worker`). **No test failed.** The machine was carrying a dependency install,
a lint pass and a type check alongside the suite. That is contention, not a product result, and it
is **not counted in either direction**; the suite was re-run with nothing else competing and
returned 307 / 6258.

A later Wave 2 run was stopped by the host for memory pressure after 275 files with no failures.
Also not counted. It was re-run to completion once memory was freed.

## 9. Outstanding, and the next decision that is the owner's

**Nothing here is deployable without a separate instruction.** The following are open:

1. **Targeted owner retest** — `PEVVY_WAVE_1_TARGETED_OWNER_RETEST_GUIDE_20261222.md`. Two synthetic
   rentals cover all seven checks. RNT-2026-00044, 00045 and 00046 are deliberately **not** asked to
   be repeated: nothing in this remediation touches the deposit lifecycle, invoice replacement,
   credit notes or the return flow that carried them.
2. **Owner scheduling for the review findings in section 7.3** — ten accepted findings left
   deliberately untouched because each would change behaviour beyond the six UAT items.
3. **A deployment candidate.** Production access, C2 activation, account purge, billing webhook
   deployment and Stripe event replay remain prohibited and untouched. Marketing and Broker remain
   on hold.

### Status of every claim in this report

| State | What is true |
| --- | --- |
| Implemented | All six UAT findings, plus the signed-agreement delete guard |
| Integrated | Both lineages into Wave 1; Wave 1 into Wave 2 |
| Tested | 6258 and 6312 tests, native PostgreSQL, browsers, PDFs |
| Independently reviewed | Security and TypeScript; findings triaged, one rejected on evidence |
| Certified | Both candidates, local gates and 11/11 exact-SHA CI |
| **Deployed** | **Nothing** |
| **Owner accepted** | **Nothing** |

---

# OUTCOME — 2026-12-24

The remediation described above was **certified, deployed to staging and exercised by the owner**.

| | |
| --- | --- |
| Deployed candidate | `8fcc1aca481f5c697229f3020550224a174f1434` |
| Staging ledger | 220 / 220 |
| Targeted UAT | **all seven checks PASS** |
| Financial reconciliation | complete — Fleet aggregate `$1,220.75` reproduced exactly from the ledger; RNT-2026-00044's `$250.95` preserved |
| UAT-04 change | **presentation-only**, established by source diff: `vehicle_operating_summary` appears **zero times** in the entire Wave 1 migration delta |
| **Formal owner acceptance** | **still outstanding** |

See `PEVVY_WAVE_1_ACCEPTANCE_CLOSEOUT_20261224.md`.
