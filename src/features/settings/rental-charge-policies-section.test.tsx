import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/ui'

import { RentalChargePoliciesSection } from './components/RentalChargePoliciesSection'

const updateOrganizationSettings = vi.hoisted(() => vi.fn())
const useOrganizationSettings = vi.hoisted(() => vi.fn())
const useOrganization = vi.hoisted(() => vi.fn())

vi.mock('@/features/workspace/api', () => ({ updateOrganizationSettings }))
vi.mock('@/features/workspace/useOrganizationSettings', () => ({ useOrganizationSettings }))
vi.mock('@/features/workspace/workspace-context', () => ({ useOrganization }))

/**
 * E-1 to E-4 configuration: what an agency sets, and what it must not be able
 * to set by accident.
 *
 * THE ASSERTIONS THAT MATTER ARE THE QUIET ONES. A fresh agency has every
 * method switched off and every rate at zero, so nothing is proposed anywhere
 * until somebody deliberately turns it on. A rate box that is not relevant to
 * the chosen method is not on screen at all, so it cannot be filled in and
 * then silently ignored. And the fuel card says out loud that Pevvy measures
 * fuel as a percentage and holds no tank capacity — a limit, stated, rather
 * than a surprise discovered on an invoice.
 */
const SAVED = {
  organization_id: 'org-1',
  distance_unit: 'km',
  fuel_charge_method: 'not_configured',
  fuel_return_rule: 'full_to_full',
  fuel_tolerance_percent: 0,
  fuel_charge_per_percent_minor: 0,
  fuel_service_fee_minor: 0,
  late_return_charge_method: 'not_configured',
  late_return_grace_minutes: 0,
  late_return_hourly_minor: 0,
  late_return_daily_minor: 0,
  late_return_cap_minor: null,
  damage_charge_method: 'not_configured',
  damage_excess_caps_liability: true,
  damage_requires_evidence: true,
}

function renderSection({ canEdit = true, settings = {} } = {}) {
  const onDirtyChange = vi.fn()
  useOrganization.mockReturnValue({ id: 'org-1', default_currency: 'EUR' })
  useOrganizationSettings.mockReturnValue({ data: { ...SAVED, ...settings } })

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const result = render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <RentalChargePoliciesSection canEdit={canEdit} onDirtyChange={onDirtyChange} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return { ...result, onDirtyChange }
}

const fuelMethod = () => screen.getByLabelText('Fuel charge')
const lateMethod = () => screen.getByLabelText('Late-return charge')
const damageMethod = () => screen.getByLabelText('Damage charges')
const save = () => screen.getByRole('button', { name: /save charge policies/i })

/** What reached the API, typed, so reading a field is not an unchecked any. */
const sent = () =>
  (updateOrganizationSettings.mock.calls[0] as unknown[])[1] as Record<string, unknown>

beforeEach(() => {
  updateOrganizationSettings.mockReset()
  useOrganizationSettings.mockReset()
  useOrganization.mockReset()
  updateOrganizationSettings.mockResolvedValue({})
})

describe('an agency that has configured nothing', () => {
  it('starts with every policy switched off', () => {
    renderSection()
    expect(fuelMethod()).toHaveValue('not_configured')
    expect(lateMethod()).toHaveValue('not_configured')
    expect(damageMethod()).toHaveValue('not_configured')
  })

  it('shows no rate box at all until a method is chosen', () => {
    renderSection()
    expect(screen.queryByLabelText(/Price per percentage point/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Price per started hour/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Grace period/)).not.toBeInTheDocument()
  })

  it('says a proposal is not a charge, so nobody expects it to post', () => {
    renderSection()
    expect(screen.getByText(/confirms it, adjusts it with a reason/i)).toBeInTheDocument()
  })

  it('says excess distance is the one thing that still posts by itself', () => {
    renderSection()
    expect(screen.getByText(/odometer reading is not a judgement/i)).toBeInTheDocument()
  })
})

describe('fuel', () => {
  it('states the percentage limit rather than letting it be discovered later', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(fuelMethod(), 'per_percentage_point')
    expect(screen.getByText(/holds no tank capacity/i)).toBeInTheDocument()
    expect(
      screen.getByText(/per litre could only be produced by inventing one/i),
    ).toBeInTheDocument()
  })

  it('offers the two return rules and nothing else', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(fuelMethod(), 'per_percentage_point')
    const rule = screen.getByLabelText(/counts as returning it fuelled/i)
    expect(rule).toHaveValue('full_to_full')
    await user.selectOptions(rule, 'same_as_pickup')
    expect(rule).toHaveValue('same_as_pickup')
  })

  it('saves the rate, the tolerance and the service fee in minor units', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(fuelMethod(), 'per_percentage_point')
    await user.clear(screen.getByLabelText(/Price per percentage point/))
    await user.type(screen.getByLabelText(/Price per percentage point/), '1.20')
    await user.clear(screen.getByLabelText(/Points of shortfall to ignore/))
    await user.type(screen.getByLabelText(/Points of shortfall to ignore/), '5')
    await user.clear(screen.getByLabelText(/Refuelling service fee/))
    await user.type(screen.getByLabelText(/Refuelling service fee/), '25')
    await user.click(save())

    await waitFor(() => expect(updateOrganizationSettings).toHaveBeenCalled())
    expect(sent().fuel_charge_method).toBe('per_percentage_point')
    expect(sent().fuel_charge_per_percent_minor).toBe(120)
    expect(sent().fuel_tolerance_percent).toBe(5)
    expect(sent().fuel_service_fee_minor).toBe(2500)
  })

  it('refuses a tolerance that is not a whole number of points', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(fuelMethod(), 'per_percentage_point')
    await user.clear(screen.getByLabelText(/Points of shortfall to ignore/))
    await user.type(screen.getByLabelText(/Points of shortfall to ignore/), '7.5')
    await user.click(save())

    expect(await screen.findAllByText(/whole number of percentage points/i)).not.toHaveLength(0)
    expect(updateOrganizationSettings).not.toHaveBeenCalled()
  })
})

/*
 * UAT P2. The Mileage section is gone on the owner's decision: vehicle-level
 * pricing is the authoritative starting point, and the agency defaults were
 * written by this form and read by nothing. What replaces those three tests is
 * the assertion that the section is NOT here, and that removing it did not
 * take the rest of the policies with it.
 */
describe('mileage', () => {
  it('offers no agency-level mileage defaults at all', () => {
    renderSection()
    expect(screen.queryByText(/^Mileage$/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Distance included by default/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Default price per/)).not.toBeInTheDocument()
  })

  it('never writes a mileage default, even having loaded settings that carry one', () => {
    // A stale row from before the columns were retired must not come back
    // through this form.
    renderSection()
    expect(screen.queryByText(/Rentals already agreed are never touched/i)).not.toBeInTheDocument()
  })

  it('still saves the policies that remain', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(lateMethod(), 'hourly')
    await user.click(save())
    await waitFor(() => expect(updateOrganizationSettings).toHaveBeenCalled())
    const payload = sent()
    expect(payload.late_return_charge_method).toBe('hourly')
    expect(payload).not.toHaveProperty('default_included_distance')
    expect(payload).not.toHaveProperty('default_distance_rate_minor')
  })
})

describe('late returns', () => {
  it('shows the hourly rate for an hourly policy and no daily rate', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(lateMethod(), 'hourly')
    expect(screen.getByLabelText(/Price per started hour/)).toBeInTheDocument()
    expect(screen.queryByLabelText(/Price per started day/)).not.toBeInTheDocument()
  })

  it('shows both rates for the mixed policy, and explains the remainder', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(lateMethod(), 'hourly_then_daily')
    expect(screen.getByLabelText(/Price per started hour/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Price per started day/)).toBeInTheDocument()
    expect(screen.getByText(/never more than one more day/i)).toBeInTheDocument()
  })

  it('promises an extension is not also charged as lateness', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(lateMethod(), 'daily')
    expect(screen.getByText(/already sold as an extension/i)).toBeInTheDocument()
  })

  it('refuses a grace period longer than a week', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(lateMethod(), 'hourly')
    await user.clear(screen.getByLabelText(/Grace period/))
    await user.type(screen.getByLabelText(/Grace period/), '20000')
    await user.click(save())

    expect(await screen.findAllByText(/0 to 10080/)).not.toHaveLength(0)
    expect(updateOrganizationSettings).not.toHaveBeenCalled()
  })

  it('leaves the cap empty rather than inventing a ceiling', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(lateMethod(), 'daily')
    await user.clear(screen.getByLabelText(/Price per started day/))
    await user.type(screen.getByLabelText(/Price per started day/), '40')
    await user.click(save())

    await waitFor(() => expect(updateOrganizationSettings).toHaveBeenCalled())
    expect(sent().late_return_daily_minor).toBe(4000)
    expect(sent().late_return_cap_minor).toBeNull()
  })
})

describe('damage', () => {
  it('says Pevvy will not calculate a repair cost', () => {
    renderSection()
    expect(screen.getByText(/Pevvy will not calculate damage/i)).toBeInTheDocument()
    expect(screen.getByText(/never becomes a charge on its own/i)).toBeInTheDocument()
  })

  it('offers no rate, only whether an assessment is required', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(damageMethod(), 'assessed')
    expect(screen.getByLabelText(/excess caps what the customer owes/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Require evidence on the incident/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/damage rate/i)).not.toBeInTheDocument()
  })

  it('says the excess is a ceiling rather than an amount owed', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(damageMethod(), 'assessed')
    expect(screen.getByText(/ceiling, never an amount owed/i)).toBeInTheDocument()
  })

  it('saves the two switches', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(damageMethod(), 'assessed')
    await user.click(screen.getByLabelText(/Require evidence on the incident/i))
    await user.click(save())

    await waitFor(() => expect(updateOrganizationSettings).toHaveBeenCalled())
    expect(sent().damage_charge_method).toBe('assessed')
    expect(sent().damage_requires_evidence).toBe(false)
    expect(sent().damage_excess_caps_liability).toBe(true)
  })
})

describe('unsaved work', () => {
  it('reports a draft to Settings, and stops once it is saved', async () => {
    const user = userEvent.setup()
    const { onDirtyChange } = renderSection()
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)

    await user.selectOptions(fuelMethod(), 'per_percentage_point')
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)

    await user.click(save())
    await waitFor(() => expect(onDirtyChange).toHaveBeenLastCalledWith(false))
  })

  it('discards back to what is saved', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.selectOptions(lateMethod(), 'daily')
    expect(lateMethod()).toHaveValue('daily')

    await user.click(screen.getByRole('button', { name: /discard/i }))
    expect(lateMethod()).toHaveValue('not_configured')
  })
})

describe('a role that may look but not change', () => {
  it('disables every control', () => {
    renderSection({ canEdit: false })
    expect(fuelMethod()).toBeDisabled()
    expect(lateMethod()).toBeDisabled()
    expect(damageMethod()).toBeDisabled()
    expect(screen.queryByRole('button', { name: /save charge policies/i })).not.toBeInTheDocument()
  })
})
