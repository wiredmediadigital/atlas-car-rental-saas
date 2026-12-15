// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let secondOwnerId: string
let organizationId: string
let vehicleId: string
let customerId: string
let driverId: string
let vatId: string

async function taxVersionIds(): Promise<string[]> {
  const rows = await db.sql<{ id: string }>(
    `select id from public.organization_tax_versions
      where tax_id = $1 and effective_to is null order by version`,
    [vatId],
  )
  return rows.map((row) => row.id)
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'optional-products-owner@example.test',
    fullName: 'Optional Products Owner',
    organizationName: 'Optional Products Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!
  const secondOwner = await signUp(db, {
    email: 'optional-products-other@example.test',
    fullName: 'Other Agency Owner',
    organizationName: 'Other Optional Products Agency',
    currency: 'USD',
  })
  secondOwnerId = secondOwner.userId

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Fixture', 'Vehicle', 'OPT-001', 'USD', 10000)
     returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id

  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Synthetic', 'Customer') returning id`,
    [organizationId],
  )
  customerId = customer!.id

  const [driver] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Synthetic', 'Driver') returning id`,
    [organizationId],
  )
  driverId = driver!.id

  const [tax] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, 'opt_vat', 'VAT', 200000, 'VAT-OPT') as id`,
      [organizationId],
    ),
  )
  vatId = tax!.id
}, 120_000)

afterAll(async () => {
  await db?.close()
})

describe('Optional Products catalogue and authoritative rental posting', () => {
  it('creates a full-duration protection product with server-owned price and frozen tax facts', async () => {
    const [product] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.optional_product_create(
           $1, 'Vehicle Protection', 'Full rental cover', 'insurance',
           2500, 'USD', 'per_day', 'full_duration_protection', $2::uuid[]
         ) as id`,
        [organizationId, [vatId]],
      ),
    )

    const versions = await taxVersionIds()
    const requestId = crypto.randomUUID()
    const [rental] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select (public.rental_create_taxed_with_optional_products($1::jsonb, $2::jsonb)).id`,
        [
          JSON.stringify({
            vehicle_id: vehicleId,
            customer_id: customerId,
            primary_driver_id: driverId,
            starts_at: '2039-01-01T09:00:00Z',
            ends_at: '2039-01-04T09:00:00Z',
            billable_days: 3,
            base_tax_ids: [],
            additional_driver_ids: [],
            pickup_location: null,
            return_location: null,
            notes: null,
            deposit_minor: 0,
            pricing_model: 'daily',
            daily_rate_minor: 10000,
            base_charge_minor: 0,
            distance_rate_minor: 0,
            included_distance: 0,
            estimated_distance: null,
            extras: [],
            confirm: false,
            idempotency_key: crypto.randomUUID(),
          }),
          JSON.stringify([
            {
              product_id: product!.id,
              quantity: 1,
              expected_price_minor: 2500,
              expected_tax_version_ids: versions,
              request_id: requestId,
            },
          ]),
        ],
      ),
    )

    const posted = await db.sql<{
      amount_minor: number
      unit_amount_minor: number
      kind: string
      tax_minor: number
      lifecycle_class: string
      billable_days: number
    }>(
      `select l.amount_minor, l.unit_amount_minor, l.kind,
              (select sum(s.tax_minor)::int from public.rental_line_item_tax_snapshots s
                where s.rental_line_item_id = l.id) as tax_minor,
              p.lifecycle_class, p.billable_days
         from public.rental_line_items l
         join public.rental_line_item_optional_products p on p.line_item_id = l.id
        where l.rental_id = $1 and p.is_extension = false`,
      [rental!.id],
    )

    expect(posted).toEqual([
      expect.objectContaining({
        kind: 'insurance',
        unit_amount_minor: 2500,
        amount_minor: 7500,
        tax_minor: 1500,
        lifecycle_class: 'full_duration_protection',
        billable_days: 3,
      }),
    ])
    const [preview] = await db.asUser(ownerId, (session) =>
      session.sql<{
        result: { net_minor: number; tax_minor: number; gross_minor: number; billable_days: number }
      }>(`select public.rental_optional_product_preview($1, $2, 1) as result`, [
        rental!.id,
        product!.id,
      ]),
    )
    expect(preview!.result).toMatchObject({
      net_minor: 7500,
      tax_minor: 1500,
      gross_minor: 9000,
      billable_days: 3,
    })
  }, 120_000)

  it('preserves product identity through archive and restore and denies cross-agency administration', async () => {
    const [product] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.optional_product_create(
           $1, 'Airport delivery', null, 'delivery', 5000, 'USD', 'per_rental',
           'standard', '{}'::uuid[]
         ) as id`,
        [organizationId],
      ),
    )

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.optional_product_archive($1)`, [product!.id]),
    )
    const [archived] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string; archived_at: string | null }>(
        `select id, archived_at from public.optional_product_list($1) where id = $2`,
        [organizationId, product!.id],
      ),
    )
    expect(archived).toMatchObject({ id: product!.id })
    expect(archived!.archived_at).not.toBeNull()

    await db.expectRejection(
      () =>
        db.asUser(secondOwnerId, (session) =>
          session.sql(`select public.optional_product_archive($1)`, [product!.id]),
        ),
      /not found/i,
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.optional_product_restore($1)`, [product!.id]),
    )
    const [restored] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string; archived_at: string | null }>(
        `select id, archived_at from public.optional_product_list($1) where id = $2`,
        [organizationId, product!.id],
      ),
    )
    expect(restored).toEqual({ id: product!.id, archived_at: null })
  }, 120_000)

  it('rolls back rental creation and every financial write when a selected product quote is stale', async () => {
    const [product] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.optional_product_create(
           $1, 'Atomicity fixture', null, 'other', 1200, 'USD', 'per_rental',
           'standard', '{}'::uuid[]
         ) as id`,
        [organizationId],
      ),
    )
    const idempotencyKey = crypto.randomUUID()
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_create_taxed_with_optional_products($1::jsonb, $2::jsonb)`,
            [
              JSON.stringify({
                vehicle_id: vehicleId,
                customer_id: customerId,
                primary_driver_id: driverId,
                starts_at: '2039-03-01T09:00:00Z',
                ends_at: '2039-03-04T09:00:00Z',
                billable_days: 3,
                base_tax_ids: [],
                additional_driver_ids: [],
                deposit_minor: 0,
                pricing_model: 'daily',
                daily_rate_minor: 10000,
                base_charge_minor: 0,
                distance_rate_minor: 0,
                included_distance: 0,
                extras: [],
                confirm: false,
                idempotency_key: idempotencyKey,
              }),
              JSON.stringify([
                {
                  product_id: product!.id,
                  quantity: 1,
                  expected_price_minor: 1199,
                  expected_tax_version_ids: [],
                  request_id: crypto.randomUUID(),
                },
              ]),
            ],
          ),
        ),
      /price changed/i,
    )
    const [count] = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.rentals where creation_idempotency_key = $1`,
      [idempotencyKey],
    )
    expect(count!.count).toBe(0)
  }, 120_000)

  it('rejects active-rental protection activation and ordinary product removal after service begins', async () => {
    const versions = await taxVersionIds()
    const [protection] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.optional_product_create(
           $1, 'Protection', null, 'insurance', 2500, 'USD', 'per_day',
           'full_duration_protection', $2::uuid[]
         ) as id`,
        [organizationId, [vatId]],
      ),
    )

    const [ordinary] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.optional_product_create(
           $1, 'GPS', null, 'other', 1000, 'USD', 'per_day',
           'standard', $2::uuid[]
         ) as id`,
        [organizationId, [vatId]],
      ),
    )

    const [rental] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.rental_create_taxed(
           $1, $2, $3, now() - interval '2 days', now() + interval '3 days', 5,
           '{}', '{}', null, null, null, 0, 'daily', 10000, 0, 0, 0, null,
           '[]'::jsonb, false, gen_random_uuid()
         )`,
        [vehicleId, customerId, driverId],
      ),
    )

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [rental!.id]),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [rental!.id]),
    )

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_add_optional_product($1, $2, 1, 2500, $3::uuid[], gen_random_uuid())`,
            [rental!.id, protection!.id, versions],
          ),
        ),
      /protection.*before.*commencement/i,
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_add_charge($1, 'insurance', 'Manual protection bypass', 1, 2500, true, $2::uuid[], 2)`,
            [rental!.id, [vatId]],
          ),
        ),
      /insurance charges must be agreed before rental commencement/i,
    )

    const [line] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.rental_add_optional_product($1, $2, 1, 1000, $3::uuid[], gen_random_uuid()) as id`,
        [rental!.id, ordinary!.id, versions],
      ),
    )

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.rental_reverse_charge($1, 'Customer changed mind')`, [
            line!.id,
          ]),
        ),
      /service has begun/i,
    )

    const [amount] = await db.sql<{ amount_minor: number }>(
      `select amount_minor from public.rental_line_items where id = $1`,
      [line!.id],
    )
    expect(amount!.amount_minor).toBe(3000)
  }, 120_000)

  it('extends accepted protection at its frozen unit price and tax version after catalogue changes', async () => {
    const [product] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.optional_product_create(
           $1, 'Vehicle Protection Extension', null, 'insurance', 2500, 'USD',
           'per_day', 'full_duration_protection', $2::uuid[]
         ) as id`,
        [organizationId, [vatId]],
      ),
    )
    const originalVersions = await taxVersionIds()
    const [created] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select (public.rental_create_taxed_with_optional_products($1::jsonb, $2::jsonb)).id`,
        [
          JSON.stringify({
            vehicle_id: vehicleId,
            customer_id: customerId,
            primary_driver_id: driverId,
            starts_at: '2039-02-01T09:00:00Z',
            ends_at: '2039-02-04T09:00:00Z',
            billable_days: 3,
            base_tax_ids: [],
            additional_driver_ids: [],
            deposit_minor: 0,
            pricing_model: 'daily',
            daily_rate_minor: 10000,
            base_charge_minor: 0,
            distance_rate_minor: 0,
            included_distance: 0,
            extras: [],
            confirm: true,
            idempotency_key: crypto.randomUUID(),
          }),
          JSON.stringify([
            {
              product_id: product!.id,
              quantity: 1,
              expected_price_minor: 2500,
              expected_tax_version_ids: originalVersions,
              request_id: crypto.randomUUID(),
            },
          ]),
        ],
      ),
    )

    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.organization_tax_update($1, 'VAT revised', 250000, 'VAT-OPT-NEW')`,
        [vatId],
      ),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.optional_product_update(
           $1, 'Vehicle Protection Extension', null, 'insurance', 3500,
           'USD', 'per_day', 'full_duration_protection', $2::uuid[]
         )`,
        [product!.id, [vatId]],
      ),
    )

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_extend($1, '2039-02-06 09:00+00', 20000, null, 2)`, [
        created!.id,
      ]),
    )

    const lines = await db.sql<{
      amount_minor: number
      unit_price_minor: number
      tax_minor: number
      tax_rate_ppm: number
      tax_version_id: string
      original_tax_version_id: string
    }>(
      `select l.amount_minor,
              f.unit_price_minor,
              sum(s.tax_minor)::int as tax_minor,
              min(s.rate_ppm)::int as tax_rate_ppm,
              min(s.tax_version_id::text)::uuid as tax_version_id,
              (select s0.tax_version_id from public.rental_line_item_tax_snapshots s0
                where s0.rental_line_item_id = f.selection_id limit 1) as original_tax_version_id
         from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
         left join public.rental_line_item_tax_snapshots s on s.rental_line_item_id = l.id
        where f.rental_id = $1 and f.is_extension
        group by l.id, f.unit_price_minor, f.selection_id`,
      [created!.id],
    )
    expect(lines).toEqual([
      expect.objectContaining({
        amount_minor: 5000,
        unit_price_minor: 2500,
        tax_minor: 1000,
        tax_rate_ppm: 200000,
        tax_version_id: originalVersions[0],
        original_tax_version_id: originalVersions[0],
      }),
    ])
  }, 120_000)

  it('prices an active per-day selection prospectively from the server-owned remaining period', async () => {
    const [activeVat] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'active_vat', 'VAT', 200000, null) as id`,
        [organizationId],
      ),
    )
    const activeVatVersions = await db.sql<{ id: string }>(
      `select id from public.organization_tax_versions
        where tax_id = $1 and effective_to is null order by version`,
      [activeVat!.id],
    )
    const activeVersionIds = activeVatVersions.map((row) => row.id)
    const [product] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.optional_product_create(
           $1, 'GPS Navigation', null, 'other', 1000, 'USD', 'per_day',
           'standard', $2::uuid[]
         ) as id`,
        [organizationId, [activeVat!.id]],
      ),
    )
    const [activeVehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Fixture', 'Active vehicle', 'OPT-ACTIVE-001', 'USD', 10000)
       returning id`,
      [organizationId],
    )
    const [activeCustomer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Prospective', 'Renter') returning id`,
      [organizationId],
    )
    const [activeDriver] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Prospective', 'Driver') returning id`,
      [organizationId],
    )
    const [rental] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select id from public.rental_create_taxed(
           $1, $2, $3, now() - interval '2 days', now() + interval '3 days', 5,
           '{}', '{}', null, null, null, 0, 'daily', 10000, 0, 0, 0, null,
           '[]'::jsonb, false, gen_random_uuid()
         )`,
        [activeVehicle!.id, activeCustomer!.id, activeDriver!.id],
      ),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [rental!.id]),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [rental!.id]),
    )
    const [line] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.rental_add_optional_product(
           $1, $2, 1, 1000, $3::uuid[], gen_random_uuid()
         ) as id`,
        [rental!.id, product!.id, activeVersionIds],
      ),
    )
    const [posted] = await db.sql<{
      amount_minor: number
      tax_minor: number
      billable_days: number
      service_starts_at: string
    }>(
      `select l.amount_minor, sum(s.tax_minor)::int as tax_minor,
              f.billable_days, f.service_starts_at
         from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
         join public.rental_line_item_tax_snapshots s on s.rental_line_item_id = l.id
        where l.id = $1
        group by l.amount_minor, f.billable_days, f.service_starts_at`,
      [line!.id],
    )
    expect(posted).toMatchObject({ amount_minor: 3000, tax_minor: 600, billable_days: 3 })
    expect(Date.parse(posted!.service_starts_at)).toBeGreaterThan(Date.now() - 60_000)
  }, 120_000)
})
