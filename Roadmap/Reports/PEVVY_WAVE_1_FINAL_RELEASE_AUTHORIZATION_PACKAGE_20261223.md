# PEVVY — Wave 1 final release authorization package

**Prepared:** 2026-12-23 · **Lead integration controller:** Claude Code
**Authority of this document:** read-only verification and release *preparation*.
**It authorizes nothing.** No migration has been applied, no branch promoted, no configuration
changed, no Edge Function deployed, no production access attempted.

> **Status words are used strictly.** *Certified* means local gates plus exact-SHA remote CI passed.
> *Deployed* means applied to the staging environment — **nothing here is deployed**.
> *Owner accepted* means the owner has exercised it and said so — **nothing here is owner accepted**.

---

## 1. Exact candidate identity (A1)

Every value below was read from source or from the live service. None is inferred.

| Property | Verified value |
| --- | --- |
| Commit SHA (full 40) | **`8fcc1aca481f5c697229f3020550224a174f1434`** |
| Git tree SHA | **`0addb5d96e2cc71f6273da87f3a0e06cc46d5ea4`** |
| Branch | `integration/wave1-uat-remediation` |
| Remote branch parity | **local == remote**, byte-identical SHA |
| Working tree | **clean**, 0 modifications |
| Migration files in candidate | **220** |
| Ordered-name inventory SHA-256 | `c19bcdee9ef1388d16865f87eeac578b43bae39ba29f26c5a168decb36e711a4` |
| Deployed staging source | `origin/staging` = `6e202a1bd2a538ef81a6bf9eb57a9cf3acf5d7b2` |
| Ancestry | `origin/staging` **is an ancestor** of the candidate |
| Promotion eligibility | **non-force fast-forward eligible** |

### 1.1 Certified artifact

Guarded staging build produced locally from the candidate:

| | |
| --- | --- |
| Files | **222** |
| Artifact SHA-256 | `17c2277925a5de556427be9fa1586e6e856f2cfa9cbd405f0e26d093bfa4f163` |

The build guard independently refuses any URL other than the approved staging project, rejects a
legacy anon key, and rejects any `VITE_` value containing the production project reference or a
privileged key. It passed on that basis, not merely because a build succeeded.

### 1.2 Live staging migration ledger — read-only, reconciled

Read from the linked project **`yeklucfthspvejlkffln`** (staging). The production project
`ysnumxtzcgzyabrghxwq` was not contacted. Raw ledger retained at
`E:\pevvy-evidence\staging-ledger-20261223.json`.

| | |
| --- | --- |
| Migrations applied on staging | **218** |
| Newest applied | `20270102100000` |
| Applied on staging but **absent** from the candidate | **0** |
| In the candidate and **not** applied — true pending | **exactly 2** |

This matches the expected baseline exactly: **218 + 2 = 220**.

> **A reconciliation note worth recording.** A first reading of the ledger appeared to show eight
> migrations applied to staging with no local counterpart. That was wrong, and the cause was the
> worktree the command was run from: the `supabase` CLI must run where the project is linked, which
> is the *documentation* worktree, whose branch is behind the release lineage. The empty `local`
> column therefore described that worktree's files, not a staging discrepancy. Reconciling the
> remote set against the **candidate's** files directly gives zero divergence. Recorded because the
> wrong reading would have stopped a sound release.

### 1.3 The exact pending migrations, with checksums

Filenames and contents read from source, not inferred.

| File | Git blob | SHA-256 of contents | Bytes |
| --- | --- | --- | --- |
| `20270102120000_wave1_document_evidence.sql` | `f24ea93ef7e4047903b8b2c79de0e6988856b2fa` | `35edf5c53d9bb0e75b5e6908d1f3d5470ad7c78646c2fa61dad6c54ebef20fd2` | 5,862 |
| `20270102130000_wave1_signed_agreement_delete_guard.sql` | `58526798b54e9ff786a0cddbad46b320af23e891` | `c699cdfe56f54c6a0a5da4d1672194b49a1c8efb873da8a8e41ea1336b2aefdc` | 2,415 |

Both are **forward-only**. Neither drops a column, drops a table, rewrites history, or alters an
existing migration file.

### 1.4 Exact-SHA remote certification

[Run 51491924200](https://github.com/wiredmediadigital/atlas-car-rental-saas/actions/runs/51491924200)
on `8fcc1aca481f5c697229f3020550224a174f1434` — **11 of 11 jobs succeeded**:

Canonical suite shards 1–6 · Static analysis · Guarded staging build · Canonical inventory
reconciliation · PostgreSQL concurrency and full migration replay · Certification gate.

---

## 2. PostgreSQL concurrency reconciliation (A2)

The reported "75 of 76" and the final green certification are **two different runs**, and the
difference is fully explained.

| | Red run `a3398be` | Green run `8fcc1ac` |
| --- | --- | --- |
| Concurrency test files | 9 | **9** |
| Concurrency tests | 76 | **76** |
| Passed | 75 | **76** |
| Run completed | yes | yes |

**Which assertion did not pass:** `keeps the untaxed Airport Delivery through a mixed-tax amendment
and extension`, in `concurrency/mp026-invoice-lifecycle.concurrency.test.ts`.

**What kind of failure it was:** neither an assertion failure nor a teardown error. The test threw
while writing instrumentation:

```
Error: ENOENT: no such file or directory, open 'E:/pevvy-evidence/uat-1222/real-preview.json'
```

That path was debug instrumentation recovered verbatim with the test from a Windows worktree. It
exists on the development machine and cannot exist on a Linux runner. **The behaviour under test
never failed.** The write is now opt-in through `PEVVY_CONCURRENCY_EVIDENCE`, matching how the PDF
suites gate their artifacts, and a write failure can no longer decide whether a test passed.

**Did the exact final candidate pass the complete gate:** yes. 76 of 76, nine files.

**Was any certification requirement weakened, skipped or excluded:** **no**, and the evidence is the
counts themselves. Both runs collected **the same nine files and the same 76 tests**. A green result
reached by excluding a test would show a lower count. It does not.

**Two corrections this resolves, recorded rather than quietly dropped:**

1. The **two cleanup errors** attributed to an earlier local concurrency run **did not reproduce**
   in CI against real Docker PostgreSQL.
2. The local hypothesis that `dropdb` fails without `--force` when a session lingers is therefore
   **unsupported by evidence and was not implemented**, as instructed.

---

## 3. Dependency security clearance (A3)

Verified directly by the lead, independently of the specialist report:

- `git diff origin/staging..8fcc1ac -- package.json package-lock.json` is **empty**. Wave 1's
  dependency manifests are **byte-identical to the deployed staging baseline**.
- `react-router` and `react-router-dom` both resolve to **7.18.5** — the patched version.

**The consequence matters for release reasoning: the React Router remediation is already live on
staging.** It is inherited by this candidate, not introduced by it, so promotion carries no
dependency change at all for Wave 1.

From the dependency specialist, with its own evidence classification preserved:

| Item | Disposition |
| --- | --- |
| React Router GHSA-x8j4-g9rr-8j87 (CVE-2026-139998) and five related advisories | Remediated at 7.18.5 in both candidates |
| undici 7.30.4 · cross-spawn 7.1.2 · parse5 8.1.1 · flatted 3.6.1 · semver 6.3.2/7.8.6 · minimatch 11.0.21 · eslint 10.15.0 · jsdom 29.1.1 | Present in both locks |
| `npm audit` and `npm audit --omit=dev` (Wave 2 worktree, real `node_modules`) | **0 vulnerabilities** |
| Wave 1 audit method | Lockfile comparison only — identical to a zero-audit baseline. **npm audit was not run in that worktree**, because its `node_modules` is a junction to another worktree |
| Remediation lost through either merge | **None.** Wave 2 differs from baseline by exactly one addition, `libphonenumber-js ^1.13.19` |
| Standing staging-only exception | Covers provider/infrastructure evidence only — Hostinger Node version, embedded undici, provider rescan. **Not broadened.** It carries no waiver for new application vulnerabilities and none for production |

**Hostinger reconciliation.** The repository holds an itemized 37-row owner-supplied scan mapping to
36 distinct identifiers, of which 36 are remediated and one (a Go advisory against `flatted`) is not
applicable to the npm JavaScript path. **A dashboard count is not a count of unique exploitable
application vulnerabilities**, and most listed items are dev/test toolchain rather than browser
bundle.

**What remains genuinely unavailable**, and should not be represented otherwise:

- Hostinger's build Node minor version, and the undici version embedded in that Node. A lockfile
  cannot patch code embedded in the runtime.
- Any post-remediation provider rescan.
- The scanned revision, path or workload.

**No dependency was modified under this program**, and none is proposed. Two MEDIUM residual items
are recorded for owner action: confirm the Hostinger Node minor (the build chain requires
`>=22.18`), and obtain the embedded undici version.

---

## 4. The six UAT remediations, verified present at `8fcc1ac` (A4)

| Finding | Verified in source |
| --- | --- |
| UAT-01 non-taxed product amendment | `amendment-preview.ts` — nullable tax collection normalised, malformed rejected |
| UAT-02 signatures in downloaded agreements | `contract-evidence.ts` — version binding, path binding, SHA-256 of both artifacts |
| UAT-03 combined-tax presentation | `pricing.ts` — reconciliation guard; a non-reconciling breakdown is discarded, never relabelled |
| UAT-04 Fleet settlement terminology | `VehicleCostPanel.tsx` — "Rental settlements"; calculations unchanged |
| UAT-05 explicit agreed daily rate | `hire-disclosure.ts` — frozen pricing only; never derived by division |
| UAT-06 EV battery terminology | `contract-document.tsx:545` via `energyLabel(vehicle.fuel_type)`, falling back to `'Fuel'` for legacy snapshots |

> **A false negative worth recording.** A first check grepped `contract-document.tsx` for the
> literal string "Battery" and reported UAT-06 missing. It is not missing: the word is produced by
> the shared `energyLabel` helper in `src/features/vehicles/energy.ts`, which is deliberately
> presentational — *"NOTHING HERE IS STORED… It is a label and a predicate."* The literal `'Fuel'`
> that does appear in that file at line 266 is the agency's own terms-clause heading, correctly left
> untouched. Absence from a narrow grep is not absence of behaviour.

Also verified present:

- Original issued-document retrieval with size and SHA-256 integrity verification.
- Append-once document evidence protections (`20270102120000`).
- Signed-agreement deletion protection (`20270102130000`).
- Tenant isolation unchanged — the cross-tenant guarantee remains the pre-existing storage policies
  scoping on `app.organization_id_from_storage_path(name)`; the new restrictive policies add
  within-tenant protection only.
- Account-closure purge compatibility — the purge empties children before parents, so no contract
  rows remain when it deletes a rental. Closure suites pass unchanged, 49 tests.
- The three corrected regression tests.

**No new product behaviour was introduced during this verification.**

---

## 5. Document-integrity qualifications (A5)

These four are **different things** and are not used interchangeably.

| # | Capability | Status |
| --- | --- | --- |
| 1 | **Original issued PDF** | **EXISTS.** Stored once, write-once, verified on retrieval against recorded byte size and SHA-256 |
| 2 | **Recorded signature evidence** | **EXISTS.** Signer name, server-set `signed_at` from `clock_timestamp()`, optional PNG whose SHA-256 is embedded in its own path and checked before rendering |
| 3 | **Regenerated signed agreement** | **EXISTS.** Rendered on demand from the frozen snapshot plus the recorded evidence |
| 4 | **Immutable stored signed PDF artifact** | **DOES NOT EXIST** |

**Capability 4 is not claimed, and must not be.** There is no stored byte-for-byte signed artifact.
The signed copy a user downloads is produced at download time.

**The disclosure is on the document itself**, verified by eye in the rendered PDFs: the signature
block is headed *"Signed copy · ATL-2028-00042 · Version 2"* and carries the line *"Rendered from
the recorded signature and issued terms."* It does not present itself as an original.

**Recorded as a separate future enhancement:** immutable signed-artifact storage — persisting the
rendered signed PDF once, with its own hash, so repeated downloads return identical bytes rather
than a faithful re-render. **Not in scope here**, and no document versioning subsystem has been
introduced.

**No claim is made or supported regarding legal enforceability or cryptographic digital-signature
compliance.** Those would require separate evidence that does not exist.

---

## 6. Controlled staging release preparation (B)

### 6.1 Read-only preflight — evidence classification

The three columns are deliberately distinct. **Data API isolation alone is not complete writer
containment**, and is not treated as such.

| Control | Independently verified | Owner attestation required | Unavailable |
| --- | --- | --- | --- |
| Staging source and migration parity | **Yes** — 218 applied, 0 divergent, 2 pending | — | — |
| Candidate identity and CI | **Yes** — SHA, tree, 11/11 | — | — |
| Backup freshness and recovery readiness | — | **Yes** — fresh backup timestamp and named recovery operator | — |
| Data API exposure configuration | — | **Yes** — current exposed-schema selection | — |
| Auth restrictions (signup, anonymous) | Partly — `disable_signup: true`, `external.anonymous_users: false` in repo config | **Yes** — deployed dashboard state | — |
| Storage access and policies | **Yes** in source | **Yes** — deployed policy state | — |
| Stripe sandbox webhook delivery and retry state | — | **Yes** — unprocessed/failed counts and next due date | — |
| Scheduled jobs and asynchronous workers | **Yes** — only `account-closure.yml` has a cron, and it targets **production**; the staging variant has no schedule | — | — |
| Edge Function writers | — | **Yes** — which functions are deployed and ACTIVE | Edge runtime inactivity cannot be independently proven; invocation logs unavailable at the current subscription |
| External integrations and other known writers | — | **Yes** | — |
| Hostinger deployment configuration | — | **Yes** — branch, build command, Node minor | Build Node minor and embedded undici |
| Dependency security disposition | **Yes** — manifests identical to deployed baseline | — | Provider rescan |

### 6.2 Ordered release procedure

Each step states its own stop condition. **Any failed verification halts the sequence at that step.**

1. **Fresh owner authorization.** Naming this exact SHA. Prior authorizations do not carry forward.
2. **Final safety-gate verification.** Immediately before application, re-verify: linked project is
   `yeklucfthspvejlkffln`; candidate SHA and tree; both migration checksums; 218/2 ledger position;
   no competing in-progress release; zero open transactions. *Stop if any value moved.*
3. **Writer isolation.** Disable the Data API. Confirm signup and anonymous sign-in remain off.
   Confirm no scheduled job targets staging. **Storage containment is assessed in 6.3.**
4. **Drain.** Observe **more than 400 seconds** after verified disablement, then re-check
   `pg_stat_activity` for idle-in-transaction sessions and open transactions. *Stop if any writer is
   active.* The established requirement is retained; nothing weaker is proposed.
5. **Apply only the two certified migrations**, by `npx supabase db push` after a `--dry-run`, never
   through the SQL editor and never through an MCP `apply_migration`.
6. **Verify the ledger reads 220 applied, 0 pending, 0 divergent, 0 remote-only.**
7. **Verify the protections took effect**: the presentation marker applies to new issues only; the
   append-once signature and write-once PDF rules reject a second write; an authenticated user
   cannot delete a referenced evidence object; a rental with a signed agreement refuses deletion
   while one with an unsigned agreement still deletes.
8. **Non-force fast-forward promotion** of `8fcc1aca481f5c697229f3020550224a174f1434` to
   `origin/staging`. No force, no history rewrite.
9. **Hostinger deployment and served-asset verification.** Confirm the served bundle is built from
   the promoted commit and that staging indexing protections survive.
10. **Controlled restoration.** Re-enable the Data API to **exactly the pre-release exposed-schema
    selection** — restoration is to the configuration that was actually deployed, not to what a file
    declares. **Never expose `app`.**
11. **Post-restoration checks.** Anonymous REST denied; `app` schema unreachable; booking surface
    behaves as configured; no privileged key in the served bundle.
12. **Targeted owner UAT** per `PEVVY_WAVE_1_TARGETED_OWNER_RETEST_GUIDE_20261222.md`.

### 6.3 Storage writer containment for the document evidence migration

**Assessment: no additional Storage containment is required, and the reasoning is specific.**

`20270102120000` creates functions, triggers and policies. It writes no storage object, mutates no
existing row, and has no dependency on concurrent Storage activity. Its new restrictive policies
constrain **future** authenticated writes; they do not retro-evaluate existing objects.

The one real interaction is ordering: once the policies exist, an authenticated user can no longer
delete or overwrite an object that a contract references. That is the intended effect, it is
immediate, and it does not require a quiet period to become safe.

**This classification should be explicitly accepted by the owner rather than assumed**, as was done
for the previous release.

### 6.4 Partial-failure handling

| If this fails | Then |
| --- | --- |
| Safety gate at step 2 | Stop. Nothing has changed. Reconcile and re-authorize |
| Drain never settles | Stop. Do not apply with a live writer. Identify the writer first |
| First migration fails | Postgres rolls back that migration's transaction. The ledger stays at 218. **Stop** — do not attempt the second |
| Second migration fails | The ledger reads 219. **This is a valid forward-only state**, not a corrupt one: the document evidence migration stands alone and the delete guard is additive. Stop, restore service, and treat 219 as the new baseline |
| Post-application verification fails | Do **not** roll back the database. Stop, leave the Data API disabled, and report |
| Promotion or Hostinger deployment fails | Database is ahead of the frontend. Both migrations are additive and the prior frontend continues to work. Fix forward |

**Explicitly not proposed:** destructive database rollback, `supabase migration repair`, restoring a
backup to undo a successful migration, or reopening services before verification completes. The
recovery position is **forward-only**.

---

## 7. Consolidated owner authorization statement

The following is the single decision required. It covers every read-only step already performed and
every step in 6.2; **no separate approval is sought for individual preparation steps.**

> **Requested authorization — Wave 1 staging release**
>
> I authorize application of exactly two certified migrations —
> `20270102120000_wave1_document_evidence.sql`
> (SHA-256 `35edf5c5…ef20fd2`) and `20270102130000_wave1_signed_agreement_delete_guard.sql`
> (SHA-256 `c699cdfe…6b2aefdc`) — to the staging project **`yeklucfthspvejlkffln`**, taking the
> ledger from **218 to 220**, followed by non-force fast-forward promotion of
> **`8fcc1aca481f5c697229f3020550224a174f1434`** to `origin/staging` and Hostinger deployment.
>
> I confirm, or will supply at step 1:
> 1. A **named recovery operator** and a fresh backup timestamp.
> 2. The **current deployed exposed-schema selection**, to which restoration will return.
> 3. Acceptance of the **Storage containment classification in 6.3**.
> 4. Acknowledgement that **Edge Function runtime inactivity cannot be independently verified** at
>    the current subscription, and that database-side inactivity is what is proven.
>
> Production remains unauthorized. C2 activation, account purge, billing webhook deployment and
> Stripe replay remain out of scope.

---

## 8. Remaining release blockers

| # | Blocker | Owner action |
| --- | --- | --- |
| 1 | Fresh authorization naming this SHA | The statement in §7 |
| 2 | Named recovery operator and backup freshness | Dashboard + confirmation |
| 3 | Current deployed exposed-schema selection | Dashboard reading |
| 4 | Storage containment classification acceptance | Confirmation |
| 5 | Stripe webhook delivery/retry state | Dashboard reading |
| 6 | Hostinger Node minor (build chain needs `>=22.18`) and embedded undici | Provider |

**None of these is a code defect.** The candidate itself is certified and carries no known defect
blocking release.

## 9. Status classification

| State | What is true |
| --- | --- |
| Implemented | Six UAT remediations, document evidence protections, signed-agreement delete guard |
| Certified | `8fcc1ac` — local gates and 11/11 exact-SHA CI |
| **Deployed** | **Nothing** |
| **Owner accepted** | **Nothing** |
