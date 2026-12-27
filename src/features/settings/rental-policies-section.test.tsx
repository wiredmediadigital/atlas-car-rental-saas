import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'

import { RentalPoliciesSection } from './components/RentalPoliciesSection'

const updateOrganizationSettings = vi.hoisted(() => vi.fn())
const useOrganizationSettings = vi.hoisted(() => vi.fn())
const useOrganization = vi.hoisted(() => vi.fn())

vi.mock('@/features/workspace/api', () => ({ updateOrganizationSettings }))
vi.mock('@/features/workspace/useOrganizationSettings', () => ({ useOrganizationSettings }))
vi.mock('@/features/workspace/workspace-context', () => ({ useOrganization }))

/** The seven columns `app.bump_terms_version` watches. */
const CLAUSE_COLUMNS = [
  'contract_terms',
  'fuel_policy',
  'mileage_policy',
  'late_return_policy',
  'damage_policy',
  'deposit_policy',
  'contract_footer',
] as const

function renderSection({ canEdit = true, depositMinor = 25_000 } = {}) {
  const onDirtyChange = vi.fn()
  useOrganization.mockReturnValue({ id: 'org-1', default_currency: 'EUR' })
  useOrganizationSettings.mockReturnValue({
    data: { organization_id: 'org-1', default_deposit_minor: depositMinor, terms_version: 3 },
  })

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const result = render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RentalPoliciesSection canEdit={canEdit} onDirtyChange={onDirtyChange} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return { ...result, onDirtyChange }
}

const depositField = () => screen.getByLabelText(/Default security deposit/)

beforeEach(() => {
  updateOrganizationSettings.mockReset()
  useOrganizationSettings.mockReset()
  useOrganization.mockReset()
  updateOrganizationSettings.mockResolvedValue({ default_deposit_minor: 0 })
})

describe('the rental policies section', () => {
  it('shows the stored amount in the agency currency', () => {
    renderSection({ depositMinor: 25_000 })
    expect(depositField()).toHaveValue('250.00')
  })

  /**
   * The guarantee that keeps a deposit change from reissuing the agency's terms.
   *
   * `app.bump_terms_version` raises `terms_version` whenever any of the seven
   * clause columns changes, and every issued contract records the version it
   * was written under. A save from this screen that carried the clause columns
   * along — even unchanged, even defensively — would make this form look like
   * it owns wording it does not own, and one careless `?? ''` away from
   * actually blanking somebody's terms. It sends one column.
   */
  it('sends the deposit amount alone, and no clause column with it', async () => {
    const user = userEvent.setup()
    renderSection({ depositMinor: 25_000 })

    await user.clear(depositField())
    await user.type(depositField(), '400')
    await user.click(screen.getByRole('button', { name: 'Save rental policies' }))

    await waitFor(() => expect(updateOrganizationSettings).toHaveBeenCalledTimes(1))
    const [organizationId, changes] = updateOrganizationSettings.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ]

    expect(organizationId).toBe('org-1')
    expect(changes).toEqual({ default_deposit_minor: 40_000 })
    expect(Object.keys(changes)).toEqual(['default_deposit_minor'])
    for (const column of CLAUSE_COLUMNS) expect(changes).not.toHaveProperty(column)
  })

  it('accepts zero, which is a real answer and not an empty one', async () => {
    const user = userEvent.setup()
    renderSection({ depositMinor: 25_000 })

    await user.clear(depositField())
    await user.type(depositField(), '0')
    await user.click(screen.getByRole('button', { name: 'Save rental policies' }))

    await waitFor(() =>
      expect(updateOrganizationSettings).toHaveBeenCalledWith('org-1', {
        default_deposit_minor: 0,
      }),
    )
  })

  /*
   * The refusal names the box it is about.
   *
   * This check used to be thrown from inside the mutation, where
   * `toErrorMessage` flattened it into "Something went wrong. Please try
   * again." — so the one person who needed to know the amount was unreadable
   * was told nothing at all. Validating before the mutation is what lets the
   * sentence survive, so the sentence itself is what this asserts.
   */
  it('refuses an amount that is not money, and says what is wrong with it', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.clear(depositField())
    await user.type(depositField(), 'free')
    await user.click(screen.getByRole('button', { name: 'Save rental policies' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a valid deposit amount in the agency currency.',
    )
    expect(screen.queryByText(/something went wrong/i)).toBeNull()
    expect(updateOrganizationSettings).not.toHaveBeenCalled()
  })

  it('clears the refusal once a real amount replaces the bad one', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.clear(depositField())
    await user.type(depositField(), 'free')
    await user.click(screen.getByRole('button', { name: 'Save rental policies' }))
    expect(await screen.findByRole('alert')).toBeVisible()

    await user.clear(depositField())
    await user.type(depositField(), '120')
    await user.click(screen.getByRole('button', { name: 'Save rental policies' }))

    await waitFor(() =>
      expect(updateOrganizationSettings).toHaveBeenCalledWith('org-1', {
        default_deposit_minor: 12_000,
      }),
    )
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('tells Settings when it is holding an unsaved edit', async () => {
    const user = userEvent.setup()
    const { onDirtyChange } = renderSection()

    expect(onDirtyChange).toHaveBeenLastCalledWith(false)

    await user.type(depositField(), '5')
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true))

    await user.click(screen.getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false))
  })

  it('holds no free text — the deposit wording is a contract clause, not a setting', () => {
    renderSection()
    expect(screen.queryByRole('textbox', { name: /Deposit$/ })).toBeNull()
    expect(document.querySelectorAll('textarea')).toHaveLength(0)
  })

  it('offers no way to save to somebody who may not edit', () => {
    renderSection({ canEdit: false })
    expect(depositField()).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save rental policies' })).toBeNull()
  })
})
