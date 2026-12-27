// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addMember, TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let secondOwnerId: string
let organizationId: string
let vehicleId: string
let customerId: string
let driverId: string
let vatId: string
let gstId: string
let gst1Id: string
let managerId: string
let staffId: string
let resourceSequence = 0

async function taxVersionIds(): Promise<string[]> {
  const rows = await db.sql<{ id: string }>(
    `select id from public.organization_tax_versions
      where tax_id = $1 and effective_to is null order by version`,
    [vatId],
  )
  return rows.map((row) => row.id)
}

async function versionsFor(taxIds: string[]): Promise<string[]> {
  if (taxIds.length === 0) return []
  const rows = await db.sql<{ id: string }>(
    `select latest.id
       from unnest($1::uuid[]) with ordinality selected(tax_id, position)
       cross join lateral (
         select v.id from public.organization_tax_versions v
          where v.tax_id = selected.tax_id and v.effective_to is null
          order by v.version desc limit 1
       ) latest
      order by selected.position`,
    [taxIds],
  )
  return rows.map((row) => row.id)
}

async function extendWithQuote(
  session: TestDatabase,
  rentalId: string,
  endAt: string,
  charge: number,
  description = 'Extension',
) {
  const [row] = await session.sql<{ quote: { quote_id: string } }>(
    `select public.rental_extension_preview($1,$2::timestamptz,$3,$4) quote`,
    [rentalId, endAt, charge, description],
  )
  return session.sql(`select public.rental_extension_confirm($1)`, [row!.quote.quote_id])
}

async function createProduct(options: {
  name: string
  chargeKind?: string
  price: number
  basis: string
  lifecycle?: string
  taxes?: string[]
  actor?: string
  organization?: string
}): Promise<string> {
  const [product] = await db.asUser(options.actor ?? ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.optional_product_create(
         $1, $2, null, $3::public.rental_charge_kind, $4, 'USD', $5, $6, $7::uuid[]
       ) as id`,
      [
        options.organization ?? organizationId,
        options.name,
        options.chargeKind ?? 'other',
        options.price,
        options.basis,
        options.lifecycle ?? 'standard',
        options.taxes ?? [],
      ],
    ),
  )
  return product!.id
}

type ProductSelection = {
  productId: string
  price: number
  quantity?: number | string
  taxes?: string[]
}

async function createRental(
  options: {
    startsAt?: string
    endsAt?: string
    billableDays?: number
    baseTaxes?: string[]
    products?: ProductSelection[]
    actor?: string
    organization?: string
    currency?: string
  } = {},
): Promise<string> {
  resourceSequence += 1
  const organization = options.organization ?? organizationId
  const currency = options.currency ?? 'USD'
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Fixture', 'Product vehicle', $2, $3, 10000) returning id`,
    [organization, `OPT-${resourceSequence.toString().padStart(4, '0')}`, currency],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Optional', 'Renter') returning id`,
    [organization],
  )
  const [driver] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Optional', 'Driver') returning id`,
    [organization],
  )
  const startsAt = options.startsAt ?? '2040-01-01T09:00:00Z'
  const endsAt = options.endsAt ?? '2040-01-04T09:00:00Z'
  const selections = await Promise.all(
    (options.products ?? []).map(async (item) => ({
      product_id: item.productId,
      quantity: item.quantity ?? 1,
      expected_price_minor: item.price,
      expected_tax_version_ids: await versionsFor(item.taxes ?? []),
      request_id: crypto.randomUUID(),
    })),
  )
  const [rental] = await db.asUser(options.actor ?? ownerId, (session) =>
    session.sql<{ id: string }>(
      `select (public.rental_create_taxed_with_optional_products($1::jsonb, $2::jsonb)).id as id`,
      [
        JSON.stringify({
          vehicle_id: vehicle!.id,
          customer_id: customer!.id,
          primary_driver_id: driver!.id,
          starts_at: startsAt,
          ends_at: endsAt,
          billable_days: options.billableDays ?? 3,
          base_tax_ids: options.baseTaxes ?? [],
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
        JSON.stringify(selections),
      ],
    ),
  )
  return rental!.id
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

  const [gst] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, 'opt_gst', 'GST', 130000, 'GST-OPT') as id`,
      [organizationId],
    ),
  )
  gstId = gst!.id
  const [gst1] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, 'opt_gst1', 'GST1', 99750, 'GST1-OPT') as id`,
      [organizationId],
    ),
  )
  gst1Id = gst1!.id

  const manager = await signUp(db, { email: 'optional-products-manager@example.test' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')
  const staff = await signUp(db, { email: 'optional-products-staff@example.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')
}, 120_000)

afterAll(async () => {
  await db?.close()
})

describe('Optional Products catalogue and authoritative rental posting', () => {
  it('allows eligible product selection on a reserved rental with a past scheduled start without backdating service', async () => {
    const now = Date.now()
    const startsAt = new Date(now - 5 * 24 * 60 * 60 * 1000).toISOString()
    const endsAt = new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString()
    const perDay = await createProduct({
      name: 'Historical reserved daily',
      price: 1100,
      basis: 'per_day',
    })
    const perRental = await createProduct({
      name: 'Historical reserved rental',
      price: 2400,
      basis: 'per_rental',
    })
    const perUnit = await createProduct({
      name: 'Historical reserved unit',
      price: 700,
      basis: 'per_unit',
    })
    const protection = await createProduct({
      name: 'Historical reserved protection',
      chargeKind: 'insurance',
      price: 900,
      basis: 'per_day',
      lifecycle: 'full_duration_protection',
      taxes: [vatId],
    })
    const rentalId = await createRental({ startsAt, endsAt, billableDays: 7 })
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [rentalId])

    const [rental] = await db.sql<{ status: string; starts_at: string }>(
      `select status, starts_at from public.rentals where id = $1`,
      [rentalId],
    )
    expect(rental?.status).toBe('reserved')
    expect(Date.parse(rental!.starts_at)).toBeLessThan(Date.now())

    const selections = [
      { id: perDay, price: 1100, quantity: 1 },
      { id: perRental, price: 2400, quantity: 1 },
      { id: perUnit, price: 700, quantity: 3 },
      { id: protection, price: 900, quantity: 1 },
    ]

    for (const selection of selections) {
      const versions = await versionsFor(selection.id === protection ? [vatId] : [])
      const [preview] = await db.asUser(ownerId, (session) =>
        session.sql<{
          result: { service_starts_at: string; service_ends_at: string; net_minor: number }
        }>(`select public.rental_optional_product_preview($1,$2,$3) result`, [
          rentalId,
          selection.id,
          selection.quantity,
        ]),
      )
      expect(Date.parse(preview!.result.service_starts_at)).toBeGreaterThanOrEqual(
        Date.parse(rental!.starts_at),
      )
      expect(Date.parse(preview!.result.service_starts_at)).toBeGreaterThanOrEqual(now - 1000)
      expect(Date.parse(preview!.result.service_starts_at)).toBeLessThanOrEqual(Date.now() + 1000)

      await db.asUser(ownerId, (session) =>
        session.sql(`select public.rental_add_optional_product($1,$2,$3,$4,$5::uuid[],$6)`, [
          rentalId,
          selection.id,
          selection.quantity,
          selection.price,
          versions,
          crypto.randomUUID(),
        ]),
      )
      const [fact] = await db.sql<{
        amount_minor: number
        quantity: number
        service_starts_at: string
        billable_days: number
      }>(
        `select l.amount_minor, f.quantity, f.service_starts_at, f.billable_days
           from public.rental_line_items l
           join public.rental_line_item_optional_products f on f.line_item_id = l.id
          where l.rental_id = $1 and f.product_id = $2 and f.is_extension = false`,
        [rentalId, selection.id],
      )
      expect(Date.parse(fact!.service_starts_at)).toBeGreaterThanOrEqual(
        Date.parse(rental!.starts_at),
      )
      expect(Date.parse(fact!.service_starts_at)).toBeGreaterThanOrEqual(now - 1000)
      if (selection.id === perDay || selection.id === protection) {
        expect(fact!.amount_minor).toBe(selection.price * fact!.billable_days)
      } else if (selection.id === perUnit) {
        expect(fact!.quantity).toBe(3)
        expect(fact!.amount_minor).toBe(2100)
      } else {
        expect(fact!.amount_minor).toBe(2400)
      }
    }
  }, 120_000)

  it('keeps historical reserved product preview available for supported invoices and explains unsupported legacy tax attribution', async () => {
    const product = await createProduct({
      name: 'Historical invoice compatible product',
      price: 1200,
      basis: 'per_day',
    })
    const supportedRental = await createRental({ baseTaxes: [gstId] })
    await db.sql(
      `update public.rentals
          set starts_at = clock_timestamp() - interval '5 days',
              ends_at = clock_timestamp() + interval '3 days'
        where id = $1`,
      [supportedRental],
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_invoice_issue($1, gen_random_uuid())`, [supportedRental]),
    )
    await db.sql(`update public.rentals set status = 'reserved' where id = $1`, [supportedRental])
    const [supportedTaxFacts] = await db.asUser(ownerId, (session) =>
      session.sql<{ allocation_available: boolean }>(
        `select (public.rental_tax_document_facts($1)->>'allocation_available')::boolean allocation_available`,
        [supportedRental],
      ),
    )
    expect(supportedTaxFacts?.allocation_available).toBe(true)
    const [supportedPreview] = await db.asUser(ownerId, (session) =>
      session.sql<{ result: { net_minor: number; service_starts_at: string } }>(
        `select public.rental_optional_product_preview($1,$2,1) result`,
        [supportedRental, product],
      ),
    )
    expect(supportedPreview?.result.net_minor).toBe(3600)
    expect(Date.parse(supportedPreview!.result.service_starts_at)).toBeGreaterThanOrEqual(
      Date.now() - 1000,
    )

    const [legacyRental] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          daily_rate_minor, billable_days, tax_rate_bps, tax_label, pricing_model)
       values ($1,$2,$3,'2040-02-01 09:00+00','2040-02-04 09:00+00','USD','reserved',10000,3,2000,'Legacy VAT','daily')
       returning id`,
      [organizationId, vehicleId, customerId],
    )
    const unsupportedRental = legacyRental!.id
    await db.sql(
      `insert into public.rental_line_items
         (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
          amount_minor, currency, is_taxable, sort_order)
       values ($1,$2,'base_rental','Legacy hire',3,10000,30000,'USD',true,0)`,
      [organizationId, unsupportedRental],
    )
    await db.sql(`select app.recalculate_rental_totals($1)`, [unsupportedRental])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_invoice_issue($1, gen_random_uuid())`, [unsupportedRental]),
    )
    const [unsupportedTaxFacts] = await db.asUser(ownerId, (session) =>
      session.sql<{ allocation_available: boolean }>(
        `select (public.rental_tax_document_facts($1)->>'allocation_available')::boolean allocation_available`,
        [unsupportedRental],
      ),
    )
    expect(unsupportedTaxFacts?.allocation_available).toBe(false)
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.rental_optional_product_preview($1,$2,1)`, [
            unsupportedRental,
            product,
          ]),
        ),
      /issued invoice without line-level tax attribution.*supported invoice correction/i,
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.rental_add_optional_product($1,$2,1,1200,'{}'::uuid[],$3)`, [
            unsupportedRental,
            product,
            crypto.randomUUID(),
          ]),
        ),
      /issued invoice without line-level tax attribution.*supported invoice correction/i,
    )
    const [selectionCount] = await db.sql<{ count: number }>(
      `select count(*)::int count from public.rental_line_item_optional_products where rental_id = $1`,
      [unsupportedRental],
    )
    expect(selectionCount?.count).toBe(0)
  })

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
      /only an agency administrator|not found/i,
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
    const [extensionTax] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'extension_vat', 'VAT', 200000, 'EXT-VAT') as id`,
        [organizationId],
      ),
    )
    const extensionTaxIds = [extensionTax!.id]
    const [product] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.optional_product_create(
           $1, 'Vehicle Protection Extension', null, 'insurance', 2500, 'USD',
           'per_day', 'full_duration_protection', $2::uuid[]
         ) as id`,
        [organizationId, extensionTaxIds],
      ),
    )
    const originalVersions = await versionsFor(extensionTaxIds)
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
        [extensionTax!.id],
      ),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.optional_product_update(
           $1, 'Vehicle Protection Extension', null, 'insurance', 3500,
           'USD', 'per_day', 'full_duration_protection', $2::uuid[]
         )`,
        [product!.id, extensionTaxIds],
      ),
    )

    await db.asUser(ownerId, async (session) => {
      await extendWithQuote(session, created!.id, '2039-02-06 09:00+00', 20000)
    })
    await db.asUser(ownerId, (session) =>
      extendWithQuote(session, created!.id, '2039-02-07 09:00+00', 10000),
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
    expect(lines).toHaveLength(2)
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          amount_minor: 5000,
          unit_price_minor: 2500,
          tax_minor: 1000,
          tax_rate_ppm: 200000,
          tax_version_id: originalVersions[0],
          original_tax_version_id: originalVersions[0],
        }),
        expect.objectContaining({
          amount_minor: 2500,
          unit_price_minor: 2500,
          tax_minor: 500,
          tax_rate_ppm: 200000,
          tax_version_id: originalVersions[0],
          original_tax_version_id: originalVersions[0],
        }),
      ]),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_update($1, 'VAT', 200000, 'VAT-OPT')`, [vatId]),
    )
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

    const partialProduct = await createProduct({
      name: 'Partial remaining period',
      price: 1000,
      basis: 'per_day',
    })
    const partialNow = Date.now()
    const partialRental = await createRental({
      startsAt: new Date(partialNow - 2 * 86_400_000).toISOString(),
      endsAt: new Date(partialNow + 47 * 3_600_000).toISOString(),
      billableDays: 4,
    })
    await db.asUser(ownerId, async (session) => {
      await session.sql(`select public.rental_confirm($1)`, [partialRental])
      await session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [
        partialRental,
      ])
    })
    const partialVersions = await versionsFor([])
    const [partialLine] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.rental_add_optional_product($1, $2, 1, 1000, $3::uuid[], gen_random_uuid()) as id`,
        [partialRental, partialProduct, partialVersions],
      ),
    )
    const [partialFacts] = await db.sql<{ amount_minor: number; billable_days: number }>(
      `select l.amount_minor, f.billable_days
         from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
        where l.id = $1`,
      [partialLine!.id],
    )
    expect(partialFacts).toEqual({ amount_minor: 2000, billable_days: 2 })
  }, 120_000)

  it('reconciles the approved combined multi-tax fixture from frozen tax identities', async () => {
    const protection = await createProduct({
      name: 'Fixture Protection',
      chargeKind: 'insurance',
      lifecycle: 'full_duration_protection',
      price: 2500,
      basis: 'per_day',
      taxes: [vatId],
    })
    const additionalDriver = await createProduct({
      name: 'Fixture Additional Driver',
      chargeKind: 'additional_driver',
      price: 1000,
      basis: 'per_day',
      taxes: [gstId, vatId],
    })
    const childSeat = await createProduct({
      name: 'Fixture Child Seat',
      chargeKind: 'child_seat',
      price: 1500,
      basis: 'per_unit',
      taxes: [gstId],
    })
    const airport = await createProduct({
      name: 'Fixture Airport Service',
      chargeKind: 'delivery',
      price: 5000,
      basis: 'per_rental',
      taxes: [],
    })

    const rentalId = await createRental({
      baseTaxes: [gstId, gst1Id, vatId],
      products: [
        { productId: protection, price: 2500, taxes: [vatId] },
        { productId: additionalDriver, price: 1000, taxes: [gstId, vatId] },
        { productId: childSeat, price: 1500, quantity: 2, taxes: [gstId] },
        { productId: airport, price: 5000 },
      ],
    })

    const [totals] = await db.sql<{
      subtotal_minor: number
      tax_minor: number
      total_minor: number
      line_count: number
    }>(
      `select sum(l.amount_minor)::int as subtotal_minor,
              sum(coalesce(t.tax_minor, 0))::int as tax_minor,
              sum(l.amount_minor + coalesce(t.tax_minor, 0))::int as total_minor,
              count(*)::int as line_count
         from public.rental_line_items l
         left join lateral (
           select sum(s.tax_minor)::bigint as tax_minor
             from public.rental_line_item_tax_snapshots s
            where s.rental_line_item_id = l.id
         ) t on true
        where l.rental_id = $1 and l.reverses_line_item_id is null`,
      [rentalId],
    )
    const componentTotals = await db.sql<{ display_name: string; tax_minor: number }>(
      `select s.display_name, sum(s.tax_minor)::int as tax_minor
         from public.rental_line_items l
         join public.rental_line_item_tax_snapshots s on s.rental_line_item_id = l.id
        where l.rental_id = $1 and l.reverses_line_item_id is null
        group by s.display_name order by s.display_name`,
      [rentalId],
    )
    expect(componentTotals).toEqual([
      { display_name: 'GST', tax_minor: 4680 },
      { display_name: 'GST1', tax_minor: 2993 },
      { display_name: 'VAT', tax_minor: 8100 },
    ])
    expect(totals).toEqual({
      subtotal_minor: 48500,
      tax_minor: 15773,
      total_minor: 64273,
      line_count: 5,
    })
  }, 120_000)

  it('prices all three bases and rejects invalid, fractional, excessive and stale selections atomically', async () => {
    const perRental = await createProduct({
      name: 'Per Rental Fixture',
      price: 5000,
      basis: 'per_rental',
    })
    const perDay = await createProduct({ name: 'Per Day Fixture', price: 1000, basis: 'per_day' })
    const perUnit = await createProduct({ name: 'Per Unit Fixture', price: 1, basis: 'per_unit' })
    const positive = await createRental({
      products: [
        { productId: perRental, price: 5000 },
        { productId: perDay, price: 1000 },
        { productId: perUnit, price: 1, quantity: 1000 },
      ],
    })
    const amounts = await db.sql<{ product_name: string; amount_minor: number; quantity: number }>(
      `select f.product_name, l.amount_minor, l.quantity::int as quantity
         from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
        where f.rental_id = $1 and not f.is_extension order by f.product_name`,
      [positive],
    )
    expect(amounts).toEqual([
      { product_name: 'Per Day Fixture', amount_minor: 3000, quantity: 3 },
      { product_name: 'Per Rental Fixture', amount_minor: 5000, quantity: 1 },
      { product_name: 'Per Unit Fixture', amount_minor: 1000, quantity: 1000 },
    ])

    for (const invalidQuantity of [0, -1, 1001, '1.5']) {
      await expect(
        createRental({ products: [{ productId: perUnit, price: 1, quantity: invalidQuantity }] }),
      ).rejects.toThrow()
    }

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.optional_product_create(
           $1, 'Bad protection basis', null, 'insurance', 1000, 'USD',
           'per_rental', 'full_duration_protection', '{}'::uuid[]
         )`,
            [organizationId],
          ),
        ),
      /full-duration|per-day/i,
    )
  }, 120_000)

  it('keeps per-rental and per-unit prices unchanged across duration extensions', async () => {
    const perRental = await createProduct({
      name: 'Stable Per Rental',
      price: 5000,
      basis: 'per_rental',
    })
    const perUnit = await createProduct({ name: 'Stable Per Unit', price: 1200, basis: 'per_unit' })
    const rentalId = await createRental({
      products: [
        { productId: perRental, price: 5000 },
        { productId: perUnit, price: 1200, quantity: 3 },
      ],
    })

    await db.asUser(ownerId, async (session) => {
      await session.sql(`select public.rental_confirm($1)`, [rentalId])
      await extendWithQuote(session, rentalId, '2040-01-06T09:00:00Z', 20000)
    })
    const rows = await db.sql<{
      product_name: string
      amount_minor: number
      quantity: number
      extensions: number
    }>(
      `select f.product_name, l.amount_minor, l.quantity::int as quantity,
              count(ext.line_item_id)::int as extensions
         from public.rental_line_item_optional_products f
         join public.rental_line_items l on l.id = f.line_item_id
         left join public.rental_line_item_optional_products ext
           on ext.selection_id = f.selection_id and ext.is_extension
        where f.rental_id = $1 and not f.is_extension
        group by f.product_name, l.amount_minor, l.quantity order by f.product_name`,
      [rentalId],
    )
    expect(rows).toEqual([
      { product_name: 'Stable Per Rental', amount_minor: 5000, quantity: 1, extensions: 0 },
      { product_name: 'Stable Per Unit', amount_minor: 3600, quantity: 3, extensions: 0 },
    ])
  })

  it('reconciles successive per-day extensions with frozen fractional tax rounding', async () => {
    const [roundingTax] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'rounding_tax', 'Fractional VAT', 99750, null) as id`,
        [organizationId],
      ),
    )
    const taxIds = [roundingTax!.id]
    const product = await createProduct({
      name: 'Rounding GPS',
      price: 2500,
      basis: 'per_day',
      taxes: taxIds,
    })
    const rentalId = await createRental({
      products: [{ productId: product, price: 2500, taxes: taxIds }],
    })
    await db.asUser(ownerId, async (session) => {
      await session.sql(`select public.rental_confirm($1)`, [rentalId])
      await extendWithQuote(session, rentalId, '2040-01-06T09:00:00Z', 20000)
      await extendWithQuote(session, rentalId, '2040-01-07T09:00:00Z', 10000)
    })
    const lines = await db.sql<{ amount_minor: number; tax_minor: number; version_id: string }>(
      `select l.amount_minor, sum(s.tax_minor)::int as tax_minor,
              min(s.tax_version_id::text)::uuid as version_id
         from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
         join public.rental_line_item_tax_snapshots s on s.rental_line_item_id = l.id
        where f.rental_id = $1 and f.product_id = $2
        group by l.id order by l.amount_minor desc`,
      [rentalId, product],
    )
    const originalVersion = (await versionsFor(taxIds))[0]
    expect(lines).toEqual([
      { amount_minor: 7500, tax_minor: 748, version_id: originalVersion },
      { amount_minor: 5000, tax_minor: 499, version_id: originalVersion },
      { amount_minor: 2500, tax_minor: 249, version_id: originalVersion },
    ])
    expect(lines.reduce((sum, line) => sum + line.tax_minor, 0)).toBe(1496)
  }, 120_000)

  it('rejects archived products and taxes and preserves frozen extension facts after archival', async () => {
    const archivedTax = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'archived_tax', 'Archived Tax', 50000, null) as id`,
        [organizationId],
      ),
    )
    const taxId = archivedTax[0]!.id
    const productId = await createProduct({
      name: 'Tax Archive Fixture',
      price: 1000,
      basis: 'per_day',
      taxes: [taxId],
    })
    const rentalId = await createRental()
    const versions = await versionsFor([taxId])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_archive($1)`, [taxId]),
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_add_optional_product($1, $2, 1, 1000, $3::uuid[], gen_random_uuid())`,
            [rentalId, productId, versions],
          ),
        ),
      /tax|archiv|unavailable/i,
    )

    const [retainedTax] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'retained_vat', 'VAT', 200000, 'RET-VAT') as id`,
        [organizationId],
      ),
    )
    const protection = await createProduct({
      name: 'Archived Frozen Protection',
      chargeKind: 'insurance',
      lifecycle: 'full_duration_protection',
      price: 2500,
      basis: 'per_day',
      taxes: [retainedTax!.id],
    })
    const originalTaxVersions = await versionsFor([retainedTax!.id])
    const protectedRental = await createRental({
      products: [{ productId: protection, price: 2500, taxes: [retainedTax!.id] }],
    })
    await db.asUser(ownerId, async (session) => {
      await session.sql(`select public.rental_confirm($1)`, [protectedRental])
      await session.sql(`select public.optional_product_archive($1)`, [protection])
      await session.sql(`select public.organization_tax_archive($1)`, [retainedTax!.id])
      await extendWithQuote(session, protectedRental, '2040-01-06T09:00:00Z', 20000)
    })
    const [extension] = await db.sql<{
      amount_minor: number
      tax_minor: number
      version_id: string
    }>(
      `select l.amount_minor, sum(s.tax_minor)::int as tax_minor,
              min(s.tax_version_id::text)::uuid as version_id
         from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
         join public.rental_line_item_tax_snapshots s on s.rental_line_item_id = l.id
        where f.rental_id = $1 and f.is_extension
        group by l.id`,
      [protectedRental],
    )
    expect(extension).toEqual({
      amount_minor: 5000,
      tax_minor: 1000,
      version_id: originalTaxVersions[0],
    })
  }, 120_000)

  it('rejects stale tax versions, archived products and catalogue prices in another agency currency', async () => {
    const staleTax = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'stale_tax', 'Stale tax', 50000, null) as id`,
        [organizationId],
      ),
    )
    const staleTaxId = staleTax[0]!.id
    const staleProduct = await createProduct({
      name: 'Stale Tax Product',
      price: 2000,
      basis: 'per_rental',
      taxes: [staleTaxId],
    })
    const oldVersions = await versionsFor([staleTaxId])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_update($1, 'Changed tax', 75000, null)`, [
        staleTaxId,
      ]),
    )
    const staleRental = await createRental()
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_add_optional_product($1, $2, 1, 2000, $3::uuid[], gen_random_uuid())`,
            [staleRental, staleProduct, oldVersions],
          ),
        ),
      /tax configuration changed/i,
    )
    const [staleCount] = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.rental_line_item_optional_products where rental_id = $1`,
      [staleRental],
    )
    expect(staleCount!.count).toBe(0)

    const archivedProduct = await createProduct({
      name: 'Archived Selection',
      price: 1000,
      basis: 'per_rental',
    })
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.optional_product_archive($1)`, [archivedProduct]),
    )
    const archivedRental = await createRental()
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_add_optional_product($1, $2, 1, 1000, '{}'::uuid[], gen_random_uuid())`,
            [archivedRental, archivedProduct],
          ),
        ),
      /product is unavailable/i,
    )

    const currencyProduct = await createProduct({
      name: 'Original Currency Product',
      price: 1000,
      basis: 'per_rental',
    })
    await db.sql(`update public.organizations set default_currency = 'CAD' where id = $1`, [
      organizationId,
    ])
    try {
      const cadRental = await createRental({ currency: 'CAD' })
      await db.expectRejection(
        () =>
          db.asUser(ownerId, (session) =>
            session.sql(
              `select public.rental_add_optional_product($1, $2, 1, 1000, '{}'::uuid[], gen_random_uuid())`,
              [cadRental, currencyProduct],
            ),
          ),
        /product uses USD.*rental uses CAD/i,
      )
    } finally {
      await db.sql(`update public.organizations set default_currency = 'USD' where id = $1`, [
        organizationId,
      ])
    }
  }, 120_000)

  // The name used to say "declined protection", which this fixture cannot
  // show: it records no decision at all. Under the four-state decision model a
  // rental with nothing on file is `not_recorded`, and absence is never read
  // as a decline. The assertion was always the valuable part -- a rental with
  // no protection posts no protection charge, and an extension invents none --
  // and it is unchanged.
  it('preserves an unrecorded protection decision through extension and keeps per-day billing at exact 24-hour and DST boundaries', async () => {
    const declinedRental = await createRental()
    await db.asUser(ownerId, async (session) => {
      await session.sql(`select public.rental_confirm($1)`, [declinedRental])
      await extendWithQuote(session, declinedRental, '2040-01-06T09:00:00Z', 20000)
    })
    const [insuranceCount] = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.rental_line_items where rental_id = $1 and kind = 'insurance'`,
      [declinedRental],
    )
    expect(insuranceCount!.count).toBe(0)

    const boundaries = await db.sql<{
      exact: number
      one_second_over: number
      spring_dst_short: number
      fall_dst_long: number
    }>(
      `select public.rental_billable_days('2040-02-01T09:00:00Z', '2040-02-02T09:00:00Z') as exact,
              public.rental_billable_days('2040-02-01T09:00:00Z', '2040-02-02T09:00:01Z') as one_second_over,
              public.rental_billable_days('2026-03-07T09:00:00-05:00', '2026-03-08T09:00:00-04:00') as spring_dst_short,
              public.rental_billable_days('2026-10-31T09:00:00-04:00', '2026-11-01T09:00:00-05:00') as fall_dst_long`,
    )
    expect(boundaries[0]).toEqual({
      exact: 1,
      one_second_over: 2,
      spring_dst_short: 1,
      fall_dst_long: 2,
    })
  })

  it('allows exact pre-service protection reversal and preserves product facts through cancellation/no-show settlement', async () => {
    const protection = await createProduct({
      name: 'Pre-service Protection',
      chargeKind: 'insurance',
      lifecycle: 'full_duration_protection',
      price: 2500,
      basis: 'per_day',
      taxes: [vatId],
    })
    const removableRental = await createRental({
      products: [{ productId: protection, price: 2500, taxes: [vatId] }],
    })
    const [source] = await db.sql<{ id: string; amount_minor: number; tax_minor: number }>(
      `select l.id, l.amount_minor, sum(s.tax_minor)::int as tax_minor
         from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
         left join public.rental_line_item_tax_snapshots s on s.rental_line_item_id = l.id
        where f.rental_id = $1 and not f.is_extension
        group by l.id`,
      [removableRental],
    )
    const [reversal] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select (public.rental_reverse_charge($1, 'Protection declined before collection')).id as id`,
        [source!.id],
      ),
    )
    const [reversed] = await db.sql<{
      amount_minor: number
      reversal_tax_minor: number
      target: string
    }>(
      `select r.amount_minor,
              (select sum(s.tax_minor)::int from public.rental_line_item_tax_snapshots s where s.rental_line_item_id = r.id) as reversal_tax_minor,
              r.reverses_line_item_id::text as target
         from public.rental_line_items r where r.id = $1`,
      [reversal!.id],
    )
    expect(reversed).toEqual({ amount_minor: -7500, reversal_tax_minor: -1500, target: source!.id })
    expect(source!.tax_minor).toBe(1500)

    const standard = await createProduct({
      name: 'Pre-service Standard',
      price: 1000,
      basis: 'per_day',
    })
    const standardRental = await createRental({ products: [{ productId: standard, price: 1000 }] })
    const [standardLine] = await db.sql<{ id: string }>(
      `select l.id from public.rental_line_items l
        join public.rental_line_item_optional_products f on f.line_item_id = l.id
       where f.rental_id = $1 and f.product_id = $2`,
      [standardRental, standard],
    )
    const [standardReversal] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string; amount_minor: number }>(
        `select (public.rental_reverse_charge($1, 'Standard product removed before service')).id as id`,
        [standardLine!.id],
      ),
    )
    const [standardReversalAmount] = await db.sql<{ amount_minor: number }>(
      `select amount_minor from public.rental_line_items where id = $1`,
      [standardReversal!.id],
    )
    expect(standardReversalAmount!.amount_minor).toBe(-3000)

    const legacyInsuranceRental = await createRental()
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [legacyInsuranceRental]),
    )
    await db.exec(
      `alter table public.rental_line_items disable trigger rental_line_items_capture_optional_product`,
    )
    try {
      await db.sql(
        `insert into public.rental_line_items
           (organization_id, rental_id, kind, description, quantity, unit_amount_minor,
            amount_minor, currency, is_taxable, sort_order)
         values ($1, $2, 'insurance', 'Legacy protection', 3, 2500, 7500, 'USD', false, 90)`,
        [organizationId, legacyInsuranceRental],
      )
    } finally {
      await db.exec(
        `alter table public.rental_line_items enable trigger rental_line_items_capture_optional_product`,
      )
    }
    const [legacyBefore] = await db.sql<{ ends_at: string }>(
      `select ends_at::text from public.rentals where id = $1`,
      [legacyInsuranceRental],
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, async (session) => {
          const [quote] = await session.sql<{ result: { quote_id: string } }>(
            `select public.rental_extension_preview($1,'2040-01-06T09:00:00Z',20000,'Extension') result`,
            [legacyInsuranceRental],
          )
          return session.sql(`select public.rental_extension_confirm($1)`, [quote!.result.quote_id])
        }),
      /no frozen duration and tax attribution/i,
    )
    const [legacyAfter] = await db.sql<{ ends_at: string; extension_count: number }>(
      `select ends_at::text, extension_count from public.rentals where id = $1`,
      [legacyInsuranceRental],
    )
    expect(legacyAfter).toEqual({ ...legacyBefore, extension_count: 0 })

    const cancelled = await createRental({
      products: [{ productId: protection, price: 2500, taxes: [vatId] }],
    })
    await db.asUser(ownerId, async (session) => {
      await session.sql(`select public.rental_confirm($1)`, [cancelled])
      await session.sql(`select public.rental_cancel($1, 'Synthetic cancellation', 0)`, [cancelled])
    })
    const cancellationFacts = await db.sql<{ source: number; reversals: number; net: number }>(
      `select count(*) filter (where l.reverses_line_item_id is null)::int as source,
              count(*) filter (where l.reverses_line_item_id is not null)::int as reversals,
              sum(l.amount_minor)::int as net
         from public.rental_line_items l
        where l.rental_id = $1 and (
          exists (select 1 from public.rental_line_item_optional_products f where f.line_item_id = l.id)
          or exists (select 1 from public.rental_line_item_optional_products f where f.line_item_id = l.reverses_line_item_id)
        )`,
      [cancelled],
    )
    expect(cancellationFacts).toEqual([{ source: 1, reversals: 1, net: 0 }])

    const noShow = await createRental({
      products: [{ productId: protection, price: 2500, taxes: [vatId] }],
    })
    await db.asUser(ownerId, async (session) => {
      await session.sql(`select public.rental_confirm($1)`, [noShow])
      await session.sql(`select public.rental_record_no_show($1, 0, 'Synthetic no-show')`, [noShow])
    })
    const [noShowNet] = await db.sql<{ net: number; reversals: number }>(
      `select sum(l.amount_minor)::int as net,
              count(*) filter (where l.reverses_line_item_id is not null)::int as reversals
         from public.rental_line_items l
        where l.rental_id = $1 and (
          exists (select 1 from public.rental_line_item_optional_products p where p.line_item_id = l.id)
          or exists (select 1 from public.rental_line_item_optional_products p where p.line_item_id = l.reverses_line_item_id)
        )`,
      [noShow],
    )
    expect(noShowNet).toEqual({ net: 0, reversals: 1 })
  }, 120_000)

  it('keeps a per-day product charge on early return after its service starts', async () => {
    const product = await createProduct({ name: 'Early Return GPS', price: 1000, basis: 'per_day' })
    const protection = await createProduct({
      name: 'Early Return Protection',
      chargeKind: 'insurance',
      lifecycle: 'full_duration_protection',
      price: 2500,
      basis: 'per_day',
      taxes: [vatId],
    })

    const rentalId = await createRental({
      startsAt: '2040-01-01T09:00:00Z',
      endsAt: '2040-01-06T09:00:00Z',
      billableDays: 5,
      products: [
        { productId: product, price: 1000 },
        { productId: protection, price: 2500, taxes: [vatId] },
      ],
    })
    const [charge] = await db.sql<{ id: string; amount_minor: number }>(
      `select l.id, l.amount_minor from public.rental_line_items l
        join public.rental_line_item_optional_products f on f.line_item_id = l.id
       where f.rental_id = $1 and not f.is_extension`,
      [rentalId],
    )
    const [protectionLine] = await db.sql<{ id: string }>(
      `select l.id from public.rental_line_items l
        join public.rental_line_item_optional_products f on f.line_item_id = l.id
       where f.rental_id = $1 and f.product_id = $2 and not f.is_extension`,
      [rentalId, protection],
    )
    await db.asUser(ownerId, async (session) => {
      await session.sql(`select public.rental_confirm($1)`, [rentalId])
      await session.sql(
        `select public.rental_check_out($1, 100, null, null, '2040-01-01T09:00:00Z')`,
        [rentalId],
      )
      await session.expectRejection(
        () =>
          session.sql(
            `select public.rental_reverse_charge($1, 'Attempted active protection removal')`,
            [protectionLine!.id],
          ),
        /protection is locked/i,
      )
      await session.sql(
        `select public.rental_check_in($1, 100, null, null, '2040-01-02T09:00:00Z')`,
        [rentalId],
      )
      await session.sql(`select public.rental_complete($1)`, [rentalId])
    })
    const [afterReturn] = await db.sql<{ amount_minor: number; reversals: number; status: string }>(
      `select l.amount_minor, (select count(*)::int from public.rental_line_items r where r.reverses_line_item_id = l.id) as reversals,
              r.status::text as status
         from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
         join public.rentals r on r.id = f.rental_id where l.id = $1`,
      [charge!.id],
    )
    expect(afterReturn).toEqual({
      amount_minor: charge!.amount_minor,
      reversals: 0,
      status: 'completed',
    })
    const protectionCharge = await db.sql<{ amount_minor: number; reversals: number }>(
      `select l.amount_minor,
              (select count(*)::int from public.rental_line_items r where r.reverses_line_item_id = l.id) as reversals
         from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
        where f.rental_id = $1 and f.product_id = $2 and not f.is_extension`,
      [rentalId, protection],
    )
    expect(protectionCharge).toEqual([{ amount_minor: 12500, reversals: 0 }])
  }, 120_000)

  it('recalculates frozen per-day products during an explicitly quoted early handover', async () => {
    const [earlyTax] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1,'early_vat','VAT',200000,null) id`,
        [organizationId],
      ),
    )
    const product = await createProduct({
      name: 'Early GPS',
      price: 1000,
      basis: 'per_day',
      taxes: [earlyTax!.id],
    })
    const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const endsAt = new Date(startsAt.getTime() + 3 * 24 * 60 * 60 * 1000)
    const rentalId = await createRental({
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      billableDays: 3,
      products: [{ productId: product, price: 1000, taxes: [earlyTax!.id] }],
    })
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [rentalId]),
    )
    const handoverAt = new Date(Date.now() - 60_000).toISOString()
    const [quote] = await db.asUser(ownerId, (session) =>
      session.sql<{
        preview: {
          quote_id: string
          original_billable_days: number
          revised_billable_days: number
          protection_accepted: boolean
        }
      }>(
        `select public.rental_early_handover_preview($1,$2::timestamptz,false,0,null,'Early handover',false,null) preview`,
        [rentalId, handoverAt],
      ),
    )
    expect(quote!.preview.original_billable_days).toBe(3)
    expect(quote!.preview.revised_billable_days).toBeGreaterThanOrEqual(3)
    const [unchanged] = await db.sql<{ status: string; starts_at: string }>(
      `select status,starts_at from public.rentals where id=$1`,
      [rentalId],
    )
    expect(unchanged!.status).toBe('reserved')
    expect(new Date(unchanged!.starts_at).toISOString()).toBe(startsAt.toISOString())
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_early_handover_confirm($1)`, [quote!.preview.quote_id]),
    )
    const [activeLine] = await db.sql<{
      amount_minor: number
      tax_minor: number
      reversals: number
    }>(
      `select l.amount_minor,(select sum(t.tax_minor)::int from public.rental_line_item_tax_snapshots t where t.rental_line_item_id=l.id) tax_minor,
        (select count(*)::int from public.rental_line_items rev where rev.reverses_line_item_id=l.id) reversals
       from public.rental_line_items l join public.rental_line_item_optional_products f on f.line_item_id=l.id
       where f.rental_id=$1 and not f.is_extension and not exists(select 1 from public.rental_line_items rev where rev.reverses_line_item_id=l.id)
       order by f.created_at desc limit 1`,
      [rentalId],
    )
    const [final] = await db.sql<{ status: string; starts_at: string; billable_days: number }>(
      `select status,starts_at,billable_days from public.rentals where id=$1`,
      [rentalId],
    )
    expect(final!.status).toBe('active')
    expect(new Date(final!.starts_at).toISOString()).toBe(handoverAt)
    expect(activeLine!.amount_minor).toBe(final!.billable_days * 1000)
    expect(activeLine!.tax_minor).toBe(final!.billable_days * 200)
  }, 120_000)

  /**
   * UAT-01 root cause, pinned at the database boundary.
   *
   * `rental_early_handover_preview` builds `optional_products` with
   * `coalesce(..., '[]'::jsonb)` on the OUTER array, but the per-product
   * `taxes` sub-aggregate has no coalesce of its own. `jsonb_agg` over zero
   * rows is SQL NULL, not an empty array, so a product carrying no tax rows
   * reaches the browser as `"taxes": null` -- which is what produced
   * "Cannot read properties of null (reading 'map')" when staff kept the
   * agreed hire price on a rental holding a non-taxed Airport Delivery.
   *
   * The parser in `src/features/rentals/amendment-preview.ts` now treats that
   * null as the legitimate "no tax rows" signal and normalizes it to `[]`,
   * while still rejecting a malformed collection. This test pins the SQL side
   * of that contract: if a later migration coalesces this sub-aggregate, or a
   * refactor stops emitting the key, the mismatch surfaces here rather than as
   * a blank page in front of an agency.
   */
  it('returns a null tax collection for a non-taxed product in the early handover preview', async () => {
    const product = await createProduct({
      name: 'Airport Delivery',
      price: 5000,
      basis: 'per_rental',
    })
    const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const endsAt = new Date(startsAt.getTime() + 3 * 24 * 60 * 60 * 1000)
    const rentalId = await createRental({
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      billableDays: 3,
      products: [{ productId: product, price: 5000 }],
    })
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [rentalId]),
    )
    const handoverAt = new Date(Date.now() - 60_000).toISOString()
    const [quote] = await db.asUser(ownerId, (session) =>
      session.sql<{
        preview: { optional_products: { description: string; taxes: unknown }[] }
      }>(
        `select public.rental_early_handover_preview($1,$2::timestamptz,false,0,null,'Early handover',false,null) preview`,
        [rentalId, handoverAt],
      ),
    )
    const products = quote!.preview.optional_products
    expect(products.length).toBeGreaterThan(0)
    // The null is the contract, not an oversight to assert around.
    expect(products[0]!.taxes).toBeNull()
  })

  it('reprices pre-service per-day products through exact reversals and frozen facts after rescheduling', async () => {
    const product = await createProduct({
      name: 'Pre-service duration product',
      price: 2500,
      basis: 'per_day',
      taxes: [vatId],
    })
    const originalVersions = await taxVersionIds()
    const rentalId = await createRental({
      startsAt: '2040-01-01T09:00:00Z',
      endsAt: '2040-01-04T09:00:00Z',
      billableDays: 3,
      products: [{ productId: product, price: 2500, taxes: [vatId] }],
    })
    const [original] = await db.sql<{ line_item_id: string; amount_minor: number }>(
      `select f.line_item_id::text, l.amount_minor
         from public.rental_line_item_optional_products f
         join public.rental_line_items l on l.id = f.line_item_id
        where f.rental_id = $1 and f.line_item_id = f.selection_id`,
      [rentalId],
    )

    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_reschedule($1, '2040-01-01T09:00:00Z', '2040-01-03T09:00:00Z')`,
        [rentalId],
      ),
    )

    const facts = await db.sql<{
      amount_minor: number
      tax_minor: number
      quantity: string
      days: number
      version_id: string
      period_end: string
      is_extension: boolean
      reversal_count: number
    }>(
      `select l.amount_minor, sum(s.tax_minor)::int as tax_minor, l.quantity::text as quantity,
              f.billable_days as days,
              min(s.tax_version_id::text)::uuid as version_id,
              f.service_ends_at::text as period_end,
              f.is_extension,
              (select count(*)::int from public.rental_line_items r where r.reverses_line_item_id = $2) as reversal_count
         from public.rental_line_item_optional_products f
         join public.rental_line_items l on l.id = f.line_item_id
         join public.rental_line_item_tax_snapshots s on s.rental_line_item_id = l.id
        where f.rental_id = $1 and f.line_item_id <> $2
        group by l.id, f.billable_days, f.service_ends_at, f.is_extension`,
      [rentalId, original!.line_item_id],
    )
    expect(original!.amount_minor).toBe(7500)
    expect(facts).toHaveLength(1)
    expect(facts[0]).toMatchObject({
      amount_minor: 5000,
      tax_minor: 1000,
      quantity: '2.00',
      days: 2,
      version_id: originalVersions[0],
      is_extension: false,
      reversal_count: 1,
    })
    expect(facts[0]!.period_end).toContain('2040-01-03')
  }, 120_000)

  it('enforces bounded manager corrections, audit provenance and exact whole-line reversal', async () => {
    await db.expectRejection(
      () =>
        db.asUser(staffId, (session) =>
          session.sql(
            `select public.optional_product_create($1, 'Staff catalogue bypass', null, 'other', 1000, 'USD', 'per_unit', 'standard', '{}'::uuid[])`,
            [organizationId],
          ),
        ),
      /only an agency administrator|not found/i,
    )
    await db.asAnon((session) =>
      session.expectRejection(
        () => session.sql(`select public.optional_product_list($1)`, [organizationId]),
        /permission denied|not authorized/i,
      ),
    )

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `insert into public.optional_products
          (organization_id, name, charge_kind, lifecycle_class, unit_price_minor, currency, pricing_basis)
         values ($1, 'Direct write bypass', 'other', 'standard', 1000, 'USD', 'per_unit')`,
            [organizationId],
          ),
        ),
      /permission denied/i,
    )

    const product = await createProduct({
      name: 'Correction GPS',
      price: 1000,
      basis: 'per_day',
      taxes: [vatId],
    })
    const correctionTaxVersions = await taxVersionIds()
    const now = Date.now()
    const rentalId = await createRental({
      startsAt: new Date(now - 2 * 86_400_000).toISOString(),
      endsAt: new Date(now + 3 * 86_400_000).toISOString(),
      billableDays: 5,
    })
    await db.asUser(ownerId, async (session) => {
      await session.sql(`select public.rental_confirm($1)`, [rentalId])
      await session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [rentalId])
    })
    const [line] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.rental_add_optional_product($1, $2, 1, 1000, $3::uuid[], gen_random_uuid()) as id`,
        [rentalId, product, correctionTaxVersions],
      ),
    )
    await db.expectRejection(
      () =>
        db.asUser(secondOwnerId, (session) =>
          session.sql(
            `select public.rental_add_optional_product($1, $2, 1, 1000, $3::uuid[], gen_random_uuid())`,
            [rentalId, product, correctionTaxVersions],
          ),
        ),
      /rental not found/i,
    )

    for (const [actor, code, reason] of [
      [staffId, 'wrong_quantity', 'Verified order correction evidence'],
      [managerId, null, 'Verified order correction evidence'],
      [managerId, 'unknown_code', 'Verified order correction evidence'],
      [managerId, 'wrong_quantity', 'short'],
    ] as const) {
      await db.expectRejection(
        () =>
          db.asUser(actor, (session) =>
            session.sql(`select public.rental_correct_optional_product_charge($1, $2, $3)`, [
              line!.id,
              code,
              reason,
            ]),
          ),
        /not found|supported billing correction|explain the evidence/i,
      )
    }
    await db.expectRejection(
      () =>
        db.asUser(secondOwnerId, (session) =>
          session.sql(
            `select public.rental_correct_optional_product_charge($1, 'wrong_quantity', 'Verified cross-agency correction')`,
            [line!.id],
          ),
        ),
      /not found/i,
    )

    await db.sql(
      `select app.billing_report_platform_state(true, 'test', 'Synthetic restricted billing state')`,
    )
    await db.sql(`select app.billing_replace_catalogue($1::jsonb)`, [
      JSON.stringify([
        {
          plan_key: 'standard',
          display_name: 'Standard',
          stripe_price_id: 'price_test_standard',
          currency: 'USD',
          amount_minor: 4900,
          interval: 'month',
          interval_count: 1,
          mode: 'test',
          sort_order: 0,
        },
      ]),
    ])
    try {
      await db.expectRejection(
        () =>
          db.asUser(managerId, (session) =>
            session.sql(
              `select public.rental_correct_optional_product_charge($1, 'wrong_quantity', 'Verified order correction evidence')`,
              [line!.id],
            ),
          ),
        /billing|write|subscription/i,
      )
    } finally {
      await db.sql(`select app.billing_replace_catalogue('[]'::jsonb)`)
      await db.sql(
        `select app.billing_report_platform_state(false, 'test', 'Synthetic billing gate cleared')`,
      )
    }

    const [invoice] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string; total_minor: number }>(
        `select id, total_minor::int as total_minor
           from public.rental_invoice_issue($1, gen_random_uuid())`,
        [rentalId],
      ),
    )

    const [reversal] = await db.asUser(managerId, (session) =>
      session.sql<{ id: string; reversal_reason: string; created_by: string }>(
        `select (public.rental_correct_optional_product_charge(
          $1, 'wrong_quantity', 'Verified order correction evidence'
        )).id as id`,
        [line!.id],
      ),
    )
    const [audit] = await db.sql<{
      amount_minor: number
      target_id: string
      reason: string
      created_by: string
      tax_minor: number
    }>(
      `select r.amount_minor, r.reverses_line_item_id::text as target_id,
              r.reversal_reason as reason, r.created_by::text as created_by,
              coalesce((select sum(s.tax_minor)::int from public.rental_line_item_tax_snapshots s where s.rental_line_item_id = r.id), 0) as tax_minor
         from public.rental_line_items r where r.id = $1`,
      [reversal!.id],
    )
    expect(audit).toMatchObject({
      amount_minor: -3000,
      target_id: line!.id,
      created_by: managerId,
      tax_minor: -600,
    })
    expect(audit!.reason).toContain('wrong_quantity')
    const replacementPreview = await db.asUser(managerId, async (session) => {
      const [row] = await session.sql<{ preview: { quote_id: string } }>(
        `select public.rental_invoice_reissue_preview($1) as preview`,
        [rentalId],
      )
      return row!.preview
    })
    const [replacement] = await db.asUser(managerId, (session) =>
      session.sql<{ id: string; total_minor: number }>(
        `select id, total_minor::int as total_minor
           from public.rental_invoice_reissue_confirm($1, $2, gen_random_uuid(), $3)`,
        [
          rentalId,
          'Replace after approved Optional Product billing correction',
          replacementPreview.quote_id,
        ],
      ),
    )
    const [originalInvoice] = await db.sql<{ status: string; total_minor: number }>(
      `select status, total_minor::int as total_minor from public.rental_invoices where id = $1`,
      [invoice!.id],
    )
    expect(invoice!.total_minor).toBe(53600)
    expect(replacement!.total_minor).toBe(50000)
    expect(originalInvoice).toEqual({ status: 'issued', total_minor: 53600 })
    await db.expectRejection(
      () =>
        db.asUser(managerId, (session) =>
          session.sql(
            `select public.rental_correct_optional_product_charge($1, 'wrong_quantity', 'Verified second correction')`,
            [line!.id],
          ),
        ),
      /already been reversed/i,
    )
  }, 120_000)
})

/*
 * DR-D R4.3. Optional Product commitment follows actual handover.
 *
 * The owner's commercial policy, stated plainly: while the vehicle has not
 * gone out, every eligible product comes back off again -- protection
 * included, on every pricing basis. The rule that replaced this one keyed off
 * the scheduled collection timestamp, so on a rental whose collection slot had
 * come and gone while the car sat on the forecourt, a product was committed
 * the moment it was sold. R4.1 let staff add products to such a rental and
 * left them unable to take any of them off again.
 *
 * These exercise the real shape of that failure: a Reserved rental whose
 * scheduled start is behind us and whose prospective service start is
 * therefore already past, which is the only configuration in which the old and
 * new rules disagree. The pairs on a future Reserved rental are kept alongside
 * so a regression that re-broke the ordinary case could not hide.
 */
describe('optional product commitment follows actual handover', () => {
  /** A rental the desk confirmed, whose collection time then passed uncollected. */
  async function historicalReserved(): Promise<string> {
    const rentalId = await createRental()
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [rentalId]),
    )
    // Confirmed while the collection date was still ahead; then time passed
    // and nobody came for the car. That is how RNT-2026-00037 arose.
    await db.sql(
      `update public.rentals
          set starts_at = now() - interval '3 days',
              ends_at = now() + interval '4 days'
        where id = $1`,
      [rentalId],
    )
    const [row] = await db.sql<{ status: string }>(
      `select status from public.rentals where id = $1`,
      [rentalId],
    )
    expect(row!.status).toBe('reserved')
    return rentalId
  }

  async function addProduct(
    rentalId: string,
    productId: string,
    price: number,
    quantity = 1,
    taxes: string[] = [],
  ): Promise<string> {
    const versions = await versionsFor(taxes)
    const [row] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.rental_add_optional_product($1,$2,$3,$4,$5::uuid[],$6) as id`,
        [rentalId, productId, quantity, price, versions, crypto.randomUUID()],
      ),
    )
    return row!.id
  }

  async function productLine(rentalId: string, productId: string) {
    const [row] = await db.sql<{
      id: string
      amount_minor: number
      tax_minor: number | null
    }>(
      `select l.id, l.amount_minor,
              (select sum(s.tax_minor)::int from public.rental_line_item_tax_snapshots s
                where s.rental_line_item_id = l.id) as tax_minor
         from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
        where f.rental_id = $1 and f.product_id = $2 and not f.is_extension
          and l.reverses_line_item_id is null`,
      [rentalId, productId],
    )
    return row!
  }

  async function totals(rentalId: string) {
    const [row] = await db.sql<{ extras_minor: number; total_minor: number; tax_minor: number }>(
      `select extras_minor, total_minor, tax_minor from public.rentals where id = $1`,
      [rentalId],
    )
    return row!
  }

  let perRental: string
  let perUnit: string
  let perDay: string
  let protectionId: string

  beforeAll(async () => {
    perRental = await createProduct({
      name: 'R43 Additional Driver',
      price: 4000,
      basis: 'per_rental',
      taxes: [vatId],
    })
    perUnit = await createProduct({
      name: 'R43 Child Seat',
      price: 1500,
      basis: 'per_unit',
      taxes: [vatId],
    })
    perDay = await createProduct({
      name: 'R43 GPS Navigation',
      price: 1000,
      basis: 'per_day',
      taxes: [vatId],
    })
    protectionId = await createProduct({
      name: 'R43 Vehicle Protection',
      chargeKind: 'insurance',
      price: 2500,
      basis: 'per_day',
      lifecycle: 'full_duration_protection',
      taxes: [vatId],
    })
  })

  const bases = () => [
    { label: 'Additional Driver, per rental', product: perRental, price: 4000, quantity: 1 },
    { label: 'Child Seat, per unit', product: perUnit, price: 1500, quantity: 2 },
    { label: 'GPS Navigation, per day', product: perDay, price: 1000, quantity: 1 },
    {
      label: 'Vehicle Protection, full-duration',
      product: protectionId,
      price: 2500,
      quantity: 1,
    },
  ]

  it('adds and removes every eligible product on a historical Reserved rental', async () => {
    for (const basis of bases()) {
      const rentalId = await historicalReserved()
      const before = await totals(rentalId)

      const lineId = await addProduct(rentalId, basis.product, basis.price, basis.quantity, [vatId])
      const line = await productLine(rentalId, basis.product)
      expect(lineId, `${basis.label} was not posted`).toBeTruthy()
      expect(line.id).toBeTruthy()
      expect(line.amount_minor).toBeGreaterThan(0)
      expect(line.tax_minor).toBeGreaterThan(0)

      const added = await totals(rentalId)
      expect(added.extras_minor, `${basis.label} did not reach extras`).toBe(
        before.extras_minor + line.amount_minor,
      )

      // The correction this package exists for: before the vehicle goes out,
      // ordinary whole-line reversal is available for every basis.
      const [reversal] = await db.asUser(ownerId, (session) =>
        session.sql<{ id: string }>(`select (public.rental_reverse_charge($1, $2)).id as id`, [
          line.id,
          `Removed before collection: ${basis.label}`,
        ]),
      )
      const [reversed] = await db.sql<{
        amount_minor: number
        reversal_tax_minor: number | null
        target: string
      }>(
        `select r.amount_minor,
                (select sum(s.tax_minor)::int from public.rental_line_item_tax_snapshots s
                  where s.rental_line_item_id = r.id) as reversal_tax_minor,
                r.reverses_line_item_id::text as target
           from public.rental_line_items r where r.id = $1`,
        [reversal!.id],
      )
      expect(reversed!.target, `${basis.label} reversal lost its target`).toBe(line.id)
      expect(reversed!.amount_minor).toBe(-line.amount_minor)
      expect(reversed!.reversal_tax_minor).toBe(-(line.tax_minor ?? 0))

      // The original charge is still on the contract: this is a reversal, not a delete.
      const [kept] = await db.sql<{ count: number }>(
        `select count(*)::int as count from public.rental_line_items where id = $1`,
        [line.id],
      )
      expect(kept!.count).toBe(1)

      const after = await totals(rentalId)
      expect(after.extras_minor, `${basis.label} did not come back off the total`).toBe(
        before.extras_minor,
      )
      expect(after.total_minor).toBe(before.total_minor)
    }
  })

  it('still adds and removes every eligible product on a future Reserved rental', async () => {
    for (const basis of bases()) {
      const rentalId = await createRental()
      await db.asUser(ownerId, (session) =>
        session.sql(`select public.rental_confirm($1)`, [rentalId]),
      )
      const before = await totals(rentalId)
      await addProduct(rentalId, basis.product, basis.price, basis.quantity, [vatId])
      const line = await productLine(rentalId, basis.product)
      await db.asUser(ownerId, (session) =>
        session.sql(`select public.rental_reverse_charge($1, $2)`, [
          line.id,
          `Removed before collection: ${basis.label}`,
        ]),
      )
      expect((await totals(rentalId)).extras_minor, basis.label).toBe(before.extras_minor)
    }
  })

  it('reports the rental as not commenced while it is reserved with a past start', async () => {
    const rentalId = await historicalReserved()
    await addProduct(rentalId, perDay, 1000, 1, [vatId])

    const reserved = await db.asUser(ownerId, (session) =>
      session.sql<{ rental_is_commenced: boolean }>(
        `select rental_is_commenced from public.rental_optional_product_timeline($1)`,
        [rentalId],
      ),
    )
    expect(reserved.every((row) => row.rental_is_commenced === false)).toBe(true)

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [rentalId]),
    )

    const active = await db.asUser(ownerId, (session) =>
      session.sql<{ rental_is_commenced: boolean }>(
        `select rental_is_commenced from public.rental_optional_product_timeline($1)`,
        [rentalId],
      ),
    )
    expect(active.every((row) => row.rental_is_commenced === true)).toBe(true)
  })

  it('locks protection and commenced services once the vehicle has gone out', async () => {
    const rentalId = await historicalReserved()
    await addProduct(rentalId, protectionId, 2500, 1, [vatId])
    await addProduct(rentalId, perDay, 1000, 1, [vatId])
    const protectionLine = await productLine(rentalId, protectionId)
    const standardLine = await productLine(rentalId, perDay)

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [rentalId]),
    )

    // Direct database calls, not interface actions: the restriction has to live
    // in the database or it does not exist.
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.rental_reverse_charge($1, 'Attempted after handover')`, [
            protectionLine.id,
          ]),
        ),
      /protection is locked after the vehicle has been handed over/i,
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.rental_reverse_charge($1, 'Attempted after handover')`, [
            standardLine.id,
          ]),
        ),
      /committed because its service has begun/i,
    )
  })

  it('keeps protection and commenced services locked beyond the active phase', async () => {
    // `status = 'active'` is true for exactly one phase of a rental's life, so
    // a guard written only against it says nothing about a rental that has
    // moved on. The expression it replaced covered those states by accident,
    // because `clock_timestamp() >= starts_at` stays true forever once a
    // rental has started. This walks past the active phase deliberately.
    const rentalId = await historicalReserved()
    await addProduct(rentalId, protectionId, 2500, 1, [vatId])
    await addProduct(rentalId, perDay, 1000, 1, [vatId])
    const protectionLine = await productLine(rentalId, protectionId)
    const standardLine = await productLine(rentalId, perDay)

    const refuses = (lineItemId: string, message: RegExp) =>
      db.expectRejection(
        () =>
          db.asUser(ownerId, (session) =>
            session.sql(`select public.rental_reverse_charge($1, 'Attempted after the fact')`, [
              lineItemId,
            ]),
          ),
        message,
      )

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [rentalId]),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_check_in($1, 150, null, null, now())`, [rentalId]),
    )

    // Returned, completion pending. The rental is still active, so this is the
    // easy half; it is here because the interface now distinguishes the two.
    const [returned] = await db.sql<{ status: string; returned: boolean }>(
      `select status::text as status, returned_at is not null as returned
         from public.rentals where id = $1`,
      [rentalId],
    )
    expect(returned).toEqual({ status: 'active', returned: true })
    await refuses(protectionLine.id, /protection is locked/i)

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_complete($1)`, [rentalId]),
    )
    const [completed] = await db.sql<{ status: string }>(
      `select status::text as status from public.rentals where id = $1`,
      [rentalId],
    )
    expect(completed!.status).toBe('completed')

    // The half that actually regressed: both came off again on a completed
    // rental until `app.guard_optional_product_reversal` learned that handover
    // is the active and completed states together.
    await refuses(protectionLine.id, /protection is locked/i)
    await refuses(standardLine.id, /committed because its service has begun/i)

    // And the flag the interface reads agrees, so it cannot offer a removal
    // the database would refuse.
    const timeline = await db.asUser(ownerId, (session) =>
      session.sql<{ rental_is_commenced: boolean }>(
        `select rental_is_commenced from public.rental_optional_product_timeline($1)`,
        [rentalId],
      ),
    )
    expect(timeline.every((row) => row.rental_is_commenced === true)).toBe(true)
  })

  it('keeps the authorized correction pathway open after handover', async () => {
    const rentalId = await historicalReserved()
    await addProduct(rentalId, perDay, 1000, 1, [vatId])
    const line = await productLine(rentalId, perDay)
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [rentalId]),
    )

    const [corrected] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select (public.rental_correct_optional_product_charge($1, $2, $3)).id as id`,
        [line.id, 'duplicate_post', 'Posted twice by the desk in error.'],
      ),
    )
    expect(corrected!.id).toBeTruthy()
  })
})
