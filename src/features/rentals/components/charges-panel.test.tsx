import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { RentalLineItemWithDeposit } from '@/types/database'

import { ChargesPanel, type ChargesPanelProps } from './ChargesPanel'

/**
 * The screen that replaced a destructive delete.
 *
 * What is being protected here is not a button but a reading: after a charge
 * is corrected, the contract has to still say what was charged in the first
 * place. A test that only checked the new total would pass just as happily
 * against the old behaviour, which erased the line.
 */

let nextId = 0
function charge(over: Partial<RentalLineItemWithDeposit> = {}): RentalLineItemWithDeposit {
  nextId += 1
  return {
    id: `line-${nextId}`,
    organization_id: 'org-1',
    rental_id: 'rental-1',
    kind: 'cleaning',
    description: 'Valet',
    quantity: 1,
    unit_amount_minor: 10_000,
    amount_minor: 10_000,
    currency: 'EUR',
    is_taxable: true,
    tax_selection_recorded: false,
    sort_order: 0,
    distance_role: null,
    reverses_line_item_id: null,
    reversal_reason: null,
    // Trigger-maintained, and returned by the view: a charge nobody has
    // restated is at revision 0.
    revision_no: 0,
    created_by: null,
    created_at: '2026-11-20T10:00:00Z',
    updated_at: '2026-11-20T10:00:00Z',
    // No deposit applied: the ordinary charge, freely reversible.
    deposit_applied_minor: 0,
    ...over,
  }
}

function renderPanel(over: Partial<ChargesPanelProps> = {}) {
  const onReverse = vi.fn().mockResolvedValue(undefined)
  const onRemove = vi.fn()
  const result = render(
    <ChargesPanel
      lines={[charge()]}
      currency="EUR"
      locale="en"
      timeZone="Europe/Lisbon"
      isFinalized
      canRemove
      canReverse
      isRemoving={false}
      isReversing={false}
      onRemove={onRemove}
      onReverse={onReverse}
      {...over}
    />,
  )
  return { ...result, onReverse, onRemove }
}

describe('ChargesPanel', () => {
  it('offers no delete once the rental is committed', () => {
    renderPanel({ isFinalized: true })

    expect(screen.queryByRole('button', { name: /remove valet/i })).toBeNull()
    expect(screen.getByRole('button', { name: /reverse valet/i })).toBeTruthy()
  })

  it('still deletes outright while the rental is a draft', async () => {
    const user = userEvent.setup()
    const { onRemove } = renderPanel({ isFinalized: false })

    expect(screen.queryByRole('button', { name: /reverse valet/i })).toBeNull()
    await user.click(screen.getByRole('button', { name: /remove valet/i }))

    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('does not offer to reverse the hire, which repricing changes', () => {
    renderPanel({
      lines: [charge({ kind: 'base_rental', description: '3 day hire' })],
    })

    expect(screen.queryByRole('button', { name: /reverse 3 day hire/i })).toBeNull()
  })

  it('withholds the reversal from staff who may not post one', () => {
    renderPanel({ canReverse: false })

    expect(screen.queryByRole('button', { name: /reverse valet/i })).toBeNull()
    expect(screen.getByText(/corrected by posting a reversal, which a manager does/i)).toBeTruthy()
  })

  it('hides ordinary reversal for protection once the vehicle has gone out', () => {
    const line = charge({ kind: 'insurance', description: 'Vehicle Protection' })
    renderPanel({
      lines: [line],
      optionalProductFacts: [
        {
          line_item_id: line.id,
          lifecycle_class: 'full_duration_protection',
          rental_is_commenced: true,
          is_reversed: false,
          service_starts_at: '2026-11-20T10:00:00Z',
        },
      ],
    })

    expect(screen.queryByRole('button', { name: /reverse vehicle protection/i })).toBeNull()
    expect(
      screen.getByText(
        /vehicle protection cannot be added or removed once the vehicle has been handed over/i,
      ),
    ).toBeInTheDocument()
  })

  it('hides ordinary reversal for a standard product whose service has begun', () => {
    const line = charge({ description: 'GPS Navigation' })
    renderPanel({
      lines: [line],
      optionalProductFacts: [
        {
          line_item_id: line.id,
          lifecycle_class: 'standard',
          rental_is_commenced: true,
          is_reversed: false,
          service_starts_at: '2026-11-20T10:00:00Z',
        },
      ],
    })

    expect(screen.queryByRole('button', { name: /reverse gps navigation/i })).toBeNull()
    expect(
      screen.getByText(
        /this product is committed and cannot be removed after service has started/i,
      ),
    ).toBeInTheDocument()
  })

  it('hides ordinary insurance reversal after commencement even without a catalogue fact', () => {
    const line = charge({ kind: 'insurance', description: 'Protection' })
    renderPanel({ lines: [line], rentalCommenced: true })

    expect(screen.queryByRole('button', { name: /reverse protection/i })).toBeNull()
    expect(screen.getByText(/vehicle protection cannot be added or removed/i)).toBeInTheDocument()
  })

  /*
   * DR-D R4.3. The owner's commercial policy, as the desk experiences it.
   *
   * Until the vehicle actually goes out, every eligible product comes back off
   * again -- protection included, on every pricing basis. The old rule locked
   * the desk out the moment a scheduled collection time slipped past, which on
   * a historical Reserved rental meant the moment the product was sold. These
   * prove the interface now offers exactly what the database will accept.
   */
  it('still offers protection removal while the vehicle has not gone out', () => {
    const line = charge({ kind: 'insurance', description: 'Vehicle Protection' })
    renderPanel({
      lines: [line],
      optionalProductFacts: [
        {
          line_item_id: line.id,
          lifecycle_class: 'full_duration_protection',
          // A historical Reserved rental: the scheduled collection time is long
          // past and the prospective service start is already behind us, but
          // nobody has handed the vehicle over.
          rental_is_commenced: false,
          is_reversed: false,
          service_starts_at: '2026-11-20T10:00:00Z',
        },
      ],
    })

    expect(screen.getByRole('button', { name: /reverse vehicle protection/i })).toBeInTheDocument()
    expect(screen.queryByText(/handed over/i)).toBeNull()
  })

  it.each([
    ['per rental', 'Additional Driver'],
    ['per unit', 'Child Seat'],
    ['per day', 'GPS Navigation'],
  ])('still offers removal of a %s product before handover', (_basis, description) => {
    const line = charge({ description })
    renderPanel({
      lines: [line],
      optionalProductFacts: [
        {
          line_item_id: line.id,
          lifecycle_class: 'standard',
          rental_is_commenced: false,
          is_reversed: false,
          service_starts_at: '2026-11-20T10:00:00Z',
        },
      ],
    })

    expect(
      screen.getByRole('button', { name: new RegExp('reverse ' + description, 'i') }),
    ).toBeInTheDocument()
  })

  it('still offers removal of a prospective product on a rental already out', () => {
    // Handed over, but this product's own service has not started yet, so the
    // server would accept the reversal and the interface must not hide it.
    const line = charge({ description: 'GPS Navigation' })
    renderPanel({
      lines: [line],
      optionalProductFacts: [
        {
          line_item_id: line.id,
          lifecycle_class: 'standard',
          rental_is_commenced: true,
          is_reversed: false,
          service_starts_at: '2099-01-01T10:00:00Z',
        },
      ],
    })

    expect(screen.getByRole('button', { name: /reverse gps navigation/i })).toBeInTheDocument()
  })

  it('fails closed while lifecycle facts for a non-hire charge are loading', () => {
    renderPanel({ optionalProductFactsState: 'loading' })

    expect(screen.queryByRole('button', { name: /reverse valet/i })).toBeNull()
    expect(screen.getByText(/checking product lifecycle eligibility/i)).toBeInTheDocument()
  })

  it('fails closed when lifecycle facts for a non-hire charge cannot be loaded', () => {
    renderPanel({ optionalProductFactsState: 'error' })

    expect(screen.queryByRole('button', { name: /reverse valet/i })).toBeNull()
    expect(screen.getByText(/eligibility could not be checked/i)).toBeInTheDocument()
  })

  it('keeps the original charge on the contract after it is reversed', () => {
    const original = charge()
    const reversal = charge({
      amount_minor: -10_000,
      unit_amount_minor: -10_000,
      description: 'Reversal of Valet',
      reverses_line_item_id: original.id,
      reversal_reason: 'The valet was not carried out.',
    })

    renderPanel({ lines: [original, reversal] })

    // Both figures, because both happened.
    expect(screen.getByText('€100.00')).toBeTruthy()
    expect(screen.getByText('-€100.00')).toBeTruthy()
    expect(screen.getByText('The valet was not carried out.')).toBeTruthy()
    expect(screen.getByText(/net effect on this contract: €0\.00/i)).toBeTruthy()
  })

  it('will not reverse a charge twice', () => {
    const original = charge()
    const reversal = charge({
      amount_minor: -10_000,
      reverses_line_item_id: original.id,
      reversal_reason: 'Charged in error.',
    })

    renderPanel({ lines: [original, reversal] })

    expect(screen.queryByRole('button', { name: /reverse valet/i })).toBeNull()
  })

  it('refuses to post a reversal with no reason', async () => {
    const user = userEvent.setup()
    const { onReverse } = renderPanel()

    await user.click(screen.getByRole('button', { name: /reverse valet/i }))
    await user.click(screen.getByRole('button', { name: /post the reversal/i }))

    expect(screen.getByText(/say why this charge is being reversed/i)).toBeTruthy()
    expect(onReverse).not.toHaveBeenCalled()
  })

  it('shows what the correction does to the money before it is posted', async () => {
    const user = userEvent.setup()
    renderPanel()

    await user.click(screen.getByRole('button', { name: /reverse valet/i }))
    const dialog = screen.getByRole('dialog')

    expect(within(dialog).getByText('€100.00')).toBeTruthy()
    expect(within(dialog).getByText('-€100.00')).toBeTruthy()
    expect(within(dialog).getByText('€0.00')).toBeTruthy()
  })

  it('posts the reversal with the reason the manager typed', async () => {
    const user = userEvent.setup()
    const { onReverse } = renderPanel()

    await user.click(screen.getByRole('button', { name: /reverse valet/i }))
    await user.type(screen.getByRole('textbox'), '  Charged in error.  ')
    await user.click(screen.getByRole('button', { name: /post the reversal/i }))

    expect(onReverse).toHaveBeenCalledWith(expect.any(String), 'Charged in error.')
  })

  it('says so when the database refuses the reversal', async () => {
    const user = userEvent.setup()
    const onReverse = vi.fn().mockRejectedValue(new Error('Only a manager may correct a charge.'))
    renderPanel({ onReverse })

    await user.click(screen.getByRole('button', { name: /reverse valet/i }))
    await user.type(screen.getByRole('textbox'), 'Charged in error.')
    await user.click(screen.getByRole('button', { name: /post the reversal/i }))

    expect(
      await screen.findByText(
        /only a manager with charge-correction access can reverse this charge/i,
      ),
    ).toBeTruthy()
  })

  it('reports a refused delete rather than appearing to have worked', () => {
    renderPanel({ isFinalized: false, error: 'This charge is part of a committed rental.' })

    expect(screen.getByText(/this charge is part of a committed rental/i)).toBeTruthy()
  })
})

/*
 * WP5-UI-01. Reversing a charge that deposit money has been applied to is
 * refused by app.guard_charge_reversal_deposit, and the refusal used to reach
 * the desk as "some of the values entered are not valid" -- after a reason had
 * been written and the button pressed.
 */
describe('a charge that deposit money has been applied to', () => {
  const openReversal = async () => {
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /reverse/i }))
    return user
  }

  it('says so, with the amount, before anything is submitted', async () => {
    renderPanel({ lines: [charge({ deposit_applied_minor: 9_000 })] })
    await openReversal()

    expect(screen.getByText(/cannot be reversed yet/i)).toBeInTheDocument()
    expect(screen.getByText(/€90\.00 of the security deposit/i)).toBeInTheDocument()
  })

  it('names the step that unblocks it', async () => {
    renderPanel({ lines: [charge({ deposit_applied_minor: 9_000 })] })
    await openReversal()

    expect(screen.getByText(/reverse that deduction first/i)).toBeInTheDocument()
  })

  it('will not let the reversal be submitted', async () => {
    // A button whose only outcome is a refusal teaches the desk that the
    // screen is broken rather than that the rule exists.
    renderPanel({ lines: [charge({ deposit_applied_minor: 9_000 })] })
    await openReversal()

    expect(screen.getByRole('button', { name: /post the reversal/i })).toBeDisabled()
  })

  it('leaves an ordinary charge freely reversible', async () => {
    renderPanel({ lines: [charge({ deposit_applied_minor: 0 })] })
    await openReversal()

    expect(screen.queryByText(/cannot be reversed yet/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /post the reversal/i })).toBeEnabled()
  })
})
