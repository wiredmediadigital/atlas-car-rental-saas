# PEVVY — Wave 1 acceptance closeout

**Date:** 2026-12-24 · **Prepared by:** Claude Code, lead integration controller
**Deployed candidate:** `8fcc1aca481f5c697229f3020550224a174f1434`
**Certification:** GitHub Verify run `51491924200`, 11/11 · 307 files / 6,258 tests · 220 migrations
**Staging:** `yeklucfthspvejlkffln` — deployed and operationally restored 2026-12-24

> **Formal owner acceptance is NOT claimed in this document.** It records the completed targeted
> UAT, the transaction-level reconciliation behind it, and an acceptance **recommendation** for the
> owner to act on. The distinction between *implemented*, *certified*, *deployed*, *operationally
> restored*, *UAT complete* and *formally accepted* is preserved throughout.

---

## 1. The seven targeted checks

The owner completed both scenarios. **No scenario was repeated at the lead's request**, and no
synthetic hosted record was created by this reconciliation.

| # | Check | Disposition |
| --- | --- | --- |
| 1 | Non-taxed product amendment crash | **PASS** |
| 2 | Financial persistence and invoice replacement | **PASS** |
| 3 | Typed and drawn signatures | **PASS**, within the tested evidence scope — see §4.3 |
| 4 | Agreement version and signature preservation | **PASS** — verified at database level, §4.3 |
| 5 | Individual tax presentation | **PASS** |
| 6 | Agreed daily rate and EV terminology | **PASS** |
| 7 | Fleet settlement terminology | **PASS**, and the transaction-level reconciliation it was conditional on is **now complete** — §3 |

---

## 2. Scenario outcomes as exercised

### 2.1 Scenario A — RNT-2026-00048 (Nissan Leaf, EV-DEMO-005)

Original three-day reservation: base hire $195.00 · Airport Delivery $50.00 **untaxed** · Additional
Driver $30.00 · Child Seat 2 × $30.00 · Booster Seat $15.00 → net **$320.00**, GST **$7.80**, VAT
**$48.00**, gross **$375.80**.

Early handover on *Keep the agreed hire price*, three to four billable days: base hire **held at
$195.00**, Airport Delivery **retained and still untaxed**, only the per-day Booster Seat moving
$15.00 → $20.00 → net **$325.00**, GST **$7.80** (unchanged), VAT **$49.00**, gross **$381.80**,
increase **$6.00**.

**The nullable-tax rendering crash did not recur, and the revised values persisted through
handover.**

Subsequent extension: additional hire $65.00, additional Booster Seat $5.00, additional tax $14.00,
total increase $84.00 → revised rental total **$465.80**, GST **$7.80**, VAT **$63.00**. Completed
without the crash.

**Reconciled against the authoritative record:**

| Field | Database | Owner report |
| --- | --- | --- |
| Billable days | 5 | 5 |
| Daily rate | **$65.00** — the agreed rate preserved, not the repriced one | $65.00 |
| Total | **$465.80** | $465.80 |
| Tax | **$70.80** = GST $7.80 + VAT $63.00 | $7.80 + $63.00 |
| Status | completed | paid and completed |

### 2.2 Scenario B — RNT-2026-00049

Original three days at $65.00 → $195.00 + VAT $39.00 = **$234.00**.

The actual early handover produced **five** billable days rather than the four anticipated in the
test guide. The owner selected *Reprice the base hire* at **$105.00/day**.

| Field | Database | Owner report |
| --- | --- | --- |
| Billable days | 5 | 5 |
| Agreed daily rate | **$105.00** | $105.00 |
| Base hire | $525.00 | $525.00 |
| Tax | **$105.00** | VAT $105.00 |
| Total | **$630.00** | $630.00 |
| Status | active | issued, unpaid |
| Contracts / invoices | 1 / 1 | manually issued |

**The agreement was correctly unissued at handover** because the owner deliberately did not select
automatic issuance; the preparation indicator reading *Agreement not issued* is **expected
behaviour, not a defect**. The owner issued agreement and invoice INV-00066 manually afterwards.

Downloaded documents confirmed five days × $105.00 = $525.00, VAT (20%) $105.00, total $630.00, with
**Battery** rather than Fuel, odometer 33,250 km and battery 65%.

**The Fleet catalogue rate for the vehicle remains $65.00** — contract-specific repricing did not
alter the catalogue, which is the behaviour UAT-05 requires.

---

## 3. Transaction-level financial reconciliation (Track B)

All queries were **read-only** against staging. Nothing was modified, issued, paid, returned,
replayed or repaired.

### 3.1 The Fleet aggregate reconciles exactly

Vehicle EV-DEMO-005 (`f9dd664b-8285-4a81-83b2-368e60aff008`), trailing twelve months:

| | |
| --- | --- |
| Reported in the Fleet Financials screenshot | **$1,220.75** across three contracts |
| **Computed from the authoritative ledger** | **$1,220.75** across **three** rentals, 4 counted payment rows |

### 3.2 Every contributing transaction

| Rental | Direction | Purpose | Amount | Counted | Why |
| --- | --- | --- | ---: | --- | --- |
| RNT-2026-00044 | inbound | deposit | $300.00 | **no** | a deposit merely held is the customer's money |
| RNT-2026-00044 | outbound | deposit | $40.00 | **no** | deposit transfer out |
| RNT-2026-00044 | inbound | **rental_charge** | **$40.00** | **YES** | deposit **applied** to rental charges |
| RNT-2026-00044 | outbound | deposit | $260.00 | **no** | deposit returned |
| RNT-2026-00044 | inbound | **rental_charge** | **$210.95** | **YES** | direct rental payment |
| RNT-2026-00046 | inbound | **rental_charge** | **$504.00** | **YES** | direct rental payment |
| RNT-2026-00048 | inbound | **rental_charge** | **$465.80** | **YES** | direct rental payment |
| | | | **$1,220.75** | | |

### 3.3 The checklist, item by item

| Requirement | Result |
| --- | --- |
| Rental payments included | Yes — three direct payments |
| Deposit **applications** included | Yes — the $40.00 inbound `rental_charge` carrying a deposit transfer reference |
| Deposits merely **held or returned** excluded | Yes — $300.00 held, $40.00 transferred out and $260.00 returned are all `purpose='deposit'` and are not counted |
| Refunds and transfers out | Netted by direction: outbound subtracts |
| Voided payments | Excluded (`voided_at is null`) |
| **No double counting** | The $40.00 appears once as an outbound *deposit* and once as an inbound *rental_charge*. Only the charge side counts, so the deposit is reduced **and** the settlement is recognised, each exactly once |
| Payment timestamps | The period filter is on `paid_at` — this is what "grouped by payment time" means |
| Currency boundary | Grouped by currency; all USD, no mixed-currency aggregation |
| Tenant boundary | The function resolves the organization from the vehicle and is revoked from `public` and `anon`, granted only to `authenticated` |

### 3.4 The previously accepted $250.95 is preserved

**RNT-2026-00044: $40.00 (deposit applied) + $210.95 (direct payment) = $250.95.** Exactly the
figure accepted in earlier UAT, still present and still counted the same way.

### 3.5 The change was presentation-only — established by source diff

The full migration delta between the previously deployed baseline `6e202a1b` and the deployed Wave 1
candidate is **two new files, 159 insertions, zero deletions**, and the string
`vehicle_operating_summary` appears **zero times** anywhere in that diff.

**The settlement calculation is byte-identical to its pre-remediation implementation.** UAT-04
changed wording and explanatory text only. This is a direct source comparison, not an inference from
matching totals.

For completeness, the calculation that both versions share:

```sql
sum(case p.direction when 'inbound' then p.amount_minor else -p.amount_minor end)
  from public.payments p join public.rentals r on r.id = p.rental_id
 where r.vehicle_id = $1
   and p.purpose = 'rental_charge'
   and p.voided_at is null
   and p.paid_at >= $2 and p.paid_at < $3
 group by p.currency
```

### 3.6 Invoice replacement created no extra concession

RNT-2026-00048's invoice ledger:

| Document | Kind | Amount |
| --- | --- | ---: |
| INV-00063 | invoice v1 | +$375.80 |
| CRN-00040 | credit note | −$375.80 |
| INV-00064 | invoice v2 | +$381.80 |
| CRN-00041 | credit note | −$381.80 |
| INV-00065 | invoice v3 | +$465.80 |
| **Net live obligation** | | **$465.80** |

Each replacement is a **matched pair**: the credit note exactly offsets the invoice it supersedes, to
the cent. The net is precisely one live invoice equal to the rental total. **No additional customer
concession and no duplicate reduction of the rental obligation.**

### 3.7 Activity after the screenshots — legitimate, not discrepancy

The owner's Scenario A screenshot was taken at the INV-00064 stage. CRN-00041 and INV-00065
(05:14:14) and the $465.80 payment (05:17) followed, which is the extension the owner describes in
their own account. Separately, a superseding agreement on RNT-2026-00021 was issued and signed at
04:41:14, minutes after the Data API was restored.

**These are ordinary continued staging use, not discrepancies.** They are identified here rather
than silently absorbed into the totals.

---

## 4. Agreement evidence, reconciled at database level

### 4.1 Recorded state

| Contract | Version | Status | Signed | Signer | Signature image | PDF hash | Presentation marker |
| --- | --- | --- | --- | --- | --- | --- | --- |
| RNT-2026-00048 | **v1** | **superseded** | **yes** | Lucas Roy | **yes** | yes | `hire-unit-v1` |
| RNT-2026-00048 | v2 | superseded | yes | Lucas Roy | no | yes | `hire-unit-v1` |
| RNT-2026-00048 | v3 | **signed** | yes | Lucas Roy | no | yes | `hire-unit-v1` |
| RNT-2026-00049 | v1 | issued | **no** | — | — | yes | `hire-unit-v1` |

### 4.2 Version-specific preservation — the load-bearing row

**v1 is superseded and still carries its own signature, its signer and its signature image.** A
reissue did not strip it. That is check 4's requirement, and it is verified in the authoritative
record rather than from a screen.

RNT-2026-00049 v1 is correctly **unsigned**, consistent with the owner declining automatic issuance
and issuing manually.

### 4.3 What "within the tested evidence scope" means for check 3

Both signature modes are evidenced in the record: **v1 carries a signature image (drawn)**, while
**v2 and v3 carry a signer name without an image (typed)**. The owner additionally confirmed both
visually in downloaded PDFs.

**The scope limitation is this:** a downloaded signed copy is **regenerated** from the frozen
snapshot plus recorded signature evidence at download time. It is **not** an immutable stored signed
PDF artifact, that capability does not exist, and nothing in this closeout should be read as
claiming it. The rendered document discloses its own provenance on its face — *"Rendered from the
recorded signature and issued terms."*

---

## 5. Acceptance recommendation

**Technical readiness: all seven checks pass, and the financial preservation condition attached to
check 7 is satisfied by the transaction-level reconciliation in §3.**

| State | Position |
| --- | --- |
| Implemented | Six UAT remediations, document evidence protections, signed-agreement delete guard |
| Certified | `8fcc1ac` — local gates and 11/11 exact-SHA CI |
| Deployed | Staging, 220/220, services restored |
| Operationally restored | Yes — `public` sole exposed schema, anonymous denied, auth restrictions intact |
| UAT complete | **Yes** — both scenarios, seven checks |
| **Formally accepted** | **NOT YET — this is the owner's decision** |

**Recommendation: Wave 1 is technically ready for formal owner acceptance.** No defect blocking
acceptance was found in reconciliation, and every figure the owner reported was reproduced from the
authoritative record.

---

## 6. Non-blocking backlog — registered, deliberately out of scope

Neither item blocks acceptance, and **neither is to be implemented inside Wave 1 or Wave 2**.

### BL-1 — PDF pagination

The rental agreement can spill onto a second page carrying only signature lines. Cosmetic; the
content is correct and complete. For a future bounded document-quality package.

### BL-2 — Immutable signed document artifacts

Signed copies are regenerated from recorded evidence. Future work should implement immutable signed
artifact **storage, retrieval, hashing and verification**, with versioning and retention controls.
Until then, the regenerated-copy limitation stated in §4.3 stands and must continue to be disclosed
wherever signed documents are discussed.

---

## 7. Evidence

`E:\pevvy-evidence\20261224_WAVE1_RELEASE\` with `MANIFEST.sha256` — preflight gates, deployment
verification, restoration reconciliation, and the pre- and post-release migration ledgers.

All reconciliation in §3 and §4 was performed by read-only query against the staging project
`yeklucfthspvejlkffln`. Production was never contacted.
