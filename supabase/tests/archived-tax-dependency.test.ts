// @vitest-environment node
/**
 * W2-F02 and W2-F03 — what archiving a tax actually did to seven products.
 *
 * The owner archived a tax in agency settings. Additional Driver, Booster
 * Seat, GPS Navigation, Interior Cleaning, Vehicle Collection, Vehicle
 * Protection and Wi-Fi Hotspot then answered "You do not have permission to do
 * that." Other products kept working, under the same user on the same rental,
 * which is the part the report could not explain.
 *
 * This reproduces it from the agency's side rather than from the trigger's:
 * configure, archive, watch the product refuse, read the sentence the desk
 * would read, then correct the configuration and watch it work again.
 *
 * The directive warns against assuming all seven share one cause. They are
 * therefore built as seven distinct products with distinct charge kinds and
 * lifecycles, including the insurance-kind one that the separate vehicle
 * protection work also touches, and each is exercised on its own.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string
let vatId: string
let gstId: string
let sequence = 0

interface ProductSpec {
  readonly key: string
  readonly name: string
  readonly chargeKind: string
  readonly basis: string
  readonly lifecycle: string
}

/** The seven the owner named, with the shapes the product actually allows. */
const AFFECTED: readonly ProductSpec[] = [
  {
    key: 'driver',
    name: 'Additional Driver',
    chargeKind: 'additional_driver',
    basis: 'per_day',
    lifecycle: 'standard',
  },
  {
    key: 'seat',
    name: 'Booster Seat',
    chargeKind: 'child_seat',
    basis: 'per_unit',
    lifecycle: 'standard',
  },
  {
    key: 'gps',
    name: 'GPS Navigation',
    chargeKind: 'other',
    basis: 'per_day',
    lifecycle: 'standard',
  },
  {
    key: 'clean',
    name: 'Interior Cleaning',
    chargeKind: 'cleaning',
    basis: 'per_rental',
    lifecycle: 'standard',
  },
  {
    key: 'collect',
    name: 'Vehicle Collection',
    chargeKind: 'collection',
    basis: 'per_rental',
    lifecycle: 'standard',
  },
  {
    key: 'protect',
    name: 'Vehicle Protection',
    chargeKind: 'insurance',
    basis: 'per_day',
    lifecycle: 'full_duration_protection',
  },
  {
    key: 'wifi',
    name: 'Wi-Fi Hotspot',
    chargeKind: 'other',
    basis: 'per_day',
    lifecycle: 'standard',
  },
]

const createProduct = async (spec: ProductSpec, taxes: string[]): Promise<string> => {
  const [row] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.optional_product_create(
         $1, $2, null, $3::public.rental_charge_kind, 2500, 'USD', $4, $5, $6::uuid[]
       ) as id`,
      [organizationId, spec.name, spec.chargeKind, spec.basis, spec.lifecycle, taxes],
    ),
  )
  return row!.id
}

const updateProductTaxes = (productId: string, spec: ProductSpec, taxes: string[]) =>
  db.asUser(ownerId, (session) =>
    session.sql(
      `select public.optional_product_update(
         $1, $2, null, $3::public.rental_charge_kind, 2500, 'USD', $4, $5, $6::uuid[]
       )`,
      [productId, spec.name, spec.chargeKind, spec.basis, spec.lifecycle, taxes],
    ),
  )

const versionsFor = async (taxIds: readonly string[]): Promise<string[]> => {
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
    [[...taxIds]],
  )
  return rows.map((row) => row.id)
}

/** A reserved rental, far enough in the future that protection may be added. */
async function freshRental(): Promise<string> {
  sequence += 1
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Fixture', 'Tax', $2, 'USD', 10000) returning id`,
    [organizationId, `TAX-${String(sequence).padStart(4, '0')}`],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Tax', 'Renter') returning id`,
    [organizationId],
  )
  const starts = new Date(Date.UTC(2045, 0, 1) + sequence * 10 * 86_400_000).toISOString()
  const ends = new Date(Date.UTC(2045, 0, 4) + sequence * 10 * 86_400_000).toISOString()
  const [rental] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select id from public.rental_create_taxed(
         $1, $2, $3, $4::timestamptz, $5::timestamptz, 3,
         '{}'::uuid[], '{}'::uuid[], null, null, null, 0, 'daily', 10000, 0, 0, 0, null,
         '[]'::jsonb, false, gen_random_uuid()
       )`,
      [vehicle!.id, customer!.id, customer!.id, starts, ends],
    ),
  )
  return rental!.id
}

const addToRental = async (rentalId: string, productId: string, taxes: readonly string[]) => {
  const versions = await versionsFor(taxes)
  return db.asUser(ownerId, (session) =>
    session.sql(`select public.rental_add_optional_product($1,$2,$3,$4,$5::uuid[],$6) as id`, [
      rentalId,
      productId,
      1,
      2500,
      versions,
      crypto.randomUUID(),
    ]),
  )
}

let taxSequence = 0

/** A tax of this test's own, so archiving it affects nothing else here. */
async function ownTax(label: string): Promise<{ id: string; name: string }> {
  taxSequence += 1
  const name = `${label} ${taxSequence}`
  const [row] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, $2, $3, 175000, $4) as id`,
      [organizationId, `own_${taxSequence}`, name, `OWN-${taxSequence}`],
    ),
  )
  return { id: row!.id, name }
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'archived-tax-owner@example.test',
    fullName: 'Tax Owner',
    organizationName: 'Tax Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const [vat] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, 'legacy_vat', 'Legacy VAT', 200000, 'VAT-1') as id`,
      [organizationId],
    ),
  )
  vatId = vat!.id
  const [gst] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, 'gst', 'GST', 130000, 'GST-1') as id`,
      [organizationId],
    ),
  )
  gstId = gst!.id
})

afterAll(async () => {
  await db?.close()
})

describe('W2-F02 — an archived tax takes its products down with it', () => {
  it('blocks each affected product, and leaves the others working', async () => {
    const affected = new Map<string, string>()
    for (const spec of AFFECTED) {
      affected.set(spec.key, await createProduct(spec, [vatId]))
    }
    // The control: same agency, same user, same rental, a tax that is not
    // being archived. If this one also fails the cause is something else.
    const untouched = await createProduct(
      {
        key: 'ctl',
        name: 'Control Product',
        chargeKind: 'other',
        basis: 'per_day',
        lifecycle: 'standard',
      },
      [gstId],
    )
    const untaxed = await createProduct(
      {
        key: 'none',
        name: 'Untaxed Product',
        chargeKind: 'other',
        basis: 'per_day',
        lifecycle: 'standard',
      },
      [],
    )

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_archive($1)`, [vatId]),
    )

    for (const spec of AFFECTED) {
      const rentalId = await freshRental()
      const message = await db.expectRejection(
        () => addToRental(rentalId, affected.get(spec.key)!, [vatId]),
        /is archived and cannot be applied to this item/,
      )
      // The sentence has to name the tax. "Something is archived" leaves the
      // administrator searching every product in the agency.
      expect(message, `${spec.name} should name the archived tax`).toContain('Legacy VAT')
    }

    const controlRental = await freshRental()
    await addToRental(controlRental, untouched, [gstId])
    await addToRental(controlRental, untaxed, [])
  })

  it('tells the administrator what to do about it, rather than what they may not do', async () => {
    const tax = await ownTax('Probe Tax')
    const product = await createProduct(
      {
        key: 'x',
        name: 'Mapping Probe',
        chargeKind: 'other',
        basis: 'per_day',
        lifecycle: 'standard',
      },
      [tax.id],
    )
    const rentalId = await freshRental()
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_archive($1)`, [tax.id]),
    )

    const message = await db.expectRejection(() => addToRental(rentalId, product, [tax.id]))

    // The refusal the owner actually met said nothing they could act on, and
    // carried SQLSTATE 42501, which the client renders as a permission denial.
    // Each of the three routes out of this state is named here.
    expect(message).toMatch(/Replace it with an active tax/)
    expect(message).toMatch(/remove it to leave the item untaxed/)
    expect(message).toMatch(/restore it in Settings/)
    expect(message).not.toMatch(/permission/i)
  })

  it('keeps a tax from another agency a tenant refusal that names nothing', async () => {
    const other = await signUp(db, {
      email: 'archived-tax-other@example.test',
      fullName: 'Other',
      organizationName: 'Other Tax Agency',
      currency: 'USD',
    })
    const [foreign] = await db.asUser(other.userId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'foreign', 'Foreign', 100000, 'F-1') as id`,
        [other.organizationId],
      ),
    )

    const message = await db.expectRejection(
      () =>
        createProduct(
          {
            key: 'f',
            name: 'Foreign Tax Product',
            chargeKind: 'other',
            basis: 'per_day',
            lifecycle: 'standard',
          },
          [foreign!.id],
        ),
      /do not belong to this agency/,
    )
    expect(message).not.toContain('Foreign')
  })
})

describe('W2-F03 — correcting the configuration that is doing the blocking', () => {
  it('lets an administrator replace the archived tax with an active one', async () => {
    const spec = AFFECTED[0]!
    const retiring = await ownTax('Retiring Tax')
    const product = await createProduct(spec, [retiring.id])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_archive($1)`, [retiring.id]),
    )

    const blocked = await freshRental()
    await db.expectRejection(
      () => addToRental(blocked, product, [retiring.id]),
      /is archived and cannot be applied to this item/,
    )

    // Point the product at an active tax instead. This is the correction the
    // administrator could not make through the form, because the archived
    // association was neither visible nor removable there.
    const replacement = await ownTax('Replacement Tax')
    await updateProductTaxes(product, spec, [replacement.id])

    const working = await freshRental()
    await addToRental(working, product, [replacement.id])
  })

  it('lets an administrator make a product non-taxable instead', async () => {
    const spec = AFFECTED[2]!
    const retiring = await ownTax('Untaxing Tax')
    const product = await createProduct(spec, [retiring.id])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_archive($1)`, [retiring.id]),
    )

    const rentalId = await freshRental()
    await updateProductTaxes(product, spec, [])
    await addToRental(rentalId, product, [])
  })

  it('restoring the archived tax is the other way back', async () => {
    const spec = AFFECTED[4]!
    const retiring = await ownTax('Restorable Tax')
    const product = await createProduct(spec, [retiring.id])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_archive($1)`, [retiring.id]),
    )

    const blocked = await freshRental()
    await db.expectRejection(
      () => addToRental(blocked, product, [retiring.id]),
      /is archived and cannot be applied to this item/,
    )

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_restore($1)`, [retiring.id]),
    )

    const working = await freshRental()
    await addToRental(working, product, [retiring.id])
  })

  it('refuses to save a correction that keeps the archived tax', async () => {
    const spec = AFFECTED[6]!
    const retiring = await ownTax('Retained Tax')
    const active = await ownTax('Active Tax')
    const product = await createProduct(spec, [retiring.id])
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.organization_tax_archive($1)`, [retiring.id]),
    )

    // The exact submission the form was making: the archived id retained,
    // because nothing rendered it, plus the active one the operator ticked.
    const message = await db.expectRejection(
      () => updateProductTaxes(product, spec, [active.id, retiring.id]),
      /is archived and cannot be applied to this item/,
    )
    expect(message).toContain(retiring.name)
  })

  it('names what archiving a tax would affect, before it is archived', async () => {
    const [tax] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'dependents', 'Dependents', 150000, 'D-1') as id`,
        [organizationId],
      ),
    )
    const first = await createProduct(
      {
        key: 'd1',
        name: 'Depends A',
        chargeKind: 'other',
        basis: 'per_day',
        lifecycle: 'standard',
      },
      [tax!.id],
    )
    await createProduct(
      {
        key: 'd2',
        name: 'Depends B',
        chargeKind: 'other',
        basis: 'per_day',
        lifecycle: 'standard',
      },
      [tax!.id],
    )

    const rows = await db.asUser(ownerId, (session) =>
      session.sql<{ optional_product_id: string; optional_product_name: string }>(
        `select * from public.organization_tax_dependents($1)`,
        [tax!.id],
      ),
    )

    expect(rows.map((row) => row.optional_product_name).sort()).toEqual(['Depends A', 'Depends B'])
    expect(rows.some((row) => row.optional_product_id === first)).toBe(true)
  })

  it('refuses the dependency read for a tax in another agency', async () => {
    const other = await signUp(db, {
      email: 'archived-tax-other-2@example.test',
      fullName: 'Other Two',
      organizationName: 'Other Tax Agency Two',
      currency: 'USD',
    })
    const [foreign] = await db.asUser(other.userId, (session) =>
      session.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'foreign2', 'Foreign Two', 100000, 'F-2') as id`,
        [other.organizationId],
      ),
    )

    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select * from public.organization_tax_dependents($1)`, [foreign!.id]),
        ),
      /Tax not found/,
    )
  })

  it('is denied to anon', async () => {
    await db.asAnon((session) =>
      session.expectRejection(() =>
        session.sql(`select * from public.organization_tax_dependents($1)`, [vatId]),
      ),
    )
  })
})
