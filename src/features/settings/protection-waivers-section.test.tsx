import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'
import type { OptionalProductListRow } from '@/types/database'

import { ProtectionWaiversSection } from './components/ProtectionWaiversSection'

const rpc = vi.hoisted(() => vi.fn())
const listOptionalProducts = vi.hoisted(() => vi.fn())
const useVehicleList = vi.hoisted(() => vi.fn())
const useOrganization = vi.hoisted(() => vi.fn())

vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient: () => ({ rpc }) }))
vi.mock('@/features/rentals/api', () => ({ listOptionalProducts }))
vi.mock('@/features/vehicles/queries', () => ({ useVehicleList }))
vi.mock('@/features/workspace/workspace-context', () => ({ useOrganization }))

function protectionPackage(over: Partial<OptionalProductListRow> = {}): OptionalProductListRow {
  return {
    id: 'pkg-1',
    organization_id: 'org-1',
    name: 'Collision damage waiver',
    description: null,
    charge_kind: 'insurance',
    lifecycle_class: 'full_duration_protection',
    unit_price_minor: 1500,
    currency: 'EUR',
    pricing_basis: 'per_day',
    archived_at: null,
    tax_ids: [],
    tax_version_ids: [],
    tax_names: [],
    tax_rates_ppm: [],
    package_group: null,
    protection_classification: null,
    customer_excess_minor: null,
    coverage_conditions: null,
    coverage_exclusions: null,
    display_order: null,
    offered_at_checkout: null,
    vehicle_ids: [],
    ...over,
  }
}

function renderSection({
  canEdit = true,
  rows = [protectionPackage()],
  vehicles = [
    { vehicle_id: 'veh-1', make: 'Renault', model: 'Clio', registration_plate: 'AA-123-BB' },
    { vehicle_id: 'veh-2', make: 'Peugeot', model: '208', registration_plate: 'CC-456-DD' },
  ],
  total = 2,
} = {}) {
  useOrganization.mockReturnValue({ id: 'org-1', default_currency: 'EUR' })
  listOptionalProducts.mockResolvedValue(rows)
  useVehicleList.mockReturnValue({ data: { rows: vehicles, total, page: 1, pageSize: 100 } })
  rpc.mockResolvedValue({ error: null })

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ProtectionWaiversSection canEdit={canEdit} />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

/** The arguments of the one RPC call that configures protection. */
function configurationCall() {
  const call = rpc.mock.calls.find(
    ([name]) => name === 'optional_product_set_protection_configuration',
  )
  return call?.[1] as Record<string, unknown> | undefined
}

beforeEach(() => {
  rpc.mockReset()
  listOptionalProducts.mockReset()
  useVehicleList.mockReset()
  useOrganization.mockReset()
})

describe('what the protection section says before anything is configured', () => {
  it('shows a package that is configured but not offered as not offered', async () => {
    renderSection({ rows: [protectionPackage({ offered_at_checkout: null })] })

    expect(await screen.findByText('Not offered at checkout')).toBeVisible()
    expect(screen.getByText(/cannot sell this package until it is offered/i)).toBeVisible()
  })

  it('invents no excess, no conditions and no exclusions', async () => {
    renderSection()

    expect(await screen.findByText('No excess recorded')).toBeVisible()
    expect(
      screen.getByText(/No coverage conditions or exclusions have been written yet/i),
    ).toBeVisible()
  })

  it('refuses to imply Pevvy is an insurer, or that the agency is licensed', async () => {
    renderSection()
    await screen.findByText('Collision damage waiver')

    const text = document.body.textContent ?? ''
    expect(text).toMatch(/not an insurer/i)
    expect(text).toMatch(/neither underwrites nor provides/i)
    // A waiver is a contract, not a policy. Saying otherwise is a legal claim.
    expect(text).not.toMatch(/we insure/i)
    expect(text).not.toMatch(/you are covered/i)
  })

  it('says where the damage clause lives, so this is not read as a second home for it', async () => {
    renderSection()
    expect(await screen.findByText(/damage clause printed on every contract/i)).toBeVisible()
  })

  it('sends people to Optional products rather than offering a second way to create one', async () => {
    renderSection({ rows: [] })

    expect(await screen.findByText(/No protection package is configured/i)).toBeVisible()
    expect(screen.getByText(/Full-duration protection/)).toBeVisible()
    expect(screen.queryByRole('button', { name: /add package/i })).toBeNull()
  })

  it('ignores ordinary optional products', async () => {
    renderSection({
      rows: [protectionPackage({ id: 'p2', name: 'Child seat', lifecycle_class: 'standard' })],
    })

    expect(await screen.findByText(/No protection package is configured/i)).toBeVisible()
    expect(screen.queryByText('Child seat')).toBeNull()
  })
})

// -----------------------------------------------------------------------------

describe('configuring a package', () => {
  /**
   * The defect this whole section exists to close.
   *
   * `offered_at_checkout` arms the database guard. Before this screen there was
   * no way to set it from the shipped product at all, so the guard could never
   * fire and the only enforcement that actually ran was in the browser. If this
   * test goes quiet, the guard is inert again.
   */
  it('arms the checkout guard by sending offered_at_checkout true', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.click(screen.getByRole('switch', { name: /Offer this package at checkout/i }))
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    await waitFor(() => expect(configurationCall()).toBeDefined())
    expect(configurationCall()).toMatchObject({
      p_product_id: 'pkg-1',
      p_offered_at_checkout: true,
    })
  })

  it('sends the whole configuration, because the RPC replaces all of it', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.type(screen.getByLabelText(/Package name for grouping/i), 'Standard cover')
    await user.selectOptions(screen.getByLabelText(/Classification/i), 'damage_waiver')
    await user.type(screen.getByLabelText(/Customer excess/i), '750')
    await user.type(screen.getByLabelText(/Display position/i), '2')
    await user.type(screen.getByLabelText(/Coverage conditions/i), 'Applies to the bodywork.')
    await user.type(screen.getByLabelText(/Coverage exclusions/i), 'Not the glass.')
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    await waitFor(() => expect(configurationCall()).toBeDefined())
    expect(configurationCall()).toEqual({
      p_product_id: 'pkg-1',
      p_package_group: 'Standard cover',
      p_protection_classification: 'damage_waiver',
      p_customer_excess_minor: 75_000,
      p_coverage_conditions: 'Applies to the bodywork.',
      p_coverage_exclusions: 'Not the glass.',
      p_display_order: 2,
      p_offered_at_checkout: false,
    })
  })

  it('writes the whole fleet as no vehicles at all', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('optional_product_set_vehicles', {
        p_product_id: 'pkg-1',
        p_vehicle_ids: [],
      }),
    )
  })

  it('writes only the vehicles chosen when the package is not fleet-wide', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.selectOptions(screen.getByLabelText('Vehicles this package applies to'), 'selected')
    await user.click(screen.getByLabelText(/Renault Clio/))
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('optional_product_set_vehicles', {
        p_product_id: 'pkg-1',
        p_vehicle_ids: ['veh-1'],
      }),
    )
  })

  it('refuses an empty vehicle choice by name instead of silently going fleet-wide', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.selectOptions(screen.getByLabelText('Vehicles this package applies to'), 'selected')
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Choose at least one vehicle, or set the package to apply to the whole fleet/i,
    )
    expect(rpc).not.toHaveBeenCalled()
  })

  it('refuses an excess that is not money, and names the box', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.type(screen.getByLabelText(/Customer excess/i), 'lots')
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/customer excess of zero or more/i)
    expect(screen.queryByText(/something went wrong/i)).toBeNull()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('leaves an untouched excess null rather than storing zero', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    await waitFor(() => expect(configurationCall()).toBeDefined())
    expect(configurationCall()).toMatchObject({
      p_customer_excess_minor: null,
      p_coverage_conditions: null,
      p_coverage_exclusions: null,
      p_package_group: null,
      p_protection_classification: null,
    })
  })

  it('shows an existing configuration rather than a blank form', async () => {
    renderSection({
      rows: [
        protectionPackage({
          package_group: 'Premium',
          protection_classification: 'theft_waiver',
          customer_excess_minor: 50_000,
          offered_at_checkout: true,
          vehicle_ids: ['veh-1'],
        }),
      ],
    })

    await screen.findByText('Collision damage waiver')

    expect(screen.getByText('Premium')).toBeVisible()
    expect(screen.getByText('Offered at checkout')).toBeVisible()
    expect(screen.getByText('1 vehicle')).toBeVisible()
    // The classification and the price share one line, so match that whole line.
    expect(screen.getByText(/^Theft waiver · /)).toBeVisible()
    expect(screen.getByText(/^Excess /)).toBeVisible()
    expect(screen.queryByText('No excess recorded')).toBeNull()
  })

  it('offers no configure button to somebody who may not edit', async () => {
    renderSection({ canEdit: false })

    await screen.findByText('Collision damage waiver')
    expect(screen.queryByRole('button', { name: 'Configure' })).toBeNull()
  })
})
