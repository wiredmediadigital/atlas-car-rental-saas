import { describe, expect, it } from 'vitest'

import { convertBookingLeadArgs, overlappingLeadIds, type Lead } from './api'

let counter = 0

function lead(overrides: Partial<Lead> = {}): Lead {
  counter += 1
  return {
    id: `lead-${counter}`,
    reference: `REQ-0000000${counter}`,
    status: 'new',
    vehicleId: 'veh-1',
    vehicleLabel: 'Renault Clio',
    startsAt: '2027-05-01T09:00:00Z',
    endsAt: '2027-05-05T09:00:00Z',
    fullName: 'Someone Asking',
    email: 'asking@example.test',
    phone: null,
    note: null,
    currency: 'EUR',
    dailyRateMinor: 4500,
    billableDays: 4,
    quotedTotalMinor: 18000,
    convertedRentalId: null,
    createdAt: '2027-04-01T09:00:00Z',
    ...overrides,
  }
}

describe('flagging two people asking for the same car', () => {
  it('flags two live leads on the same vehicle with overlapping dates', () => {
    // Neither holds the car. Both look equally answerable in the queue until
    // somebody converts one and the other becomes an apology.
    const first = lead()
    const second = lead({ startsAt: '2027-05-03T09:00:00Z', endsAt: '2027-05-08T09:00:00Z' })
    expect(overlappingLeadIds([first, second])).toEqual(new Set([first.id, second.id]))
  })

  it('flags a lead wholly inside another', () => {
    const outer = lead()
    const inner = lead({ startsAt: '2027-05-02T09:00:00Z', endsAt: '2027-05-03T09:00:00Z' })
    expect(overlappingLeadIds([outer, inner])).toEqual(new Set([outer.id, inner.id]))
  })

  it('does not flag leads on the same vehicle with separate dates', () => {
    const first = lead()
    const second = lead({ startsAt: '2027-06-01T09:00:00Z', endsAt: '2027-06-04T09:00:00Z' })
    expect(overlappingLeadIds([first, second]).size).toBe(0)
  })

  it('does not flag a hire that starts exactly as another ends', () => {
    // The back-to-back booking the exclusion constraint already allows.
    const first = lead()
    const second = lead({ startsAt: '2027-05-05T09:00:00Z', endsAt: '2027-05-08T09:00:00Z' })
    expect(overlappingLeadIds([first, second]).size).toBe(0)
  })

  it('does not flag overlapping dates on different vehicles', () => {
    const first = lead()
    const second = lead({ vehicleId: 'veh-2' })
    expect(overlappingLeadIds([first, second]).size).toBe(0)
  })

  it('does not flag a converted lead against a new one', () => {
    // The converted one no longer claims the car -- a rental does, and the
    // conversion dialog re-checks that. Counting it would flag every new
    // request against its own vehicle's history.
    const converted = lead({ status: 'converted', convertedRentalId: 'rental-1' })
    const fresh = lead()
    expect(overlappingLeadIds([converted, fresh]).size).toBe(0)
  })

  it('does not flag a declined or lapsed lead', () => {
    for (const status of ['declined', 'lapsed'] as const) {
      const dead = lead({ status })
      const fresh = lead()
      expect(overlappingLeadIds([dead, fresh]).size).toBe(0)
    }
  })

  it('flags all three when three people want the same car', () => {
    const first = lead()
    const second = lead({ startsAt: '2027-05-02T09:00:00Z', endsAt: '2027-05-06T09:00:00Z' })
    const third = lead({ startsAt: '2027-05-04T09:00:00Z', endsAt: '2027-05-09T09:00:00Z' })
    expect(overlappingLeadIds([first, second, third])).toEqual(
      new Set([first.id, second.id, third.id]),
    )
  })

  it('finds nothing in an empty queue or a queue of one', () => {
    expect(overlappingLeadIds([]).size).toBe(0)
    expect(overlappingLeadIds([lead()]).size).toBe(0)
  })
})

/**
 * W2-F. public.convert_booking_lead has three overloads and PostgREST picks
 * between them by the SET OF ARGUMENT NAMES in the body. An argument set that
 * matches none of them is a PGRST202 at the counter, with a booking request in
 * hand — so the only question these cases ask is whether every set this can
 * emit is one the database actually has.
 */
describe('the argument set sent to convert_booking_lead', () => {
  const OVERLOADS: readonly (readonly string[])[] = [
    ['p_lead_id', 'p_customer_overrides'],
    ['p_lead_id', 'p_customer_overrides', 'p_base_tax_ids'],
    [
      'p_lead_id',
      'p_customer_overrides',
      'p_base_tax_ids',
      'p_existing_customer_id',
      'p_restricted_approval_reason',
    ],
  ]

  const matchesAnOverload = (args: Record<string, unknown>) =>
    OVERLOADS.some(
      (overload) =>
        overload.length === Object.keys(args).length && overload.every((name) => name in args),
    )

  it('names a real overload for every combination a caller can produce', () => {
    const taxChoices = [undefined, null, [], ['tax-1'], ['tax-1', 'tax-2']] as const
    const optionChoices = [
      {},
      { existingCustomerId: 'customer-1' },
      { restrictedApprovalReason: 'Reviewed by the duty manager' },
      { existingCustomerId: 'customer-1', restrictedApprovalReason: 'Reviewed' },
      { existingCustomerId: null, restrictedApprovalReason: null },
    ]

    for (const taxIds of taxChoices) {
      for (const options of optionChoices) {
        const args = convertBookingLeadArgs('lead-1', {}, taxIds, options)
        expect(matchesAnOverload(args), JSON.stringify({ taxIds, options, args })).toBe(true)
      }
    }
  })

  it('uses the short overload only when there is nothing else to say', () => {
    expect(Object.keys(convertBookingLeadArgs('lead-1', {}, undefined, {}))).toEqual([
      'p_lead_id',
      'p_customer_overrides',
    ])
  })

  it('never drops a chosen customer to reach a shorter overload', () => {
    /*
     * The failure this guards is worse than the PGRST202 it replaces: an
     * ignored p_existing_customer_id creates a SECOND customer record for a
     * person the desk had just picked off the list.
     */
    const args = convertBookingLeadArgs('lead-1', {}, undefined, {
      existingCustomerId: 'customer-1',
    })

    expect(args.p_existing_customer_id).toBe('customer-1')
    expect('p_base_tax_ids' in args).toBe(true)
    expect(args.p_base_tax_ids).toBeNull()
  })

  it('keeps the selected taxes exactly as the caller gave them', () => {
    expect(convertBookingLeadArgs('lead-1', {}, ['tax-1', 'tax-2'], {}).p_base_tax_ids).toEqual([
      'tax-1',
      'tax-2',
    ])
    expect(convertBookingLeadArgs('lead-1', {}, null, {}).p_base_tax_ids).toEqual([])
  })

  it('passes the identity decisions through untouched', () => {
    const overrides = {
      first_name: 'Amina',
      identity_decisions: [
        { matched_customer_id: 'customer-9', match_kind: 'phone' as const, reason: 'Her sister' },
      ],
    }

    expect(convertBookingLeadArgs('lead-1', overrides, ['tax-1'], {}).p_customer_overrides).toBe(
      overrides,
    )
  })
})
