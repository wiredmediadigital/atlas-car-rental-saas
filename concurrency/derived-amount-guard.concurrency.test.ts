import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  addCharge,
  seedFixture,
  startWorld,
  subscribeFixture,
  type Fixture,
  type World,
} from './support/world'

let world: World
let fixture: Fixture

beforeAll(async () => {
  world = await startWorld()
  const session = await world.open()
  fixture = await seedFixture(session, 'derived-guard')
  await subscribeFixture(session, fixture.organizationId)
  await session.end()
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

describe('nested-only authorization for rental derived amounts', () => {
  it('denies direct spoofing and accepts payment and credit trigger updates', async () => {
    const session = await world.open()
    await session.asUser(fixture.ownerId)

    await session.query('begin')
    await session.query("select set_config('app.payment_sync', 'on', true)")
    await session.query("select set_config('app.r3_credit_sync', 'on', true)")
    const directError = await session
      .query(
        `update public.rentals
          set amount_paid_minor = 700,
              customer_obligation_credit_minor = 300,
              deposit_held_minor = 500
        where id = $1`,
        [fixture.rentalId],
      )
      .then(
        () => null,
        (error: { code?: string }) => error,
      )
    await session.query('rollback')
    expect(
      directError?.code,
      'the authenticated role is denied table access to derived settlement columns',
    ).toBe('42501')

    // The service role has table privileges, so verify the trigger itself also
    // rejects a caller-set GUC instead of relying on grants as its only guard.
    await session.reset()
    await session.asService()
    await session.query('begin')
    await session.query("select set_config('app.payment_sync', 'on', true)")
    await session.query("select set_config('app.r3_credit_sync', 'on', true)")
    await session.query(
      `update public.rentals
          set amount_paid_minor = 700,
              customer_obligation_credit_minor = 300,
              deposit_held_minor = 500
        where id = $1`,
      [fixture.rentalId],
    )
    await session.query('commit')

    const [afterSpoof] = await session.query<{
      amount_paid_minor: number
      customer_obligation_credit_minor: number
      deposit_held_minor: number
    }>(
      `select amount_paid_minor, customer_obligation_credit_minor, deposit_held_minor
         from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(afterSpoof).toEqual({
      amount_paid_minor: '0',
      customer_obligation_credit_minor: '0',
      deposit_held_minor: '0',
    })

    await session.reset()
    await session.asUser(fixture.ownerId)
    await session.query(
      `select public.rental_record_payment(
         $1, 700, 'inbound'::public.payment_direction,
         'rental_charge'::public.payment_purpose,
         'cash'::public.payment_method, now(), 'DERIVED-GUARD-PAYMENT', null, null
       )`,
      [fixture.rentalId],
    )
    const [afterPayment] = await session.query<{ amount_paid_minor: number }>(
      `select amount_paid_minor from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(afterPayment?.amount_paid_minor).toBe('700')

    await addCharge(session, fixture.organizationId, fixture.rentalId, 1000)
    const [invoice] = await session.query<{ id: string }>(
      `select (public.rental_invoice_issue($1, null)).id`,
      [fixture.rentalId],
    )
    await session.query(
      `select public.rental_credit_note_issue($1, 'Derived guard regression', 200, null)`,
      [invoice!.id],
    )
    const [afterCredit] = await session.query<{ customer_obligation_credit_minor: number }>(
      `select customer_obligation_credit_minor from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(afterCredit?.customer_obligation_credit_minor).toBe('200')

    await session.end()
  })
})
