import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'

import { RegionalUnitsSection } from './components/RegionalUnitsSection'

const updateOrganizationSettings = vi.hoisted(() => vi.fn())
const useOrganizationSettings = vi.hoisted(() => vi.fn())
const useOrganization = vi.hoisted(() => vi.fn())

vi.mock('@/features/workspace/api', () => ({ updateOrganizationSettings }))
vi.mock('@/features/workspace/useOrganizationSettings', () => ({ useOrganizationSettings }))
vi.mock('@/features/workspace/workspace-context', () => ({ useOrganization }))

function renderSection({ canEdit = true, distanceUnit = 'km', firstDayOfWeek = 1 } = {}) {
  const onDirtyChange = vi.fn()
  useOrganization.mockReturnValue({ id: 'org-1', default_currency: 'EUR' })
  useOrganizationSettings.mockReturnValue({
    data: {
      organization_id: 'org-1',
      distance_unit: distanceUnit,
      first_day_of_week: firstDayOfWeek,
    },
  })

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const result = render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RegionalUnitsSection canEdit={canEdit} onDirtyChange={onDirtyChange} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return { ...result, onDirtyChange }
}

const distanceField = () => screen.getByLabelText('Distance unit')
const weekField = () => screen.getByLabelText('Week starts on')
const saveButton = () => screen.getByRole('button', { name: 'Save regional units' })

beforeEach(() => {
  updateOrganizationSettings.mockReset()
  useOrganizationSettings.mockReset()
  useOrganization.mockReset()
  updateOrganizationSettings.mockResolvedValue({ distance_unit: 'km', first_day_of_week: 1 })
})

describe('the regional units section', () => {
  it('shows what the agency has stored', () => {
    renderSection({ distanceUnit: 'mi', firstDayOfWeek: 0 })
    expect(distanceField()).toHaveValue('mi')
    expect(weekField()).toHaveValue('0')
  })

  it('offers exactly the values the CHECK constraints allow', () => {
    renderSection()
    const units = [...distanceField().querySelectorAll('option')].map((o) => o.value)
    expect(units).toEqual(['km', 'mi'])

    const days = [...weekField().querySelectorAll('option')].map((o) => o.value)
    expect(days).toEqual(['0', '1', '2', '3', '4', '5', '6'])
  })

  it('falls back to the database defaults when the row has not loaded', () => {
    useOrganization.mockReturnValue({ id: 'org-1', default_currency: 'EUR' })
    useOrganizationSettings.mockReturnValue({ data: undefined })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <RegionalUnitsSection canEdit />
        </ToastProvider>
      </QueryClientProvider>,
    )
    expect(screen.getByLabelText('Distance unit')).toHaveValue('km')
    expect(screen.getByLabelText('Week starts on')).toHaveValue('1')
  })

  it('saves both columns and nothing else', async () => {
    const user = userEvent.setup()
    renderSection({ distanceUnit: 'km', firstDayOfWeek: 1 })

    await user.selectOptions(distanceField(), 'mi')
    await user.selectOptions(weekField(), '0')
    await user.click(saveButton())

    await waitFor(() => expect(updateOrganizationSettings).toHaveBeenCalledTimes(1))
    const [organizationId, changes] = updateOrganizationSettings.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ]
    expect(organizationId).toBe('org-1')
    expect(changes).toEqual({ distance_unit: 'mi', first_day_of_week: 0 })
  })

  it('sends the week start as a number, because the column is a smallint', async () => {
    const user = userEvent.setup()
    renderSection({ firstDayOfWeek: 1 })

    await user.selectOptions(weekField(), '6')
    await user.click(saveButton())

    await waitFor(() =>
      expect(updateOrganizationSettings).toHaveBeenCalledWith(
        'org-1',
        expect.objectContaining({ first_day_of_week: 6 }),
      ),
    )
    const [, changes] = updateOrganizationSettings.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ]
    expect(typeof changes.first_day_of_week).toBe('number')
  })

  /**
   * The warning is the feature, not decoration.
   *
   * Pevvy stores odometer readings as plain numbers and converts nothing. An
   * agency that switches to miles has not travelled fewer kilometres; it has
   * changed what the number is called. Saying so at the moment of the change is
   * the only place it can be said in time.
   */
  it('warns that readings are relabelled rather than converted, before the save', async () => {
    const user = userEvent.setup()
    renderSection({ distanceUnit: 'km' })

    expect(screen.queryByText(/does not convert them/)).toBeNull()

    await user.selectOptions(distanceField(), 'mi')

    const warning = await screen.findByText(/does not convert them/)
    expect(warning).toBeVisible()
    expect(screen.getByText(/would otherwise become/i)).toBeVisible()
    expect(screen.getAllByText(/keep the unit they were agreed under/).length).toBeGreaterThan(0)
  })

  it('says the unit can only be set before any distance is recorded', () => {
    renderSection()
    expect(screen.getByText(/only be set before this agency records any distance/)).toBeVisible()
    expect(screen.getByText(/converts between kilometres and miles nowhere/)).toBeVisible()
  })

  it('surfaces the database refusal as a conflict rather than a permission problem', async () => {
    const user = userEvent.setup()
    updateOrganizationSettings.mockRejectedValue(
      Object.assign(new Error('refused'), {
        code: '42501',
        message:
          'The distance unit cannot be changed once readings exist. This agency has odometer readings, service thresholds or costs recorded in km, and Pevvy stores them as plain numbers rather than converting between kilometres and miles, so changing the unit now would make every one of them mean something different.',
      }),
    )
    renderSection({ distanceUnit: 'km' })

    await user.selectOptions(distanceField(), 'mi')
    await user.click(saveButton())

    // The toast and the inline alert both carry it; one is enough to prove the
    // sentence survived instead of being flattened.
    const shown = await screen.findAllByText(/cannot be changed now/i)
    expect(shown.length).toBeGreaterThan(0)
    expect(screen.queryByText(/do not have permission/i)).toBeNull()
    expect(screen.queryByText(/something went wrong/i)).toBeNull()
  })

  it('drops the warning when the unit is put back', async () => {
    const user = userEvent.setup()
    renderSection({ distanceUnit: 'km' })

    await user.selectOptions(distanceField(), 'mi')
    expect(await screen.findByText(/does not convert them/)).toBeVisible()

    await user.selectOptions(distanceField(), 'km')
    await waitFor(() => expect(screen.queryByText(/does not convert them/)).toBeNull())
  })

  it('does not warn when only the week start changes', async () => {
    const user = userEvent.setup()
    renderSection()

    await user.selectOptions(weekField(), '0')
    expect(screen.queryByText(/does not convert them/)).toBeNull()
  })

  it('reports dirtiness, and stops when the value is put back', async () => {
    const user = userEvent.setup()
    const { onDirtyChange } = renderSection({ distanceUnit: 'km' })

    await user.selectOptions(distanceField(), 'mi')
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(true))

    await user.selectOptions(distanceField(), 'km')
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false))
  })

  it('discards an edit without saving it', async () => {
    const user = userEvent.setup()
    renderSection({ distanceUnit: 'km' })

    await user.selectOptions(distanceField(), 'mi')
    await user.click(screen.getByRole('button', { name: /discard/i }))

    await waitFor(() => expect(distanceField()).toHaveValue('km'))
    expect(updateOrganizationSettings).not.toHaveBeenCalled()
  })

  it('offers nothing to change without permission', () => {
    renderSection({ canEdit: false })
    expect(distanceField()).toBeDisabled()
    expect(weekField()).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save regional units' })).toBeNull()
  })

  it('surfaces a refusal from the database rather than swallowing it', async () => {
    const user = userEvent.setup()
    updateOrganizationSettings.mockRejectedValue(new Error('nope'))
    renderSection({ distanceUnit: 'km' })

    await user.selectOptions(distanceField(), 'mi')
    await user.click(saveButton())

    expect(await screen.findByRole('alert')).toBeVisible()
  })
})
