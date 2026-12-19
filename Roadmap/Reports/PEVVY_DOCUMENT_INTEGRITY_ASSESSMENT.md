# PEVVY — Document Integrity assessment and bounded remediation proposal

**Date:** 2026-12-18
**Branch read:** `integration/fleet-candidate` at `005e8d1`
**Status:** INVESTIGATION COMPLETE — REMEDIATION NOT AUTHORIZED, NOT IMPLEMENTED
**Scope:** read-only. No file in the application source was modified by this investigation.

---

## 0. The headline, in one paragraph

An issued rental agreement is **re-rendered from its snapshot on every view**. The PDF that
was stored at issue is uploaded once and **never read back by anything** — there is no code
path, in the SPA or in any Edge Function, that serves a stored contract PDF. `pdf_sha256` is
recorded at issue and never compared against anything. The practical consequence is that a
word changed in the document template changes the wording of every agreement already issued
and already signed, and desynchronises it from the checksum recorded at the time. The missing
piece is not versioning. **The missing piece is retrieval.**

Invoices and credit notes do **not** share this weakness. They made the opposite
architectural choice deliberately, store nothing, and are internally consistent with it.

---

## 1. The four prior claims, verified

The disposition recorded on 2026-12-18 for the Battery/Fuel label rested on four claims. All
four were re-verified directly against the source. **All four stand; none required
correction.** Two turned out to be understated.

| # | Claim | Verdict |
|---|---|---|
| 1 | `ContractPanel.generate()` renders first, uploads only when `pdf_path` is empty, hands over fresh bytes every time | **Confirmed.** `ContractPanel.tsx:77` renders unconditionally; `:79` guards the upload; `:90-97` downloads the freshly rendered blob in every branch. |
| 2 | Nothing in `src/` ever reads `pdf_path` back | **Confirmed, and stronger than stated.** The only read is the `!contract.pdf_path` emptiness guard at `:79` — the value itself is never used. `signRentalUrl` exists at `storage.ts:201-203` with **zero call sites**. There is no `.download()` against `rental-documents` anywhere. |
| 3 | Editing the template changes already-signed agreements and breaks the hash | **Confirmed, and the blast radius is larger than one file.** See §4. |
| 4 | The four candidate version mechanisms carry no template/presentation version | **Confirmed.** `version` is an amendment counter; `terms_version` tracks an agency editing its own prose; `app.current_terms_version()` is the platform ToS date; `ContractSnapshot` freezes facts and carries no template, renderer or presentation marker. |

---

## 2. Agreement architecture: issuance to retrieval

**Issuance.** `rental_issue_contract()` supersedes any current version, then inserts a row
with `version`, `contract_number`, `snapshot`, `terms_version`, `issued_by`. All four `pdf_*`
columns are **null at issue**.

**Immutability.** `app.guard_contract_immutability()` reverts `snapshot`, `contract_number`,
`version`, `rental_id`, `organization_id`, `terms_version`, `issued_at`, `issued_by`, `id`
and `created_at` on any update, and refuses a `signed → issued` transition.

> **The four `pdf_*` columns are deliberately left writable and are not protected after first
> write.** Combined with `grant … update on public.rental_contracts to authenticated` and an
> update policy keyed on `app.has_min_role(organization_id, 'staff')`, **any staff member can
> rewrite `pdf_sha256` to describe different bytes through a direct PostgREST call.** Nothing
> in the interface does this; nothing in the database prevents it.

**Storage.** `storeContractPdf()` enforces a 10 MiB ceiling, writes to the private
`rental-documents` bucket under `<organization_id>/<rental_id>/contract-v<version>-<12
hex>.pdf` with `upsert: false` and `cacheControl: '0'`. The checksum is computed **after**
upload and written with the path in one metadata update; on metadata failure the object is
removed, so no orphan is left.

**Retrieval. There is none.** The only stored-PDF fact that reaches a user is
`pdf_byte_size`, rendered in `ContractPanel.tsx:169-171` as a size caption. **The interface
tells the user a file of a stated size is on record, and offers no way to obtain it.**

---

## 3. Signed agreements — the finding nobody asked for

`signContract()` is a direct PostgREST update setting `status='signed'`, `signed_at`,
`renter_signature_name`, `renter_signature_path`, `agency_signature_name`. Three consequences
follow, and together they are more serious than the label question that started this.

1. **The stored PDF is always the pre-signature rendering.** `generate()` runs at issue; the
   snapshot is frozen at issue and cannot contain signature data.
2. **The agreement PDF never shows a signature.** `contract-document.tsx:598-610` draws two
   blank ruled signature boxes. It is a wet-signature form.
3. **`renter_signature_path` and `agency_signature_path` are write-only.** The captured
   signature image is uploaded, stored, purged on account closure — and **is never displayed,
   never embedded and never retrieved anywhere in the codebase.**

**There is therefore no "original signed artifact" as a file anywhere in this system.** What
exists is a pre-signature PDF that cannot be reached, plus signature metadata and a signature
PNG that nothing reads. Anyone expecting retrieval to produce a document bearing a signature
will not get one. That is a separate product decision and is recorded here, not assumed.

---

## 4. The template-drift surface is ten modules, not one file

`contract-document.tsx` is a pure function of the snapshot **and of the current source of at
least ten other modules it imports**: `PRODUCT_BRAND`, `collectionPlace`/`returnPlace`,
`formatDate`/`formatDateTime`, `formatMoney`, `describeChargeLine`,
`describePricing`/`usageCaveat`, `CHARGE_KIND_LABELS`/`formatTaxRate`, `formatTaxRatePpm`,
`uniqueDocumentTaxRegistrations`/`wrapLongPdfWord` — plus `@react-pdf/renderer` itself, whose
minor version changes layout and therefore bytes.

**Changing a charge-kind label, a money-formatting rule or a date format silently rewrites
every re-rendered agreement, with no diff visible in any file named "contract".** If the
working assumption is "we guard `contract-document.tsx`", that guard has nine holes and a
dependency.

---

## 5. The lazy backfill manufactures false provenance

A contract whose upload failed at issue keeps `pdf_path` null; the `catch` in
`ContractPanel.tsx:98-100` toasts and swallows, and the contract is live and signable with no
stored file.

A later PDF click on such a row re-enters the `!contract.pdf_path` branch and uploads
**today's rendering**, stamping `pdf_generated_at = now()` and a `pdf_sha256` over bytes that
were never the issued document — with no indication that the hash post-dates issue and may
reflect a different template.

**So `pdf_sha256` is not an issue-time hash today.** The column reads as provenance and
currently is not one.

A second defect sits beside it: the download is coupled to the upload, so on a null-path row a
storage failure throws before the download, and **the user is denied their own document
because an upload failed.**

---

## 6. Invoices and credit notes — not affected, by design

The invoicing migration states it in the table body: *"There is deliberately no pdf_path here.
The document is rendered from the snapshot on demand … a stored PDF nobody purges is a copy of
a customer's details outliving their agency. If invoices are ever stored, the column and the
collector entry go in together."*

- **Storage: none.** No bucket, no path, no bytes, no hash.
- **Retrieval:** `downloadDocument()` renders from the snapshot.
- An invoice PDF is **by design a current-state statement, not a frozen artifact** — it reads
  the ledger fresh and stamps live `isVoid`, `statusLabel`, `creditedMinor`, `paidMinor`. Two
  downloads a week apart are *expected* to differ.
- Voids and credits are handled through that same live-status mechanism. A credit note is a
  separate document row; a void sets `voided_at`/`void_reason`. **No financial document is
  ever replaced or rewritten.**
- No invoice is signed by anybody.

**Verdict: the weakness is agreement-specific, not systemic.** Invoices and credit notes are
not broken in the way agreements are. The template-drift half of §4 does touch them, but it
lands differently and is consistent with their stated design.

---

## 7. Storage authorization and tenant isolation — sound

Bucket `rental-documents`: `public = false`, 10 MiB limit, mime-restricted to PDF and three
image types. Four policies on `storage.objects`, all keyed on
`app.organization_id_from_storage_path(name)` — select requires `is_org_member`, insert and
update require `staff`, delete requires `manager`. That helper is
`split_part(name, '/', 1)::uuid`, returning null on a non-UUID first segment, so a malformed
key **fails closed**.

Because the key always begins `<organization_id>/`, **the key is the access check.** Tenant
isolation on this bucket is sound and no gap was found. **A retrieval path added on top of
these policies inherits the isolation for free — no new policy and no migration is required
for it.**

Account-closure purge coverage is also correct: the collector enumerates condition photos,
both signature paths and `pdf_path`, then sweeps the whole bucket by `<org>/` prefix as a
backstop, so null-path rows are handled safely and an orphan would still be caught.

---

## 8. Bounded remediation proposal — NOT AUTHORIZED, NOT IMPLEMENTED

**In one sentence:** serve the stored bytes when they exist, verify them against the recorded
hash, warn rather than refuse on mismatch, stop manufacturing originals after the fact, and
label a reconstruction as a reconstruction.

### R1 — Add retrieval

`src/features/rentals/storage.ts`: add `fetchStoredContractPdf(path)` using
`supabase.storage.from(RENTAL_BUCKET).download(path)`. Bytes rather than a signed URL, because
the bytes are what has to be hashed. RLS already enforces isolation on `download`, so **no
policy change and no migration.** Roughly 25 lines.

`ContractPanel.tsx`, `generate()`: branch on `contract.pdf_path` **before** rendering rather
than after. Path set → download, verify, serve the stored bytes, do not render. Path null →
render and serve as a declared reconstruction.

### R2 — Verify on retrieval; warn, do not refuse

Recompute `sha256Hex` over the downloaded bytes — the helper already exists — and compare.

| Case | Behaviour |
|---|---|
| Match | Serve, no notice. |
| **Mismatch** | **Serve the stored bytes anyway, with a prominent warning.** The stored object is still the only candidate original; refusing denies an agency its own document at a counter, and substituting a fresh render is precisely the prohibited behaviour. **Write nothing back** — the recorded hash is evidence. |
| Hash null, path set | Serve, state that integrity could not be checked. Make no claim either way. |
| Download fails / object gone | Fall back to a re-render, labelled as a reconstruction. **Do not upload it over the recorded path and do not clear `pdf_path`** — a missing file is a fact worth keeping visible. |

### R3 — Fix the null-path fallback and stop the lazy backfill

Move `storeContractPdf` out of the download handler and into the issue flow only, so that
`pdf_path` set means "these are the bytes rendered at issue" — an invariant that does not hold
today — and `pdf_path` null means "no original exists", permanently and honestly.

The fallback is a re-render served with a notice that it is reconstructed from the frozen
snapshot using the current template. **Do not watermark the PDF**: that means editing
`contract-document.tsx`, which is committing the exact harm under investigation.

Decouple download from upload so a storage failure no longer denies the user their file.

This accepts that existing null-path rows never gain an original. That is the correct outcome.
**You cannot manufacture one.**

### R4 — Invoices and credit notes: no change, record the decision

On the §6 evidence this should **not** be done. Adding storage there would create exactly the
privacy obligation the migration comment exists to prevent. Recommend an explicit "no change,
by design" ruling rather than leaving it open.

### R5 — Companion hardening (separate migration, separate authorization)

Extend `app.guard_contract_immutability()` to freeze the four `pdf_*` columns once non-null —
permit null→value, revert value→value, matching the existing revert-don't-raise house pattern.
**R1–R3 are only as trustworthy as the hash they rely on**, and today any staff member can
rewrite it. This is a new, later-dated migration and is **not** part of the minimal scope.

### Why no versioning subsystem

1. The **content** is already versioned and frozen. Only presentation is unversioned.
2. **Retrieval is a strictly cheaper substitute.** A versioning subsystem exists to re-render
   an old document the old way; if you can hand over the old document itself, you never
   re-render it, and every past template becomes irrelevant. **Versioning solves a problem
   that retrieval dissolves.**
3. The one case retrieval does not cover — null `pdf_path` — **cannot be solved by versioning
   either**, because nothing records which template those contracts were issued under. The
   subsystem would be built and still fail that cohort.

### File-level scope

| File | Change |
|---|---|
| `src/features/rentals/storage.ts` | +`fetchStoredContractPdf`, +verify helper (~40 lines added, nothing removed) |
| `src/features/rentals/components/ContractPanel.tsx` | `generate()` restructured, issue-time store, provenance notice (~40-50 lines) |
| `src/lib/supabase/storage.test.ts` | existing `storeContractPdf` test may need adjustment |
| new / `contract-pdf.node.test.ts` | retrieval, match, mismatch, missing-object, null-path cases |
| **`src/features/rentals/contract-document.tsx`** | **untouched — explicitly out of scope** |
| **`src/features/invoices/**`** | **untouched** |
| `supabase/migrations/` | **none for R1–R3.** R5 only, if separately authorized |

---

## 9. Not determined

- **The real-world size of the null-`pdf_path` cohort**, on staging or production. That is a
  database query, not a code question, and none was run. The cost/benefit of R3 — how many
  contracts permanently have no original — depends on it and **should be measured against
  staging before implementation is authorized.**

---

## 10. Effect on the Battery/Fuel disposition

None. The agreement keeps saying **Fuel**; the operational interface says **Battery** for
electric and plug-in hybrid vehicles. The regression pin in `contract-pdf.node.test.ts`
stays green.

R1 would *reduce the stakes* of that pin — agreements with a stored original stop being
re-rendered at all — but it does **not** license changing the label, because the null-path
cohort still re-renders. Relabelling remains gated behind R1 **plus** a separate decision.
