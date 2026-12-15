# PEVVY MP-026 International Taxation — Final Owner UAT Acceptance

**Date:** December 14, 2026  
**Result:** **MP-026 CLOSED — INTERNATIONAL TAXATION COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED**  
**Production:** NOT AUTHORIZED

## Certified staging baseline

- Promoted application source: `ee6653a8175f295a4c236824215049b04b96eb83`
- Prior documentation commit: `ebffecbdade759d8ecf979ef01c407fc845f5e22`
- Approved staging project: `yeklucfthspvejlkffln`
- Deployment and hosted-asset verification were recorded in the prior release closeout. This report records the owner's subsequent manual acceptance; no deployment was performed for this documentation closeout.

## Owner UAT results

### RNT-2026-00027 charge and tax lifecycle

Initial rental was $210.00 net, with GST $27.30, GST1 $20.95, VAT $42.00, and gross total $300.25. Adding a fully taxable $190.00 charge resulted in a $400.00 subtotal, $171.90 total tax, and $571.90 rental total. Reversing the charge reversed $81.65 tax, restored the rental total to $300.25, and retained the original charge with its reversal reason and timestamp.

Selective taxation then produced $400.00 net charges, taxable bases of $300.00 for GST, $300.00 for GST1, and $400.00 for VAT; taxes were GST $39.00, GST1 $29.93, VAT $80.00, total tax $148.93, and rental total $548.93.

### INV-00041 and rental extension

Owner inspection of INV-00041 passed: subtotal $400.00, total $548.93, amount due $548.93. Original and reversed charges were represented without increasing the subtotal for the reversed charge.

Extending RNT-2026-00027 from three to four days added $70.00 net and $100.08 gross. Revised subtotal was $470.00, total tax $179.01, and rental total $649.01. Invoice discrepancy detection passed.

Owner inspection of replacement INV-00042 passed: subtotal $470.00, total and amount due $649.01. Historical registration information was preserved; registration numbers configured after the original rental was created did not appear on the replacement invoice. This is recorded as observed behavior consistent with frozen tax snapshots. Database-level snapshot verification is not claimed.

### Registration configuration, INV-00043, and RNT-2026-00028

Synthetic registration values used were GST `TEST-GST-123456789`, GST1 `TEST-GST1-987654321`, and VAT `TEST-VAT-123456789012345678901234567890`. Tax rates were unchanged.

Fresh rental RNT-2026-00028 / invoice INV-00043 showed subtotal $465.00; GST $60.45; GST1 $46.38; VAT $93.00; total tax $199.83; total and amount due $664.83. The owner confirmed all three registration numbers beneath agency contact information. Multiple registrations, long-value rendering, and visual layout passed.

The rental agreement showed net charges $465.00, tax $199.83, and total $664.83, with all registrations fully visible. Agreement and invoice values reconciled; visual inspection passed.

Credit note CRN-00028 fully credited INV-00043: net $465.00; GST $60.45; GST1 $46.38; VAT $93.00; total tax credit $199.83; gross credit $664.83; net invoiced after credit $0.00. Underlying rental charges and the original invoice were retained; the invoice was marked Fully credited and the credit reason was preserved. All registration values, including the long VAT value, were visible; visual inspection passed.

## Final targeted acceptance matrix

| Requirement | Result |
|---|---|
| Invoice subtotal $400.00 | PASS |
| Invoice total $548.93 | PASS |
| Invoice amount due $548.93 | PASS |
| Invoice registration placement | PASS |
| Multiple registration values | PASS |
| Long registration rendering | PASS |
| Agreement registration placement | PASS |
| Credit note registration placement | PASS |

**Accepted: 8/8. Failed: 0. Outstanding targeted acceptance tests: 0. New defects: 0.** The above results are the product owner's manual staging UAT evidence. Original PDF files are not claimed to be archived in this repository.

## Closeout boundaries and status

This closeout changes documentation only. Application source, database schema/migrations, staging configuration, financial records, and historical documents were not modified. No staging deployment or production access occurred during this closeout. No claim is made that INV-00042 snapshot behavior was independently verified in the database.

**MP-026: CLOSED. International Taxation: COMPLETE — STAGING DEPLOYED — OWNER UAT ACCEPTED. Production release: NOT AUTHORIZED.** Terminal 2 Marketing remains ON HOLD. WP8 remains GATED. MP-026-DR-D Optional Products remains awaiting separate owner authorization.
