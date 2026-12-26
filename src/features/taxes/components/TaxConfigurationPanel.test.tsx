import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TaxConfigurationPanel } from './TaxConfigurationPanel'

const { archiveTax } = vi.hoisted(() => ({ archiveTax: vi.fn() }))

const state = vi.hoisted(() => ({
  dependents: [] as {
    optionalProductId: string
    optionalProductName: string
    isArchived: boolean
  }[],
  dependentsPending: false,
  dependentsError: false,
  rows: [
    {
      tax_id: 'vat-id',
      tax_code: 'vat',
      display_name: 'VAT',
      rate_ppm: 200_000,
      registration_identifier: null,
      archived_at: null,
    },
  ],
}))

vi.mock('@/features/taxes/queries', () => ({
  taxConfigurationQueryKey: () => ['taxes'],
  useOrganizationTaxes: () => ({ data: state.rows, isError: false }),
  useTaxDependents: () => ({
    data: state.dependents,
    isPending: state.dependentsPending,
    isError: state.dependentsError,
  }),
}))

vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-test' }),
}))

vi.mock('../api', () => ({
  archiveOrganizationTax: archiveTax,
  createOrganizationTax: vi.fn(),
  restoreOrganizationTax: vi.fn(),
  updateOrganizationTax: vi.fn(),
}))

vi.mock('@/components/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return { ...actual, useToast: () => ({ success: vi.fn(), error: vi.fn() }) }
})

describe('tax configuration presentation', () => {
  it('does not leave a separator when optional registration metadata is absent', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={queryClient}>
        <TaxConfigurationPanel canEdit={false} />
      </QueryClientProvider>,
    )

    const rate = screen.getByText('20%')
    expect(rate.parentElement).toHaveTextContent('20%')
    expect(rate.parentElement?.textContent).not.toMatch(/·\s*$/)
  })
})

/*
 * W2-F03. Archiving a tax used to fire on the click. A tax that active optional
 * products still carry takes every one of them down with it, and nothing said
 * so beforehand -- which is where this whole remediation started.
 */
describe('archiving a tax that something depends on', () => {
  beforeEach(() => {
    state.dependents = []
    state.dependentsPending = false
    state.dependentsError = false
    archiveTax.mockReset()
  })

  function renderPanel() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    return render(
      <QueryClientProvider client={queryClient}>
        <TaxConfigurationPanel canEdit />
      </QueryClientProvider>,
    )
  }

  it('does not archive on the click', async () => {
    const user = userEvent.setup()
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Archive' }))
    expect(archiveTax).not.toHaveBeenCalled()
  })

  it('names the products that would stop working', async () => {
    const user = userEvent.setup()
    state.dependents = [
      { optionalProductId: 'p1', optionalProductName: 'GPS Navigation', isArchived: false },
      { optionalProductId: 'p2', optionalProductName: 'Booster Seat', isArchived: false },
    ]
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Archive' }))

    expect(screen.getByText(/optional products carry this tax/i)).toBeInTheDocument()
    expect(screen.getByText('GPS Navigation')).toBeInTheDocument()
    expect(screen.getByText('Booster Seat')).toBeInTheDocument()
  })

  it('leaves an already-archived product out of the warning', async () => {
    const user = userEvent.setup()
    state.dependents = [
      { optionalProductId: 'p1', optionalProductName: 'Live Product', isArchived: false },
      { optionalProductId: 'p2', optionalProductName: 'Retired Product', isArchived: true },
    ]
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Archive' }))

    expect(screen.getByText('Live Product')).toBeInTheDocument()
    expect(screen.queryByText('Retired Product')).toBeNull()
  })

  it('says plainly when nothing depends on it', async () => {
    const user = userEvent.setup()
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Archive' }))
    expect(screen.getByText(/affects nothing that is in use/i)).toBeInTheDocument()
  })

  it('archives once the administrator confirms, which is still their decision', async () => {
    const user = userEvent.setup()
    state.dependents = [
      { optionalProductId: 'p1', optionalProductName: 'GPS Navigation', isArchived: false },
    ]
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Archive' }))
    await user.click(screen.getByRole('button', { name: /archive it/i }))
    // react-query hands the mutation its own context as a second argument.
    expect(archiveTax.mock.calls[0]?.[0]).toBe('vat-id')
  })

  it('lets them back out', async () => {
    const user = userEvent.setup()
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Archive' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(archiveTax).not.toHaveBeenCalled()
  })

  /*
   * A check that cannot be made must not read as a clean bill of health, and
   * must not block an administrator who knows what they are doing either.
   */
  it('says the check failed rather than implying nothing depends on it', async () => {
    const user = userEvent.setup()
    state.dependentsError = true
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Archive' }))

    expect(screen.getByText(/could not check what carries this tax/i)).toBeInTheDocument()
    expect(screen.queryByText(/affects nothing that is in use/i)).toBeNull()
    expect(screen.getByRole('button', { name: /archive it/i })).toBeEnabled()
  })
})
