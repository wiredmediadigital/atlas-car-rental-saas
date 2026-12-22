/** W2-E eligibility guards under independent PostgreSQL sessions. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { seedFixture, startWorld, type Fixture, type Session, type World } from './support/world'

let world: World
let owner: Session
let fixture: Fixture
let managerId: string
let staffId: string
let restrictedCustomerId: string
let dnrCustomerId: string
let driverCustomerId: string

beforeAll(async () => {
  world = await startWorld()
  owner = await world.open()
  fixture = await seedFixture(owner, 'w2-eligibility')

  const users = await owner.query<{
    manager_id: string
    staff_id: string
    restricted_id: string
    dnr_id: string
    driver_id: string
  }>(
    `with manager_user as (
       insert into auth.users (email) values ('w2-manager@concurrency.invalid') returning id
     ), staff_user as (
       insert into auth.users (email) values ('w2-staff@concurrency.invalid') returning id
     ), restricted_customer as (
       insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Restricted', 'Customer') returning id
     ), dnr_customer as (
       insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'DNR', 'Customer') returning id
     ), driver_customer as (
       insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Restricted', 'Driver') returning id
     )
     insert into public.organization_members (organization_id, user_id, role, status)
     select $1, manager_user.id, 'manager'::public.org_role, 'active'::public.member_status from manager_user
     union all select $1, staff_user.id, 'staff'::public.org_role, 'active'::public.member_status from staff_user
     returning (select id from manager_user) as manager_id,
               (select id from staff_user) as staff_id,
               (select id from restricted_customer) as restricted_id,
               (select id from dnr_customer) as dnr_id,
               (select id from driver_customer) as driver_id`,
    [fixture.organizationId],
  )
  managerId = users[0]!.manager_id
  staffId = users[0]!.staff_id
  restrictedCustomerId = users[0]!.restricted_id
  dnrCustomerId = users[0]!.dnr_id
  driverCustomerId = users[0]!.driver_id

  await owner.asUser(fixture.ownerId)
  await owner.query(
    `select public.customer_eligibility_transition($1, 'restricted', 'conduct', 'Approved test restriction')`,
    [restrictedCustomerId],
  )
  await owner.query(
    `select public.customer_eligibility_transition($1, 'do_not_rent', 'safety', 'Approved test DNR')`,
    [dnrCustomerId],
  )
  await owner.query(
    `select public.customer_eligibility_transition($1, 'do_not_rent', 'safety', 'Restricted driver DNR test')`,
    [driverCustomerId],
  )
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

async function createDraftRental(session: Session, customerId: string, suffix: string) {
  const [rental] = await session.query<{ id: string }>(
    `insert into public.rentals (
       organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
       status, deposit_minor, tax_rate_bps, daily_rate_minor
     ) values ($1, $2, $3, '2041-01-01T09:00:00Z'::timestamptz + ($4::int * interval '10 days'),
               '2041-01-04T09:00:00Z'::timestamptz + ($4::int * interval '10 days'),
               'USD', 'draft', 0, 0, 5000) returning id`,
    [fixture.organizationId, fixture.vehicleId, customerId, suffix],
  )
  await session.query(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
     values ($1, $2, $3, 'primary')`,
    [fixture.organizationId, rental!.id, customerId],
  )
  return rental!.id
}

describe('customer eligibility enforcement', () => {
  it('restricts status changes to audited management actions and preserves role boundaries', async () => {
    const staff = await world.open()
    await staff.asUser(staffId)
    await expect(
      staff.query(
        `select public.customer_eligibility_transition($1, 'flagged', 'conduct', 'Flag for test')`,
        [fixture.customerId],
      ),
    ).rejects.toThrow(/Manager access/)
    await expect(
      staff.query(`update public.customers set eligibility_state='restricted' where id=$1`, [
        fixture.customerId,
      ]),
    ).rejects.toThrow()
    await staff.end()

    const manager = await world.open()
    await manager.asUser(managerId)
    const changed = await manager.query<{ eligibility_state: string }>(
      `select eligibility_state::text from public.customer_eligibility_transition($1, 'flagged', 'conduct', 'Flag for review')`,
      [fixture.customerId],
    )
    expect(changed[0]?.eligibility_state).toBe('flagged')
    await expect(
      manager.query(
        `select public.customer_eligibility_transition($1, 'do_not_rent', 'safety', 'Must fail')`,
        [fixture.customerId],
      ),
    ).rejects.toThrow(/Owner or agency admin/)
    await manager.end()
  })

  it('requires one rental-bound manager approval for a Restricted primary customer', async () => {
    const draft = await createDraftRental(owner, restrictedCustomerId, '1')
    await owner.asUser(managerId)
    await owner.query(
      `select public.customer_eligibility_approve_commitment($1, $2, 'Manager approved this test commitment')`,
      [draft, restrictedCustomerId],
    )
    await owner.query(`select public.rental_confirm($1)`, [draft])

    const second = await createDraftRental(owner, restrictedCustomerId, '2')
    await owner.asUser(managerId)
    await expect(owner.query(`select public.rental_confirm($1)`, [second])).rejects.toThrow(
      /Manager approval is required/,
    )
  })

  it('serializes concurrent approvals so only one unconsumed approval exists', async () => {
    const draft = await createDraftRental(owner, restrictedCustomerId, '7')
    const first = await world.open()
    const second = await world.open()
    await Promise.all([first.asUser(managerId), second.asUser(managerId)])
    const results = await Promise.allSettled([
      first.query(
        `select public.customer_eligibility_approve_commitment($1, $2, 'First concurrent review')`,
        [draft, restrictedCustomerId],
      ),
      second.query(
        `select public.customer_eligibility_approve_commitment($1, $2, 'Second concurrent review')`,
        [draft, restrictedCustomerId],
      ),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
    await first.end()
    await second.end()
    await owner.asUser(managerId)
    await owner.query(`select public.rental_confirm($1)`, [draft])
  })

  it('refuses a DNR primary or additional driver without affecting an existing confirmed rental', async () => {
    const newRental = await createDraftRental(owner, dnrCustomerId, '3')
    await owner.asUser(fixture.ownerId)
    await expect(owner.query(`select public.rental_confirm($1)`, [newRental])).rejects.toThrow(
      /Do not rent/,
    )

    const draft = await createDraftRental(owner, fixture.customerId, '4')
    await owner.query(
      `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
       values ($1, $2, $3, 'additional')`,
      [fixture.organizationId, draft, driverCustomerId],
    )
    await expect(owner.query(`select public.rental_confirm($1)`, [draft])).rejects.toThrow(
      /Do not rent/,
    )

    await owner.reset()
    const [existingCustomer] = await owner.query<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Existing', 'Commitment') returning id`,
      [fixture.organizationId],
    )
    await owner.asUser(fixture.ownerId)
    const existingRental = await createDraftRental(owner, existingCustomer!.id, '5')
    await owner.query(`select public.rental_confirm($1)`, [existingRental])
    await owner.query(
      `select public.customer_eligibility_transition($1, 'do_not_rent', 'safety', 'Existing reservation remains intact')`,
      [existingCustomer!.id],
    )
    const [existing] = await owner.query<{ status: string }>(
      `select status::text from public.rentals where id=$1`,
      [existingRental],
    )
    expect(existing?.status).toBe('reserved')
  })

  it('keeps eligibility decisions tenant-scoped and refuses cross-tenant management', async () => {
    await owner.reset()
    const [otherUser] = await owner.query<{ id: string }>(
      `insert into auth.users (email) values ('w2-other-owner@concurrency.invalid') returning id`,
    )
    await owner.asUser(otherUser!.id)
    const [otherOrg] = await owner.query<{ id: string }>(
      `select id from public.create_organization('Other', 'US', 'USD', 'UTC', 'en')`,
    )
    await owner.reset()
    const [otherCustomer] = await owner.query<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name) values ($1, 'Other', 'Customer') returning id`,
      [otherOrg!.id],
    )
    await owner.reset()
    const [protectedCustomer] = await owner.query<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Protected', 'Cross Tenant') returning id`,
      [fixture.organizationId],
    )
    await owner.asUser(otherUser!.id)
    const refusedCrossTenantChange = await owner
      .query(
        `select public.customer_eligibility_transition($1, 'flagged', 'conduct', 'Cross tenant')`,
        [protectedCustomer!.id],
      )
      .then(
        () => null,
        (error: { code?: string }) => error,
      )
    expect(refusedCrossTenantChange?.code).toBe('42501')
    await owner.reset()
    const [targetState] = await owner.query<{ eligibility_state: string }>(
      `select eligibility_state::text from public.customers where id = $1`,
      [protectedCustomer!.id],
    )
    expect(targetState?.eligibility_state).toBe('can_rent')
    const [otherState] = await owner.query<{ eligibility_state: string }>(
      `select eligibility_state::text from public.customers where id = $1`,
      [otherCustomer!.id],
    )
    expect(otherState?.eligibility_state).toBe('can_rent')
  })
})
