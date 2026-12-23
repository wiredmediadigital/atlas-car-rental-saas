import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { TaxDocumentFactComponent } from '@/features/taxes/types'
import type { RentalLineItem } from '@/types/database'
import { quoteFromRows } from '../pricing'
import { QuoteTotals } from './QuoteSummary'

const gst: TaxDocumentFactComponent = {
  tax_id: 'gst',
  tax_version_id: 'frozen-gst',
  tax_code: 'GST',
  display_name: 'GST',
  rate_ppm: 130000,
  registration_identifier: null,
  taxable_base_minor: 6000,
  tax_minor: 780,
}
const vat = {
  ...gst,
  tax_id: 'vat',
  tax_version_id: 'frozen-vat',
  tax_code: 'VAT',
  display_name: 'VAT',
  rate_ppm: 200000,
  taxable_base_minor: 22500,
  tax_minor: 4500,
}
function display(
  components: TaxDocumentFactComponent[],
  legacy: TaxDocumentFactComponent | null = null,
) {
  const rows = [19500, 3000, 3000, 5000].map(
    (amount, i) =>
      ({
        kind: i === 0 ? 'base_rental' : 'other',
        description: 'Charge',
        quantity: 1,
        unit_amount_minor: amount,
        amount_minor: amount,
        is_taxable: i !== 3,
        reverses_line_item_id: null,
        distance_role: null,
      }) as RentalLineItem,
  )
  const quote = quoteFromRows(rows, 'USD', 2000, { total_tax_minor: 5280, components, legacy })
  render(<QuoteTotals quote={quote} locale="en-US" depositMinor={0} taxLabel="VAT" />)
  expect(quote.taxMinor).toBe(5280)
  expect(quote.totalMinor).toBe(35780)
}
describe('recorded rental tax presentation', () => {
  it('keeps GST and VAT separate and preserves the tax-free line', () => {
    display([gst, vat])
    expect(screen.getByText('GST (13%)').nextElementSibling).toHaveTextContent('$7.80')
    expect(screen.getByText('VAT (20%)').nextElementSibling).toHaveTextContent('$45.00')
    expect(screen.queryByText('$52.80')).toBeNull()
  })
  it('preserves a legacy amount without borrowing the agency rate', () => {
    display([vat], { ...gst, rate_ppm: null, tax_version_id: null })
    expect(screen.getByText('GST').nextElementSibling).toHaveTextContent('$7.80')
    expect(screen.getByText('VAT (20%)').nextElementSibling).toHaveTextContent('$45.00')
  })
  it('labels incomplete recorded components as total tax', () => {
    display([vat])
    expect(screen.getByText('Total tax').nextElementSibling).toHaveTextContent('$52.80')
    expect(screen.queryByText('VAT (20%)')).toBeNull()
  })
})
