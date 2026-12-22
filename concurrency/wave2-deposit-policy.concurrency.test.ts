import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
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
  fixture = await seedFixture(session, 'wave2-deposit-policy')
  await subscribeFixture(session, fixture.organizationId)
  await session.end()
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

describe('agency deposit requirement and checkout protection', () => {
  it('enforces a tenant-scoped rental reference for adjustment history', async () => {
    const session = await world.open()
    const [constraint] = await session.query<{ exists: boolean }>(
      `select exists (
         select 1
           from pg_catalog.pg_constraint c
          where c.conrelid = 'public.rental_deposit_requirement_adjustments'::regclass
            and c.conname = 'rental_deposit_adjustment_rental_tenant_fk'
            and c.contype = 'f'
            and c.convalidated
       ) as exists`,
    )
    expect(constraint?.exists).toBe(true)
    await session.end()
  })

  it('includes requirement history in the complete account-closure purge inventory', async () => {
    const session = await world.open()
    const [result] = await session.query<{ listed: boolean; purge_lists_agree: boolean }>(
      `select 'rental_deposit_requirement_adjustments' = any(app.organization_purge_tables()) as listed,
              app.organization_purge_lists_agree() as purge_lists_agree`,
    )
    expect(result).toEqual({ listed: true, purge_lists_agree: true })
    await session.end()
  })

  it('does not backfill existing reservations and freezes the current default on confirmation', async () => {
    const session = await world.open()
    await session.asUser(fixture.ownerId)
    await session.query(
      `update public.organization_settings
          set default_deposit_minor = 15000
        where organization_id = $1`,
      [fixture.organizationId],
    )

    const [existing] = await session.query<{ deposit_minor: string }>(
      `select deposit_minor from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(existing?.deposit_minor).toBe('0')

    await session.reset()
    const [draft] = await session.query<{ id: string; deposit_minor: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
          status, deposit_minor, daily_rate_minor)
       values ($1,$2,$3,'2029-04-01T09:00:00Z','2029-04-03T09:00:00Z','USD',
               'draft',777,5000)
       returning id, deposit_minor`,
      [fixture.organizationId, fixture.vehicleId, fixture.customerId],
    )
    await session.query(
      `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
       values ($1,$2,$3,'primary')`,
      [fixture.organizationId, draft!.id, fixture.customerId],
    )
    expect(draft?.deposit_minor).toBe('777')

    await session.asUser(fixture.ownerId)
    await session.query(`select public.rental_confirm($1)`, [draft!.id])
    const [confirmed] = await session.query<{ deposit_minor: string }>(
      `select deposit_minor from public.rentals where id = $1`,
      [draft!.id],
    )
    expect(confirmed?.deposit_minor).toBe('15000')

    await session.query(
      `update public.organization_settings
          set default_deposit_minor = 25000
        where organization_id = $1`,
      [fixture.organizationId],
    )
    const [stillFrozen] = await session.query<{ deposit_minor: string }>(
      `select deposit_minor from public.rentals where id = $1`,
      [draft!.id],
    )
    expect(stillFrozen?.deposit_minor).toBe('15000')

    await session.reset()
    const [lead] = await session.query<{ id: string }>(
      `insert into public.booking_leads
         (organization_id, vehicle_id, reference, starts_at, ends_at, full_name, email,
          phone, phone_country_code, phone_e164,
          currency, daily_rate_minor, billable_days, quoted_total_minor)
       values ($1,$2,'W2-LEAD-001','2029-06-01T09:00:00Z','2029-06-03T09:00:00Z',
               'Deposit Policy Lead','lead@concurrency.invalid','2025550101','US','+12025550101',
               'USD',5000,2,10000)
       returning id`,
      [fixture.organizationId, fixture.vehicleId],
    )
    await session.asUser(fixture.ownerId)
    const [converted] = await session.query<{ rental_id: string }>(
      `select rental_id from public.convert_booking_lead($1, '{}'::jsonb)`,
      [lead!.id],
    )
    const [convertedRental] = await session.query<{ deposit_minor: string }>(
      `select deposit_minor from public.rentals where id = $1`,
      [converted!.rental_id],
    )
    expect(convertedRental?.deposit_minor).toBe('25000')
    await session.end()
  })

  it('supports an explicit reasoned waiver on a reserved rental', async () => {
    const session = await world.open()
    await session.reset()
    const [rental] = await session.query<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
          status, deposit_minor, daily_rate_minor)
       values ($1,$2,$3,'2029-07-01T09:00:00Z','2029-07-02T09:00:00Z','USD',
               'reserved',0,5000)
       returning id`,
      [fixture.organizationId, fixture.vehicleId, fixture.customerId],
    )
    await session.asUser(fixture.ownerId)
    await session.query(
      `select public.rental_adjust_deposit_requirement($1, 0, 'Approved waiver', true)`,
      [rental!.id],
    )
    await session.reset()
    const [waiver] = await session.query<{
      adjustment_kind: string
      required_minor: string
      reason: string
      actor_id: string
      consumed_at: string | null
    }>(
      `select adjustment_kind, required_minor, reason, actor_id, consumed_at
         from public.rental_deposit_requirement_adjustments
        where rental_id = $1`,
      [rental!.id],
    )
    expect(waiver).toMatchObject({
      adjustment_kind: 'waive',
      required_minor: '0',
      reason: 'Approved waiver',
      actor_id: fixture.ownerId,
    })
    expect(waiver?.consumed_at).not.toBeNull()
    await session.end()
  })

  it('blocks direct edits, records a reasoned manager adjustment, and enforces the requirement before checkout', async () => {
    const session = await world.open()

    const [staff] = await session.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data)
       values ('wave2-deposit-staff@concurrency.invalid', '{"full_name":"Deposit Staff"}')
       returning id`,
    )
    await session.query(
      `insert into public.organization_members (organization_id, user_id, role, status)
       values ($1,$2,'staff','active')`,
      [fixture.organizationId, staff!.id],
    )
    await session.asUser(staff!.id)
    const staffAdjustment = await session
      .query(`select public.rental_adjust_deposit_requirement($1, 18000, 'Staff attempt', false)`, [
        fixture.rentalId,
      ])
      .then(
        () => null,
        (error: { code?: string }) => error,
      )
    expect(staffAdjustment?.code).toBe('42501')

    await session.reset()
    const [otherUser] = await session.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data)
       values ('wave2-deposit-other@concurrency.invalid', '{"full_name":"Other Owner"}')
       returning id`,
    )
    await session.asUser(otherUser!.id)
    await session.query(
      `select * from public.create_organization('Other Deposit Agency', 'US', 'USD', 'UTC', 'en')`,
    )
    const wrongTenant = await session
      .query(
        `select public.rental_adjust_deposit_requirement($1, 18000, 'Other tenant attempt', false)`,
        [fixture.rentalId],
      )
      .then(
        () => null,
        (error: { code?: string }) => error,
      )
    expect(wrongTenant?.code).toBe('42501')

    await session.asUser(fixture.ownerId)

    // The existing fixture was a reservation before the default was changed;
    // this is a supported manager amendment, not a default refresh.
    await session.query(
      `select public.rental_adjust_deposit_requirement($1, 18000, 'Approved deposit adjustment', false)`,
      [fixture.rentalId],
    )
    await session.reset()
    const [audit] = await session.query<{
      previous_minor: string
      required_minor: string
      adjustment_kind: string
      actor_id: string
      consumed_at: string | null
    }>(
      `select previous_minor, required_minor, adjustment_kind, actor_id, consumed_at
         from public.rental_deposit_requirement_adjustments
        where rental_id = $1`,
      [fixture.rentalId],
    )
    expect(audit).toMatchObject({
      previous_minor: '0',
      required_minor: '18000',
      adjustment_kind: 'adjust',
      actor_id: fixture.ownerId,
    })
    expect(audit?.consumed_at).not.toBeNull()

    await session.reset()
    await session.asService()
    const directWrite = await session
      .query(`update public.rentals set deposit_minor = 19000 where id = $1`, [fixture.rentalId])
      .then(
        () => null,
        (error: { code?: string }) => error,
      )
    expect(directWrite?.code).toBe('42501')

    await session.reset()
    await session.asUser(fixture.ownerId)
    const refusedCheckout = await session
      .query(
        `select public.rental_check_out($1, 0, 60::smallint, null, '2029-03-01T09:00:00Z'::timestamptz)`,
        [fixture.rentalId],
      )
      .then(
        () => null,
        (error: { code?: string }) => error,
      )
    expect(refusedCheckout?.code).toBe('23514')

    const [unchanged] = await session.query<{ status: string; deposit_held_minor: string }>(
      `select status, deposit_held_minor from public.rentals where id = $1`,
      [fixture.rentalId],
    )
    expect(unchanged).toEqual({ status: 'reserved', deposit_held_minor: '0' })

    await session.query(
      `select public.rental_record_payment(
         $1, 18000, 'inbound'::public.payment_direction,
         'deposit'::public.payment_purpose, 'cash'::public.payment_method,
         now(), 'W2-DEPOSIT-001', null, null
       )`,
      [fixture.rentalId],
    )

    // The deposit position is authoritative and does not treat held money as
    // available once it has been promised for return.
    const [release] = await session.query<{ id: string }>(
      `select (public.rental_authorize_deposit_release($1, 100, 'Accepted return')).id`,
      [fixture.rentalId],
    )
    const unavailableCheckout = await session
      .query(
        `select public.rental_check_out($1, 0, 60::smallint, null, '2029-03-01T09:00:00Z'::timestamptz)`,
        [fixture.rentalId],
      )
      .then(
        () => null,
        (error: { code?: string }) => error,
      )
    expect(unavailableCheckout?.code).toBe('23514')

    await session.query(
      `select public.rental_cancel_deposit_release($1, 'Release cancelled for handover')`,
      [release!.id],
    )
    await session.query(
      `select public.rental_check_out($1, 0, 60::smallint, null, '2029-03-01T09:00:00Z'::timestamptz)`,
      [fixture.rentalId],
    )

    const afterCheckout = await session
      .query(`select public.rental_adjust_deposit_requirement($1, 12000, 'Too late', false)`, [
        fixture.rentalId,
      ])
      .then(
        () => null,
        (error: { code?: string }) => error,
      )
    expect(afterCheckout?.code).toBe('23514')
    await session.end()
  })

  it('serializes checkout with a concurrently authorized deposit release', async () => {
    const holder = await world.open()
    const checkout = await world.open()
    const watcher = await world.open()

    await holder.reset()
    const [concurrentRental] = await holder.query<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
          status, deposit_minor, daily_rate_minor)
       values ($1,$2,$3,'2029-05-01T09:00:00Z','2029-05-02T09:00:00Z','USD',
               'reserved',0,5000)
       returning id`,
      [fixture.organizationId, fixture.vehicleId, fixture.customerId],
    )
    await holder.asUser(fixture.ownerId)
    await holder.query(
      `select public.rental_adjust_deposit_requirement(
         $1, 20000, 'Concurrent release setup', false
       )`,
      [concurrentRental!.id],
    )
    await holder.query(
      `select public.rental_record_payment(
         $1, 25000, 'inbound'::public.payment_direction,
         'deposit'::public.payment_purpose, 'cash'::public.payment_method,
         now(), 'W2-DEPOSIT-CONCURRENT', null, null
       )`,
      [concurrentRental!.id],
    )

    await holder.query('begin')
    const [release] = await holder.query<{ id: string }>(
      `select (public.rental_authorize_deposit_release($1, 10000, 'Concurrent release')).id`,
      [concurrentRental!.id],
    )

    await checkout.asUser(fixture.ownerId)
    let checkoutOutcome: { error?: { code?: string; message?: string }; success?: true } | undefined
    const checkoutResult = checkout
      .query(
        `select public.rental_check_out($1, 0, 60::smallint, null, '2029-05-01T09:00:00Z'::timestamptz)`,
        [concurrentRental!.id],
      )
      .then(
        () => {
          checkoutOutcome = { success: true }
          return null
        },
        (error: { code?: string; message?: string }) => {
          checkoutOutcome = { error }
          return error
        },
      )
    await new Promise((resolve) => setTimeout(resolve, 50))
    if (checkoutOutcome) {
      const detail = checkoutOutcome.error
        ? `${checkoutOutcome.error.code ?? 'error'}: ${checkoutOutcome.error.message ?? 'request refused'}`
        : 'success'
      throw new Error(`Checkout completed before the release transaction committed (${detail}).`)
    }
    await world.waitUntilBlocked(watcher, checkout.pid)
    await holder.query('commit')

    const failure = await checkoutResult
    expect(failure?.code).toBe('23514')
    const [state] = await checkout.query<{ status: string }>(
      `select status from public.rentals where id = $1`,
      [concurrentRental!.id],
    )
    expect(state?.status).toBe('reserved')

    await checkout.query(`select public.rental_cancel_deposit_release($1, 'Release cancelled')`, [
      release!.id,
    ])
    await holder.end()
    await checkout.end()
    await watcher.end()
  })
})
