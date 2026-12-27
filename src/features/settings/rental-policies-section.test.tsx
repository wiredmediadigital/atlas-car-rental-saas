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

function renderSection({
  canEdit = true,
  depositMinor = 25_000,
  prefix = 'RNT',
  leadDays = 30,
} = {}) {
  const onDirtyChange = vi.fn()
  useOrganization.mockReturnValue({ id: 'org-1', default_currency: 'EUR' })
  useOrganizationSettings.mockReturnValue({
    data: {
      organization_id: 'org-1',
      default_deposit_minor: depositMinor,
      rental_reference_prefix: prefix,
      compliance_reminder_lead_days: leadDays,
      terms_version: 3,
    },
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
    // Three operational columns, and the point of this test is the fourth kind
    // that must never appear: a clause column, which would bump the contract
    // terms version because somebody changed a deposit amount.
    expect(changes).toEqual({
      default_deposit_minor: 40_000,
      rental_reference_prefix: 'RNT',
      compliance_reminder_lead_days: 30,
    })
    expect(Object.keys(changes).sort()).toEqual([
      'compliance_reminder_lead_days',
      'default_deposit_minor',
      'rental_reference_prefix',
    ])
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
        rental_reference_prefix: 'RNT',
        compliance_reminder_lead_days: 30,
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
        rental_reference_prefix: 'RNT',
        compliance_reminder_lead_days: 30,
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

/**
 * E-5: the two operational columns that had no screen in any build.
 *
 * `rental_reference_prefix` is read by the BEFORE INSERT trigger that builds a
 * rental's reference, and `compliance_reminder_lead_days` by
 * `useComplianceOptions`. Both existed, both were consumed, and neither could
 * be changed by anybody. These assert the form refuses what the CHECK
 * constraints refuse, rather than letting the database answer with a flattened
 * "Something went wrong."
 */
describe('rental reference numbers', () => {
  const prefixField = () => screen.getByLabelText('Reference prefix')

  it('shows the stored prefix and what the next reference will look like', () => {
    renderSection({ prefix: 'ATL' })
    expect(prefixField()).toHaveValue('ATL')
    expect(screen.getByText(new RegExp(`ATL-${new Date().getFullYear()}-00001`))).toBeVisible()
  })

  it('says that existing references and the counter are untouched', () => {
    renderSection()
    expect(screen.getByText(/Existing references.*are untouched/)).toBeVisible()
    expect(screen.getByText(/the counter is never reset/)).toBeVisible()
  })

  it('saves a changed prefix in capitals', async () => {
    const user = userEvent.setup()
    renderSection({ prefix: 'RNT' })

    await user.clear(prefixField())
    await user.type(prefixField(), 'hire1')
    await user.click(screen.getByRole('button', { name: 'Save rental policies' }))

    await waitFor(() =>
      expect(updateOrganizationSettings).toHaveBeenCalledWith(
        'org-1',
        expect.objectContaining({ rental_reference_prefix: 'HIRE1' }),
      ),
    )
  })

  it('caps the box at eight characters, so over-length never reaches the database', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.clear(prefixField())
    await user.type(prefixField(), 'TOOMANYCHARS')

    // maxLength is the first line of the CHECK, not a substitute for it: the
    // pattern below still runs on whatever ends up in the box.
    expect(prefixField()).toHaveValue('TOOMANYC')
  })

  it.each([
    ['A', 'shorter than two characters'],
    ['AB CD', 'a space'],
    ['AB-CD', 'punctuation'],
  ])('refuses %s (%s) and names what is wrong', async (value) => {
    const user = userEvent.setup()
    renderSection()

    await user.clear(prefixField())
    await user.type(prefixField(), value)
    await user.click(screen.getByRole('button', { name: 'Save rental policies' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Use 2 to 8 capital letters or digits, with no spaces or punctuation.',
    )
    expect(updateOrganizationSettings).not.toHaveBeenCalled()
  })

  it('refuses an empty prefix rather than sending one the database would reject', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.clear(prefixField())
    await user.click(screen.getByRole('button', { name: 'Save rental policies' }))

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(updateOrganizationSettings).not.toHaveBeenCalled()
  })
})

describe('compliance reminders', () => {
  const leadField = () => screen.getByLabelText(/Warn this many days before expiry/)

  it('shows the stored window', () => {
    renderSection({ leadDays: 45 })
    expect(leadField()).toHaveValue('45')
  })

  it('says the window does not decide whether a document is in force', () => {
    renderSection()
    expect(screen.getByText(/not what counts as compliant/)).toBeVisible()
    expect(screen.getByText(/in force until its own expiry date/)).toBeVisible()
  })

  it('saves a window inside the supported range', async () => {
    const user = userEvent.setup()
    renderSection({ leadDays: 30 })

    await user.clear(leadField())
    await user.type(leadField(), '14')
    await user.click(screen.getByRole('button', { name: 'Save rental policies' }))

    await waitFor(() =>
      expect(updateOrganizationSettings).toHaveBeenCalledWith(
        'org-1',
        expect.objectContaining({ compliance_reminder_lead_days: 14 }),
      ),
    )
  })

  it.each([['0'], ['366'], ['7.5'], ['soon']])('refuses %s', async (value) => {
    const user = userEvent.setup()
    renderSection()

    await user.clear(leadField())
    await user.type(leadField(), value)
    await user.click(screen.getByRole('button', { name: 'Save rental policies' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a whole number of days between 1 and 365.',
    )
    expect(updateOrganizationSettings).not.toHaveBeenCalled()
  })

  it('accepts the boundaries, because a CHECK of 1..365 includes both', async () => {
    const user = userEvent.setup()
    renderSection()

    for (const value of ['1', '365']) {
      updateOrganizationSettings.mockClear()
      await user.clear(leadField())
      await user.type(leadField(), value)
      await user.click(screen.getByRole('button', { name: 'Save rental policies' }))
      await waitFor(() =>
        expect(updateOrganizationSettings).toHaveBeenCalledWith(
          'org-1',
          expect.objectContaining({ compliance_reminder_lead_days: Number(value) }),
        ),
      )
    }
  })

  it('offers nothing to edit without permission', () => {
    renderSection({ canEdit: false })
    expect(screen.getByLabelText(/Warn this many days before expiry/)).toBeDisabled()
    expect(screen.getByLabelText('Reference prefix')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save rental policies' })).toBeNull()
  })
})
