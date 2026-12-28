import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
    package_group: null,
    protection_classification: null,
    customer_excess_minor: null,
    coverage_conditions: null,
    coverage_exclusions: null,
    display_order: null,
    offered_at_checkout: null,
    vehicle_ids: [],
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
    package_group: null,
    protection_classification: null,
    customer_excess_minor: null,
    coverage_conditions: null,
    coverage_exclusions: null,
    display_order: null,
    offered_at_checkout: null,
    vehicle_ids: [],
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
    package_group: null,
    protection_classification: null,
    customer_excess_minor: null,
    coverage_conditions: null,
    coverage_exclusions: null,
    display_order: null,
    offered_at_checkout: null,
    vehicle_ids: [],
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

  it('filters configured products by search and supported category', async () => {
    const user = userEvent.setup()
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
        quantity: 1,
        billable_days: 2,
        service_starts_at: '2026-12-16T20:00:00.000Z',
        service_ends_at: '2026-12-18T20:00:00.000Z',
        net_minor: product.unit_price_minor,
        tax_components: [],
        tax_minor: 0,
        gross_minor: product.unit_price_minor,
      })
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <OptionalProductPicker rentalId="historical-reserved" />
      </QueryClientProvider>,
    )

    await screen.findByText('GPS Navigation')
    const search = screen.getByRole('textbox', { name: 'Search products' })
    await user.type(search, 'child')
    expect(screen.getByText('Child Seat')).toBeInTheDocument()
    expect(screen.queryByText('GPS Navigation')).toBeNull()
    await user.clear(search)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Category' }), 'delivery')
    expect(screen.getByText('Airport Delivery')).toBeInTheDocument()
    expect(screen.queryByText('GPS Navigation')).toBeNull()
    expect(screen.queryByText('Child Seat')).toBeNull()
  })

  it('discloses authoritative pricing details, supports per-unit quantity, and collapses the catalogue', async () => {
    const user = userEvent.setup()
    useOptionalProducts.mockReturnValue({ data: products, isLoading: false, isError: false })
    fetchOptionalProductTimeline.mockResolvedValue([])
    previewOptionalProduct.mockImplementation(
      (_rentalId: string, productId: string, quantity: number = 1) => {
        const product = products.find((item) => item.id === productId)!
        return Promise.resolve({
          product_id: product.id,
          name: product.name,
          lifecycle_class: product.lifecycle_class,
          pricing_basis: product.pricing_basis,
          currency: product.currency,
          unit_price_minor: product.unit_price_minor,
          quantity,
          billable_days: 2,
          service_starts_at: '2026-12-16T20:00:00.000Z',
          service_ends_at: '2026-12-18T20:00:00.000Z',
          net_minor: product.unit_price_minor * quantity,
          tax_components: [
            { tax_id: 'tax-1', display_name: 'GST', rate_ppm: 130_000, tax_minor: 143 },
          ],
          tax_minor: 143,
          gross_minor: product.unit_price_minor * quantity + 143,
        })
      },
    )
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <OptionalProductPicker rentalId="historical-reserved" />
      </QueryClientProvider>,
    )

    await screen.findByText('GPS Navigation')
    const details = screen.getAllByText('Price and tax details')[0]!
    await user.click(details)
    expect(screen.getAllByText(/2 applicable days/).length).toBeGreaterThan(0)
    expect(
      screen.getAllByText(/Dec 16, 2026, 08:00 PM.*Dec 18, 2026, 08:00 PM/).length,
    ).toBeGreaterThan(0)
    expect(screen.getAllByText(/Net \$11\.00/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/GST \(13%\): \$1\.43/).length).toBeGreaterThan(0)

    const quantity = screen.getByRole('spinbutton', { name: 'Child Seat quantity' })
    fireEvent.change(quantity, { target: { value: '3' } })
    await waitFor(() => {
      expect(previewOptionalProduct).toHaveBeenCalledWith('historical-reserved', 'unit', 3)
    })

    await user.click(screen.getByRole('button', { name: 'Collapse catalogue' }))
    expect(screen.getByRole('button', { name: 'Browse products' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(screen.queryByText('GPS Navigation')).toBeNull()
  })

  it('marks an active timeline line already added and prevents a duplicate add', async () => {
    useOptionalProducts.mockReturnValue({ data: products, isLoading: false, isError: false })
    fetchOptionalProductTimeline.mockResolvedValue([{ product_id: 'daily', is_reversed: false }])
    previewOptionalProduct.mockImplementation((_rentalId: string, productId: string) => {
      const product = products.find((item) => item.id === productId)!
      return Promise.resolve({
        product_id: product.id,
        name: product.name,
        lifecycle_class: product.lifecycle_class,
        pricing_basis: product.pricing_basis,
        currency: product.currency,
        unit_price_minor: product.unit_price_minor,
        quantity: 1,
        billable_days: 2,
        service_starts_at: '2026-12-16T20:00:00.000Z',
        service_ends_at: '2026-12-18T20:00:00.000Z',
        net_minor: product.unit_price_minor,
        tax_components: [],
        tax_minor: 0,
        gross_minor: product.unit_price_minor,
      })
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <OptionalProductPicker rentalId="historical-reserved" />
      </QueryClientProvider>,
    )

    const alreadyAdded = await screen.findByRole('button', { name: 'Already added' })
    expect(alreadyAdded).toBeDisabled()
  })
})

/*
 * Protection leaves the catalogue the moment the vehicle goes out.
 *
 * It used to stay. The card rendered, its preview asked the server about a
 * product that cannot be added to a rental that has commenced, the server said
 * "Protection must be accepted before rental commencement." -- a sentence
 * nothing in the error map matched -- and what appeared under the Vehicle
 * Protection card was the 23514 fallback: "Some of the values entered are not
 * valid. Check the highlighted fields.", on a page with nothing highlighted.
 *
 * The server rule is right and is untouched. What is removed is a card offering
 * something nobody can take.
 */
describe('protection is not offered once the vehicle has gone out', () => {
  const protection = {
    id: 'protection',
    organization_id: 'org-1',
    name: 'Vehicle Protection',
    description: null,
    charge_kind: 'insurance',
    lifecycle_class: 'full_duration_protection',
    unit_price_minor: 2500,
    currency: 'USD',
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
  }

  function renderPicker(rentalCommenced: boolean) {
    useOptionalProducts.mockReturnValue({
      data: [protection, ...products],
      isLoading: false,
      isError: false,
    })
    fetchOptionalProductTimeline.mockResolvedValue([])
    previewOptionalProduct.mockImplementation((_rentalId: string, productId: string) => {
      if (productId === 'protection' && rentalCommenced) {
        return Promise.reject(new Error('Protection must be accepted before rental commencement.'))
      }
      const product = [protection, ...products].find((item) => item.id === productId)!
      return Promise.resolve({
        product_id: product.id,
        name: product.name,
        lifecycle_class: product.lifecycle_class,
        pricing_basis: product.pricing_basis,
        currency: product.currency,
        unit_price_minor: product.unit_price_minor,
        quantity: 1,
        billable_days: 2,
        service_starts_at: '2026-12-16T20:00:00.000Z',
        service_ends_at: '2026-12-18T20:00:00.000Z',
        net_minor: product.unit_price_minor,
        tax_components: [],
        tax_minor: 0,
        gross_minor: product.unit_price_minor,
      })
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
      <QueryClientProvider client={client}>
        <OptionalProductPicker rentalId="rental-1" rentalCommenced={rentalCommenced} />
      </QueryClientProvider>,
    )
  }

  it('offers protection while the rental has not been handed over', async () => {
    renderPicker(false)

    expect(await screen.findByText('Vehicle Protection')).toBeInTheDocument()
    expect(await screen.findAllByRole('button', { name: 'Add product' })).toHaveLength(4)
    expect(screen.queryByTestId('protection-withheld')).toBeNull()
  })

  it('withholds protection once the vehicle is out, and says where the decision lives', async () => {
    renderPicker(true)

    expect(await screen.findByText('GPS Navigation')).toBeInTheDocument()
    expect(screen.queryByText('Vehicle Protection')).toBeNull()
    expect(await screen.findAllByRole('button', { name: 'Add product' })).toHaveLength(3)
    expect(screen.getByTestId('protection-withheld')).toHaveTextContent(/agreed with the customer/i)
  })

  it('never shows the generic validation sentence under a protection card', async () => {
    renderPicker(true)

    await screen.findByText('GPS Navigation')
    expect(screen.queryByText(/Some of the values entered are not valid/i)).toBeNull()
    expect(screen.queryByText(/before rental commencement/i)).toBeNull()
  })

  it('reads the rental period off a product the rental can still be offered', async () => {
    /*
     * The banner is read off a real preview. Taking the first catalogue row
     * blindly asked about protection on a rental that has gone out, which
     * fails, and the period then vanished with nothing to explain it.
     */
    renderPicker(true)

    expect(await screen.findByText(/2 billable days/)).toBeInTheDocument()
  })
})

/**
 * How a protection package reads on a rental, after the owner's amendment.
 *
 * THE RULE THIS PROVES. A customer must be told what a package actually is —
 * a damage waiver, a theft waiver — and never told it is insurance because
 * the ledger happens to classify the charge that way. `charge_kind` is
 * `insurance` on every protection package and always will be, because that is
 * the financial classification the tax engine and every existing line use.
 * What the customer sees comes from `protection_classification`.
 *
 * And a package restricted to some vehicles is not offered on a vehicle it
 * does not cover. The server refuses that sale since `20270129100000`; this
 * is the screen refusing to quote a price it cannot honour.
 */
describe('a protection package, as a rental shows it', () => {
  const basePackage = {
    id: 'premium',
    organization_id: 'org-1',
    name: 'Premium Vehicle Protection',
    description: null,
    charge_kind: 'insurance',
    lifecycle_class: 'full_duration_protection',
    unit_price_minor: 4000,
    currency: 'USD',
    pricing_basis: 'per_day',
    archived_at: null,
    tax_ids: [],
    tax_version_ids: [],
    tax_names: [],
    tax_rates_ppm: [],
    package_group: null,
    protection_classification: 'damage_waiver',
    customer_excess_minor: 10_000,
    coverage_conditions: 'Covers bodywork and glass.',
    coverage_exclusions: 'Does not cover the interior.',
    display_order: null,
    offered_at_checkout: true,
    vehicle_ids: [] as string[],
  }

  function renderWith(pkg: Record<string, unknown>, vehicleId: string | null = 'vehicle-1') {
    useOptionalProducts.mockReturnValue({ data: [pkg], isLoading: false, isError: false })
    fetchOptionalProductTimeline.mockResolvedValue([])
    previewOptionalProduct.mockResolvedValue({
      product_id: pkg.id,
      name: pkg.name,
      lifecycle_class: pkg.lifecycle_class,
      pricing_basis: pkg.pricing_basis,
      currency: 'USD',
      unit_price_minor: pkg.unit_price_minor,
      quantity: 1,
      billable_days: 3,
      service_starts_at: '2026-12-16T20:00:00.000Z',
      service_ends_at: '2026-12-19T20:00:00.000Z',
      net_minor: 12_000,
      tax_components: [{ display_name: 'VAT', rate_ppm: 200_000, tax_minor: 2_400 }],
      tax_minor: 2_400,
      gross_minor: 14_400,
    })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
      <QueryClientProvider client={client}>
        <OptionalProductPicker rentalId="rental-1" vehicleId={vehicleId} />
      </QueryClientProvider>,
    )
  }

  it('names it a damage waiver, and never insurance', async () => {
    renderWith(basePackage)

    expect(await screen.findByText('Premium Vehicle Protection')).toBeInTheDocument()
    expect(screen.getByText(/Damage waiver/)).toBeInTheDocument()
    expect(document.body.textContent ?? '').not.toMatch(/\bInsurance\b/)
  })

  it('shows the agreed rate, the duration, the subtotal, the tax and the total', async () => {
    const user = userEvent.setup()
    renderWith(basePackage)

    await screen.findByText('Premium Vehicle Protection')
    // The daily rate, beside what kind of thing it is.
    expect(screen.getByText(/\$40\.00/)).toBeInTheDocument()
    // The owner's own figures: $40 a day, three days, 20% VAT.
    expect(await screen.findByText(/Total \$144\.00/)).toBeInTheDocument()

    await user.click(screen.getByText('Price and tax details'))
    expect(screen.getByText(/3 applicable days/)).toBeInTheDocument()
    expect(screen.getByText(/Net \$120\.00/)).toBeInTheDocument()
    expect(screen.getByText(/VAT \(20%\): \$24\.00/)).toBeInTheDocument()
  })

  it('shows the excess the customer keeps, as a figure and not as a charge', async () => {
    renderWith(basePackage)
    expect(await screen.findByText(/Customer excess \$100\.00/)).toBeInTheDocument()
  })

  it('says plainly when no excess has been recorded, rather than showing zero', async () => {
    renderWith({ ...basePackage, customer_excess_minor: null })
    expect(await screen.findByText(/No excess recorded for this package/)).toBeInTheDocument()
  })

  it('keeps the cover behind a disclosure, and opens on what it does and does not cover', async () => {
    const user = userEvent.setup()
    renderWith(basePackage)

    await screen.findByText('Premium Vehicle Protection')
    await user.click(screen.getByText('What this package covers'))
    expect(screen.getByText('Covers bodywork and glass.')).toBeInTheDocument()
    expect(screen.getByText('Does not cover the interior.')).toBeInTheDocument()
  })

  it('says a fleet-wide package applies to the whole fleet', async () => {
    renderWith(basePackage)
    expect(await screen.findByText(/Applies to the whole fleet/)).toBeInTheDocument()
  })

  it('offers a restricted package on a vehicle it covers', async () => {
    renderWith({ ...basePackage, vehicle_ids: ['vehicle-1', 'vehicle-2'] }, 'vehicle-1')

    expect(await screen.findByText('Premium Vehicle Protection')).toBeInTheDocument()
    expect(screen.getByText(/Applies to 2 vehicles, this one among them/)).toBeInTheDocument()
  })

  it('does not offer it on a vehicle it does not cover, and says why the list is short', async () => {
    renderWith({ ...basePackage, vehicle_ids: ['vehicle-2'] }, 'vehicle-1')

    expect(await screen.findByTestId('vehicle-ineligible')).toHaveTextContent(
      /1 configured product does not apply to this vehicle/i,
    )
    expect(screen.queryByText('Premium Vehicle Protection')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add product' })).toBeNull()
  })

  it('does not offer a restricted package when the rental has no vehicle yet', async () => {
    renderWith({ ...basePackage, vehicle_ids: ['vehicle-2'] }, null)
    expect(await screen.findByTestId('vehicle-ineligible')).toBeInTheDocument()
  })
})
