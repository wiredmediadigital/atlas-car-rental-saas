// @vitest-environment node
/**
 * The invoice PDF is rendered here, in Node, into real bytes.
 *
 * "The invoice works" becomes a checkable claim rather than something seen
 * once in a browser: the file is produced, its header and trailer inspected,
 * and the figures a customer would reconcile against are found inside the
 * decompressed content streams. It is the discipline the contract PDF already
 * keeps.
 *
 * Two of these are the ones worth having. A document that quietly drops a
 * reversal, or that folds a refundable deposit into "paid", looks perfectly
 * fine on screen and is wrong in a way the customer finds first.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToBuffer } from '@react-pdf/renderer'
import { beforeAll, describe, expect, it } from 'vitest'

import { compact, extractText } from '@/test/pdf-text.node'

import { creditNoteElement, invoiceElement, invoiceFileName } from './invoice-pdf'
import type { CreditNoteSnapshot, InvoiceSnapshot } from './snapshot'

function snapshot(overrides: Partial<InvoiceSnapshot> = {}): InvoiceSnapshot {
  return {
    document_version: 1,
    captured_at: '2041-02-02T10:00:00.000Z',
    agency: {
      name: 'Harbour Car Hire',
      legal_name: 'Harbour Car Hire Ltd',
      tax_identifier: 'GB-5567123',
      email: 'accounts@harbour.example',
      address: {
        line1: '4 Dock Road',
        city: 'Bristol',
        postal_code: 'BS1 4AA',
        country_code: 'GB',
      },
      footer: 'Harbour Car Hire Ltd — registered in England',
    },
    customer: {
      customer_type: 'individual',
      display_name: 'Priya Raman',
      email: 'priya@example.test',
      address: { line1: '12 Elm Walk', city: 'Bath', postal_code: 'BA1 2PQ', country_code: 'GB' },
    },
    vehicle: {
      make: 'Volvo',
      model: 'XC40',
      model_year: 2039,
      registration_plate: 'HB41-XCV',
    },
    rental: {
      reference: 'RNT-00318',
      starts_at: '2041-01-20T09:00:00.000Z',
      ends_at: '2041-01-24T09:00:00.000Z',
      billable_days: 4,
      pricing_model: 'daily',
      daily_rate_minor: 6500,
    },
    lines: [
      {
        kind: 'base_rental',
        description: 'Hire, 4 days',
        quantity: 4,
        unit_amount_minor: 6500,
        amount_minor: 26000,
        is_taxable: true,
      },
      {
        kind: 'delivery',
        description: 'Delivery to the station',
        quantity: 1,
        unit_amount_minor: 2500,
        amount_minor: 2500,
        is_taxable: true,
      },
    ],
    totals: {
      currency: 'GBP',
      subtotal_minor: 28500,
      extras_minor: 2500,
      discount_minor: 0,
      tax_rate_bps: 2000,
      tax_label: 'VAT',
      tax_minor: 5700,
      total_minor: 34200,
    },
    deposit: { agreed_minor: 20000, held_minor: 20000 },
    payments_at_issue: { amount_paid_minor: 0, balance_due_minor: 34200, payment_status: 'unpaid' },
    ...overrides,
  }
}

describe('an issued invoice renders', () => {
  let pdf: Buffer
  let text: string

  beforeAll(async () => {
    pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot(),
        documentNumber: 'INV-00042',
        issuedAt: '2041-02-02T10:00:00.000Z',
      }),
    )
    text = compact(extractText(pdf))
  }, 60_000)

  it('produces a real PDF file', () => {
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(pdf.subarray(-6).toString('latin1')).toContain('EOF')
    expect(pdf.byteLength).toBeGreaterThan(1000)
  })

  it('carries the document number and the agency', () => {
    expect(text).toContain('INV-00042')
    expect(text).toContain('HarbourCarHire')
  })

  it('carries the customer and the rental it is for', () => {
    expect(text).toContain('PriyaRaman')
    expect(text).toContain('RNT-00318')
    expect(text).toContain('HB41-XCV')
  })

  it('itemises the charges', () => {
    expect(text).toContain('Hire,4days')
    expect(text).toContain('Deliverytothestation')
  })

  it('states the tax by the agency own label and rate', () => {
    expect(text).toContain('VAT')
    expect(text).toContain('20')
  })

  it('states the total the snapshot froze, not one it recomputed', () => {
    // 34200 minor in GBP.
    expect(text).toContain('342.00')
  })
})

describe('what the document must not get wrong', () => {
  it('shows a carried customer concession separately from gross tax and payments', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot({ customer_credit_applied_minor: 1200 }),
        documentNumber: 'INV-R4-00001',
        issuedAt: '2041-02-02T10:00:00.000Z',
        paidMinor: 34200,
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('Customercreditapplied')
    expect(text).toContain('12.00')
    expect(text).toContain('Amountdue')
    expect(text).toContain('0.00')
    expect(text).toContain('342.00')
  }, 60_000)

  it('says a deposit is held separately rather than counting it as paid', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot(),
        documentNumber: 'INV-00043',
        issuedAt: '2041-02-02T10:00:00.000Z',
        paidMinor: 0,
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('refundabledeposit')
    // The deposit is 200.00 and the amount due is still the full 342.00.
    expect(text).toContain('200.00')
    expect(text).toContain('342.00')
  }, 60_000)

  it('shows a reversal as a reversal instead of a bare negative number', async () => {
    const withReversal = snapshot({
      lines: [
        {
          kind: 'base_rental',
          description: 'Hire, 4 days',
          quantity: 4,
          amount_minor: 26000,
        },
        {
          kind: 'damage',
          description: 'Damage to the nearside wing',
          quantity: 1,
          amount_minor: 9000,
        },
        {
          kind: 'damage',
          description: 'Damage charge reversed',
          quantity: 1,
          amount_minor: -9000,
          reverses_line_item_id: '0f4b8e2a-0000-4000-8000-000000000001',
          reversal_reason: 'Assessed as fair wear',
        },
      ],
    })
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: withReversal,
        documentNumber: 'INV-00044',
        issuedAt: '2041-02-02T10:00:00.000Z',
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('Reversesanearliercharge')
    expect(text).toContain('Assessedasfairwear')
  }, 60_000)

  it('stamps a voided invoice so a printed copy cannot be mistaken for a live one', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot(),
        documentNumber: 'INV-00045',
        issuedAt: '2041-02-02T10:00:00.000Z',
        isVoid: true,
        statusLabel: 'Voided',
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('VOID')
    expect(text).toContain('Voided')
  }, 60_000)

  it('marks a voided invoice as not payable instead of showing a collectible amount due', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot(),
        documentNumber: 'INV-00045',
        issuedAt: '2041-02-02T10:00:00.000Z',
        isVoid: true,
        statusLabel: 'Voided',
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('Notpayable')
    expect(text).not.toContain('Amountdue')
    expect(text).toContain('342.00')
  }, 60_000)

  it('labels an untaxed cancellation fee separately from the taxable subtotal', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot({
          lines: [
            {
              kind: 'cancellation_fee',
              description: 'Cancellation fee',
              quantity: 1,
              amount_minor: 10_000,
              is_taxable: false,
            },
          ],
          totals: {
            currency: 'GBP',
            subtotal_minor: 0,
            extras_minor: 10_000,
            discount_minor: 0,
            tax_rate_bps: 2_000,
            tax_label: 'VAT',
            tax_minor: 0,
            total_minor: 10_000,
          },
        }),
        documentNumber: 'INV-00029',
        issuedAt: '2041-02-02T10:00:00.000Z',
        paidMinor: 10_000,
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('Subtotal£100.00')
    expect(text).toContain('Includesuntaxedchargesof£100.00')
    expect(text).toContain('VAT(20%)')
    expect(text).toContain('100.00')
    expect(text).not.toContain('Taxablesubtotal')
  }, 60_000)

  it('keeps a mixed taxable and untaxed breakdown reconciled to the snapshot total', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot({
          lines: [
            {
              kind: 'base_rental',
              description: 'Hire',
              quantity: 1,
              amount_minor: 10_000,
              is_taxable: true,
            },
            {
              kind: 'cancellation_fee',
              description: 'Administrative fee',
              quantity: 1,
              amount_minor: 5_000,
              is_taxable: false,
            },
          ],
          totals: {
            currency: 'GBP',
            subtotal_minor: 10_000,
            extras_minor: 5_000,
            discount_minor: 0,
            tax_rate_bps: 2_000,
            tax_label: 'VAT',
            tax_minor: 2_000,
            total_minor: 17_000,
          },
        }),
        documentNumber: 'INV-00052',
        issuedAt: '2041-02-02T10:00:00.000Z',
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('Subtotal£150.00')
    expect(text).toContain('Includesuntaxedchargesof£50.00')
    expect(text).toContain('VAT(20%)')
    expect(text).toContain('170.00')
  }, 60_000)

  it('shows tax names, rates and amounts without repeating taxable bases', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot({
          lines: [
            {
              kind: 'base_rental',
              description: 'Multi-tax hire',
              quantity: 1,
              amount_minor: 10_000,
              is_taxable: true,
              tax_selection_recorded: true,
              tax_treatment: 'taxable',
              tax_components: [
                {
                  display_name: 'GST',
                  rate_ppm: 50_000,
                  taxable_base_minor: 10_000,
                  tax_minor: 500,
                  registration_identifier: 'GST-REG-1',
                },
                {
                  display_name: 'QST',
                  rate_ppm: 99_750,
                  taxable_base_minor: 10_000,
                  tax_minor: 998,
                },
              ],
            },
          ],
          totals: {
            currency: 'GBP',
            subtotal_minor: 10_000,
            discount_minor: 0,
            tax_minor: 1_498,
            total_minor: 11_498,
          },
          tax_document: {
            contract: 'charge_level_v2',
            tax_treatment: 'multiple',
            allocation_available: true,
            components: [
              {
                display_name: 'GST',
                rate_ppm: 50_000,
                taxable_base_minor: 10_000,
                tax_minor: 500,
                registration_identifier: 'GST-REG-1',
              },
              {
                display_name: 'QST',
                rate_ppm: 99_750,
                taxable_base_minor: 10_000,
                tax_minor: 998,
              },
            ],
            total_tax_minor: 1_498,
          },
        }),
        documentNumber: 'INV-MULTI-TAX',
        issuedAt: '2041-02-02T10:00:00.000Z',
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('GST(5%)')
    expect(text).toContain('QST(9.975%)')
    expect(text).toContain('GSTRegistrationNo.:GST-REG-1')
    expect(text).not.toContain('Taxregistrations:')
    expect(text).not.toContain('taxablebase')
    expect(text).not.toContain('GST(5%)·GST-REG-1')
    expect(text).toContain('5.00')
    expect(text).toContain('9.98')
    expect(text).toContain('114.98')
  }, 60_000)

  it('uses all frozen charge subtotals for a multi-tax hire and selectively taxed extra', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot({
          lines: [
            {
              kind: 'base_rental',
              description: '3 days of hire',
              quantity: 3,
              unit_amount_minor: 10_000,
              amount_minor: 30_000,
              is_taxable: true,
              tax_selection_recorded: true,
              tax_treatment: 'taxable',
              tax_components: [
                {
                  display_name: 'GST',
                  rate_ppm: 130_000,
                  taxable_base_minor: 30_000,
                  tax_minor: 3_900,
                },
                {
                  display_name: 'GST1',
                  rate_ppm: 99_750,
                  taxable_base_minor: 30_000,
                  tax_minor: 2_993,
                },
                {
                  display_name: 'VAT',
                  rate_ppm: 200_000,
                  taxable_base_minor: 30_000,
                  tax_minor: 6_000,
                },
              ],
            },
            {
              kind: 'insurance',
              description: 'Vehicle Protection',
              quantity: 1,
              unit_amount_minor: 10_000,
              amount_minor: 10_000,
              is_taxable: true,
              tax_selection_recorded: true,
              tax_treatment: 'taxable',
              tax_components: [
                {
                  display_name: 'VAT',
                  rate_ppm: 200_000,
                  taxable_base_minor: 10_000,
                  tax_minor: 2_000,
                },
              ],
            },
          ],
          totals: {
            currency: 'USD',
            subtotal_minor: 30_000,
            extras_minor: 10_000,
            discount_minor: 0,
            tax_minor: 14_893,
            total_minor: 54_893,
          },
          tax_document: {
            contract: 'charge_level_v2',
            tax_treatment: 'multiple',
            allocation_available: true,
            components: [
              {
                display_name: 'GST',
                rate_ppm: 130_000,
                taxable_base_minor: 30_000,
                tax_minor: 3_900,
              },
              {
                display_name: 'VAT',
                rate_ppm: 200_000,
                taxable_base_minor: 40_000,
                tax_minor: 8_000,
              },
              {
                display_name: 'GST1',
                rate_ppm: 99_750,
                taxable_base_minor: 30_000,
                tax_minor: 2_993,
              },
            ],
            total_tax_minor: 14_893,
          },
        }),
        documentNumber: 'INV-00040',
        issuedAt: '2041-02-02T10:00:00.000Z',
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('VehicleProtection')
    expect(text).toContain('Subtotal$400.00')
    expect(text).toContain('GST(13%)$39.00')
    expect(text).toContain('VAT(20%)$80.00')
    expect(text).toContain('GST1(9.975%)$29.93')
    expect(text).toContain('Total$548.93')
    expect(text).toContain('Amountdue$548.93')
    expect(text).not.toContain('Subtotal$300.00')
  }, 60_000)

  it('keeps discounts and signed adjustments separate from the frozen pre-discount subtotal', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot({
          lines: [
            {
              kind: 'base_rental',
              description: 'Hire',
              quantity: 1,
              amount_minor: 30_000,
              is_taxable: true,
            },
            {
              kind: 'insurance',
              description: 'Protection',
              quantity: 1,
              amount_minor: 10_000,
              is_taxable: true,
            },
            {
              kind: 'insurance',
              description: 'Reversed protection adjustment',
              quantity: 1,
              amount_minor: -5_000,
              is_taxable: true,
              tax_components: [
                {
                  display_name: 'VAT',
                  rate_ppm: 200_000,
                  taxable_base_minor: -5_000,
                  tax_minor: -1_000,
                },
              ],
              reverses_line_item_id: 'protection',
              reversal_reason: 'Adjustment',
            },
          ],
          totals: {
            currency: 'USD',
            subtotal_minor: 30_000,
            extras_minor: 10_000,
            discount_minor: 5_000,
            tax_minor: 13_893,
            total_minor: 48_893,
          },
          tax_document: {
            tax_treatment: 'multiple',
            allocation_available: true,
            components: [
              {
                display_name: 'GST',
                rate_ppm: 130_000,
                taxable_base_minor: 30_000,
                tax_minor: 3_900,
              },
              {
                display_name: 'VAT',
                rate_ppm: 200_000,
                taxable_base_minor: 35_000,
                tax_minor: 7_000,
              },
              {
                display_name: 'GST1',
                rate_ppm: 99_750,
                taxable_base_minor: 30_000,
                tax_minor: 2_993,
              },
            ],
          },
        }),
        documentNumber: 'INV-ADJUSTED-SUBTOTAL',
        issuedAt: null,
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('Subtotal$400.00')
    expect(text).toContain('Discount-$50.00')
    expect(text).toContain('GST(13%)$39.00')
    expect(text).toContain('VAT(20%)$70.00')
    expect(text).toContain('GST1(9.975%)$29.93')
    expect(text).toContain('Total$488.93')
    expect(text).toContain('Reversesanearliercharge')
  }, 60_000)

  it('places unique frozen tax registrations in the agency header and wraps long values', async () => {
    const registration = 'GST-REGISTRATION-2026-123456789012345678901234567890'
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot({
          tax_document: {
            tax_treatment: 'multiple',
            allocation_available: true,
            components: [
              { display_name: 'GST', registration_identifier: registration, tax_minor: 500 },
              { display_name: 'GST', registration_identifier: registration, tax_minor: 250 },
              { display_name: 'QST', registration_identifier: 'QST-REG-2', tax_minor: 100 },
            ],
          },
        }),
        documentNumber: 'INV-REGISTRATION',
        issuedAt: null,
      }),
    )
    const text = compact(extractText(pdf))
    const pageCount = [...pdf.toString('latin1').matchAll(/\/Type\s*\/Page\b/g)].length
    expect(text).toContain(`GSTRegistrationNo.:${registration}`)
    expect(text.match(/GSTRegistrationNo\./g)).toHaveLength(1)
    expect(text).toContain('QSTRegistrationNo.:QST-REG-2')
    expect(text).not.toContain('Taxregistrations:')
    expect(pageCount).toBe(1)
  }, 60_000)

  it('omits registration details when no frozen registration number exists', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot({
          tax_document: {
            tax_treatment: 'taxable',
            components: [{ display_name: 'GST', tax_minor: 500 }],
          },
        }),
        documentNumber: 'INV-NO-REGISTRATION',
        issuedAt: null,
      }),
    )
    expect(compact(extractText(pdf))).not.toContain('RegistrationNo.')
  }, 60_000)

  it.each([
    ['Issued / Unpaid', 0, 0],
    ['Issued / Part paid', 0, 10000],
    ['Issued / Paid', 0, 34200],
    ['Partially credited', 4200, 0],
    ['Fully credited', 34200, 0],
  ] as const)(
    'prints the current invoice status: %s',
    async (statusLabel, creditedMinor, paidMinor) => {
      const pdf = await renderToBuffer(
        await invoiceElement({
          snapshot: snapshot(),
          documentNumber: 'INV-00047',
          issuedAt: '2041-02-02T10:00:00.000Z',
          statusLabel,
          creditedMinor,
          paidMinor,
        }),
      )

      expect(compact(extractText(pdf))).toContain(statusLabel.replaceAll(' ', ''))
    },
    60_000,
  )

  it('subtracts a credit and a payment from what is due', async () => {
    const pdf = await renderToBuffer(
      await invoiceElement({
        snapshot: snapshot(),
        documentNumber: 'INV-00046',
        issuedAt: '2041-02-02T10:00:00.000Z',
        creditedMinor: 4200,
        paidMinor: 10000,
      }),
    )
    const text = compact(extractText(pdf))
    // 342.00 less 42.00 credited and 100.00 paid leaves 200.00 due.
    expect(text).toContain('200.00')
  }, 60_000)
})

describe('a credit note renders', () => {
  it('keeps the agency name and address separated in both document headers', async () => {
    const longAgency = snapshot({
      agency: {
        name: 'Pevvy QA Tenant A with a deliberately long agency name for wrapping',
        address: {
          line1: '5 JOHN ST',
          city: 'LOS ANGELES',
          region: 'CA',
          postal_code: '90119',
          country_code: 'US',
        },
      },
    })
    const invoicePdf = await renderToBuffer(
      await invoiceElement({
        snapshot: longAgency,
        documentNumber: 'INV-00051',
        issuedAt: '2041-02-02T10:00:00.000Z',
      }),
    )
    const note: CreditNoteSnapshot = {
      credits: { document_number: 'INV-00051', total_minor: 34200 },
      reason: 'Correction',
      amount_minor: 1000,
      invoice_snapshot: longAgency,
    }
    const creditPdf = await renderToBuffer(
      await creditNoteElement({
        snapshot: note,
        documentNumber: 'CRN-00018',
        issuedAt: '2041-02-03T10:00:00.000Z',
      }),
    )

    expect(compact(extractText(invoicePdf))).toContain('5JOHNST,LOSANGELES,CA,90119,US')
    expect(compact(extractText(creditPdf))).toContain('5JOHNST,LOSANGELES,CA,90119,US')
  }, 60_000)

  it('names the invoice it corrects, the amount and the reason', async () => {
    const note: CreditNoteSnapshot = {
      document_version: 1,
      captured_at: '2041-02-10T10:00:00.000Z',
      credits: {
        document_number: 'INV-00042',
        issued_at: '2041-02-02T10:00:00.000Z',
        total_minor: 34200,
      },
      reason: 'Vehicle was delivered a day late',
      amount_minor: 6500,
      invoice_snapshot: snapshot(),
    }
    const pdf = await renderToBuffer(
      await creditNoteElement({
        snapshot: note,
        documentNumber: 'CRN-00007',
        issuedAt: '2041-02-10T10:00:00.000Z',
      }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('CRN-00007')
    expect(text).toContain('INV-00042')
    expect(text).toContain('Vehiclewasdeliveredadaylate')
    expect(text).toContain('65.00')
  }, 60_000)

  it('says the invoice it credits is unchanged', async () => {
    const pdf = await renderToBuffer(
      await creditNoteElement({
        snapshot: {
          credits: { document_number: 'INV-00050', total_minor: 10000 },
          reason: 'Goodwill',
          amount_minor: 2500,
          invoice_snapshot: snapshot(),
        },
        documentNumber: 'CRN-00008',
        issuedAt: '2041-02-11T10:00:00.000Z',
      }),
    )
    expect(compact(extractText(pdf))).toContain('Thatinvoiceisunchanged')
  }, 60_000)

  it('shows full-credit historical tax facts without using current settings', async () => {
    const note: CreditNoteSnapshot = {
      credits: { document_number: 'INV-MULTI', total_minor: 11_498 },
      reason: 'Full correction',
      amount_minor: 11_498,
      invoice_snapshot: snapshot(),
      credit_tax_document: {
        scope: 'full',
        tax_attribution: 'full_document_snapshot',
        tax_document: {
          tax_treatment: 'multiple',
          components: [
            { display_name: 'GST', rate_ppm: 50_000, tax_minor: 500 },
            { display_name: 'QST', rate_ppm: 99_750, tax_minor: 998 },
          ],
        },
      },
    }
    const pdf = await renderToBuffer(
      await creditNoteElement({ snapshot: note, documentNumber: 'CRN-MULTI', issuedAt: null }),
    )
    const text = compact(extractText(pdf))
    expect(text).toContain('TAXFACTSREVERSED')
    expect(text).toContain('GST(5%)')
    expect(text).toContain('QST(9.975%)')
  }, 60_000)
})

describe('the download filename', () => {
  it('is the document number, so a second download is the same file', () => {
    expect(invoiceFileName('INV-00042')).toBe('INV-00042.pdf')
    expect(invoiceFileName('INV-2041-00042')).toBe('INV-2041-00042.pdf')
  })

  it('strips anything a filesystem would object to', () => {
    expect(invoiceFileName('INV/00042 ../etc')).toBe('INV00042etc.pdf')
  })

  it('never produces a nameless file', () => {
    expect(invoiceFileName('///')).toBe('invoice.pdf')
  })
})

it('renders the allocation, separate original registration, net, tax and gross', async () => {
  const note: CreditNoteSnapshot = {
    credits: { document_number: 'INV-C1', total_minor: 66490 },
    invoice_snapshot: snapshot(),
    reason: 'Delivery correction',
    amount_minor: 10500,
    credit_tax_document: {
      scope: 'partial',
      tax_attribution: 'line_allocated',
      net_minor: 10000,
      tax_minor: 500,
      allocations: [
        {
          line_item_id: 'delivery',
          description: 'Selected delivery',
          net_minor: 10000,
          gross_minor: 10500,
          components: [
            {
              display_name: 'GST',
              rate_ppm: 50000,
              tax_minor: 500,
              taxable_base_minor: 10000,
              registration_identifier: 'REG-ORIGINAL',
            },
          ],
        },
      ],
    },
  }
  const pdf = await renderToBuffer(
    await creditNoteElement({ snapshot: note, documentNumber: 'CRN-C1', issuedAt: null }),
  )
  const text = compact(extractText(pdf))
  for (const fact of [
    'CRN-C1',
    'INV-C1',
    'RNT-00318',
    'Selecteddelivery',
    'GST(5%)',
    'GSTRegistrationNo.:REG-ORIGINAL',
    '100.00',
    '5.00',
    '105.00',
    'Deliverycorrection',
  ])
    expect(text).toContain(fact)
  expect(text).not.toContain('Taxregistrations:')
}, 60000)

it('does not mark a selected migrated tax as missing line attribution', async () => {
  const pdf = await renderToBuffer(
    await invoiceElement({
      snapshot: snapshot({
        tax_document: {
          contract: 'charge_level_v2',
          tax_treatment: 'taxable',
          allocation_available: true,
          components: [
            {
              tax_code: 'legacy',
              tax_id: 'migrated-id',
              tax_version_id: 'frozen-version',
              display_name: 'VAT',
              rate_ppm: 200_000,
              taxable_base_minor: 30_000,
              tax_minor: 6_000,
            },
          ],
          total_tax_minor: 6_000,
        },
      }),
      documentNumber: 'INV-MIGRATED-TAX',
      issuedAt: '2041-02-02T10:00:00.000Z',
    }),
  )
  const text = compact(extractText(pdf))
  expect(text).toContain('VAT(20%)')
  expect(text).not.toContain('lineallocationunavailable')
  expect(text).not.toContain('taxablebase')
}, 60_000)

it('discloses the confirmed daily rate on a new invoice only', async () => {
  const base = snapshot()
  const priced = snapshot({
    presentation: 'hire-unit-v1',
    rental: { ...base.rental, daily_rate_minor: 10500 },
    lines: [
      {
        kind: 'base_rental',
        quantity: 4,
        unit_amount_minor: 10500,
        amount_minor: 42000,
        description: '4 day hire',
        is_taxable: true,
      },
    ],
    totals: {
      ...base.totals,
      currency: 'USD',
      subtotal_minor: 42000,
      extras_minor: 0,
      total_minor: 50400,
      tax_minor: 8400,
    },
    payments_at_issue: { amount_paid_minor: 0, balance_due_minor: 50400, payment_status: 'unpaid' },
  })
  const pdf = await renderToBuffer(
    await invoiceElement({
      snapshot: priced,
      documentNumber: 'INV-QA-60',
      issuedAt: '2041-02-02T10:00:00.000Z',
    }),
  )
  if (process.env.PEVVY_SYNTHETIC_PDFS)
    writeFileSync(join(process.env.PEVVY_SYNTHETIC_PDFS, 'invoice.pdf'), pdf)
  const text = compact(extractText(pdf))
  for (const value of ['4days', '$105.00', '$420.00', '$84.00', '$504.00'])
    expect(text).toContain(value)
  expect(text).not.toContain('$65.00')
}, 60000)
