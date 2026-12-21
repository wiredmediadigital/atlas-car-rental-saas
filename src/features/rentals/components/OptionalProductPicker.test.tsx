import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const {
  addOptionalProduct,
  fetchOptionalProductTimeline,
  previewOptionalProduct,
  useOptionalProducts,
} = vi.hoisted(() => ({
  addOptionalProduct: vi.fn(),
  fetchOptionalProductTimeline: vi.fn(),
  previewOptionalProduct: vi.fn(),
  useOptionalProducts: vi.fn(),
}))

vi.mock('../api', () => ({
  addOptionalProduct,
  fetchOptionalProductTimeline,
  previewOptionalProduct,
}))
vi.mock('../queries', () => ({ useOptionalProducts }))
vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-1', locale: 'en-US', time_zone: 'UTC' }),
}))

import { OptionalProductPicker } from './OptionalProductPicker'

const products = [
  {
    id: 'daily',
    organization_id: 'org-1',
    name: 'GPS Navigation',
    description: null,
    charge_kind: 'other',
    lifecycle_class: 'standard',
    unit_price_minor: 1100,
    currency: 'USD',
    pricing_basis: 'per_day',
    archived_at: null,
    tax_ids: [],
    tax_version_ids: [],
    tax_names: [],
    tax_rates_ppm: [],
  },
  {
    id: 'rental',
    organization_id: 'org-1',
    name: 'Airport Delivery',
    description: null,
    charge_kind: 'delivery',
    lifecycle_class: 'standard',
    unit_price_minor: 3000,
    currency: 'USD',
    pricing_basis: 'per_rental',
    archived_at: null,
    tax_ids: [],
    tax_version_ids: [],
    tax_names: [],
    tax_rates_ppm: [],
  },
  {
    id: 'unit',
    organization_id: 'org-1',
    name: 'Child Seat',
    description: null,
    charge_kind: 'child_seat',
    lifecycle_class: 'standard',
    unit_price_minor: 1500,
    currency: 'USD',
    pricing_basis: 'per_unit',
    archived_at: null,
    tax_ids: [],
    tax_version_ids: [],
    tax_names: [],
    tax_rates_ppm: [],
  },
]

describe('Optional Products historical reserved rental picker', () => {
  it('enables selection from authoritative previews and labels each configured pricing basis', async () => {
    useOptionalProducts.mockReturnValue({ data: products, isLoading: false, isError: false })
    fetchOptionalProductTimeline.mockResolvedValue([])
    previewOptionalProduct.mockImplementation((_rentalId: string, productId: string) => {
      const product = products.find((item) => item.id === productId)!
      return Promise.resolve({
        product_id: product.id,
        name: product.name,
        lifecycle_class: product.lifecycle_class,
        pricing_basis: product.pricing_basis,
        currency: product.currency,
        unit_price_minor: product.unit_price_minor,
        quantity: product.pricing_basis === 'per_unit' ? 1 : 1,
        billable_days: 2,
        service_starts_at: '2026-12-16T20:00:00.000Z',
        service_ends_at: '2026-12-18T20:00:00.000Z',
        net_minor: product.unit_price_minor,
        tax_components: [],
        tax_minor: 0,
        gross_minor: product.unit_price_minor,
      })
    })
    addOptionalProduct.mockResolvedValue(undefined)

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <OptionalProductPicker rentalId="historical-reserved" />
      </QueryClientProvider>,
    )

    expect(await screen.findByText(/Other · Per day · \$11\.00/)).toBeInTheDocument()
    expect(await screen.findByText(/Delivery · Per rental · \$30\.00/)).toBeInTheDocument()
    expect(await screen.findByText(/Child seat · Per unit · \$15\.00/)).toBeInTheDocument()
    const addButtons = await screen.findAllByRole('button', { name: 'Add product' })
    expect(addButtons).toHaveLength(3)
    addButtons.forEach((button) => expect(button).toBeEnabled())

    addButtons[0]!.click()
    await waitFor(() => expect(addOptionalProduct).toHaveBeenCalledTimes(1))
  })

  it('shows one actionable rental-wide warning when historical invoice attribution blocks every product', async () => {
    useOptionalProducts.mockReturnValue({ data: products, isLoading: false, isError: false })
    fetchOptionalProductTimeline.mockResolvedValue([])
    previewOptionalProduct.mockRejectedValue(
      new Error(
        'This rental has an issued invoice without line-level tax attribution. Optional Products cannot be added until a supported invoice correction is available.',
      ),
    )

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <OptionalProductPicker rentalId="historical-legacy-invoice" />
      </QueryClientProvider>,
    )

    const warnings = await screen.findAllByText(
      /issued invoice without line-level tax attribution/i,
    )
    expect(warnings).toHaveLength(1)
    const addButtons = await screen.findAllByRole('button', { name: 'Add product' })
    addButtons.forEach((button) => expect(button).toBeDisabled())
  })
})
