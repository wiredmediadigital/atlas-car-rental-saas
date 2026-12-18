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

/*
 * DR-D R4.3. A per-rental or per-unit charge is not re-timed when the rental
 * is amended, because it was never priced by duration. Its recorded dates are
 * therefore the original agreed facts and must stay exactly as they are -- but
 * calling them the "agreed service period" under a heading about service
 * periods reads as a claim about current coverage, which after an amendment
 * they no longer describe. The dates do not move; the label stops overclaiming.
 */
describe('optional product service period labels', () => {
  it('calls a per-day period the agreed service period', async () => {
    renderTimeline({ ...base, pricing_basis: 'per_day' })

    expect(await screen.findByText(/agreed service period/i)).toBeInTheDocument()
  })

  it.each(['per_rental', 'per_unit'])(
    'says a %s period is the one recorded when it was selected',
    async (basis) => {
      renderTimeline({ ...base, pricing_basis: basis })

      expect(await screen.findByText(/period recorded when selected/i)).toBeInTheDocument()
      expect(screen.queryByText(/agreed service period/i)).toBeNull()
    },
  )
})
