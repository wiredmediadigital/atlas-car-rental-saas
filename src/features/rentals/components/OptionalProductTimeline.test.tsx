import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const fetchOptionalProductTimeline = vi.hoisted(() => vi.fn())
vi.mock('../api', () => ({ fetchOptionalProductTimeline }))
vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-1', locale: 'en-US', time_zone: 'UTC' }),
}))

import { OptionalProductTimeline } from './OptionalProductTimeline'

function renderTimeline(row: Record<string, unknown>) {
  fetchOptionalProductTimeline.mockResolvedValue([row])
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <OptionalProductTimeline rentalId="rental-1" />
    </QueryClientProvider>,
  )
}

const base = {
  line_item_id: 'line-1',
  selection_id: 'selection-1',
  product_name: 'Additional Driver',
  lifecycle_class: 'standard',
  unit_price_minor: 3000,
  currency: 'USD',
  quantity: 1,
  service_starts_at: '2026-12-15T09:00:00.000Z',
  service_ends_at: '2026-12-18T09:00:00.000Z',
  billable_days: 3,
  is_extension: false,
  amount_minor: 3000,
  tax_components: [],
  rental_status: 'active',
  is_reversed: false,
  rental_is_commenced: true,
}

describe('Optional Product timeline pricing basis', () => {
  it('does not describe a per-rental charge as a daily price', async () => {
    renderTimeline({ ...base, pricing_basis: 'per_rental' })

    expect(
      await screen.findByText(/once per rental · \$30\.00 · net \$30\.00/i),
    ).toBeInTheDocument()
    expect(screen.queryByText(/billable days/i)).toBeNull()
  })

  it('does not describe a per-unit charge as a daily price', async () => {
    renderTimeline({
      ...base,
      product_name: 'Child Seat',
      pricing_basis: 'per_unit',
      quantity: 2,
      unit_price_minor: 1500,
    })

    expect(
      await screen.findByText(/2 units × \$15\.00 per unit · net \$30\.00/i),
    ).toBeInTheDocument()
    expect(screen.queryByText(/billable days/i)).toBeNull()
  })

  it('shows billable days for a per-day charge', async () => {
    renderTimeline({ ...base, pricing_basis: 'per_day' })

    expect(await screen.findByText(/3 billable days/i)).toBeInTheDocument()
  })
})
