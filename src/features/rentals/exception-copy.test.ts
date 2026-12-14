import { describe, expect, it } from 'vitest'

import {
  CANCELLATION_FEE_DIALOG_DESCRIPTION,
  cancellationFeeSummary,
  feeAdjustmentLabel,
  noShowFeeSummary,
} from './exception-copy'

describe('cancellation and no-show fee copy', () => {
  it('explains how an excess payment is handled after a cancellation fee', () => {
    expect(CANCELLATION_FEE_DIALOG_DESCRIPTION).toBe(
      "The cancellation fee is charged to the customer's account. Any payment exceeding the fee remains as customer credit, which can be refunded or retained on account.",
    )
  })

  it.each([
    [0, 0, 'No cancellation fee applies.'],
    [
      10_000,
      0,
      'Cancellation fee: $100.00. No payment has been received. $100.00 remains outstanding.',
    ],
    [
      10_000,
      4_000,
      'Cancellation fee: $100.00. Customer paid: $40.00. $60.00 remains outstanding.',
    ],
    [
      10_000,
      10_000,
      "Cancellation fee: $100.00. The fee is fully covered by the customer's payment.",
    ],
    [
      10_000,
      24_000,
      'Cancellation fee: $100.00. Customer paid: $240.00. $140.00 remains as customer credit.',
    ],
  ] as const)(
    'describes a cancellation fee without saying money was kept: %s paid %s',
    (fee, paid, copy) => {
      expect(cancellationFeeSummary(fee, paid, 'USD')).toBe(copy)
    },
  )

  it('describes an unpaid no-show as a charge that remains outstanding', () => {
    expect(noShowFeeSummary(10_000, 0, 'USD')).toBe(
      'No-show fee: $100.00. No payment has been received. $100.00 remains outstanding.',
    )
  })

  it.each([
    [
      0,
      10_998,
      'Cancellation fee: $100.00. No payment has been received. $109.98 remains outstanding.',
    ],
    [4_000, 6_998, 'Cancellation fee: $100.00. Customer paid: $40.00. $69.98 remains outstanding.'],
    [12_000, 0, "No-show fee: $100.00. The fee is fully covered by the customer's payment."],
    [
      14_000,
      -2_000,
      'No-show fee: $100.00. Customer paid: $140.00. $20.00 remains as customer credit.',
    ],
  ] as const)(
    'uses recorded settlement balance for taxed/settled exceptions',
    (paid, due, expected) => {
      const result = expected.startsWith('Cancellation')
        ? cancellationFeeSummary(10_000, paid, 'USD', due)
        : noShowFeeSummary(10_000, paid, 'USD', due)
      expect(result).toBe(expected)
    },
  )

  it('uses fee terminology for both adjustment actions', () => {
    expect(feeAdjustmentLabel('cancellation', true)).toBe('Change cancellation fee')
    expect(feeAdjustmentLabel('cancellation', false)).toBe('Set cancellation fee')
    expect(feeAdjustmentLabel('no_show', true)).toBe('Change no-show fee')
    expect(feeAdjustmentLabel('no_show', false)).toBe('Set no-show fee')
  })
})
