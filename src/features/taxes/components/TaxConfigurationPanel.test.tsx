import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { TaxConfigurationPanel } from './TaxConfigurationPanel'

const state = vi.hoisted(() => ({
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
}))

vi.mock('@/features/workspace/workspace-context', () => ({
  useOrganization: () => ({ id: 'org-test' }),
}))

vi.mock('../api', () => ({
  archiveOrganizationTax: vi.fn(),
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
