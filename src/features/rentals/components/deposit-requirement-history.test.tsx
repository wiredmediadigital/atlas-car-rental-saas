import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { DepositRequirementChange } from '../api'
import { depositRequirementState, originalRequirementMinor } from '../deposit-requirement'

import { DepositRequirementHistory } from './DepositRequirementHistory'

const change = (
  overrides: Partial<DepositRequirementChange> & Pick<DepositRequirementChange, 'id'>,
): DepositRequirementChange => ({
  previousMinor: 30_000,
  requiredMinor: 45_000,
  kind: 'adjust',
  reason: null,
  actorId: 'user-1',
  createdAt: '2027-01-05T10:00:00Z',
  ...overrides,
})

const WAIVER = change({
  id: 'w1',
  previousMinor: 30_000,
  requiredMinor: 0,
  kind: 'waive',
  reason: 'Long-standing corporate account.',
})

function renderPanel(requiredMinor: number, history: DepositRequirementChange[]) {
  return render(
    <DepositRequirementHistory
      currency="EUR"
      locale="en-IE"
      timeZone="Europe/Dublin"
      requiredMinor={requiredMinor}
      history={history}
      actorNames={new Map([['user-1', 'Aoife Byrne']])}
    />,
  )
}

/*
 * W2-F01. The deposit panel said "No deposit is required on this rental, and
 * none has been taken" for a rental whose requirement a manager had
 * deliberately waived, and for one that had never required a deposit at all.
 * Those are a decision and the absence of one, and the screen could not tell
 * them apart because nothing could read the record.
 */
describe('telling a waiver apart from a rental that never required a deposit', () => {
  it('reads a rental with no recorded change and a zero requirement as never required', () => {
    expect(depositRequirementState(0, [])).toBe('never_required')
    renderPanel(0, [])
    expect(screen.getByText(/no deposit required/i)).toBeInTheDocument()
    expect(screen.getByText(/has never required a deposit/i)).toBeInTheDocument()
  })

  it('reads a zero requirement behind a waiver as waived', () => {
    expect(depositRequirementState(0, [WAIVER])).toBe('waived')
    renderPanel(0, [WAIVER])
    expect(screen.getByText(/requirement waived/i)).toBeInTheDocument()
  })

  it('says the held money is untouched by the waiver', () => {
    renderPanel(0, [WAIVER])
    expect(screen.getByText(/any deposit already held is unaffected/i)).toBeInTheDocument()
  })

  it('reads an unchanged positive requirement as simply required', () => {
    expect(depositRequirementState(30_000, [])).toBe('required')
    renderPanel(30_000, [])
    expect(screen.getByText(/deposit required/i)).toBeInTheDocument()
    expect(screen.getByText(/unchanged since the reservation was confirmed/i)).toBeInTheDocument()
  })

  it('reads a revised requirement as adjusted', () => {
    expect(depositRequirementState(45_000, [change({ id: 'a1' })])).toBe('adjusted')
    renderPanel(45_000, [change({ id: 'a1' })])
    expect(screen.getByText(/requirement adjusted/i)).toBeInTheDocument()
  })
})

describe('the original requirement, without inventing one', () => {
  it('takes it from the oldest recorded change', () => {
    const history = [
      change({ id: 'a1', previousMinor: 30_000, requiredMinor: 45_000 }),
      change({ id: 'a2', previousMinor: 45_000, requiredMinor: 0, kind: 'waive' }),
    ]
    expect(originalRequirementMinor(0, history)).toBe(30_000)
  })

  it('uses the current requirement when nothing has ever changed', () => {
    expect(originalRequirementMinor(30_000, [])).toBe(30_000)
  })

  it('shows both the original and the current amount', () => {
    renderPanel(45_000, [change({ id: 'a1' })])
    expect(screen.getByText(/Originally.*€300\.00.*now.*€450\.00/)).toBeInTheDocument()
  })
})

describe('the history itself', () => {
  it('stays closed until it is asked for, and then names who and when', async () => {
    const user = userEvent.setup()
    renderPanel(0, [WAIVER])

    expect(screen.queryByText(/aoife byrne/i)).toBeNull()
    await user.click(screen.getByRole('button', { name: /1 change/i }))

    expect(screen.getByText(/aoife byrne/i)).toBeInTheDocument()
    expect(screen.getAllByText(/waived/i).length).toBeGreaterThan(1)
    expect(screen.getByText(/cannot be edited or removed/i)).toBeInTheDocument()
  })

  it('shows the management reason when the server returned one', async () => {
    const user = userEvent.setup()
    renderPanel(0, [WAIVER])
    await user.click(screen.getByRole('button', { name: /1 change/i }))
    expect(screen.getByText(/long-standing corporate account/i)).toBeInTheDocument()
    expect(screen.getByText(/management only/i)).toBeInTheDocument()
  })

  /*
   * The server returns the reason to management only, so a member of staff
   * receives null. The entry still has to be legible: the amounts and the
   * decision are operational.
   */
  it('shows the decision without a reason for a member of staff', async () => {
    const user = userEvent.setup()
    renderPanel(0, [{ ...WAIVER, reason: null }])
    await user.click(screen.getByRole('button', { name: /1 change/i }))

    expect(screen.getAllByText(/waived/i).length).toBeGreaterThan(1)
    expect(screen.queryByText(/management only/i)).toBeNull()
  })

  it('keeps a decision whose actor has since left the team', async () => {
    const user = userEvent.setup()
    renderPanel(0, [{ ...WAIVER, actorId: 'departed' }])
    await user.click(screen.getByRole('button', { name: /1 change/i }))
    expect(screen.getByText(/a former member of the team/i)).toBeInTheDocument()
  })

  it('offers nothing to open when there is no history', () => {
    renderPanel(30_000, [])
    expect(screen.queryByRole('button')).toBeNull()
  })
})
