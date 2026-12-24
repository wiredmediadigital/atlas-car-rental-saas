# Wave 1 targeted owner retest

**Completed:** 2026-12-23 · **Candidate:** `integration/wave1-uat-remediation`
**Authority:** retest guide only. Nothing here deploys, and nothing here is owner acceptance
until you record it as such.

---

## How to read this

Two synthetic rentals cover all seven checks. You are **not** asked to repeat RNT-2026-00044,
00045 or 00046 — those passed, and nothing in this remediation touches the deposit lifecycle,
invoice replacement, credit notes or the return flow that carried them. Scenario A is the
amendment crash and everything that renders alongside it; scenario B is the repriced agreement.

Each check states what you should see **and what would mean it is still broken**, because
"it looked fine" is not a result anyone can act on later.

---

## Scenario A — electric vehicle, mixed taxes, one non-taxed extra

Build one rental on an **electric** vehicle (the Nissan Leaf fixture, or any EV in your fleet).

| Item | Setup | Tax |
| --- | --- | --- |
| Base hire | 3 days x $65.00 = $195.00 | VAT 20% |
| Airport Delivery | $50.00, per rental | **none — this is the one that crashed** |
| Child Seat | 2 x $15.00 = $30.00 | GST 13% |
| Additional Driver | $30.00, per rental | GST 13% **and** VAT 20% |
| Booster Seat | $5.00 per day | VAT 20% |

**Expected before amendment:** net **$320.00** · GST **$7.80** · VAT **$48.00** · total **$375.80**

### A1 — the non-taxed product no longer breaks the amendment *(UAT-01)*

Start an early handover that moves the rental from three to four billable days and choose
**Keep the agreed hire price**. Leave Airport Delivery on the rental.

- **Expected:** the preview renders. Net **$325.00** · GST **$7.80** · VAT **$49.00** ·
  total **$381.80** · increase **$6.00**. Airport Delivery is still listed, still untaxed.
- **Only the Booster Seat moves**, because it is the only per-day item: +$5.00 net, +$1.00 VAT.
  The agreed base hire stays $195.00 — it is *not* recalculated at four days.
- **Still broken if:** the page goes blank or shows an error, GST changes, Airport Delivery
  disappears, or the base hire becomes $260.00.

### A2 — individual tax labels *(UAT-03)*

On the same charges panel.

- **Expected:** GST and VAT appear as **separate lines** with their own rates, and any combined
  figure is labelled **Total tax**.
- **Still broken if:** one line reads "VAT (20%) $56.80" — a combined figure wearing one tax's name.

### A3 — battery, not fuel *(UAT-06)*

Check out the vehicle recording a battery reading, then open the agreement PDF.

- **Expected:** the condition section reads **Battery 55%**.
- **Not a defect:** your written terms may still contain a clause headed "Fuel". That is your
  policy text, not a vehicle reading, and it is left exactly as you wrote it.

### A4 — signatures appear in the downloaded PDF *(UAT-02)*

Sign the agreement **twice over, in two separate runs**: once typing a name, once drawing.

- **Expected, typed:** the downloaded PDF shows the typed name rendered as the signature mark,
  above "Signed by ...", the recorded timestamp, and the countersignatory if there is one.
- **Expected, drawn:** the downloaded PDF shows **the actual ink stroke you drew**.
- Both carry "Signed copy · <agreement number> · Version <n>" and the line
  "Rendered from the recorded signature and issued terms".
- **Still broken if:** the app says Signed but the PDF has no signature block, shows an empty
  box where the drawing should be, or names a different version.

### A5 — version integrity *(UAT-02)*

Amend the rental again so a **new agreement version** is issued, then download the **superseded**
one from the history.

- **Expected:** the superseded agreement still carries **its own** signature and **its own**
  frozen terms. The new version is **unsigned** until separately signed.
- **Still broken if:** the old version loses its signature, the new version arrives already
  signed, or either shows the other's figures.

---

## Scenario B — repriced hire

A second rental, repriced to **$105.00 per day over 4 days**, while the fleet catalogue rate for
that vehicle stays **$65.00**.

**Expected:** net **$420.00** · VAT **$84.00** · total **$504.00**

### B1 — the agreed daily rate is printed *(UAT-05)*

Open both the rental agreement and the invoice.

- **Expected:** the hire line reads **4 days x $105.00 = $420.00** — the agreed rate stated
  explicitly, not just quantity and total.
- **Still broken if:** the line shows only "4" and "$420.00"; or shows **$65.00**, which is the
  catalogue rate and not what was agreed.
- On a *retained-price* amendment (scenario A) there is deliberately **no** daily rate shown
  against the hire line, because dividing a preserved fixed amount by an amended duration would
  invent a rate nobody agreed to. The agreement says the original hire was preserved instead.

### B2 — Fleet settlement terminology *(UAT-04)*

Open the vehicle's **Financials** tab for the period.

- **Expected:** the figure is labelled **Rental settlements**, not "Rental revenue", and the
  comparison reads **Settlements less direct costs**. The explanation states that settlements
  include sales tax where charged, deposits applied to charges, and customer account allocations.
- The number itself is unchanged — this was a naming defect, not an arithmetic one. For the
  earlier $250.95 case, $250.95 remains correct as a **settlement** total.
- **Still broken if:** anything calls a tax-inclusive settlement "revenue", or presents an
  internal allocation as new external cash.

---

## Recording the result

For each of the seven checks, record **pass**, **fail**, or **not reached**, with the rental
number and the date. A pass recorded here is owner acceptance of that check; it is not a
deployment approval, and no part of this candidate reaches staging or production without a
separate instruction from you.

---

# COMPLETED — 2026-12-24

The owner completed both scenarios. **All seven checks PASS.** Exercised as
**RNT-2026-00048** (Scenario A) and **RNT-2026-00049** (Scenario B).

Two deviations from this guide, both legitimate and neither a defect:

- Scenario B's early handover produced **five** billable days rather than the four anticipated here;
  the owner repriced at $105.00/day over five days → $525.00 + $105.00 VAT = **$630.00**.
- The owner declined automatic agreement issuance at handover, so the preparation indicator read
  *Agreement not issued*. **That is expected behaviour**, and the owner issued agreement and invoice
  manually afterwards.

Full disposition, including the transaction-level financial reconciliation behind check 7, is in
`PEVVY_WAVE_1_ACCEPTANCE_CLOSEOUT_20261224.md`.

**Formal owner acceptance is still outstanding** — completing the checks is not the same as
recording acceptance.
