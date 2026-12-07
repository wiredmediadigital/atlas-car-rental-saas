# Production release manifest

- Candidate: `feat/maintenance-management-20261125`
- Base: `112cc994acaef9dc9f0904c719de4d277d696db3`
- Scope: staging-only Maintenance Management.
- Production project: `ysnumxtzcgzyabrghxwq`, unchanged and not accessed.
- Production release: NO-GO.
- Latest candidate: `977e32e`; corrective staging migration applied, production unchanged.

Promotion requires staging migration, guarded browser build, Hostinger binding,
and authenticated acceptance evidence.

## MP-026 status (2026-12-06)

- MP-026 migration `20261206100300_mp026_invoice_eligibility.sql` is staging-only.
- Candidate artifact provenance and authenticated responsive browser acceptance
  are not yet evidenced.
- Production promotion remains NO-GO and unauthorized.

## Maintenance acceptance remediation — 2026-11-26

- Candidate: `fix/maintenance-manual-acceptance-20261125`
- Base: `977e32eb3447af2ec886cb512e8a9f06212b4259` (= `origin/staging`)
- Corrective migration: `20261125130000_maintenance_acceptance_remediation.sql`
- Staging migration: **NOT APPLIED**. The dry run confirmed it as the only
  pending migration, then the push was refused by the execution environment's
  safety classifier. Staging remains at 139 migrations, ending
  `20261125120000`, verified read-only afterwards.
- Staging source push: **NOT PUSHED**, deliberately. The frontend reads columns
  the migration adds, so publishing it first would break staging.
- Production project `ysnumxtzcgzyabrghxwq`: unchanged, not accessed, not linked.
- Production release: **NO-GO**.

### Staging Edge Function parity gap

Three of nine functions are deployed to staging: `billing`, `billing-webhook`,
`pricing`. Not deployed: `account-closure`, `account-closure-notice`,
`gps-provider`, `mfa-reset`, `public-booking`, `team-invitations`. Hosted
acceptance of public booking, account closure, MFA reset and team invitations is
blocked by this, not by a maintenance regression. Deploying them needs its own
owner approval and was not attempted.

### Outstanding before promotion

- Owner manual acceptance of the 26 maintenance scenarios.
- Independent concurrency verification (PGlite cannot provide two independent
  hosted transactions).
- Hostinger deployment-to-commit attribution.
- A decision on whether eleven incident and maintenance write RPCs should ask
  `app.billing_require_write`.

## Staging deployment executed — 2026-11-26

- Published commit: `caf6cd1452ed1060e010ebdd1f30daf737f364eb`
- Reviewed code commit: `4772e242e6d3b5fb004387776645de4a7a4a62cf` (ancestor, verified)
- `origin/staging`: `977e32e..caf6cd1`, fast-forward, no force. `origin/main` unchanged
  at `31383a97eb8e000f9189913b255af4da22bf3a26`.
- Staging migration `20261125130000_maintenance_acceptance_remediation.sql`: **APPLIED**
  by the owner. Ledger verified independently: 140 local, 140 applied, zero drift, last
  applied `20261125130000`.
- Function permissions after the migration, **owner-verified** (not independently
  verified; this session holds no SQL access to staging): `authenticated` true,
  `service_role` true, `anon` false.
- Hostinger staging publication: **verified by content.** Manifest moved
  `f722d3d1…`/192 files to `8cfefba1…`/196 files, project ref `yeklucfthspvejlkffln`.
- Deployed artifact SHA differs from the locally guarded `c09c4524…`. Investigated:
  every deployed JavaScript file is byte-identical to the guarded artifact once content
  hashes are normalised; the only content difference in the bundle is two Tailwind LAB
  colour values differing in the sixth decimal place in `index.css`. The manifest hashes
  filenames as well as contents, so differing chunk hashes change it. The deployed build
  is the reviewed source.
- Deployed configuration: production project reference absent, no secret key, staging
  reference present; the `env` chunk is byte-identical to the guarded artifact.
- Edge Functions: **none deployed.** Three of nine live (`billing`, `billing-webhook`,
  `pricing`). Hosted public booking, account closure, MFA reset and team invitations
  remain blocked by this pre-existing gap.
- Production project `ysnumxtzcgzyabrghxwq`: unchanged, not accessed, not linked.
- Production release: **NO-GO.**

### Outstanding before promotion

- Owner manual acceptance of the 26 maintenance scenarios. The 11/11/4 baseline stands.
- Assignment activation defaulting ON against the STG-02 contract — owner decision.
- A decision on whether eleven incident and maintenance write RPCs should ask
  `app.billing_require_write`.
- `withdraw-active-swap.test.ts` is absent from this branch, so nothing asserts the
  withdrawn vehicle swap stays withdrawn.
- A reproducible deployment artifact hash: Hostinger rebuilds from source rather than
  publishing the reviewed artifact, so the expected-SHA control cannot currently pass.
- Independent concurrency verification.

## Preventive servicing deployment closure — 2026-11-26

- Published commit: `dd01c82c2e1da56edcb143c9186d9b6f3feae323`
- `origin/staging`: `0f4fc5e..dd01c82`, fast-forward, no force. `origin/main` unchanged at
  `31383a97eb8e000f9189913b255af4da22bf3a26`.
- Staging migration `20261126120000_maintenance_service_plan_advancement.sql`: **APPLIED**
  by the owner. Ledger verified independently: **141 local, 141 applied, zero drift**, last
  applied `20261126120000`.
- Function permissions after the migration: **independently verified on the hosted
  database** by reading back the live schema — not owner-reported, unlike the previous
  entry. `maintenance_fleet_downtime` and `maintenance_complete`: `authenticated` true,
  `service_role` true, **`anon` absent**; both SECURITY DEFINER with
  `search_path = public, pg_temp`; the downtime function scoped by `app.is_org_member`
  within its own WHERE clause.
- PostgREST exposure confirmed live: anonymous call returns `42501 permission denied for
  function`, not `PGRST202`, so the schema cache has reloaded.
- **No migration was created by this package.** `supabase/migrations/` is unchanged at 141.
- Hostinger staging publication: **verified by content.** Manifest moved `9a8ba920…`/198
  files to `e4c58644…`/199 files, project ref `yeklucfthspvejlkffln`. 173 asset files
  crawled; 171 of 171 `.js` served as JavaScript; 0 production references; 0 secret keys.
- The single added file was investigated, not assumed: the previous commit rebuilds to 198
  files and `f5e07fe48e3a17c0…`, exactly its recorded hash, and the 199th file is
  `assets/api-*.js` emitted as a shared chunk now that the Vehicles page reaches it.
- Deployed artifact SHA still differs from the locally guarded `09ef62a8…`; the host
  rebuilds from source rather than publishing the reviewed artifact. File count matches.
- Edge Functions: **none deployed.** Six of nine remain undeployed, as before.
- Production project `ysnumxtzcgzyabrghxwq`: unchanged, not accessed, not linked.
- Production release: **NO-GO.**

### Outstanding before promotion

- Owner manual acceptance of **scenario 19** (preventive servicing) and **scenario 28**
  (maintenance dashboard). The register stands at 26 passed / 1 failed / 0 untested and the
  11/11/4 owner baseline is unchanged.
- The 12 pre-existing lint errors in `incidents/api.ts`, `IncidentNewPage.tsx` and
  `RentalNewPage.tsx`.
- Six undeployed staging Edge Functions.
- A reproducible deployment artifact hash.
- Independent concurrency verification.
- Assignment activation defaulting ON against the STG-02 contract — owner decision.
- Whether eleven incident and maintenance write RPCs should call
  `app.billing_require_write` — owner decision.

## Maintenance Management functional acceptance — 2026-11-26

- Owner final manual acceptance: **28 scenarios, 28 passed, 0 failed, 0 pending**, no
  owner observations. Scenario 19 and scenario 28 were the last two confirmed.
- Accepted staging commit: `131ac9a0fbb8f82787c0a17079d042c7c5bb37d0`, deployed artifact
  `e4c586445ed429e7986c344e5d10d17328938eaaf2e10a8d3836785be2a1f698`, 199 files, verified
  by content.
- Migration ledger at acceptance: **141 local / 141 applied / zero drift**, last applied
  `20261126120000`.
- Status: **FUNCTIONALLY ACCEPTED — CLOSED.** Scope frozen.
- **Production release: NO-GO.** Functional acceptance is not production deployment
  authorization. Every outstanding gate in `PRODUCTION_RELEASE_CHECKLIST.md` is preserved
  unchanged — notably the six undeployed Edge Functions, the unreproducible deployment
  artifact hash, independent concurrency verification, the STG-02 assignment-activation
  decision, the `app.billing_require_write` decision, and the absence of a down migration.
- Production project `ysnumxtzcgzyabrghxwq`: unchanged, not accessed, not linked.

## Incident Management dashboard — 2026-11-26

- Published commits: `a2861b8`, `b163cc6`.
- `origin/staging`: `131ac9a..b163cc6`, fast-forward, no force. `origin/main` unchanged at
  `31383a97eb8e000f9189913b255af4da22bf3a26`.
- **No migration created.** `supabase/migrations/` unchanged at 141 local / 141 applied.
- Hostinger staging publication: **verified by content.** Manifest `e4c58644…`/199 →
  `ff41ee11…`/199, project ref `yeklucfthspvejlkffln`. 173 asset files crawled; 171 of 171
  `.js` served as JavaScript; 0 production references; 0 secret keys; all eight
  release-unique strings present; all six accepted-release probes still present.
- Maintenance Management: **not reopened.** Its 28/28 acceptance and scope freeze stand.
- Acceptance: **scenario 29 PASS (2026-11-26), 13/13 verification items, no observations.**
  Incident Management, including its dashboard, is **FUNCTIONALLY ACCEPTED — CLOSED** and
  frozen. Evidence: `Reports/PEVVY_INCIDENT_MANAGEMENT_FINAL_ACCEPTANCE.md`.
- Production project `ysnumxtzcgzyabrghxwq`: unchanged, not accessed, not linked.
- Production release: **NO-GO.**

### Outstanding before promotion

Everything listed under the preventive servicing entry above, unchanged. The owner
acceptance gate is now **closed** for Maintenance (28/28) and Incident Management
(scenario 29, 13/13); every other gate stands. The two pre-existing
`IncidentNewPage.tsx` lint errors remain; that file is incident reporting and was
deliberately not modified.

## Rental Financial Adjustments — 2026-11-27

- Published commits: `7664645`, `b402ba2`, `967833f`, `497e6fb`.
- `origin/staging`: `bc4139a..497e6fb`, fast-forward, no force. `origin/main` unchanged at
  `31383a97eb8e000f9189913b255af4da22bf3a26`.
- **Migration applied to staging:** `20261126130000_rental_charge_integrity.sql`, SHA-256
  `ee503f7790b09692c8546a6435c5acd5ff0231400087fb6f801725637a574f5e`, 1,087 lines /
  47,450 bytes. Ledger **142 local / 142 applied, zero drift**.
  - The owner's authorization expected 141 applied before application; staging already
    reported 142. **It was not applied from this session.** The 46 statements recorded in
    `supabase_migrations.schema_migrations` were compared against the approved file and
    are character-identical once the CLI's stripped separators are accounted for, so what
    is applied is the approved migration. Reported in §2.1 of the implementation report.
- Hosted staging schema verification: **39 catalog checks and 30 behavioural checks, all
  passing.** The behavioural checks ran inside a transaction that was rolled back; a count
  taken afterwards confirmed no QA record persisted and that existing record counts were
  unchanged (4 rentals, 4 charge lines, 5 payments).
- Hostinger staging publication: **verified by content.** Manifest
  `9a8ba920…`/199 → `c9f211de…`/199, project ref `yeklucfthspvejlkffln`. 172 asset files
  crawled; 170 of 170 `.js` served as JavaScript; 0 production references; 0 secret key
  values; all 16 release-unique strings present; all 4 accepted-release probes still
  present.
- Local guarded build: 199 files, SHA-256
  `ea3c41b0e06fc2f1538447e8dfe47cee9329f1a253dfab18ce5aab6e693f4875`. The guard refused
  `.env.local` (production project) and the legacy JWT anon key before it would build.
- Maintenance downtime caption correction `7664645`, held since 2026-11-26, travelled with
  this deployment as authorized rather than prompting one of its own.
- Maintenance Management (28/28), Incident Management (scenario 29) and Driver
  availability (9/9): **not reopened.** Their acceptances and scope freezes stand.
- Test suite: 4,127 tests, **4,123 pass, 4 pre-existing failures** (three assignment,
  one billing definer gate). The billing failure names eleven incident and maintenance
  RPCs and **neither `rental_extend` nor `rental_reprice`**, which is the evidence that
  making them SECURITY DEFINER opened no ungated write path.
- Lint: 3 errors, 14 warnings, **all pre-existing** in `RentalNewPage.tsx` and
  `IncidentNewPage.tsx`, both untouched and blamed to 2026-11-25.
- Acceptance: **NOT ACCEPTED.** Scenarios 30–34 in
  `Reports/PEVVY_RENTAL_FINANCIAL_ADJUSTMENTS_ACCEPTANCE.md` are the owner's pass and have
  not been run. No responsive screenshots were captured; visual verification at the four
  widths is scenario 34.
- Production project `ysnumxtzcgzyabrghxwq`: unchanged, not accessed, not linked.
- Production release: **NO-GO.**

### Outstanding before promotion

Everything listed under the Incident Management entry above, unchanged, plus:

- Amendment history is **not** preserved for a reservation repriced before any contract is
  issued. Where a contract exists the superseded version preserves the previous hire;
  where none exists nothing does. Needs a further migration and its own authorization, and
  the acceptance requirement covering preservation of authorized amendment history must
  not be marked complete until then.
- `app.rental_is_finalized` and `app.rental_charges_purge_exempt` are SECURITY DEFINER and
  executable by `authenticated`, structurally, because the integrity guard runs as the
  caller. Read-only boolean oracles; accepted residual exposure.
- Any future owner-owned SECURITY DEFINER function able to write `rental_line_items`
  inherits the guard's exemption by virtue of its ownership.
- No down migration exists for `20261126130000`; reverting requires a new forward one that
  decides what to do with reversal lines already posted.

## Rental financial amendment history remediation — 2026-11-27

- **Migration created, NOT applied.**
  `20261127100000_rental_pricing_amendment_history.sql`, SHA-256
  `27b8f62d7ee1f7dfcb9ec6b3aaaedd8bf1e0de1f59414787261c3142d5ee7308`, 621 lines /
  26,305 bytes. Ledger **143 local / 142 remote — exactly one pending**.
- Hosted application requires separate owner authorization and has not been performed.
  No remote command beyond read-only ledger verification was run.
- Creates `public.rental_pricing_amendments` (no insert, update or delete grant for any
  browser role), `app.record_rental_pricing_amendment`,
  `app.require_rental_pricing_amendment_evidence` and the deferred constraint trigger
  `rental_line_items_amendment_evidence`. Redefines `public.rental_extend`,
  `public.rental_reprice` and `app.organization_purge_tables`. Public RPC signatures
  unchanged. `app.guard_rental_line_item_integrity` and the cancellation settlement
  boundaries from `20261126130000` are untouched.
- No frontend depending on this migration has been deployed.
- Acceptance: **scenario 35 added, not run.** Scenarios 30–34 remain not run.
- Production project `ysnumxtzcgzyabrghxwq`: unchanged, not accessed, not linked.
- Production release: **NO-GO.**

## Rental financial and lifecycle integrity closure — 2026-11-27

- **Migration amended in place, still NOT applied.**
  `20261127100000_rental_pricing_amendment_history.sql`, SHA-256
  `d0d9ca39487486c1cb7e492364a7a7e28bcf4e4f317c4dcc70234ee74b553890`, 798 lines /
  35,823 bytes. Supersedes the earlier `27b8f62d…` at 621 lines. Ledger **143 local /
  142 remote — exactly one pending**, confirmed by a read-only dry run.
- No previously applied migration was modified and no second migration file created.
- Adds `app.guard_rental_pricing_inputs` and trigger `rentals_guard_pricing_inputs`;
  tightens `app.require_rental_pricing_amendment_evidence` to match each mutation's
  signature; changes `rental_pricing_amendments.amended_at` to `clock_timestamp()`.
- **No change to the assignment gate** — the reported defect is absent from the effective
  schema. A regression test was added.
- Hosted application still requires separate owner authorization. No remote command
  beyond read-only ledger verification and a dry run was run. Production not accessed.
- No frontend depending on this migration has been deployed. `origin/staging` remains
  `aa94dc3`; `origin/main` remains `31383a9`.
- Acceptance: scenario 35 gains sub-check 35h for lifecycle integrity. The register is
  not expanded. Scenarios 30–35 remain not run.
- Production release: **NO-GO.**

## Work Package 4 — staging deployment — 2026-11-27

- Published commits: `e350322`, `f414616`, `09c9954`, `357961e`.
- `origin/staging`: `aa94dc3..357961e`, fast-forward, no force. `origin/main` unchanged
  at `31383a97eb8e000f9189913b255af4da22bf3a26`.
- **Migration applied to staging:** `20261127100000_rental_pricing_amendment_history.sql`,
  SHA-256 `d0d9ca39487486c1cb7e492364a7a7e28bcf4e4f317c4dcc70234ee74b553890`, 798 lines /
  35,823 bytes. Ledger **143 local / 143 applied, zero drift**. Applied by the owner, not
  from the session; applied statements verified identical to the approved file.
- Hosted schema verification: **33 catalog checks and 24 behavioural checks, all
  passing.** Behavioural checks ran in a rolled-back transaction; existing records
  unchanged at 4 rentals, 4 charge lines, 5 payments, 3 contracts, and no QA residue.
- Local guarded build: 199 files, SHA-256
  `0ef652a76d1218b45ae3c152de9fda210493530339f2ade11a0a87663d4f79ed`.
- Hostinger staging publication: **verified by content.** Manifest `554d9c72…`/199 →
  `2f6f37db…`/199, project ref `yeklucfthspvejlkffln`. 172 asset files crawled; 170 of
  170 `.js` served as JavaScript; 0 production references; 0 secret values; 23 of 23
  release-unique strings; 6 of 6 responsive classes; 7 of 7 accepted-release probes.
- Regression: 400 of 400 focused tests on the deployment candidate; full suite 4,198 with
  4,194 passing and the four established baseline failures. Zero new failures.
- Maintenance Management (28/28), Incident Management (scenario 29) and Driver
  availability (9/9): **not reopened.**
- Acceptance: **NOT ACCEPTED.** Scenarios 30–35 prepared and executable; none run. No
  responsive check verified visually by the implementer.
- Production project `ysnumxtzcgzyabrghxwq`: unchanged, not accessed, not linked.
- Production release: **NO-GO.**

## Production hardening — 2026-11-27

- **Five migrations developed, NOT applied.** Ledger 148 local / 143 remote.

  | File | SHA-256 | Bytes |
  |---|---|---|
  | `20261128100000_rental_lifecycle_authorization.sql` | `36bcd48a259b6f59c3e048f31c77319ccda93bd1155d57b76412e929e3fc9fbf` | 12,171 |
  | `20261128110000_billing_authorization_matrix.sql` | `60830dfab601498230f1769438ffac0b050bfdb1299aeb832d5212051db9e57f` | 11,275 |
  | `20261128120000_amendment_evidence_one_to_one.sql` | `8ead334c1f96d9a8001ba2a9552875bc46680308da3ca1f11a451e1d074d7ab4` | 13,198 |
  | `20261128130000_maintenance_expense_integrity.sql` | `71782326dafee8bd971bf0b0a9c242e7ed2f81b406a3da84fda0b3268a7288f5` | 9,068 |
  | `20261128140000_assignment_activation_default_off.sql` | `59135446944eed8bfd955011621cc2af076a0413f3a5f5e9f880aed9bbee2134` | 11,130 |

- Hosted application requires separate owner authorization and has not been performed. No
  remote command beyond read-only ledger and Edge Function inventory reads was run.
- Guarded staging build: 199 files, SHA-256
  `be240a5b44a0af9c8c9e4e6c1fe8d018a46f7db59979f3e08e560d736c24e228`.
- Nothing deployed. `origin/staging` unchanged at `5634555`; `origin/main` unchanged at
  `31383a9`.
- Hosted Edge Function inventory reconciled read-only: **four of nine ACTIVE** on staging
  (`billing`, `billing-webhook`, `pricing`, `team-invitations`), not three. The gate
  record saying six are undeployed is stale; it is five. No secret read, no redeploy, no
  destructive closure action.
- Work Package 4: **FUNCTIONALLY ACCEPTED — CLOSED**. Roadmap completion 4 of 10.
- Production project `ysnumxtzcgzyabrghxwq`: unchanged, not accessed, not linked.
- Production release: **NO-GO.**

## Final hardening corrections — 2026-11-27

- **Two of the five unpublished migrations were amended.** Earlier checksums are superseded.

  | File | SHA-256 | Bytes |
  |---|---|---|
  | `20261128100000_rental_lifecycle_authorization.sql` | `43c9b2e7dbeacb218da8a15b639e649f8fdbe2b110bbb2e7f7d4de7d9c744094` | 17,063 |
  | `20261128110000_billing_authorization_matrix.sql` | `60830dfab601498230f1769438ffac0b050bfdb1299aeb832d5212051db9e57f` | 11,275 |
  | `20261128120000_amendment_evidence_one_to_one.sql` | `8ead334c1f96d9a8001ba2a9552875bc46680308da3ca1f11a451e1d074d7ab4` | 13,198 |
  | `20261128130000_maintenance_expense_integrity.sql` | `1defc28e664f859540316015f2769496b1e4e1d1cd9c4208dd415f0ffb881b47` | 12,461 |
  | `20261128140000_assignment_activation_default_off.sql` | `59135446944eed8bfd955011621cc2af076a0413f3a5f5e9f880aed9bbee2134` | 11,130 |

- **None of the 143 applied migrations was modified.** Ledger 148 local / 143 remote.
- **Dry run clean**: exactly five migrations, no seeds, no role changes, exit 0.
- **Read-only hosted preflight performed** against `yeklucfthspvejlkffln`. Nothing written.
  - Amendment rows: **2**, not zero as previously published. Correction recorded.
  - Assignments the drainage would release: **zero**.
  - Maintenance expense anomalies: **zero**.
  - Explicit activation rows: **zero** — so every agency stops opening new assignments.
- **A return is now recorded once.** The duplicate check-in found by the concurrency run is
  corrected. **No return-correction workflow exists**; that gap is reported, not filled.
- **`public.expense_ledger` gains `maintenance_id`**, so the expense screens can show the
  attachment the database refuses to let them break.
- **The guarded staging build was NOT re-run.** It needs the staging browser publishable
  key, which is not on this machine; a credential fetch was denied and not worked around.
  The standing artifact `be240a5b…` is **stale** and is not offered as a substitute.
- Edge Functions: **four deployed, five undeployed**. None deployed under this instruction.
- Production project `ysnumxtzcgzyabrghxwq`: **not accessed, not connected to, not named in
  any query**. The only local browser credentials point at production and were not used.
- Production release: **NO-GO.**

## Fresh staging artifact — 2026-11-28

| | |
|---|---|
| Source commit | `a1728a9d5f602f1788d1f6a9612069bddc55f61c` |
| Project reference | `yeklucfthspvejlkffln` |
| Files | **200** |
| Manifest SHA-256 | `e0261061734798d077423da9c2b4a200ec7eb672767e00294d20ae8998b7d352` |
| Build exit code | **0** |
| Production references | **zero** |
| Embedded private credentials | **zero** |

Supersedes `be240a5b44a0af9c8c9e4e6c1fe8d018a46f7db59979f3e08e560d736c24e228`, which is
stale and must not be used.

The browser publishable key was supplied by the owner, loaded inside the build process, and
is **not recorded anywhere in this repository**.

**Five migrations still unapplied. Awaiting explicit owner authorization. Nothing deployed.
Production NO-GO.**

## Staging release — 2026-11-28

**The five hardening migrations are APPLIED to hosted staging.**

| Applied version | SHA-256 |
|---|---|
| `20261128100000_rental_lifecycle_authorization.sql` | `43c9b2e7dbeacb218da8a15b639e649f8fdbe2b110bbb2e7f7d4de7d9c744094` |
| `20261128110000_billing_authorization_matrix.sql` | `60830dfab601498230f1769438ffac0b050bfdb1299aeb832d5212051db9e57f` |
| `20261128120000_amendment_evidence_one_to_one.sql` | `8ead334c1f96d9a8001ba2a9552875bc46680308da3ca1f11a451e1d074d7ab4` |
| `20261128130000_maintenance_expense_integrity.sql` | `1defc28e664f859540316015f2769496b1e4e1d1cd9c4208dd415f0ffb881b47` |
| `20261128140000_assignment_activation_default_off.sql` | `59135446944eed8bfd955011621cc2af076a0413f3a5f5e9f880aed9bbee2134` |

| | |
|---|---|
| Hosted ledger | **148 / 148**, zero drift, `upToDate: true` |
| Hosted verification | **73 checks, all passed** (44 structural, 29 behavioural) |
| Published commit | **`5198e0e`** on `origin/staging` (was `5634555`) |
| `origin/main` | **`31383a9` — unchanged** |
| Deployed site | `quantum-lavenderblush-buffalo-97.hostingersite.com` |
| Deployed artifact | **174 files**, 4,778,311 bytes, SHA-256 `29973cd46c7a38630bd78672433fca1788b898eb1b2b613fbd6008690d763a19` |
| Local artifact | 200 files, SHA-256 `e0261061734798d077423da9c2b4a200ec7eb672767e00294d20ae8998b7d352` |

**The two artifact hashes differ by design.** Hostinger rebuilds from the branch, so the
deployed build has its own chunk hashes. Recording the local hash as the deployed one would
be a false attestation; any future check that compares them will report a false mismatch.

Pre- and post-application data: rentals 5 → 5, line items 11 → 11, amendments 3 → 3,
payments 9 → 9, contracts 5 → 5, expenses 3 → 3, maintenance 8 → 8, assignments 14 → 14,
open assignments 2 → 2, activation rows 0 → 0, anomalies 0 → 0. **Nothing was released,
rewritten or repaired.**

Deployed-bundle scan: staging reference present; **no** production reference, secret key
material, `service_role` JWT, database password, access token or private key.

Production project `ysnumxtzcgzyabrghxwq`: **not accessed, not connected to, not referenced
in any deployed byte.** Production release: **NO-GO.**

## WP5 — Security Deposit Management, developed — 2026-11-28

**Five migrations developed, NOT applied.** Ledger 153 local / 148 hosted.

| File | SHA-256 | Bytes |
|---|---|---|
| `20261129100000_security_deposit_transfers.sql` | `63be9601d085fe1778f3e4e456254b449e60fb5c2cc6b84713f7a79fda00d03f` | 14,900 |
| `20261129100100_security_deposit_operations.sql` | `96605fa5cf326af8de29958c893a9eb4573dbe3ad28599b7e0ba4bc81ae342ad` | 18,440 |
| `20261129100200_security_deposit_charge_integrity.sql` | `1228834d46674d54bcc2e141560e42a9cbc698ad3ca5438e5e501a498c7d7350` | 6,653 |
| `20261129100300_security_deposit_reporting.sql` | `d3de808865f405f70426f759d2c7c96466c25446cc295eda5a5cf16d068ee456` | 7,953 |
| `20261129100400_security_deposit_purge.sql` | `40e424cb6b57cd96684abf47ad22ca8700760c1374e9a52dfe5741fea68ea6ac` | 3,117 |

**No business row is written by any of them.** Dry run clean: five migrations, no seeds, no
role changes.

| | |
|---|---|
| Guarded staging build | 200 files, SHA-256 `e0591428041cf22ff91f8b7a27ebec8b3716631991925d49590026d62c58d427`, exit 0 |
| Artifact scan | clean — no production reference, no credentials |
| Tests | 209 files, 4,377 tests, every file ran |
| Deposit concurrency | 8 scenarios, 27 of 27 assertions |
| Visual verification | **none, and none claimed** |

Nothing deployed. The WP5 branch `feat/wp5-security-deposits` is not pushed. The deposit
interface **depends on these migrations** and must not be published before they are applied.

Production project `ysnumxtzcgzyabrghxwq`: not accessed. **NO-GO.**

## WP5 — applied and deployed to staging — 2026-11-28

**Five migrations APPLIED.** Ledger **153 / 153**, zero drift, `upToDate: true`.

| Applied version | SHA-256 |
|---|---|
| `20261129100000_security_deposit_transfers.sql` | `63be9601d085fe1778f3e4e456254b449e60fb5c2cc6b84713f7a79fda00d03f` |
| `20261129100100_security_deposit_operations.sql` | `96605fa5cf326af8de29958c893a9eb4573dbe3ad28599b7e0ba4bc81ae342ad` |
| `20261129100200_security_deposit_charge_integrity.sql` | `1228834d46674d54bcc2e141560e42a9cbc698ad3ca5438e5e501a498c7d7350` |
| `20261129100300_security_deposit_reporting.sql` | `d3de808865f405f70426f759d2c7c96466c25446cc295eda5a5cf16d068ee456` |
| `20261129100400_security_deposit_purge.sql` | `40e424cb6b57cd96684abf47ad22ca8700760c1374e9a52dfe5741fea68ea6ac` |

| | |
|---|---|
| Published commit | **`86542e6`** on `origin/staging` (was `0c4b9f8`) |
| `origin/main` | **`31383a9` — unchanged** |
| Local artifact | 200 files, `e0591428041cf22ff91f8b7a27ebec8b3716631991925d49590026d62c58d427` |
| **Deployed artifact** | **174 files**, 4,783,245 bytes, `f1fdbfe5bc6daa8dc003c26e2f9a4695f82c0fe44daacd719f42a47dcf72fed5` |

**The two artifact hashes differ by design** — Hostinger rebuilds from the branch. Recording
the local hash as the deployed one would be a false attestation.

**Pre- and post-application data identical:** rentals 5, line items 11, payments 10,
contracts 5, amendments 5, maintenance 8, expenses 3, assignments 16; charges in 213,480;
refunds out 4,800. **No row written, released, reclassified or repaired.**

Recovery evidence at `E:\pevvy-wp5-preapply-20261128`: `schema.sql` 1,088,785 B
`e2d45ffc…`, `data.sql` 145,443 B `ac208ba3…`, `roles.sql` 370 B `168a95a9…`,
`reporting-functions-before.sql` 32,505 B `463b7c00…`. **Not restore-tested.**

Production `ysnumxtzcgzyabrghxwq`: not accessed, not named in any deployed byte. **NO-GO.**
