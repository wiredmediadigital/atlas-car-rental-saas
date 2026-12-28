// @vitest-environment node
/**
 * The Release B protection amendment: one place to configure a package, one
 * place to buy it, and a checkout that acknowledges rather than sells.
 *
 * WHAT THE OWNER FOUND. Protection could be bought in Optional products and
 * chosen again at checkout. Two ways to buy the same thing means two places
 * for the price, the tax and the excess to disagree.
 *
 * The fixture below is the one the owner used in staging acceptance, and the
 * arithmetic is asserted against their figures rather than against itself:
 * Vehicle Protection at $25/day with a $500 excess across the fleet, Premium
 * at $40/day with a $100 excess on selected vehicles, VAT at 20%, and a
 * three-day rental with a $300 base charge. Standard comes to $90 including
 * VAT and a rental total of $450; premium to $144 and $504.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let adminId: string
let staffId: string
let organizationId: string
let outsiderId: string
let otherOrganizationId: string
let vatId: string

let seed = 0

/** The owner's staging figures, in minor units. */
const DAILY_RATE = 10_000 // $100/day
const DAYS = 3
const BASE_NET = DAILY_RATE * DAYS // $300
const STANDARD_PER_DAY = 2_500 // $25/day
const PREMIUM_PER_DAY = 4_000 // $40/day
const STANDARD_EXCESS = 50_000 // $500
const PREMIUM_EXCESS = 10_000 // $100
const VAT_PPM = 200_000 // 20%

type Pkg = {
  id: string
  name: string
  charge_kind: string
  lifecycle_class: string
  unit_price_minor: number
  pricing_basis: string
  protection_classification: string | null
  customer_excess_minor: number | null
  offered_at_checkout: boolean | null
  display_order: number | null
  coverage_conditions: string | null
  coverage_exclusions: string | null
  archived_at: string | null
}

const upsert = (
  userId: string,
  args: {
    productId?: string | null
    name: string
    description?: string | null
    unitPriceMinor: number
    taxIds?: string[]
    classification?: string | null
    excessMinor?: number | null
    conditions?: string | null
    exclusions?: string | null
    packageGroup?: string | null
    displayOrder?: number | null
    availableForSelection?: boolean
    vehicleIds?: string[]
    orgId?: string
  },
) =>
  db.asUser(userId, (session) =>
    session.sql<{ id: string }>(
      `select public.protection_package_upsert(
         $1,$2,$3,$4,$5,'USD'::public.currency_code,$6,$7,$8,$9,$10,$11,$12,$13,$14) as id`,
      [
        args.orgId ?? organizationId,
        args.productId ?? null,
        args.name,
        args.description ?? null,
        args.unitPriceMinor,
        args.taxIds ?? [],
        args.classification ?? null,
        args.excessMinor ?? null,
        args.conditions ?? null,
        args.exclusions ?? null,
        args.packageGroup ?? null,
        args.displayOrder ?? null,
        args.availableForSelection ?? true,
        args.vehicleIds ?? [],
      ],
    ),
  )

const packageById = async (id: string) =>
  (
    await db.sql<Pkg>(
      `select id, name, charge_kind::text, lifecycle_class, unit_price_minor, pricing_basis,
              protection_classification, customer_excess_minor, offered_at_checkout,
              display_order, coverage_conditions, coverage_exclusions, archived_at::text
         from public.optional_products where id = $1`,
      [id],
    )
  )[0]!

const vehiclesFor = async (productId: string) =>
  (
    await db.sql<{ vehicle_id: string }>(
      `select vehicle_id from public.optional_product_vehicles where optional_product_id = $1`,
      [productId],
    )
  ).map((r) => r.vehicle_id)

async function makeVehicle(orgId = organizationId) {
  seed += 1
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
       odometer, daily_rate_minor, pricing_model)
     values ($1,'Toyota','Corolla',$2,'USD',0,$3,'daily') returning id`,
    [orgId, `PRO-${seed}`, DAILY_RATE],
  )
  return vehicle!.id
}

/**
 * One vehicle cannot be on two rentals at once -- `rentals_no_vehicle_overlap`
 * says so -- so each fixture rental starts a week after the last. The period
 * length is what the figures depend on, not when it falls.
 */
let rentalOffsetWeeks = 0
async function makeRental(vehicleId: string, orgId = organizationId) {
  seed += 1
  rentalOffsetWeeks += 1
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, customer_type, first_name, last_name)
     values ($1,'individual','Protection',$2) returning id`,
    [orgId, `Case ${seed}`],
  )
  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals (organization_id, vehicle_id, customer_id, starts_at, ends_at,
       currency, status, daily_rate_minor, billable_days, tax_rate_bps, deposit_minor,
       pricing_model, subtotal_minor)
     values ($1,$2,$3,
       now() + ($6 || ' weeks')::interval,
       now() + ($6 || ' weeks')::interval + interval '${DAYS} days',
       'USD','reserved',$4,${DAYS},0,0,'daily',$5)
     returning id`,
    [orgId, vehicleId, customer!.id, DAILY_RATE, BASE_NET, String(rentalOffsetWeeks)],
  )
  return rental!.id
}

/**
 * Buys a package the way the product does: quote from the server, then add
 * with the figures that quote carried.
 *
 * The preview reports the price and the tax components; the add refuses unless
 * it is handed the current tax VERSION ids, which is the optimistic check that
 * stops a desk committing a quote the catalogue has moved under. The versions
 * are read the same way the function reads them.
 */
async function addProtection(userId: string, rentalId: string, productId: string) {
  const [quote] = await db.asUser(userId, (session) =>
    session.sql<{ preview: { unit_price_minor: number } }>(
      `select public.rental_optional_product_preview($1,$2,1) as preview`,
      [rentalId, productId],
    ),
  )
  const [versions] = await db.sql<{ ids: string[] }>(
    `select coalesce(array_agg(v.id order by pt.component_order), '{}'::uuid[]) as ids
       from public.optional_product_taxes pt
       join lateral (
         select x.id from public.organization_tax_versions x
          where x.tax_id = pt.tax_id and x.organization_id = pt.organization_id
            and x.effective_to is null order by x.version desc limit 1
       ) v on true
      where pt.optional_product_id = $1`,
    [productId],
  )
  return db.asUser(userId, (session) =>
    session.sql(`select public.rental_add_optional_product($1,$2,1,$3,$4,gen_random_uuid())`, [
      rentalId,
      productId,
      quote!.preview.unit_price_minor,
      versions!.ids,
    ]),
  )
}

const protectionLines = async (rentalId: string) =>
  db.sql<{ amount_minor: number; description: string; kind: string }>(
    `select l.amount_minor, l.description, l.kind::text
       from public.rental_line_items l
       join public.rental_line_item_optional_products f on f.line_item_id = l.id
      where l.rental_id = $1 and f.lifecycle_class = 'full_duration_protection'
        and l.reverses_line_item_id is null
      order by l.created_at`,
    [rentalId],
  )

const rentalRow = async (rentalId: string) =>
  (
    await db.sql<{
      protection_decision: string
      protection_terms: Record<string, unknown> | null
      protection_terms_acknowledged_at: string | null
      protection_terms_acknowledged_by: string | null
      total_minor: number
    }>(
      `select protection_decision, protection_terms,
              protection_terms_acknowledged_at::text, protection_terms_acknowledged_by,
              total_minor
         from public.rentals where id = $1`,
      [rentalId],
    )
  )[0]!

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@protection.test',
    fullName: 'Protection Owner',
    organizationName: 'Protection Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!
  await db.sql(`update public.organizations set default_currency = 'USD' where id = $1`, [
    organizationId,
  ])

  const admin = await signUp(db, { email: 'admin@protection.test' })
  adminId = admin.userId
  await addMember(db, organizationId, adminId, 'admin')

  const staff = await signUp(db, { email: 'staff@protection.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'owner@protection-other.test',
    organizationName: 'Other Protection Agency',
  })
  outsiderId = other.userId
  otherOrganizationId = other.organizationId!

  const [vat] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1,'vat','VAT',${VAT_PPM},'VAT-TEST') as id`,
      [organizationId],
    ),
  )
  vatId = vat!.id
}, 600_000)

afterAll(async () => db?.close())

describe('configuring a package, in one place', () => {
  it('creates one whole from Protection and waivers, with no optional product made first', async () => {
    const vehicleA = await makeVehicle()
    const [created] = await upsert(adminId, {
      name: 'Vehicle Protection',
      description: 'Covers bodywork and glass.',
      unitPriceMinor: STANDARD_PER_DAY,
      taxIds: [vatId],
      classification: 'damage_waiver',
      excessMinor: STANDARD_EXCESS,
      conditions: 'Covers bodywork and glass.',
      exclusions: 'Does not cover the interior.',
      displayOrder: 1,
      availableForSelection: true,
      vehicleIds: [],
    })

    const pkg = await packageById(created!.id)
    expect(pkg.name).toBe('Vehicle Protection')
    expect(pkg.lifecycle_class).toBe('full_duration_protection')
    expect(pkg.pricing_basis).toBe('per_day')
    expect(pkg.unit_price_minor).toBe(STANDARD_PER_DAY)
    expect(pkg.customer_excess_minor).toBe(STANDARD_EXCESS)
    expect(pkg.protection_classification).toBe('damage_waiver')
    expect(pkg.offered_at_checkout).toBe(true)

    // Taxes and applicability were set by the same call.
    const [taxes] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.optional_product_taxes where optional_product_id = $1`,
      [created!.id],
    )
    expect(taxes!.n).toBe('1')
    // An empty vehicle list means the whole fleet, which the table says by
    // holding nothing.
    expect(await vehiclesFor(created!.id)).toHaveLength(0)
    expect(vehicleA).toBeTruthy()
  })

  it('keeps the financial classification while showing the real one', async () => {
    const [created] = await upsert(adminId, {
      name: 'Waiver, not insurance',
      unitPriceMinor: STANDARD_PER_DAY,
      classification: 'damage_waiver',
    })
    const pkg = await packageById(created!.id)
    // `insurance` is what the ledger, the tax engine and every existing
    // protection line already use. What the customer is told it is comes from
    // the classification beside it.
    expect(pkg.charge_kind).toBe('insurance')
    expect(pkg.protection_classification).toBe('damage_waiver')
  })

  it('edits price, taxes, excess and applicability from the same call', async () => {
    const vehicle = await makeVehicle()
    const [created] = await upsert(adminId, {
      name: 'Premium Vehicle Protection',
      unitPriceMinor: STANDARD_PER_DAY,
      classification: 'damage_waiver',
      excessMinor: STANDARD_EXCESS,
      availableForSelection: false,
    })

    await upsert(adminId, {
      productId: created!.id,
      name: 'Premium Vehicle Protection',
      unitPriceMinor: PREMIUM_PER_DAY,
      taxIds: [vatId],
      classification: 'damage_waiver',
      excessMinor: PREMIUM_EXCESS,
      conditions: 'Covers bodywork, glass and the interior.',
      availableForSelection: true,
      vehicleIds: [vehicle],
    })

    const pkg = await packageById(created!.id)
    expect(pkg.unit_price_minor).toBe(PREMIUM_PER_DAY)
    expect(pkg.customer_excess_minor).toBe(PREMIUM_EXCESS)
    expect(pkg.offered_at_checkout).toBe(true)
    expect(pkg.coverage_conditions).toMatch(/interior/)
    expect(await vehiclesFor(created!.id)).toEqual([vehicle])
  })

  it('refuses to turn an ordinary extra into a protection package', async () => {
    const [extra] = await db.asUser(adminId, (session) =>
      session.sql<{ id: string }>(
        `select public.optional_product_create(
           $1,'Child seat',null,'child_seat'::public.rental_charge_kind,
           1500,'USD'::public.currency_code,'per_rental','standard','{}'::uuid[]) as id`,
        [organizationId],
      ),
    )
    await expect(
      upsert(adminId, {
        productId: extra!.id,
        name: 'Child seat',
        unitPriceMinor: 1500,
        classification: 'damage_waiver',
      }),
    ).rejects.toThrow(/ordinary extra, not a protection package/i)
  })

  it('refuses a package from somebody who is not an administrator', async () => {
    await expect(upsert(staffId, { name: 'Sneaky cover', unitPriceMinor: 100 })).rejects.toThrow(
      /administrator/i,
    )
  })

  it('refuses a package in somebody else agency', async () => {
    await expect(
      upsert(outsiderId, {
        orgId: organizationId,
        name: 'Cross-tenant cover',
        unitPriceMinor: 100,
      }),
    ).rejects.toThrow(/administrator|not found/i)
  })

  it('leaves nothing behind when part of the configuration is refused', async () => {
    const before = await db.sql<{ n: string }>(
      `select count(*)::text n from public.optional_products where organization_id = $1`,
      [organizationId],
    )
    await expect(
      upsert(adminId, {
        name: 'Impossible package',
        unitPriceMinor: STANDARD_PER_DAY,
        classification: 'not_a_real_classification',
      }),
    ).rejects.toThrow()
    const after = await db.sql<{ n: string }>(
      `select count(*)::text n from public.optional_products where organization_id = $1`,
      [organizationId],
    )
    // The product creation and the configuration are one transaction, so a
    // refusal at the second step must not leave the first behind.
    expect(after[0]!.n).toBe(before[0]!.n)
  })
})

describe('buying it on a rental, with the owner own figures', () => {
  let standardId: string
  let premiumId: string
  let premiumVehicle: string

  beforeAll(async () => {
    premiumVehicle = await makeVehicle()
    const [standard] = await upsert(adminId, {
      name: 'Fleet Vehicle Protection',
      unitPriceMinor: STANDARD_PER_DAY,
      taxIds: [vatId],
      classification: 'damage_waiver',
      excessMinor: STANDARD_EXCESS,
      conditions: 'Covers bodywork and glass.',
      exclusions: 'Does not cover the interior.',
      displayOrder: 1,
      vehicleIds: [],
    })
    standardId = standard!.id
    const [premium] = await upsert(adminId, {
      name: 'Premium Fleet Protection',
      unitPriceMinor: PREMIUM_PER_DAY,
      taxIds: [vatId],
      classification: 'damage_waiver',
      excessMinor: PREMIUM_EXCESS,
      displayOrder: 2,
      vehicleIds: [premiumVehicle],
    })
    premiumId = premium!.id
  })

  it('charges standard protection at $25 a day over three days, with VAT', async () => {
    const rental = await makeRental(await makeVehicle())
    await addProtection(staffId, rental, standardId)

    const lines = await protectionLines(rental)
    expect(lines).toHaveLength(1)
    expect(lines[0]!.amount_minor).toBe(STANDARD_PER_DAY * DAYS) // $75 net

    const [tax] = await db.sql<{ tax_minor: number }>(
      `select coalesce(sum(s.tax_minor),0)::bigint tax_minor
         from public.rental_line_item_tax_snapshots s
         join public.rental_line_items l on l.id = s.rental_line_item_id
        where l.rental_id = $1 and l.kind = 'insurance'`,
      [rental],
    )
    // $75 net plus 20% is $90 including VAT.
    expect(STANDARD_PER_DAY * DAYS + tax!.tax_minor).toBe(9_000)
  })

  it('charges premium protection at $40 a day over three days, with VAT', async () => {
    const rental = await makeRental(premiumVehicle)
    await addProtection(staffId, rental, premiumId)

    const lines = await protectionLines(rental)
    expect(lines[0]!.amount_minor).toBe(PREMIUM_PER_DAY * DAYS) // $120 net

    const [tax] = await db.sql<{ tax_minor: number }>(
      `select coalesce(sum(s.tax_minor),0)::bigint tax_minor
         from public.rental_line_item_tax_snapshots s
         join public.rental_line_items l on l.id = s.rental_line_item_id
        where l.rental_id = $1 and l.kind = 'insurance'`,
      [rental],
    )
    // $120 net plus 20% is $144 including VAT.
    expect(PREMIUM_PER_DAY * DAYS + tax!.tax_minor).toBe(14_400)
  })

  it('refuses a package the vehicle is not eligible for', async () => {
    const rental = await makeRental(await makeVehicle())
    await expect(addProtection(staffId, rental, premiumId)).rejects.toThrow()
  })

  it('refuses a second full-duration package on the same rental', async () => {
    const rental = await makeRental(premiumVehicle)
    await addProtection(staffId, rental, standardId)
    await expect(addProtection(staffId, rental, premiumId)).rejects.toThrow()
  })

  it('records acceptance from the purchase, with the terms that were agreed', async () => {
    const rental = await makeRental(await makeVehicle())
    await addProtection(staffId, rental, standardId)

    const row = await rentalRow(rental)
    expect(row.protection_decision).toBe('accepted')
    expect(row.protection_terms).not.toBeNull()
    expect(row.protection_terms!.customer_excess_minor).toBe(STANDARD_EXCESS)
    expect(row.protection_terms!.product_name).toBe('Fleet Vehicle Protection')
  })

  it('keeps the agreed terms when the catalogue changes afterwards', async () => {
    const rental = await makeRental(await makeVehicle())
    await addProtection(staffId, rental, standardId)

    await upsert(adminId, {
      productId: standardId,
      name: 'Fleet Vehicle Protection',
      unitPriceMinor: PREMIUM_PER_DAY,
      taxIds: [vatId],
      classification: 'damage_waiver',
      excessMinor: 1,
      conditions: 'Rewritten after the fact.',
      vehicleIds: [],
    })

    const row = await rentalRow(rental)
    expect(row.protection_terms!.customer_excess_minor).toBe(STANDARD_EXCESS)
    expect(row.protection_terms!.unit_price_minor).toBe(STANDARD_PER_DAY)
    expect((await protectionLines(rental))[0]!.amount_minor).toBe(STANDARD_PER_DAY * DAYS)

    // Put it back for anything that runs after this.
    await upsert(adminId, {
      productId: standardId,
      name: 'Fleet Vehicle Protection',
      unitPriceMinor: STANDARD_PER_DAY,
      taxIds: [vatId],
      classification: 'damage_waiver',
      excessMinor: STANDARD_EXCESS,
      conditions: 'Covers bodywork and glass.',
      exclusions: 'Does not cover the interior.',
      vehicleIds: [],
    })
  })
})

describe('what checkout may and may not do', () => {
  let packageId: string

  beforeAll(async () => {
    const [pkg] = await upsert(adminId, {
      name: 'Checkout Protection',
      unitPriceMinor: STANDARD_PER_DAY,
      taxIds: [vatId],
      classification: 'damage_waiver',
      excessMinor: STANDARD_EXCESS,
      vehicleIds: [],
    })
    packageId = pkg!.id
  })

  it('records who reviewed the terms, and when, without creating a charge', async () => {
    const rental = await makeRental(await makeVehicle())
    await addProtection(staffId, rental, packageId)
    const before = await protectionLines(rental)

    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_acknowledge_protection_terms($1)`, [rental]),
    )

    const row = await rentalRow(rental)
    expect(row.protection_terms_acknowledged_at).not.toBeNull()
    expect(row.protection_terms_acknowledged_by).toBe(staffId)
    expect(await protectionLines(rental)).toEqual(before)
  })

  it('does not overwrite who actually did the review', async () => {
    const rental = await makeRental(await makeVehicle())
    await addProtection(staffId, rental, packageId)
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_acknowledge_protection_terms($1)`, [rental]),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_acknowledge_protection_terms($1)`, [rental]),
    )
    expect((await rentalRow(rental)).protection_terms_acknowledged_by).toBe(staffId)
  })

  it('refuses to acknowledge terms nobody has decided yet', async () => {
    const rental = await makeRental(await makeVehicle())
    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select public.rental_acknowledge_protection_terms($1)`, [rental]),
      ),
    ).rejects.toThrow(/before confirming it was reviewed/i)
  })

  it('stops being acknowledged when the protection it described changes', async () => {
    const rental = await makeRental(await makeVehicle())
    await addProtection(staffId, rental, packageId)
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_acknowledge_protection_terms($1)`, [rental]),
    )
    expect((await rentalRow(rental)).protection_terms_acknowledged_at).not.toBeNull()

    // The customer changes their mind and the desk amends the rental. What was
    // reviewed is no longer what is agreed.
    const [line] = await db.sql<{ id: string }>(
      `select l.id from public.rental_line_items l
         join public.rental_line_item_optional_products f on f.line_item_id = l.id
        where l.rental_id = $1 and f.lifecycle_class = 'full_duration_protection'`,
      [rental],
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_reverse_charge($1,'Customer changed their mind')`, [
        line!.id,
      ]),
    )

    const row = await rentalRow(rental)
    expect(row.protection_terms_acknowledged_at).toBeNull()
    expect(row.protection_terms_acknowledged_by).toBeNull()
  })

  it('refuses an acknowledgement from another agency', async () => {
    const rental = await makeRental(await makeVehicle())
    await addProtection(staffId, rental, packageId)
    await expect(
      db.asUser(outsiderId, (session) =>
        session.sql(`select public.rental_acknowledge_protection_terms($1)`, [rental]),
      ),
    ).rejects.toThrow(/not found/i)
    expect(otherOrganizationId).toBeTruthy()
  })
})

describe('rentals without protection, which are not all the same', () => {
  it('keeps a decline and a not-applicable apart, and infers neither', async () => {
    const declined = await makeRental(await makeVehicle())
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1,'declined',null)`, [
        declined,
      ]),
    )
    expect((await rentalRow(declined)).protection_decision).toBe('declined')

    const notApplicable = await makeRental(await makeVehicle())
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1,'not_applicable',null)`, [
        notApplicable,
      ]),
    )
    expect((await rentalRow(notApplicable)).protection_decision).toBe('not_applicable')

    // And a rental nobody has been asked about is neither.
    const untouched = await makeRental(await makeVehicle())
    expect((await rentalRow(untouched)).protection_decision).toBe('not_recorded')
  })

  it('refuses an accepted decision that has no purchase behind it', async () => {
    const rental = await makeRental(await makeVehicle())
    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select public.rental_record_protection_decision($1,'accepted',null)`, [
          rental,
        ]),
      ),
    ).rejects.toThrow(/recorded by adding the protection product/i)
  })

  it('refuses a decline that contradicts an active protection charge', async () => {
    const [pkg] = await upsert(adminId, {
      name: 'Contradiction Protection',
      unitPriceMinor: STANDARD_PER_DAY,
      classification: 'damage_waiver',
      excessMinor: STANDARD_EXCESS,
      vehicleIds: [],
    })
    const rental = await makeRental(await makeVehicle())
    await addProtection(staffId, rental, pkg!.id)
    await expect(
      db.asUser(staffId, (session) =>
        session.sql(`select public.rental_record_protection_decision($1,'declined',null)`, [
          rental,
        ]),
      ),
    ).rejects.toThrow(/already has protection/i)
  })
})
