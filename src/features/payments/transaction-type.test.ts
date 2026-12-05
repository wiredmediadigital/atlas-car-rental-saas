import { describe, expect, it } from 'vitest'

import {
  classifyTransaction,
  describeTransaction,
  isCashMovement,
  type TransactionShape,
} from './transaction-type'

/**
 * Naming a ledger row by what it is.
 *
 * The risk this guards is a quiet one: a classifier that is merely plausible
 * puts "Payment" on a deposit being applied, and a month's takings come out
 * higher than the bank. So every branch is pinned here, including both legs
 * of a deposit transfer, which are the pair most easily collapsed into one.
 */

function shape(overrides: Partial<TransactionShape> = {}): TransactionShape {
  return { rental_id: null, direction: 'inbound', deposit_transfer_id: null, ...overrides }
}

describe('classifying a ledger row', () => {
  it('calls the outbound leg of a deposit transfer a deposit applied', () => {
    expect(
      classifyTransaction(
        shape({ deposit_transfer_id: 'tr-1', direction: 'outbound', rental_id: 'rent-1' }),
      ),
    ).toBe('deposit_applied')
  })

  it('calls the inbound leg of a deposit transfer a deposit settled', () => {
    expect(
      classifyTransaction(
        shape({ deposit_transfer_id: 'tr-1', direction: 'inbound', rental_id: 'rent-1' }),
      ),
    ).toBe('deposit_settled')
  })

  it('calls money received against no booking money on account', () => {
    expect(classifyTransaction(shape({ rental_id: null, direction: 'inbound' }))).toBe('on_account')
  })

  it('calls money leaving an account with no booking money from the account', () => {
    expect(classifyTransaction(shape({ rental_id: null, direction: 'outbound' }))).toBe(
      'from_account',
    )
  })

  it('calls money received against a booking a payment', () => {
    expect(classifyTransaction(shape({ rental_id: 'rent-1', direction: 'inbound' }))).toBe(
      'payment',
    )
  })

  it('calls money paid out against a booking a refund', () => {
    expect(classifyTransaction(shape({ rental_id: 'rent-1', direction: 'outbound' }))).toBe(
      'refund',
    )
  })

  // A deposit leg still belongs to a booking, so the booking test alone would
  // have claimed it as a payment. The order of the checks is the behaviour.
  it('lets a deposit transfer win over the booking it belongs to', () => {
    expect(
      classifyTransaction(
        shape({ rental_id: 'rent-1', direction: 'inbound', deposit_transfer_id: 'tr-1' }),
      ),
    ).not.toBe('payment')
  })
})

describe('grouping a ledger row', () => {
  it('counts a payment, a refund and money on account as cash that moved', () => {
    expect(isCashMovement('payment')).toBe(true)
    expect(isCashMovement('refund')).toBe(true)
    expect(isCashMovement('on_account')).toBe(true)
  })

  it('counts an account movement and both deposit legs as internal', () => {
    expect(isCashMovement('from_account')).toBe(false)
    expect(isCashMovement('deposit_applied')).toBe(false)
    expect(isCashMovement('deposit_settled')).toBe(false)
  })

  it('describes a row with the label the table will show', () => {
    const described = describeTransaction(
      shape({ rental_id: 'rent-1', direction: 'outbound', deposit_transfer_id: 'tr-1' }),
    )

    expect(described.label).toBe('Deposit applied')
    expect(described.group).toBe('internal')
  })
})
