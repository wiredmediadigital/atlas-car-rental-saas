// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let vehicleId: string
let customerId: string
let driverId: string
let vatId: string
let localId: string

async function createRental(taxes: string[] = [vatId, localId]): Promise<string> {
  const rows = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select id from public.rental_create_taxed(
         $1, $2, $3, '2038-01-01 09:00+00', '2038-01-03 09:00+00', 2,
         $4::uuid[], '{}', null, null, null, 0, 'daily', 5000, 0, 0, 0, null,
         '[]'::jsonb, false, gen_random_uuid()
       )`,
      [vehicleId, customerId, driverId, taxes],
    ),
  )
  return rows[0]!.id
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'mp026-dr-b2-owner@example.test',
    fullName: 'B2 Owner',
    organizationName: 'B2 Agency',
    currency: 'EUR',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'B2', 'Test', 'B2-001', 'EUR', 5000) returning id`,
    [organizationId],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Synthetic', 'Customer') returning id`,
    [organizationId],
  )
  const [driver] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Synthetic', 'Driver') returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
  customerId = customer!.id
  driverId = driver!.id

  const [vat] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, 'vat', 'VAT', 99750, 'VAT-B2') as id`,
      [organizationId],
    ),
  )
  const [local] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, 'local', 'Local tax', 50000, 'LOCAL-B2') as id`,
      [organizationId],
    ),
  )
  vatId = vat!.id
  localId = local!.id
}, 120_000)

afterAll(async () => {
  await db?.close()
})

describe('MP-026 DR-B2 charge-level tax integration', () => {
  it('posts independent server-calculated components for base and extras', async () => {
    const rentalId = await createRental()
    const [before] = await db.sql<{
      total_minor: number
      tax_minor: number
      tax_contract_v2: boolean
    }>(`select total_minor, tax_minor, tax_contract_v2 from public.rentals where id = $1`, [
      rentalId,
    ])
    expect(before).toMatchObject({ total_minor: 11498, tax_minor: 1498, tax_contract_v2: true })

    const snapshots = await db.sql<{
      tax_id: string
      tax_minor: number
      taxable_base_minor: number
    }>(
      `select tax_id, tax_minor, taxable_base_minor
         from public.rental_line_item_tax_snapshots s
         join public.rental_line_items l on l.id = s.rental_line_item_id
        where l.rental_id = $1 order by component_order`,
      [rentalId],
    )
    expect(snapshots).toHaveLength(2)
    expect(snapshots.map((row) => row.tax_minor)).toEqual([998, 500])
    expect(snapshots.every((row) => row.taxable_base_minor === 10000)).toBe(true)

    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_charge($1, 'other', 'Selective extra', 1, 5000, true, $2::uuid[], 1)`,
        [rentalId, [vatId]],
      ),
    )
    const [after] = await db.sql<{ total_minor: number; tax_minor: number }>(
      `select total_minor, tax_minor from public.rentals where id = $1`,
      [rentalId],
    )
    expect(after).toMatchObject({ total_minor: 16997, tax_minor: 1997 })
  })

  it('preserves selected tax versions and rejects direct snapshot writes', async () => {
    const rentalId = await createRental([vatId])
    const [line] = await db.sql<{ id: string }>(
      `select id from public.rental_line_items where rental_id = $1 and kind = 'base_rental'`,
      [rentalId],
    )
    const [before] = await db.sql<{ tax_version_id: string; rate_ppm: number }>(
      `select tax_version_id, rate_ppm from public.rental_line_item_tax_snapshots where rental_line_item_id = $1`,
      [line!.id],
    )

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_update($1, 'VAT changed', 100000, 'VAT-B2-2')`, [
        vatId,
      ]),
    )
    const [stillFrozen] = await db.sql<{ tax_version_id: string; rate_ppm: number }>(
      `select tax_version_id, rate_ppm from public.rental_line_item_tax_snapshots where rental_line_item_id = $1`,
      [line!.id],
    )
    expect(stillFrozen).toEqual(before)

    await expect(
      db.asUser(ownerId, (session) =>
        session.sql(
          `insert into public.rental_line_item_tax_snapshots
             (rental_line_item_id, component_order, tax_id, tax_version_id, tax_code, display_name,
              rate_ppm, taxable_base_minor, tax_minor)
           values ($1, 99, $2, $3, 'x', 'x', 1, 1, 1)`,
          [line!.id, vatId, before!.tax_version_id],
        ),
      ),
    ).rejects.toThrow()
  })

  it('supports explicit no-tax lines and exact cancellation-fee tax selection', async () => {
    const rentalId = await createRental([vatId])
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_charge($1, 'other', 'Untaxed adjustment', 1, 1000, false, '{}', 1)`,
        [rentalId],
      ),
    )
    const [untaxed] = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.rental_line_item_tax_snapshots s
        join public.rental_line_items l on l.id = s.rental_line_item_id
       where l.rental_id = $1 and l.description = 'Untaxed adjustment'`,
      [rentalId],
    )
    expect(untaxed?.count).toBe(0)

    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_cancel_taxed($1, 'Synthetic cancellation', 10000, $2::uuid[])`,
        [rentalId, [vatId]],
      ),
    )
    const [cancelled] = await db.sql<{ tax_minor: number; total_minor: number; status: string }>(
      `select tax_minor, total_minor, status from public.rentals where id = $1`,
      [rentalId],
    )
    expect(cancelled).toMatchObject({ tax_minor: 1000, total_minor: 11000, status: 'cancelled' })
  })

  it('carries the same selected components through the no-show settlement path', async () => {
    const rentalId = await createRental([vatId])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [rentalId]),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_record_no_show_taxed($1, 5000, 'Synthetic no-show', $2::uuid[])`,
        [rentalId, [vatId]],
      ),
    )
    const [row] = await db.sql<{ status: string; tax_minor: number; total_minor: number }>(
      `select status, tax_minor, total_minor from public.rentals where id = $1`,
      [rentalId],
    )
    expect(row).toMatchObject({ status: 'cancelled', tax_minor: 500, total_minor: 5500 })
  })
})
