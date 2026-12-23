// @vitest-environment node
/**
 * The contract PDF is rendered here, in Node, into real bytes.
 *
 * The point is that "the PDF works" is a checkable claim rather than something
 * seen once in a browser: the file is produced, its header and trailer are
 * inspected, and the text the agreement must legally carry is found inside the
 * decompressed content streams.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToBuffer } from '@react-pdf/renderer'
import { beforeAll, describe, expect, it } from 'vitest'

import type { ContractSnapshot } from '@/types/database'

import { compact, extractText } from '@/test/pdf-text.node'

import { contractElement, contractFileName } from './contract-pdf'

function snapshot(overrides: Partial<ContractSnapshot> = {}): ContractSnapshot {
  return {
    issued_at: '2028-04-02T09:15:00.000Z',
    version: 1,
    contract_number: 'ATL-2028-00042',
    agency: {
      name: 'Atlas Rentals',
      legal_name: 'Atlas Rentals SARL',
      tax_identifier: 'MA-9981726',
      email: 'desk@atlasrentals.example',
      phone: '+212 522 000 000',
      website: 'atlasrentals.example',
      address_line1: '14 Boulevard Zerktouni',
      address_line2: null,
      city: 'Casablanca',
      region: null,
      postal_code: '20250',
      country_code: 'MA',
      logo_path: null,
      time_zone: 'Africa/Casablanca',
      locale: 'en',
    },
    vehicle: {
      id: '11111111-1111-4111-8111-111111111111',
      make: 'Peugeot',
      model: '208',
      model_year: 2027,
      registration_plate: '12345-A-6',
      vin: 'VF3CCHMZ0KT012345',
      color: 'Slate',
      fuel_type: 'diesel',
      transmission: 'manual',
      seats: 5,
    },
    renter: {
      id: '22222222-2222-4222-8222-222222222222',
      display_name: 'Amina Tazi',
      customer_type: 'individual',
      email: 'amina@example.test',
      phone: '+212 600 000 000',
      date_of_birth: '1992-06-14',
      nationality_country_code: 'MA',
      address_line1: '8 Rue des Orangers',
      address_line2: null,
      city: 'Rabat',
      region: null,
      postal_code: '10000',
      country_code: 'MA',
      identity_documents: [
        {
          document_type: 'passport',
          document_number: 'PA9930187',
          issuing_country: 'MA',
          expires_on: '2031-02-28',
        },
      ],
    },
    drivers: [
      {
        customer_id: '22222222-2222-4222-8222-222222222222',
        display_name: 'Amina Tazi',
        role: 'primary',
        license_number: 'DL-4471902',
        license_country: 'MA',
        license_expires_on: '2030-09-30',
        license_classes: ['B'],
      },
      {
        customer_id: '33333333-3333-4333-8333-333333333333',
        display_name: 'Youssef Bennani',
        role: 'additional',
        license_number: 'DL-2210457',
        license_country: 'MA',
        license_expires_on: '2029-01-15',
        license_classes: ['B', 'C'],
      },
    ],
    rental: {
      starts_at: '2028-04-03T09:00:00.000Z',
      ends_at: '2028-04-08T09:00:00.000Z',
      original_ends_at: '2028-04-06T09:00:00.000Z',
      pickup_location: 'Casablanca Mohammed V Airport',
      return_location: 'Casablanca city desk',
      billable_days: 5,
      daily_rate_minor: 45000,
      notes: null,
    },
    pricing: {
      currency: 'MAD',
      subtotal_minor: 225000,
      discount_minor: 10000,
      tax_minor: 46000,
      tax_rate_bps: 2000,
      tax_label: 'VAT',
      total_minor: 291000,
      deposit_minor: 500000,
      line_items: [
        {
          kind: 'base_rental',
          description: '5 days of hire',
          quantity: 5,
          unit_amount_minor: 45000,
          amount_minor: 225000,
          is_taxable: true,
        },
        {
          kind: 'additional_driver',
          description: 'Second driver',
          quantity: 1,
          unit_amount_minor: 15000,
          amount_minor: 15000,
          is_taxable: true,
        },
        {
          kind: 'delivery',
          description: 'Airport delivery',
          quantity: 1,
          unit_amount_minor: 10000,
          amount_minor: 10000,
          is_taxable: true,
        },
        {
          kind: 'discount',
          description: 'Returning customer',
          quantity: 1,
          unit_amount_minor: -10000,
          amount_minor: -10000,
          is_taxable: true,
        },
      ],
    },
    handover: {
      picked_up_at: '2028-04-03T09:20:00.000Z',
      pickup_odometer: 41250,
      pickup_fuel_percent: 100,
      pickup_condition_notes: 'Clean, no visible damage.',
      returned_at: null,
      return_odometer: null,
      return_fuel_percent: null,
      return_condition_notes: null,
    },
    terms: {
      version: 3,
      contract_terms:
        'The renter agrees to return the vehicle in the condition described above, at the time and place stated.',
      fuel_policy: 'Return with the same fuel level as at collection.',
      mileage_policy: 'Unlimited mileage within Morocco.',
      late_return_policy: 'A late return is charged at one further rental day per started day.',
      damage_policy: 'Damage is charged at cost against the deposit.',
      deposit_policy: 'The deposit is returned within seven days of settlement.',
      footer: 'Atlas Rentals SARL · RC 448192 · Casablanca',
    },
    units: { distance: 'km', volume: 'litre' },
    ...overrides,
  }
}

async function render(input: ContractSnapshot): Promise<Buffer> {
  return renderToBuffer(await contractElement(input))
}

/**
 * Pulls the readable text out of a PDF.
 *
 * @react-pdf compresses its content streams and writes text as hex strings, so
 * a naive search of the raw bytes finds nothing. Every FlateDecode stream is
 * inflated and the text-showing operands are decoded — roughly what a PDF
 * reader does, which means these assertions are about what a person would
 * actually see on the page.
 */

describe('the contract PDF', () => {
  /*
   * Six of these tests assert on the same document. Rendering it once is not a
   * speed tweak for its own sake: a real PDF render is the most expensive thing
   * in this suite, and six of them in one file is what tipped this spec over its
   * timeout on a loaded machine three times. The two tests below that render a
   * DIFFERENT document still render their own.
   */
  let contract: Buffer
  let contractText: string

  beforeAll(async () => {
    contract = await render(snapshot())
    contractText = extractText(contract)
  })

  it('produces a real PDF file', () => {
    const pdf = contract

    expect(pdf.byteLength).toBeGreaterThan(2000)
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-')
    expect(pdf.subarray(-8).toString('latin1')).toContain('%%EOF')
  })

  it('carries the parties, the vehicle and the contract number', () => {
    const text = contractText

    expect(text).toContain('Atlas Rentals SARL')
    expect(text).toContain('Amina Tazi')
    expect(text).toContain('Peugeot')
    expect(compact(text)).toContain('ATL-2028-00042')
    expect(compact(text)).toContain('12345-A-6')
    expect(compact(text)).toContain('VF3CCHMZ0KT012345')
  })

  it('lists every authorised driver with their licence', () => {
    const text = contractText

    expect(text).toContain('Youssef Bennani')
    expect(compact(text)).toContain('DL-2210457')
    expect(compact(text)).toContain('DL-4471902')
    expect(text).toContain('Primary')
    expect(text).toContain('Additional')
  })

  it('shows each charge and the total the customer is asked for', () => {
    const text = contractText

    expect(text).toContain('5 days of hire')
    expect(text).toContain('Airport delivery')
    expect(text).toContain('Returning customer')
    // 291000 minor units of MAD, and the deposit stated separately from it.
    expect(compact(text)).toContain('2,910.00')
    expect(compact(text)).toContain('5,000.00')
  })

  it('shows independent historical tax facts in the agreed pricing section', async () => {
    const longRegistration = 'QST-REGISTRATION-2026-123456789012345678901234567890'
    const priced = snapshot({
      pricing: {
        ...snapshot().pricing,
        tax_minor: 33_694,
        total_minor: 273_694,
        tax_document: {
          tax_treatment: 'multiple',
          allocation_available: true,
          components: [
            {
              display_name: 'GST',
              rate_ppm: 50_000,
              taxable_base_minor: 225_000,
              tax_minor: 11_250,
              registration_identifier: 'GST-REG-1',
            },
            {
              display_name: 'QST',
              rate_ppm: 99_750,
              taxable_base_minor: 225_000,
              tax_minor: 22_444,
              registration_identifier: longRegistration,
            },
          ],
        },
      },
    })
    const pdf = await render(priced)
    const text = compact(extractText(pdf))
    const pageCount = [...pdf.toString('latin1').matchAll(/\/Type\s*\/Page\b/g)].length

    expect(text).toContain('GST(5%)')
    expect(text).toContain('QST(9.975%)')
    expect(text).toContain('112.50')
    expect(text).toContain('224.44')
    expect(text).toContain('GSTRegistrationNo.:GST-REG-1')
    expect(text).toContain(`QSTRegistrationNo.:${longRegistration}`)
    expect(text).not.toContain('Taxregistrations:')
    expect(text).not.toContain('taxablebase')
    expect(text).toContain('Netchargesafterdiscounts')
    expect(text).toContain('2,400.00')
    expect(text).toContain('2,736.94')
    expect(pageCount).toBe(2)
  }, 30_000)

  it('prints the agency wording and nothing invented', () => {
    const text = contractText

    expect(text).toContain('Unlimited mileage within Morocco')
    expect(text).toContain('Return with the same fuel level')
  })

  /*
   * The branding rule, held to by the one document that leaves the building.
   *
   * A rental agreement is between an agency and its renter. Neither the product
   * nor the company that wrote it is a party to it, and a renter in Casablanca
   * has no reason to find a software publisher printed on their car hire
   * contract. The agency's name is on it; ours is not.
   */
  it('carries the agency’s identity and names neither the product nor its publisher', () => {
    const text = contractText

    // The agency, on its own paperwork.
    expect(text).toContain('Atlas Rentals SARL')
    expect(text).toContain('desk@atlasrentals.example')

    // And nobody else. The agency in this fixture is called `Atlas Rentals`,
    // which is a rental company and not this product — the two shared a word
    // until the product was renamed, and the exception that collision forced
    // is no longer needed.
    expect(text).not.toMatch(/Adera Labs/i)
    expect(text).not.toMatch(/aderalabs/i)
    expect(text).not.toMatch(/\bPevvy\b/i)
  })

  it('renders an agency that has written no terms at all', async () => {
    const bare = snapshot({
      terms: {
        version: 1,
        contract_terms: null,
        fuel_policy: null,
        mileage_policy: null,
        late_return_policy: null,
        damage_policy: null,
        deposit_policy: null,
        footer: null,
      },
    })

    const pdf = await render(bare)
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-')

    const text = extractText(pdf)
    // No invented legal wording where the agency supplied none.
    expect(text).not.toMatch(/terms and conditions/i)
    expect(compact(text)).toContain('ATL-2028-00042')
  }, 30_000)

  it('renders a contract with no handover recorded yet', async () => {
    const pdf = await render(
      snapshot({
        handover: {
          picked_up_at: null,
          pickup_odometer: null,
          pickup_fuel_percent: null,
          pickup_condition_notes: null,
          returned_at: null,
          return_odometer: null,
          return_fuel_percent: null,
          return_condition_notes: null,
        },
      }),
    )
    expect(pdf.byteLength).toBeGreaterThan(2000)
  }, 30_000)

  it('preserves the original Fuel label in legacy electric snapshots', async () => {
    const electric = await render(
      snapshot({
        vehicle: { ...snapshot().vehicle, fuel_type: 'electric' },
      }),
    )
    const text = extractText(electric)

    expect(text).toContain('Fuel')
    expect(text).not.toContain('Battery')
  }, 30_000)

  it('names the file the way an agency would file it', () => {
    expect(contractFileName(snapshot())).toBe('ATL-2028-00042.pdf')
    expect(contractFileName(snapshot({ version: 3 }))).toBe('ATL-2028-00042-v3.pdf')
  })
})

describe('recorded agreement copies', () => {
  const base = snapshot()
  const revised = snapshot({
    presentation: 'hire-unit-v1',
    version: 2,
    vehicle: { ...base.vehicle, make: 'Nissan', model: 'Leaf', fuel_type: 'electric' },
    rental: {
      ...base.rental,
      billable_days: 4,
      daily_rate_minor: 10500,
      ends_at: '2028-04-07T09:00:00.000Z',
    },
    terms_pricing: {
      pricing_model: 'daily',
      base_charge_minor: 0,
      distance_rate_minor: 0,
      included_distance: 0,
      distance_unit: 'km',
      estimated_distance: null,
      usage_based: false,
    },
    pricing: {
      ...base.pricing,
      currency: 'USD',
      deposit_minor: 0,
      subtotal_minor: 42000,
      discount_minor: 0,
      total_minor: 50400,
      tax_minor: 8400,
      line_items: [
        {
          kind: 'base_rental',
          description: '4 day hire',
          quantity: 4,
          unit_amount_minor: 10500,
          amount_minor: 42000,
          is_taxable: true,
        },
      ],
    },
    handover: { ...base.handover, pickup_fuel_percent: 55 },
  })
  for (const mode of ['issued', 'typed', 'drawn']) {
    it(
      'renders the ' + mode + ' version with its own recorded terms',
      async () => {
        const sig =
          mode === 'issued'
            ? undefined
            : {
                name: 'QA Signer',
                timestamp: '2028-04-03T10:00:00.000Z',
                counterparty: 'QA Agent',
                image:
                  mode === 'drawn'
                    ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAUAAAABQCAYAAABoMayFAAAEyUlEQVR4nO2d0XLqMAwFocOH5897hwdmKJc2OJGtc6Tdp06nNI5wNrKtOJcLAAAAAAAAAAAAAABAQa4XCbbvN78TaRsAVOVLU34AAPM9cws9BgCADPvJ1VW3gQyBASBaej+9IpoBIj8AmD+NlihA5v4AYIU7fk+oRDNAAIA50hMQINkfAORI7xkyQAAwld75tYIEAZL9jceLRSGozLZUesllMGPL1H15jRNxgUpsadJ75qp30lzo1EdCTTYJ6QnNAd5PkiHxUzzIjqEQ2/RFDCMBIjpiA/XZ5KWnUgjNXN9QhyFeoMpmJb0EAZL9EROoxSY3n3eErEJo2YBo3gw6xwt02EpIb7EA/9zxpVmpB/L7Px7Vv3N3tnLSyy6EtgvSutXdLlMFz+f54+eGfUORrbT0FgqwywUdsedhl9cC/BaPiufqwma7iGGWAdYJ3D7U9I3FA9bSV3qLBNi1wx8RX+Xsj6d/dEB6mYXQRS7o6C3+q94oqp6XG33m84QE+NFdv9AKcPRw1zkWd7joiL8HqwqhzS/oWeKrNvQl6/OIvXMfkxdgl4uARY7xWFTK+rNhPs+lELpYJ48SX4Xsb2SBo8uNcSZIT1yAlTs5Gd/xeFSQfRZIz7kQukgnD1/kMBZCRCxczjUL5vMMBVgx+5uR9bnK72gsKvWLmc8uI71qhdB/dBSHyfAjNX1VibwRuMbuEYNICSK9IgJ0EJrCXJ9b9jejzMeJGe1HesUE6N7JnyHr24/DGWk7y/71b8+s9rvGqB4z6gBNv8DZ8nPI/kKHuuI3xjPti8581fpBH04KUL2Tq2R9DnGaLb/Mizwq/iPz2mf+F7jWAZp9qZlDXpVYrahvXHmuU+btAla4Vb5vCBLg0Y6msmCySn5q2dD0eb5vv2HsSF9AepWIrAMUuKg/oftCx+r9+VSmET7dh/Hd3yO9qtzqzmkpyE8t+5s93A2ba5sgu5Fj3D+P9DoQVQdokDl1zvyynmOeVSpy5Bgjx2IX6y7c6md/WeJTyP5Wiu/TfrFSdpHHjjg+VCyEFu4UXeWnkMGMDiPffT6sLSLtAHMBOmV/XYe8GcPdt8I3LRFRaguoF0KfnH9ZdTHOPN4nx8867qo2uC8aqLUHBAXokP1lyy8D9Y1as4//aINK/SlUKYQW60AK8lud/anJT61PuLUPVnPzz/4UxLfXjtXHyrjQ1eWi3j5wKoQW6Uwq8lvVBkXxAZQWoGL2pyaC2UNfhbIWgHocKYQOekh+xsP2FSWgJnuANgJUy/4U5Tcr+0N8AGqF0EKSqZoBIT4AAQGqZH/K8ovM/pjnA1AuhM4orUB+abEHaCvA7OxPWXyRMNwFcCiEFikoVpHf2aEv4gNQ4CvnZdBHXjKjIr+zID8Ap0Lo5J1M1MR3NPtDfADiAsyY+3OX39nPqJ0jQB9uybsGG8kv+p2xLucH0EKAKruZqIphZOiL/ADcBPjyHlS2VBoH8QE4IbBVu3rm90n2h/gAGr8X+AzK4tuDx9cAnEkWoIP8fsv+yPoA3EkcArvKb/czBucFAHcSXhbkJAjnVz0CwIFH4WbwkIOTJJAfQHWMhLQaFjgAqoMA38ICB0AHEKDMS84BoOgcYAWQHwC0IntnbAAAAAAAALiE8Q87oP0G942quAAAAABJRU5ErkJggg=='
                    : null,
              }
        const pdf = await renderToBuffer(await contractElement(revised, sig))
        if (process.env.PEVVY_SYNTHETIC_PDFS)
          writeFileSync(join(process.env.PEVVY_SYNTHETIC_PDFS, mode + '.pdf'), pdf)
        const text = compact(extractText(pdf))
        for (const value of [
          'Battery',
          '55%',
          '4days',
          '$105.00',
          '$420.00',
          '$84.00',
          '$504.00',
          'Version2',
        ])
          expect(text).toContain(value)
        expect(text.includes('QASigner')).toBe(mode !== 'issued')
        if (sig) {
          expect(text).toContain(sig.timestamp)
          expect(text).toContain('QAAgent')
        }
        expect(pdf.toString('latin1').includes('/Subtype /Image')).toBe(mode === 'drawn')
      },
      60000,
    )
  }
  it('does not average retained hire or borrow the vehicle rate', async () => {
    const fixed = await render({ ...revised, rental: { ...revised.rental, billable_days: 5 } })
    expect(compact(extractText(fixed))).not.toContain('$105.00')
  })
})
