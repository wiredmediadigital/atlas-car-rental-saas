// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let managerId: string
let staffId: string
let adminId: string
let vehicleId: string
let customerId: string

async function customer(firstName: string) {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, $2, 'Eligibility') returning id`,
    [organizationId, firstName],
  )
  return row!.id
}

async function draft(customerId: string, suffix: string) {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status, daily_rate_minor, deposit_minor)
     values ($1, $2, $3, ('2041-01-01T09:00:00Z'::timestamptz + ($4::int * interval '10 days')),
                    ('2041-01-04T09:00:00Z'::timestamptz + ($4::int * interval '10 days')),
             'USD', 'draft', 5000, 0) returning id`,
    [organizationId, vehicleId, customerId, suffix],
  )
  await db.sql(
    `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
     values ($1, $2, $3, 'primary')`,
    [organizationId, row!.id, customerId],
  )
  return row!.id
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'owner@eligibility.test',
    organizationName: 'Eligibility Agency',
    currency: 'USD',
    timeZone: 'America/New_York',
  })
  if (!owner.organizationId) throw new Error('Eligibility test agency was not created')
  ownerId = owner.userId
  organizationId = owner.organizationId
  const manager = await signUp(db, { email: 'manager@eligibility.test' })
  const staff = await signUp(db, { email: 'staff@eligibility.test' })
  const admin = await signUp(db, { email: 'admin@eligibility.test' })
  managerId = manager.userId
  staffId = staff.userId
  adminId = admin.userId
  await addMember(db, organizationId, managerId, 'manager')
  await addMember(db, organizationId, staffId, 'staff')
  await addMember(db, organizationId, adminId, 'admin')
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency)
     values ($1, 'Eligibility', 'Test', 'ELIG-1', 'USD') returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
  customerId = await customer('Primary')
}, 180_000)

afterAll(async () => {
  await db?.close()
})

describe('W2-E customer eligibility', () => {
  it('defaults historical and new customers to Can rent without changing existing records', async () => {
    const [row] = await db.sql<{ eligibility_state: string }>(
      `select eligibility_state::text from public.customers where id=$1`,
      [customerId],
    )
    expect(row?.eligibility_state).toBe('can_rent')
  })

  it('does not permit direct customer INSERT to create Restricted or Do not rent state', async () => {
    await db.expectRejection(
      () =>
        db.asUser(staffId, (session) =>
          session.sql(
            `insert into public.customers (organization_id, first_name, last_name, eligibility_state)
             values ($1, 'Direct', 'Restricted', 'restricted')`,
            [organizationId],
          ),
        ),
      /permission denied for table customers|only be changed through the audited management action/i,
    )
  })

  it('allows a Flagged customer to confirm normally and blocks direct reserved insertion for DNR', async () => {
    const flaggedCustomerId = await customer('Flagged')
    await db.asUser(managerId, (session) =>
      session.sql(
        `select public.customer_eligibility_transition($1, 'flagged', 'conduct', 'Warning only')`,
        [flaggedCustomerId],
      ),
    )
    const flaggedRental = await draft(flaggedCustomerId, '7')
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [flaggedRental]),
    )
    const [confirmed] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id=$1`,
      [flaggedRental],
    )
    expect(confirmed?.status).toBe('reserved')

    const [directDnr] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Direct', 'DNR') returning id`,
      [organizationId],
    )
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.customer_eligibility_transition($1, 'do_not_rent', 'safety', 'Direct insert denial')`,
        [directDnr!.id],
      ),
    )
    await db.expectRejection(
      () =>
        db.sql(
          `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status, daily_rate_minor, deposit_minor)
       values ($1, $2, $3, '2044-01-01T09:00:00Z', '2044-01-04T09:00:00Z', 'USD', 'reserved', 5000, 0)`,
          [organizationId, vehicleId, directDnr!.id],
        ),
      /Do not rent/,
    )
  })

  it('enforces manager, owner and admin state-transition authority and records management-only reasons', async () => {
    await db.expectRejection(
      () =>
        db.asUser(staffId, (session) =>
          session.sql(
            `select public.customer_eligibility_transition($1, 'flagged', 'conduct', 'Staff must be refused')`,
            [customerId],
          ),
        ),
      /Manager access/,
    )
    await db.expectRejection(() =>
      db.asUser(staffId, (session) =>
        session.sql(`update public.customers set eligibility_state='restricted' where id=$1`, [
          customerId,
        ]),
      ),
    )
    await db.asUser(managerId, (session) =>
      session.sql(
        `select public.customer_eligibility_transition($1, 'restricted', 'conduct', 'Manager restriction', 'Confidential management explanation')`,
        [customerId],
      ),
    )
    await db.expectRejection(
      () =>
        db.asUser(managerId, (session) =>
          session.sql(
            `select public.customer_eligibility_transition($1, 'do_not_rent', 'safety', 'Manager cannot set DNR')`,
            [customerId],
          ),
        ),
      /Owner or agency admin/,
    )
    const staffEvents = await db.asUser(staffId, (session) =>
      session.sql(
        `select reason, confidential_explanation from public.customer_eligibility_events`,
      ),
    )
    expect(staffEvents).toHaveLength(0)
    const managementEvents = await db.asUser(managerId, (session) =>
      session.sql<{ reason: string; confidential_explanation: string }>(
        `select reason, confidential_explanation from public.customer_eligibility_events where customer_id=$1`,
        [customerId],
      ),
    )
    expect(managementEvents).toEqual([
      {
        reason: 'Manager restriction',
        confidential_explanation: 'Confidential management explanation',
      },
    ])
  })

  it('requires and consumes a manager approval bound to one Restricted rental', async () => {
    const rentalId = await draft(customerId, '1')
    await db.expectRejection(
      () =>
        db.asUser(staffId, (session) =>
          session.sql(`select public.rental_confirm($1)`, [rentalId]),
        ),
      /Manager approval is required/,
    )
    await db.asUser(managerId, (session) =>
      session.sql(
        `select public.customer_eligibility_approve_commitment($1, $2, 'Approved this individual rental')`,
        [rentalId, customerId],
      ),
    )
    await db.expectRejection(
      () =>
        db.asUser(managerId, (session) =>
          session.sql(
            `select public.customer_eligibility_approve_commitment($1, $2, 'Duplicate approval')`,
            [rentalId, customerId],
          ),
        ),
      /already recorded/,
    )
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [rentalId]),
    )
    const [rental] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id=$1`,
      [rentalId],
    )
    expect(rental?.status).toBe('reserved')

    const secondRental = await draft(customerId, '2')
    await db.expectRejection(
      () =>
        db.asUser(managerId, (session) =>
          session.sql(`select public.rental_confirm($1)`, [secondRental]),
        ),
      /Manager approval is required/,
    )
  })

  it('refuses DNR at confirmation and on additional-driver assignment without cancelling an existing reservation', async () => {
    const doNotRentCustomerId = await customer('DNR')
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.customer_eligibility_transition($1, 'do_not_rent', 'safety', 'Authorized DNR test')`,
        [doNotRentCustomerId],
      ),
    )
    const dnrRental = await draft(doNotRentCustomerId, '3')
    await db.expectRejection(
      () =>
        db.asUser(staffId, (session) =>
          session.sql(`select public.rental_confirm($1)`, [dnrRental]),
        ),
      /Do not rent/,
    )

    const eligiblePrimaryId = await customer('Eligible primary')
    const additionalDriverRental = await draft(eligiblePrimaryId, '4')
    await db.sql(
      `insert into public.rental_drivers (organization_id, rental_id, customer_id, driver_role)
       values ($1, $2, $3, 'additional')`,
      [organizationId, additionalDriverRental, doNotRentCustomerId],
    )
    await db.expectRejection(
      () =>
        db.asUser(staffId, (session) =>
          session.sql(`select public.rental_confirm($1)`, [additionalDriverRental]),
        ),
      /Do not rent/,
    )

    const existingCustomerId = await customer('Existing')
    const existingRental = await draft(existingCustomerId, '5')
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [existingRental]),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.customer_eligibility_transition($1, 'do_not_rent', 'safety', 'Preserve existing reservation')`,
        [existingCustomerId],
      ),
    )
    const [unchanged] = await db.sql<{ status: string }>(
      `select status::text from public.rentals where id=$1`,
      [existingRental],
    )
    expect(unchanged?.status).toBe('reserved')
  })

  it('does not block checkout of an existing reservation after a one-time approval or later DNR transition', async () => {
    const restrictedCustomerId = await customer('Approved before checkout')
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.customer_eligibility_transition($1, 'restricted', 'conduct', 'Review before confirmation')`,
        [restrictedCustomerId],
      ),
    )
    const restrictedRental = await draft(restrictedCustomerId, '8')
    await db.asUser(managerId, (session) =>
      session.sql(
        `select public.customer_eligibility_approve_commitment($1, $2, 'Approved the original commitment')`,
        [restrictedRental, restrictedCustomerId],
      ),
    )
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [restrictedRental]),
    )
    const [restrictedSchedule] = await db.sql<{ starts_at: string }>(
      `select starts_at from public.rentals where id=$1`,
      [restrictedRental],
    )
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, $2::timestamptz)`, [
        restrictedRental,
        restrictedSchedule!.starts_at,
      ]),
    )

    const existingCustomerId = await customer('DNR after confirmation')
    const existingRental = await draft(existingCustomerId, '9')
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [existingRental]),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.customer_eligibility_transition($1, 'do_not_rent', 'safety', 'Preserve the confirmed obligation')`,
        [existingCustomerId],
      ),
    )
    const [existingSchedule] = await db.sql<{ starts_at: string }>(
      `select starts_at from public.rentals where id=$1`,
      [existingRental],
    )
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, $2::timestamptz)`, [
        existingRental,
        existingSchedule!.starts_at,
      ]),
    )
  })

  it('does not permit a customer or approval from another tenant to satisfy this agency gate', async () => {
    const otherOwner = await signUp(db, {
      email: 'other-owner@eligibility.test',
      organizationName: 'Other Eligibility Agency',
      currency: 'USD',
      timeZone: 'America/Chicago',
    })
    const otherCustomer = await db.asServiceRole(otherOwner.userId, async (session) => {
      const [row] = await session.sql<{ id: string }>(
        `select (public.customer_create_with_phone_identity(
           $1, true, $2, $3::jsonb, '[]'::jsonb
         )).id`,
        [
          otherOwner.userId,
          otherOwner.organizationId,
          JSON.stringify({
            customer_type: 'individual',
            first_name: 'Other',
            last_name: 'Customer',
            phone: '+1 312 555 0101',
            phone_country_code: 'US',
            phone_e164: '+13125550101',
          }),
        ],
      )
      return row!.id
    })
    const rentalId = await draft(customerId, '6')
    await db.expectRejection(
      () =>
        db.asUser(managerId, (session) =>
          session.sql(
            `select public.customer_eligibility_approve_commitment($1, $2, 'Cross tenant')`,
            [rentalId, otherCustomer],
          ),
        ),
      /Customer not found/,
    )

    const [otherVehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles (organization_id, make, model, registration_plate, currency)
       values ($1, 'Other', 'Incident vehicle', 'ELIG-OTHER', 'USD') returning id`,
      [otherOwner.organizationId],
    )
    const [otherIncident] = await db.sql<{ id: string }>(
      `insert into public.incidents (organization_id, vehicle_id, incident_type, description, reported_by)
       values ($1, $2, 'other', 'Other agency incident', $3) returning id`,
      [otherOwner.organizationId, otherVehicle!.id, otherOwner.userId],
    )
    await db.expectRejection(
      () =>
        db.asUser(managerId, (session) =>
          session.sql(
            `select public.customer_eligibility_transition($1, 'flagged', 'incident', 'Cross tenant incident reference', null, null, $2)`,
            [customerId, otherIncident!.id],
          ),
        ),
      /Related incident not found in this agency/,
    )
  })

  it('keeps customers with eligibility audit history out of hard delete affordances', async () => {
    const historyCustomerId = await customer('Audited')
    await db.asUser(managerId, (session) =>
      session.sql(
        `select public.customer_eligibility_transition($1, 'flagged', 'conduct', 'Retain the audit history')`,
        [historyCustomerId],
      ),
    )
    const [usage] = await db.asUser(staffId, (session) =>
      session.sql<{ can_delete: boolean }>(`select can_delete from public.customer_usage($1)`, [
        historyCustomerId,
      ]),
    )
    expect(usage?.can_delete).toBe(false)
    await db.expectRejection(
      () =>
        db.asUser(adminId, (session) =>
          session.sql(`delete from public.customers where id=$1`, [historyCustomerId]),
        ),
      /eligibility record/,
    )
  })
})
