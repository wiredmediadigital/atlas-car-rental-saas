# Owner UAT history and prioritized acceptance plan

Preserve already accepted scenarios; repeat only for a demonstrated regression or where a current open defect touches the behavior. Owner acceptance is distinct from local automated test coverage.

## Accepted history and financial fixtures

### RNT-2026-00027 / RNT-2026-00028 — MP-026 taxation UAT accepted 8/8

For RNT-00027, initial net $210 with GST $27.30, GST1 $20.95, VAT $42.00; gross $300.25. Adding fully taxed $190 produced net $400, tax $171.90, gross $571.90; reversal restored the prior state. Selective-tax case: net $400; GST $39.00, GST1 $29.93, VAT $80.00; total tax $148.93, gross $548.93. Extension added $70 net / $100.08 gross; final net $470, tax $179.01, gross $649.01. RNT-00028 / INV-00043: net $465, GST $60.45, GST1 $46.38, VAT $93; gross $664.83. CRN-00028 credited $664.83 while retaining original facts. This work package is formally accepted; do not reopen absent a regression.

### RNT-2026-00030 — booking amendment and agreement sequencing

Rental was extended three to five days then reduced to three pre-service. Agreement was reissued before manual repricing and captured the earlier financial amount. R2/R4 flow was changed so negotiated price is retained unless repricing is selected and document issuance follows the successful operation. Automated sequencing evidence exists; focused current owner confirmation is appropriate if the path is revisited.

### RNT-2026-00031 — early handover and operational policy

Scheduled Jan 7–12, 2027, but handed over Dec 15, 2026. A later prospective per-day selection previewed 28 days, motivating the explicit early-handover amendment policy. Owner also completed/handed over while unpaid and without issued/signed agreement. These are supported; no mandatory payment, invoice, signature or agreement gate is approved. Readiness remains advisory/deferred.

### RNT-2026-00032 / INV-00047 — customer concession and replacement

Original charges net $840, tax $344.91, gross $1,184.91; payments $1,184.91. CRN-00029 against GPS: net $10, VAT $2, gross $12. The initial summary did not show the $12 as customer credit. CRN-00030 then closed remaining INV-00047 for $1,172.91; replacement INV-00048 was $1,184.91. R4/R4.1 separates standalone concession intent from replacement closure credits and carries the standalone concession once. Preserve original docs/payments. The ordinary overpayment regression passed: $500 + $684.91 + $50 payment, then separate −$50 refund; final gross/paid $1,184.91, due/credit/deposit $0, tax $344.91.

### RNT-2026-00033 / INV-00049 / INV-00050 — accepted replacement/concession reconciliation

INV-00049 $642.73 paid; standalone credit $13.30 reduces obligation to $629.43 and exposes $13.30 customer credit. Add untaxed administrative charge $20: original charges $662.73, adjusted obligation $649.43, due $6.70. Replacement closure CRN $629.43 closes old invoice; INV-00050 $662.73 carries the existing concession exactly once, not as a new credit. After $6.70 payment and further standalone credits $20 and $10, cumulative standalone credits $43.30; $20 refunded, $10 kept on account. Final obligation/settlement $619.43; due and rental customer credit $0.

### RNT-2026-00034 — account transfer and application

Original obligation $428.93. $10 customer account credit applied plus external $100 payment = $110 applied. Standalone credit $71.49 reduces obligation to $357.44; outstanding $247.44; transferred account balance is $0. Preserve currency separation and do not mislabel the internal transfer as cash.

### Historical INV-00019

Insufficient original tax attribution: both selected-charge and whole-remaining-invoice credit paths refuse. This fail-closed result is accepted and must not be weakened or backfilled with fabricated tax data.

Earlier owner UAT also accepted catalogue selection, independent tax setup, day/rental/unit pricing, initial financial calculations, extensions, pre-service duration reductions, protection locks, committed standard product removal refusal, prospective ordinary products during active rental, early-return charge preservation, product-specific docs, partial original-line credits, replacement invoices and post-completion payments. Do not repeat all of these without regression evidence.

## Prioritized remaining UAT

| Priority | Scenario and prerequisites | Action | Expected result / evidence |
|---|---|---|---|
| 1 | Identify the Reserved fixture matching Jan 25, 2027 09:00; confirm agency/user and current vehicle/financial/document state. | Capture sanitized browser request/response for keep-price preview without confirming handover. | Exact rental ID, payload, status, SQLSTATE/message, visible validation state. No mutation. This is diagnostic and precedes any acceptance. |
| 2 | Same fixture; confirm actual availability and authorize any staging write separately. | Run keep-agreed-price preview, review quote, confirm if owner intends. | Preview uses unchanged negotiated base amount and revised duration/products/taxes/settlement; accepted quote commits atomically; no silent repricing. |
| 3 | Eligible future Reserved fixture. | Select suggested reference rate then manually different rate; quote, alter rate after quote, refresh and retry. | Only explicitly entered/accepted rate is used; changed inputs stale the old quote; expiry, actor binding and one-use enforced. Capture preview and persisted facts. |
| 4 | Historical Reserved rentals: (a) no invoice, (b) supported issued invoice, (c) insufficient historical tax attribution; one with manual charge. | Preview/add daily, per-rental and per-unit products; include quantity; test eligible pre-service protection and prospective active standard product. | Eligible cases use current catalogue/tax identities and frozen new facts; original history unchanged. Unsupported case fails once with actionable explanation. No duplicate product. |
| 5 | Same product fixtures plus protection accepted/declined; active and completed/cancelled controls. | Try allowed and prohibited additions/removals. | Protection lifecycle and standard committed-product rules preserved; no mid-rental protection; no ordinary committed reversal; domain-specific explanation. |
| 6 | Successfully early-handed-over, pre-service repriced rental with frozen daily product. | Extend rental. | Extension follows active frozen product line and accepted hire rate; preview equals committed amounts/taxes. Per-rental/unit remain duration-independent. |
| 7 | Reservation with available and conflicting vehicle/maintenance windows; one on-time rental. | Early handover preview/confirmation, then conflict case. | Normal handover unchanged; conflict refuses with no partial schedule, price, product, document or lifecycle writes. Agreement only if explicitly requested, after amendment. |
| 8 | RNT-00030-like move/vehicle amendment and issued agreement history. | Keep agreed rate and issue updated agreement; separately explicit reprice path. | Current snapshot reflects actual committed schedule, vehicle, charges/tax/settlement. Older agreement remains immutable. No mandatory repricing. |
| 9 | Existing customer credit and payments (prefer newly created synthetic staging rental; do not reuse historical fixtures). | Check contract/rental/Money/charges/tax/document views and account transfer labels. | Adjusted obligation reconciles; original tax is labeled as recorded; concession and closure credit remain distinct; transfers are not cash; deposits separate. |
| 10 | Fresh synthetic staging documents through authenticated app. | Generate invoice, standalone credit, replacement credit, replacement invoice carrying concession, agreement (early handover/extension if policy allows). | Verify IDs/references, frozen tax, registration, charge descriptions/bases/quantities, collectible/outstanding/payment, credit intent; visually inspect page breaks, clipping, signature blocks. |
| 11 | Desktop/tablet/mobile and increased zoom. | Review summary, dialogs, product eligibility and errors. | Full labels readable; compact actions accessible; no misleading disabled button or generic error for known policy refusal. |

For every staging mutation, use newly created synthetic rentals unless explicitly safe and owner-approved. Preserve RNT-00030 through RNT-00034 and associated historical documents. Capture redacted screenshots and document IDs; do not expose credentials or unrelated customer information.
