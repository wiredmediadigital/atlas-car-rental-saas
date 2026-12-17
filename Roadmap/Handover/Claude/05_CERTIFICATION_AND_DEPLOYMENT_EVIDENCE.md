# Certification, deployment and evidence ledger

**Evidence date:** 2026-12-17. This record reconciles the current implementation report and Core Product checkpoint. Reported certification is historical executed evidence; it was not rerun for this documentation-only handover.

## Source and migration identity

| Item | Verified / reported value |
|---|---|
| Core Product branch/worktree | `integration/master-roadmap` / `E:\pevvy-master-integration` |
| Current documentation HEAD | `e73157154708e1319a95c95c9ebb435607b58aa7` |
| Certified application source | `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` |
| Live `origin/staging` observed | `61258b3349fbeff4c4f87fcf85f9b7bffe83695e` |
| Supabase project | `yeklucfthspvejlkffln` |
| Live migration parity observed | 208 applied; latest `20261223100000`; 0 pending, divergent, or remote-only |

Application source and documentation HEAD differ because release records were committed separately. The later source-equal deployment was observed via authenticated Git read. No push or deploy was part of this handover.

### R4.1 migrations and checksums

1. `20261221100000_mp026_dr_d_r4_1_reserved_product_eligibility.sql` — `3A77B7B19DF2FA87B74CC692BFED755E1C5744D7B40D7883E97CBDDAA650DD11`
2. `20261222100000_mp026_dr_d_r4_1_customer_actual_returned.sql` — `A2C5999BFBB880132D90854BD20D9A53DB49576B306F4FB265ED9C904E4477BF`
3. `20261223100000_mp026_dr_d_r4_1_early_handover_rate_quote.sql` — `788FA361B3D681561A54445991BE8246A6B5B049817F1A3A13C8FC1FF3839115`

Full source lineage and database contract are indexed in [10](10_SOURCE_REFERENCE_INDEX.md). The R4.1 deployment replaced three migrations on the 205-migration R4 baseline and ended at 208; no new migration is authorized by the current handover.

## Local technical certification (final R4.1 candidate)

- Canonical suite: **276/276 files, 5,616/5,616 tests PASS**; inventory guard PASS.
- Native PostgreSQL concurrency: **7/7 files, 52/52 tests PASS**.
- Complete disposable migration-chain replay: **208 migrations**.
- TypeScript PASS.
- ESLint: 0 errors, 14 existing warnings.
- Changed-file formatting and Git whitespace PASS.
- Guarded staging build PASS; artifact 216 files; SHA-256 `b4958eddbfb97575892bf33a848219e76302bce2cc701bbef8042f38247958cf`.
- Financial A–S and early-handover scenario matrices are recorded as passing in the R4 report; the native database cases covered atomicity/concurrency. These do not reproduce the latest authenticated owner failure.

The final owner observation is a newly reported integrated staging failure after deployment. Local tests establish the tested contract for their fixtures; they do not prove that the owner’s exact staging rental, state, permissions and request passed. The actual authenticated response must be captured before the defect can be assigned a cause.

## Live staging operational evidence

The 2026-12-17 final post-restoration report records:

- Data API ON per owner confirmation. REST read returned anonymous HTTP 401 / `42501`, expected privilege denial; former disabled-API `PGRST002` absent.
- Auth settings endpoint independently returned signup disabled and anonymous users false.
- Storage bucket listing HTTP 200; `storage.objects` RLS enabled; 30 original policies intact; three temporary release barriers absent.
- Webhook ledger read: 8 rows, 6 applied, 2 `ignored_unknown_customer`, no unprocessed/failure/pending/processing state. Latest database event dated Dec 8. This does not reveal Stripe delivery failures that never reached the database.
- Root and `robots.txt` HTTP 200; `noindex`, `nofollow`, `noarchive` and crawler disallow protections present.
- Served entry CSS/JS and named feature chunks returned HTTP 200 with expected content types. Certified artifact and one feature asset were scoped byte-matched; several feature chunks were availability-checked only. Whole-site equivalence not claimed.
- Live private quote table security review found no unauthorized direct table path; see [07 runbook/security evidence](07_STAGING_RELEASE_AND_RECOVERY_RUNBOOK.md).

## Qualifications and evidence boundaries

- Hostinger deployment records were inaccessible. Remote Git identity and actual served assets were observed independently, but dashboard deployment record could not be checked.
- Edge Function invocation logs were unavailable. Current owner attestations and database evidence do not substitute for logs.
- Recovery availability is owner-attested. No restore exercise was performed. Accepted limits: daily physical backups, PITR off, Storage objects excluded, separate staging project target, never production.
- Authenticated browser acceptance remains outstanding beyond the owner’s reported early-handover attempt. This handover did not access an authenticated application session.
- Fresh database-backed invoice, credit-note and agreement PDFs have not been visually inspected. The six synthetic adapter/snapshot PDFs are supporting evidence only.
- The owner has reported the latest early-handover preview failure. Its raw request/SQLSTATE is unavailable, so the exact failure branch is unverified.

## Six preserved synthetic PDF artifacts

The files below exist under `E:\pevvy-master-integration\e2e-artifacts\r4-documents\`; sizes and SHA-256 were independently recomputed read-only for this handover. They are synthetic generated snapshots, not live database-backed output or visual acceptance.

| File | Bytes | SHA-256 |
|---|---:|---|
| `01-original-invoice.pdf` | 4,115 | `8B8C51EEC427A1BE4397FA63ADE8BAC780CB68D4873FF507C10816BBD68750F0` |
| `02-standalone-credit.pdf` | 3,793 | `695C4EE01F683E7DC61EF3FDBA838BACB87688069DBC382E58B51CB586A0675F` |
| `03-replacement-with-credit.pdf` | 4,243 | `E81EB07EE1C7889141104D4D7D36E77F5EE05491F49F55C8979E58DFC47539D1` |
| `04-replacement-after-added-charge.pdf` | 4,468 | `86A46E50D12A95B818FDEAE8866D142AF7CD8283F9B15A55F12B9510047B05C6` |
| `05-early-handover-agreement.pdf` | 6,204 | `980132B76905A4643324FB1EC3FE8CD56DBEDF7C9D29D35EAEF56DB1D3107ACA` |
| `06-extension-agreement.pdf` | 6,391 | `4B5F3A4BFC404F9557527FAFA7933AD6B83E871B2C7DA100433398CBF7A4703F` |
