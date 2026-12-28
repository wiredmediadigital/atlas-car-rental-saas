import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'
import type { OptionalProductListRow } from '@/types/database'

import { ProtectionWaiversSection } from './components/ProtectionWaiversSection'

/**
 * Protection & waivers, after the owner's amendment: one workspace, and a
 * package written whole.
 *
 * WHAT CHANGED. This screen used to configure the protection attributes of a
 * product somebody had created elsewhere, and said so — it sent an agency to
 * Optional products to make the product first. That was the split the owner
 * found in Release A acceptance: two screens, in a required order, each
 * holding half of what a package is. A package is now created and edited here,
 * in one call that writes the product, its taxes, its protection
 * configuration and its vehicle applicability inside one transaction.
 *
 * WHAT DID NOT CHANGE, and is asserted again because it is the part a rewrite
 * is most likely to lose: nothing is defaulted, nothing claims Pevvy is an
 * insurer, and a package that is configured but not available for selection is
 * shown as exactly that.
 */

const rpc = vi.hoisted(() => vi.fn())
const listOptionalProducts = vi.hoisted(() => vi.fn())
const useVehicleList = vi.hoisted(() => vi.fn())
const useOrganization = vi.hoisted(() => vi.fn())
const useOrganizationTaxes = vi.hoisted(() => vi.fn())

vi.mock('@/lib/supabase/client', () => ({ getSupabaseClient: () => ({ rpc }) }))
vi.mock('@/features/rentals/api', () => ({ listOptionalProducts }))
vi.mock('@/features/vehicles/queries', () => ({ useVehicleList }))
vi.mock('@/features/workspace/workspace-context', () => ({ useOrganization }))
vi.mock('@/features/taxes/queries', () => ({ useOrganizationTaxes }))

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
  taxes = [] as { tax_id: string; display_name: string; rate_ppm: number; archived_at: null }[],
} = {}) {
  useOrganization.mockReturnValue({ id: 'org-1', default_currency: 'EUR' })
  listOptionalProducts.mockResolvedValue(rows)
  useVehicleList.mockReturnValue({ data: { rows: vehicles, total, page: 1, pageSize: 100 } })
  useOrganizationTaxes.mockReturnValue({ data: taxes, isLoading: false, isError: false })
  rpc.mockResolvedValue({ data: 'pkg-1', error: null })

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ProtectionWaiversSection canEdit={canEdit} />
      </ToastProvider>
    </QueryClientProvider>,
  )
}

/**
 * The form's own submit. The header's "Create protection package" action stays
 * on screen while the form is open, so the two share a name; the form is
 * rendered above the list, so the submit is the first in document order.
 */
const createSubmit = () => screen.getAllByRole('button', { name: /create protection package/i })[0]!

/** The arguments of the one call that writes a package. */
function upsertCall() {
  const call = rpc.mock.calls.find(([name]) => name === 'protection_package_upsert')
  return call?.[1] as Record<string, unknown> | undefined
}

beforeEach(() => {
  rpc.mockReset()
  listOptionalProducts.mockReset()
  useVehicleList.mockReset()
  useOrganization.mockReset()
  useOrganizationTaxes.mockReset()
})

describe('what the protection section says before anything is configured', () => {
  it('shows a package that is configured but not available as not available', async () => {
    renderSection({ rows: [protectionPackage({ offered_at_checkout: null })] })

    expect(await screen.findByText('Not available on a rental')).toBeVisible()
    expect(screen.getByText(/cannot sell this package until it is made available/i)).toBeVisible()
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

  it('offers to create a package here, rather than sending anybody to another screen', async () => {
    renderSection({ rows: [] })

    expect(await screen.findByText(/No protection package is configured/i)).toBeVisible()
    expect(screen.getByRole('button', { name: /create protection package/i })).toBeVisible()
    expect(screen.getByText(/Create one here and it is ready to sell/i)).toBeVisible()
  })

  it('ignores ordinary optional products', async () => {
    renderSection({
      rows: [protectionPackage({ id: 'p2', name: 'Child seat', lifecycle_class: 'standard' })],
    })

    expect(await screen.findByText(/No protection package is configured/i)).toBeVisible()
    expect(screen.queryByText('Child seat')).toBeNull()
  })

  it('offers neither creating nor configuring to somebody who may not edit', async () => {
    renderSection({ canEdit: false })

    await screen.findByText('Collision damage waiver')
    expect(screen.queryByRole('button', { name: 'Configure' })).toBeNull()
    expect(screen.queryByRole('button', { name: /create protection package/i })).toBeNull()
  })
})

// -----------------------------------------------------------------------------

describe('creating a package', () => {
  it('writes the product, its price and its cover in one call', async () => {
    const user = userEvent.setup()
    renderSection({ rows: [] })

    await user.click(await screen.findByRole('button', { name: /create protection package/i }))
    await user.type(screen.getByLabelText(/^Package name\s*\*?$/i), 'Premium Vehicle Protection')
    await user.type(screen.getByLabelText(/Price per day/i), '40')
    await user.selectOptions(screen.getByLabelText(/Classification/i), 'damage_waiver')
    await user.type(screen.getByLabelText(/Customer excess/i), '100')
    await user.type(screen.getByLabelText(/Coverage conditions/i), 'Bodywork and glass.')
    await user.click(createSubmit())

    await waitFor(() => expect(upsertCall()).toBeDefined())
    expect(upsertCall()).toMatchObject({
      p_organization_id: 'org-1',
      // Null is what makes this a create rather than an edit of something else.
      p_product_id: null,
      p_name: 'Premium Vehicle Protection',
      p_unit_price_minor: 4_000,
      p_currency: 'EUR',
      p_protection_classification: 'damage_waiver',
      p_customer_excess_minor: 10_000,
      p_coverage_conditions: 'Bodywork and glass.',
      p_available_for_selection: false,
      p_vehicle_ids: [],
    })
  })

  it('refuses a package with no name, and names the box', async () => {
    const user = userEvent.setup()
    renderSection({ rows: [] })

    await user.click(await screen.findByRole('button', { name: /create protection package/i }))
    await user.type(screen.getByLabelText(/Price per day/i), '40')
    await user.click(createSubmit())

    expect(await screen.findByRole('alert')).toHaveTextContent(/Give the package a name/i)
    expect(upsertCall()).toBeUndefined()
  })

  it('refuses a package with no price, because one nobody priced cannot be sold', async () => {
    const user = userEvent.setup()
    renderSection({ rows: [] })

    await user.click(await screen.findByRole('button', { name: /create protection package/i }))
    await user.type(screen.getByLabelText(/^Package name\s*\*?$/i), 'Basic')
    await user.click(createSubmit())

    expect(await screen.findByRole('alert')).toHaveTextContent(/daily price above zero/i)
    expect(upsertCall()).toBeUndefined()
  })

  it('offers no pricing frequency, because a full-duration package has only one', async () => {
    const user = userEvent.setup()
    renderSection({ rows: [] })

    await user.click(await screen.findByRole('button', { name: /create protection package/i }))
    expect(screen.queryByLabelText(/pricing basis/i)).toBeNull()
    expect(screen.getByText(/priced per day of the hire/i)).toBeVisible()
  })
})

// -----------------------------------------------------------------------------

describe('configuring an existing package', () => {
  /**
   * The defect the original screen existed to close, and it has to keep being
   * closed. `offered_at_checkout` arms the database guard; before any of this
   * there was no way to set it from the shipped product, so the guard could
   * never fire and the only enforcement that ran was in the browser.
   */
  it('arms the selection guard by sending availability true', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.click(screen.getByRole('switch', { name: /Available for selection/i }))
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    await waitFor(() => expect(upsertCall()).toBeDefined())
    expect(upsertCall()).toMatchObject({
      p_product_id: 'pkg-1',
      p_available_for_selection: true,
    })
  })

  it('sends the whole package, because the call replaces all of it', async () => {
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

    await waitFor(() => expect(upsertCall()).toBeDefined())
    expect(upsertCall()).toEqual({
      p_organization_id: 'org-1',
      p_product_id: 'pkg-1',
      p_name: 'Collision damage waiver',
      p_description: null,
      p_unit_price_minor: 1_500,
      p_currency: 'EUR',
      p_tax_ids: [],
      p_package_group: 'Standard cover',
      p_protection_classification: 'damage_waiver',
      p_customer_excess_minor: 75_000,
      p_coverage_conditions: 'Applies to the bodywork.',
      p_coverage_exclusions: 'Not the glass.',
      p_display_order: 2,
      p_available_for_selection: false,
      p_vehicle_ids: [],
    })
  })

  it('keeps the package identity, so rentals already attached stay attached', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    await waitFor(() => expect(upsertCall()).toBeDefined())
    expect(upsertCall()?.p_product_id).toBe('pkg-1')
  })

  it('writes the whole fleet as no vehicles at all', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    await waitFor(() => expect(upsertCall()).toBeDefined())
    expect(upsertCall()?.p_vehicle_ids).toEqual([])
  })

  it('writes only the vehicles chosen when the package is not fleet-wide', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    await user.selectOptions(screen.getByLabelText('Vehicles this package applies to'), 'selected')
    await user.click(screen.getByLabelText(/Renault Clio/))
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    await waitFor(() => expect(upsertCall()).toBeDefined())
    expect(upsertCall()?.p_vehicle_ids).toEqual(['veh-1'])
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

    await waitFor(() => expect(upsertCall()).toBeDefined())
    expect(upsertCall()).toMatchObject({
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
    expect(screen.getByText('Available on a rental')).toBeVisible()
    expect(screen.getByText('1 vehicle')).toBeVisible()
    // The classification and the price share one line, so match that whole line.
    expect(screen.getByText(/^Theft waiver · /)).toBeVisible()
    expect(screen.getByText(/^Excess /)).toBeVisible()
    expect(screen.queryByText('No excess recorded')).toBeNull()
  })

  it('carries the agreed price and taxes into the form rather than blanking them', async () => {
    const user = userEvent.setup()
    renderSection({
      rows: [protectionPackage({ unit_price_minor: 2_500, tax_ids: ['vat'] })],
      taxes: [{ tax_id: 'vat', display_name: 'VAT', rate_ppm: 200_000, archived_at: null }],
    })

    await user.click(await screen.findByRole('button', { name: 'Configure' }))
    expect(screen.getByLabelText(/Price per day/i)).toHaveValue('25.00')
    await user.click(screen.getByRole('button', { name: 'Save protection package' }))

    await waitFor(() => expect(upsertCall()).toBeDefined())
    expect(upsertCall()?.p_tax_ids).toEqual(['vat'])
  })
})
