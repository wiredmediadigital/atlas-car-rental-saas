// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addMember, TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let staffId: string
let otherOwnerId: string
let organizationId: string
let otherOrganizationId: string
let otherVehicleId: string
let vatId: string
let sequence = 0

type DecisionRow = {
  protection_decision: string
  protection_decision_at: string | null
  protection_decision_by: string | null
  protection_package_id: string | null
  protection_terms: Record<string, unknown> | null
}

async function decisionOf(rentalId: string): Promise<DecisionRow> {
  const [row] = await db.sql<DecisionRow>(
    `select protection_decision, protection_decision_at, protection_decision_by,
            protection_package_id, protection_terms
       from public.rentals where id = $1`,
    [rentalId],
  )
  return row!
}

async function createProtection(options: {
  name: string
  price?: number
  taxes?: string[]
  organization?: string
  actor?: string
}): Promise<string> {
  const [product] = await db.asUser(options.actor ?? ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.optional_product_create(
         $1, $2, null, 'insurance', $3, 'USD', 'per_day',
         'full_duration_protection', $4::uuid[]
       ) as id`,
      [
        options.organization ?? organizationId,
        options.name,
        options.price ?? 2500,
        options.taxes ?? [],
      ],
    ),
  )
  return product!.id
}

async function currentVersions(taxIds: string[]): Promise<string[]> {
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

/** A draft rental in the given agency, with its own vehicle and customer. */
async function createRental(
  options: {
    organization?: string
    actor?: string
    startsAt?: string
    endsAt?: string
  } = {},
): Promise<{ id: string; vehicleId: string }> {
  sequence += 1
  const organization = options.organization ?? organizationId
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Fixture', 'Protection vehicle', $2, 'USD', 10000) returning id`,
    [organization, `PRO-${sequence.toString().padStart(4, '0')}`],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Protection', 'Renter') returning id`,
    [organization],
  )
  const actor = options.actor ?? (organization === organizationId ? ownerId : otherOwnerId)
  const [rental] = await db.asUser(actor, (session) =>
    session.sql<{ id: string }>(
      `select id from public.rental_create_taxed(
         $1, $2, $2, $3::timestamptz, $4::timestamptz, 3,
         '{}', '{}', null, null, null, 0, 'daily', 10000, 0, 0, 0, null,
         '[]'::jsonb, false, gen_random_uuid()
       )`,
      [
        vehicle!.id,
        customer!.id,
        options.startsAt ?? '2040-01-01T09:00:00Z',
        options.endsAt ?? '2040-01-04T09:00:00Z',
      ],
    ),
  )
  return { id: rental!.id, vehicleId: vehicle!.id }
}

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'protection-owner@example.test',
    fullName: 'Protection Owner',
    organizationName: 'Protection Agency',
    currency: 'USD',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const otherOwner = await signUp(db, {
    email: 'protection-other@example.test',
    fullName: 'Other Owner',
    organizationName: 'Other Protection Agency',
    currency: 'USD',
  })
  otherOwnerId = otherOwner.userId
  otherOrganizationId = otherOwner.organizationId!

  const [otherVehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1, 'Fixture', 'Foreign', 'PRO-FOREIGN', 'USD', 10000) returning id`,
    [otherOrganizationId],
  )
  otherVehicleId = otherVehicle!.id

  const [tax] = await db.asUser(ownerId, (session) =>
    session.sql<{ id: string }>(
      `select public.organization_tax_create($1, 'pro_vat', 'VAT', 200000, 'VAT-PRO') as id`,
      [organizationId],
    ),
  )
  vatId = tax!.id

  const staff = await signUp(db, { email: 'protection-staff@example.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')
}, 120_000)

afterAll(async () => {
  await db?.close()
})

describe('protection package configuration', () => {
  it('ships every configuration field unset and never invents coverage or excess', async () => {
    const product = await createProtection({ name: 'Unconfigured protection' })
    const [row] = await db.sql<Record<string, unknown>>(
      `select package_group, protection_classification, customer_excess_minor,
              coverage_conditions, coverage_exclusions, display_order, offered_at_checkout
         from public.optional_products where id = $1`,
      [product],
    )
    expect(row).toEqual({
      package_group: null,
      protection_classification: null,
      customer_excess_minor: null,
      coverage_conditions: null,
      coverage_exclusions: null,
      display_order: null,
      offered_at_checkout: null,
    })
  })

  it('stores agency-authored configuration and returns it through the catalogue read model', async () => {
    const product = await createProtection({ name: 'Premium waiver', taxes: [vatId] })
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.optional_product_set_protection_configuration(
           $1, 'Tiered cover', 'damage_waiver', 25000,
           'Applies to the named driver only.', 'Tyres, glass and undercarriage.', 1, true)`,
        [product],
      ),
    )
    const [listed] = await db.asUser(ownerId, (session) =>
      session.sql<Record<string, unknown>>(
        `select * from public.optional_product_list($1) where id = $2`,
        [organizationId, product],
      ),
    )
    expect(listed).toMatchObject({
      package_group: 'Tiered cover',
      protection_classification: 'damage_waiver',
      customer_excess_minor: 25000,
      coverage_conditions: 'Applies to the named driver only.',
      coverage_exclusions: 'Tyres, glass and undercarriage.',
      display_order: 1,
      offered_at_checkout: true,
      vehicle_ids: [],
    })
    // The existing contract is intact: configuration was added, nothing moved.
    expect(listed).toMatchObject({
      lifecycle_class: 'full_duration_protection',
      pricing_basis: 'per_day',
      unit_price_minor: 2500,
    })
  })

  it('refuses a protection classification on a product outside the protection lifecycle', async () => {
    const [ordinary] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.optional_product_create(
           $1, 'Full Protection (mislabelled)', null, 'other', 2500, 'USD', 'per_day',
           'standard', '{}'::uuid[]) as id`,
        [organizationId],
      ),
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.optional_product_set_protection_configuration(
               $1, null, 'damage_waiver', null, null, null, null, null)`,
            [ordinary!.id],
          ),
        ),
      /classification belongs on a full-duration protection product/i,
    )
    // And the table refuses it too, so no other write path can record the intent.
    await db.expectRejection(
      () =>
        db.sql(
          `update public.optional_products set protection_classification = 'damage_waiver' where id = $1`,
          [ordinary!.id],
        ),
      /optional_products_classification_is_protection/i,
    )
  })

  it('refuses an unsupported classification, a negative excess and a non-administrator', async () => {
    const product = await createProtection({ name: 'Guarded configuration' })
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.optional_product_set_protection_configuration(
               $1, null, 'underwritten_by_us', null, null, null, null, null)`,
            [product],
          ),
        ),
      /supported protection classification/i,
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.optional_product_set_protection_configuration(
               $1, null, null, -1, null, null, null, null)`,
            [product],
          ),
        ),
      /customer excess of zero or more/i,
    )
    await db.expectRejection(
      () =>
        db.asUser(staffId, (session) =>
          session.sql(
            `select public.optional_product_set_protection_configuration(
               $1, null, 'damage_waiver', null, null, null, null, true)`,
            [product],
          ),
        ),
      /Optional Product not found/i,
    )
  })
})

describe('protection vehicle applicability', () => {
  it('treats an empty list as the whole fleet and never writes a row per vehicle', async () => {
    const product = await createProtection({ name: 'Fleet-wide protection' })
    const { vehicleId } = await createRental()
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.optional_product_set_vehicles($1, $2::uuid[])`, [
        product,
        [vehicleId],
      ]),
    )
    const [limited] = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.optional_product_vehicles
        where optional_product_id = $1`,
      [product],
    )
    expect(limited!.count).toBe(1)

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.optional_product_set_vehicles($1, '{}'::uuid[])`, [product]),
    )
    const [cleared] = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.optional_product_vehicles
        where optional_product_id = $1`,
      [product],
    )
    expect(cleared!.count).toBe(0)
  })

  it('refuses a vehicle from another agency and any direct client write', async () => {
    const product = await createProtection({ name: 'Tenant-bound protection' })
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.optional_product_set_vehicles($1, $2::uuid[])`, [
            product,
            [otherVehicleId],
          ]),
        ),
      /not all in this agency fleet/i,
    )
    const [privileges] = await db.sql<{ writable: boolean }>(
      `select (has_table_privilege('authenticated', 'public.optional_product_vehicles', 'INSERT')
               or has_table_privilege('authenticated', 'public.optional_product_vehicles', 'UPDATE')
               or has_table_privilege('authenticated', 'public.optional_product_vehicles', 'DELETE'))
              as writable`,
    )
    expect(privileges!.writable).toBe(false)
  })
})

describe('the recorded protection decision', () => {
  it('starts not_recorded with no provenance on a brand-new rental', async () => {
    const { id } = await createRental()
    expect(await decisionOf(id)).toEqual({
      protection_decision: 'not_recorded',
      protection_decision_at: null,
      protection_decision_by: null,
      protection_package_id: null,
      protection_terms: null,
    })
  })

  it('records acceptance, the package and the frozen terms when protection is sold', async () => {
    const product = await createProtection({ name: 'Sold protection', taxes: [vatId] })
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.optional_product_set_protection_configuration(
           $1, 'Standard', 'damage_waiver', 30000, 'Named driver only.', 'Glass.', 0, null)`,
        [product],
      ),
    )
    const { id } = await createRental()
    const versions = await currentVersions([vatId])
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, $3::uuid[], gen_random_uuid())`,
        [id, product, versions],
      ),
    )

    const decision = await decisionOf(id)
    expect(decision.protection_decision).toBe('accepted')
    expect(decision.protection_package_id).toBe(product)
    expect(decision.protection_decision_at).not.toBeNull()
    expect(decision.protection_decision_by).toBe(ownerId)
    expect(decision.protection_terms).toMatchObject({
      source: 'rental_selection',
      product_id: product,
      pricing_basis: 'per_day',
      unit_price_minor: 2500,
      currency: 'USD',
      billable_days: 3,
      charge_minor: 7500,
      customer_excess_minor: 30000,
      coverage_conditions: 'Named driver only.',
      coverage_exclusions: 'Glass.',
      protection_classification: 'damage_waiver',
    })
    const taxes = (decision.protection_terms as { tax_components: unknown[] }).tax_components
    expect(taxes).toHaveLength(1)
    expect(taxes[0]).toMatchObject({ taxable_base_minor: 7500, tax_minor: 1500 })
  })

  it('does not restate frozen terms when the catalogue is edited afterwards', async () => {
    const product = await createProtection({ name: 'Frozen terms protection' })
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.optional_product_set_protection_configuration(
           $1, null, 'damage_waiver', 10000, 'Original wording.', null, null, null)`,
        [product],
      ),
    )
    const { id } = await createRental()
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, product],
      ),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.optional_product_set_protection_configuration(
           $1, null, 'theft_waiver', 99999, 'Rewritten wording.', null, null, null)`,
        [product],
      ),
    )
    // Re-running the projection must not pick the new wording up.
    await db.sql(`select app.sync_protection_decision($1)`, [id])
    expect((await decisionOf(id)).protection_terms).toMatchObject({
      customer_excess_minor: 10000,
      coverage_conditions: 'Original wording.',
      protection_classification: 'damage_waiver',
    })
  })

  it('returns to not_recorded, not declined, when protection is removed before handover', async () => {
    const product = await createProtection({ name: 'Removed protection' })
    const { id } = await createRental()
    const [line] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid()) as id`,
        [id, product],
      ),
    )
    expect((await decisionOf(id)).protection_decision).toBe('accepted')

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_reverse_charge($1, 'Customer changed their mind')`, [
        line!.id,
      ]),
    )
    const after = await decisionOf(id)
    expect(after.protection_decision).toBe('not_recorded')
    expect(after.protection_package_id).toBeNull()
    expect(after.protection_terms).toBeNull()
  })

  it('distinguishes declined from not_applicable by a direct read, and records both honestly', async () => {
    const product = await createProtection({ name: 'Offered protection', taxes: [vatId] })
    const declined = await createRental()
    const notApplicable = await createRental()

    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'declined', $2)`, [
        declined.id,
        product,
      ]),
    )
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'not_applicable', null)`, [
        notApplicable.id,
      ]),
    )

    const declinedRow = await decisionOf(declined.id)
    const notApplicableRow = await decisionOf(notApplicable.id)
    expect(declinedRow.protection_decision).toBe('declined')
    expect(notApplicableRow.protection_decision).toBe('not_applicable')
    expect(declinedRow.protection_decision).not.toBe(notApplicableRow.protection_decision)

    expect(declinedRow.protection_decision_by).toBe(staffId)
    expect(declinedRow.protection_decision_at).not.toBeNull()
    // What was quoted and refused, resolved server-side from the catalogue and
    // the rental's own duration -- including the tax that would have applied.
    expect(declinedRow.protection_terms).toMatchObject({
      source: 'offer_declined',
      product_id: product,
      billable_days: 3,
      charge_minor: 7500,
    })
    const declinedTaxes = (declinedRow.protection_terms as { tax_components: unknown[] })
      .tax_components
    expect(declinedTaxes).toHaveLength(1)
    expect(declinedTaxes[0]).toMatchObject({ taxable_base_minor: 7500, tax_minor: 1500 })
    // Nothing was charged for a decline.
    const [charges] = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.rental_line_items
        where rental_id = $1 and kind = 'insurance'`,
      [declined.id],
    )
    expect(charges!.count).toBe(0)
    expect(notApplicableRow.protection_terms).toBeNull()
  })

  it('refuses to record acceptance, an unsupported state, or anything after handover', async () => {
    const { id } = await createRental({
      startsAt: '2020-01-01T09:00:00Z',
      endsAt: '2020-01-04T09:00:00Z',
    })
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.rental_record_protection_decision($1, 'accepted', null)`, [
            id,
          ]),
        ),
      /acceptance is recorded by adding the protection product/i,
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.rental_record_protection_decision($1, 'maybe', null)`, [id]),
        ),
      /supported protection decision/i,
    )

    // Recorded before handover, so the checkout guard has nothing to say, and
    // the decision has to survive the transition.
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'not_applicable', null)`, [
        id,
      ]),
    )
    await db.asUser(ownerId, (session) => session.sql(`select public.rental_confirm($1)`, [id]))
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [id]),
    )
    expect((await decisionOf(id)).protection_decision).toBe('not_applicable')
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.rental_record_protection_decision($1, 'declined', null)`, [
            id,
          ]),
        ),
      /only be recorded before the vehicle is handed over/i,
    )
  })

  it('neutralises a decision stated on a direct INSERT, which no grant prevents', async () => {
    // `authenticated` holds table-level INSERT on rentals, and that grant
    // covers columns added after it, so the trigger is the boundary here --
    // not a privilege. A stated decision is discarded rather than refused.
    const [privileges] = await db.sql<{ insertable: boolean }>(
      `select has_column_privilege('authenticated', 'public.rentals', 'protection_decision', 'INSERT')
              as insertable`,
    )
    expect(privileges!.insertable).toBe(true)

    sequence += 1
    const [vehicle] = await db.sql<{ id: string }>(
      `insert into public.vehicles
         (organization_id, make, model, registration_plate, currency, daily_rate_minor)
       values ($1, 'Fixture', 'Forged', $2, 'USD', 10000) returning id`,
      [organizationId, `PRO-FORGE-${sequence}`],
    )
    const [customer] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name)
       values ($1, 'Forged', 'Renter') returning id`,
      [organizationId],
    )
    const [forged] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency,
          daily_rate_minor, protection_decision, protection_decision_at,
          protection_decision_by, protection_terms)
       values ($1, $2, $3, '2040-02-01T09:00:00Z', '2040-02-04T09:00:00Z', 'USD',
               10000, 'accepted', now(), $4, '{"forged":true}'::jsonb)
       returning id`,
      [organizationId, vehicle!.id, customer!.id, ownerId],
    )

    expect(await decisionOf(forged!.id)).toEqual({
      protection_decision: 'not_recorded',
      protection_decision_at: null,
      protection_decision_by: null,
      protection_package_id: null,
      protection_terms: null,
    })
  })

  it('refuses a package that belongs to another agency', async () => {
    const foreign = await createProtection({
      name: 'Foreign protection',
      organization: otherOrganizationId,
      actor: otherOwnerId,
    })
    const { id } = await createRental()

    // The guard refuses it first, as an unauthorized decision write.
    await db.expectRejection(
      () =>
        db.sql(`update public.rentals set protection_package_id = $2 where id = $1`, [id, foreign]),
      /follows the protection recorded on this rental/i,
    )

    // A decision has to exist before the pointer can carry anything, or the
    // provenance constraint answers first and the key is never reached.
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'not_applicable', null)`, [
        id,
      ]),
    )

    // And past the guard -- the state an internal writer is in -- the composite
    // foreign key refuses it on its own. That is the boundary that cannot be
    // reached around by a path nobody thought of.
    await db.expectRejection(
      () =>
        db.sql(
          `do $do$ begin
             perform set_config('pevvy.protection_decision_write', 'on', true);
             update public.rentals set protection_package_id = $1 where id = $2;
           end $do$;`
            .replace('$1', `'${foreign}'`)
            .replace('$2', `'${id}'`),
        ),
      /rentals_protection_package_fkey|foreign key/i,
    )
    expect((await decisionOf(id)).protection_package_id).toBeNull()
  })

  it('clears the pointer rather than breaking the purge when a package is deleted', async () => {
    const product = await createProtection({ name: 'Deletable protection' })
    const { id } = await createRental()
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, product],
      ),
    )
    expect((await decisionOf(id)).protection_package_id).toBe(product)

    // SET NULL names the pointer alone, so organization_id -- which is NOT NULL
    // -- is untouched and the rental survives its package being removed. That is
    // what lets the purge delete optional_products before rentals.
    await db.sql(`delete from public.rental_line_item_optional_products where rental_id = $1`, [id])
    await db.sql(`delete from public.optional_products where id = $1`, [product])

    const [row] = await db.sql<{ organization_id: string; protection_package_id: string | null }>(
      `select organization_id, protection_package_id from public.rentals where id = $1`,
      [id],
    )
    expect(row!.protection_package_id).toBeNull()
    expect(row!.organization_id).toBe(organizationId)
  })

  it('refuses a package pointer rewritten on its own, with the decision left alone', async () => {
    const product = await createProtection({ name: 'Pointer protection' })
    const { id } = await createRental()
    await db.expectRejection(
      () =>
        db.sql(
          `update public.rentals
              set protection_decision = protection_decision,
                  protection_package_id = $2
            where id = $1`,
          [id, product],
        ),
      /follows the protection recorded on this rental/i,
    )
    expect((await decisionOf(id)).protection_package_id).toBeNull()
  })

  it('refuses a direct client write to the decision and grants no column privilege', async () => {
    const { id } = await createRental()
    const [privileges] = await db.sql<{ writable: boolean }>(
      `select (has_column_privilege('authenticated', 'public.rentals', 'protection_decision', 'UPDATE')
               or has_column_privilege('authenticated', 'public.rentals', 'protection_terms', 'UPDATE'))
              as writable`,
    )
    expect(privileges!.writable).toBe(false)
    await db.expectRejection(
      () =>
        db.sql(`update public.rentals set protection_decision = 'declined' where id = $1`, [id]),
      /follows the protection recorded on this rental/i,
    )
  })
})

describe('one live protection per rental, from here on', () => {
  it('refuses a second, different protection at posting and in the preview that offers it', async () => {
    const first = await createProtection({ name: 'First protection' })
    const second = await createProtection({ name: 'Second protection' })
    const { id } = await createRental()
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, first],
      ),
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
            [id, second],
          ),
        ),
      /already has protection\. Remove the protection it has/i,
    )
    // The interface must not be told it can do what posting refuses.
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.rental_optional_product_preview($1, $2, 1)`, [id, second]),
        ),
      /already has protection\. Remove the protection it has/i,
    )
  })

  it('says a closed rental is closed, rather than blaming the protection on it', async () => {
    const first = await createProtection({ name: 'Closed-rental protection A' })
    const second = await createProtection({ name: 'Closed-rental protection B' })
    const { id } = await createRental({
      startsAt: '2020-06-01T09:00:00Z',
      endsAt: '2020-06-04T09:00:00Z',
    })
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, first],
      ),
    )
    await db.asUser(ownerId, (session) => session.sql(`select public.rental_confirm($1)`, [id]))
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [id]),
    )
    await db.sql(
      `update public.rentals set returned_at = now(), return_odometer = 400 where id = $1`,
      [id],
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_complete($1::uuid)`, [id]),
    )

    // Both refusals are correct; only one of them is about what is wrong.
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
            [id, second],
          ),
        ),
      /This rental is closed/i,
    )
  })

  it('still names re-selecting the same package as a duplicate, not a second protection', async () => {
    const product = await createProtection({ name: 'Single protection' })
    const { id } = await createRental()
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, product],
      ),
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
            [id, product],
          ),
        ),
      /already selected\. Change its quantity/i,
    )
  })

  it('leaves a rental that already carries two protection lines working, and says so honestly', async () => {
    // The staging shape this capability may not break: two live protection
    // attribution rows on one rental, recorded before mutual exclusion existed.
    const first = await createProtection({ name: 'Legacy protection A' })
    const second = await createProtection({ name: 'Legacy protection B' })
    const { id } = await createRental()
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, first],
      ),
    )
    // Reproduce the legacy second selection the way the data actually looks,
    // without using a path that now refuses it.
    const [extra] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select (public.rental_add_charge($1, 'other', 'Legacy second protection', 3, 2500, false, '{}'::uuid[], 9)).id as id`,
        [id],
      ),
    )
    await db.sql(
      `insert into public.rental_line_item_optional_products (
         line_item_id, organization_id, rental_id, selection_id, product_id,
         product_name, charge_kind, lifecycle_class, pricing_basis,
         unit_price_minor, currency, quantity, service_starts_at, service_ends_at,
         billable_days, selection_at, is_extension
       )
       select $1, l.organization_id, l.rental_id, $1, $2, 'Legacy protection B', 'other',
              'full_duration_protection', 'per_day', 2500, 'USD', 3,
              r.starts_at, r.ends_at, 3, now(), false
         from public.rental_line_items l join public.rentals r on r.id = l.rental_id
        where l.id = $1`,
      [extra!.id, second],
    )

    const state = await db.sql<{ state: string }>(
      `select app.sync_protection_decision($1) as state`,
      [id],
    )
    expect(state[0]!.state).toBe('accepted')

    const decision = await decisionOf(id)
    // Accepted is not in doubt; which package is. Nothing is invented, and the
    // shape is readable directly rather than by counting lines.
    expect(decision.protection_decision).toBe('accepted')
    expect(decision.protection_package_id).toBeNull()
    expect(decision.protection_terms).toBeNull()

    // And the rental keeps working exactly as it did.
    const timeline = await db.asUser(ownerId, (session) =>
      session.sql<{ lifecycle_class: string }>(
        `select lifecycle_class from public.rental_optional_product_timeline($1)`,
        [id],
      ),
    )
    expect(
      timeline.filter((row) => row.lifecycle_class === 'full_duration_protection'),
    ).toHaveLength(2)
    await db.asUser(ownerId, (session) => session.sql(`select public.rental_confirm($1)`, [id]))
    const [confirmed] = await db.sql<{ status: string }>(
      `select status from public.rentals where id = $1`,
      [id],
    )
    expect(confirmed!.status).toBe('reserved')
  })
})

describe('checkout cannot leave the decision unrecorded', () => {
  it('stays inert for an agency that has not offered protection at checkout', async () => {
    // A protection package exists, but the agency has not switched it on at
    // checkout, which is the state every existing agency is in on the day this
    // ships: `offered_at_checkout` is null everywhere until somebody sets it.
    const quiet = await signUp(db, {
      email: 'protection-quiet@example.test',
      fullName: 'Quiet Owner',
      organizationName: 'Quiet Protection Agency',
      currency: 'USD',
    })
    await createProtection({
      name: 'Not offered at checkout',
      organization: quiet.organizationId!,
      actor: quiet.userId,
    })
    const { id } = await createRental({
      organization: quiet.organizationId!,
      actor: quiet.userId,
      startsAt: '2020-02-01T09:00:00Z',
      endsAt: '2020-02-04T09:00:00Z',
    })
    await db.asUser(quiet.userId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [id]),
    )
    await db.asUser(quiet.userId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [id]),
    )
    const [row] = await db.sql<{ status: string; protection_decision: string }>(
      `select status, protection_decision from public.rentals where id = $1`,
      [id],
    )
    expect(row).toMatchObject({ status: 'active', protection_decision: 'not_recorded' })
  })

  it('exempts only the simulation, never a real transition by any route', async () => {
    const offered = await signUp(db, {
      email: 'protection-simulation@example.test',
      fullName: 'Simulation Agency',
      organizationName: 'Simulation Agency',
      currency: 'USD',
    })
    const org = offered.organizationId!
    const product = await createProtection({
      name: 'Offered at checkout',
      organization: org,
      actor: offered.userId,
    })
    await db.asUser(offered.userId, (session) =>
      session.sql(
        `select public.optional_product_set_protection_configuration(
           $1, null, 'damage_waiver', null, null, null, null, true)`,
        [product],
      ),
    )
    const { id } = await createRental({
      organization: org,
      actor: offered.userId,
      startsAt: '2020-05-01T09:00:00Z',
      endsAt: '2020-05-04T09:00:00Z',
    })
    await db.asUser(offered.userId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [id]),
    )

    // The ordinary check-out RPC.
    await db.expectRejection(
      () =>
        db.asUser(offered.userId, (session) =>
          session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [id]),
        ),
      /Record the protection decision before handing the vehicle over/i,
    )

    // A direct status write, which is why this is a trigger and not a check
    // inside the RPC. The handover facts are supplied so the older lifecycle
    // guard is satisfied and this guard is the one under test, rather than
    // passing for a reason that has nothing to do with protection.
    await db.expectRejection(
      () =>
        db.sql(
          `update public.rentals
              set status = 'active', picked_up_at = now(), pickup_odometer = 100
            where id = $1`,
          [id],
        ),
      /Record the protection decision before handing the vehicle over/i,
    )

    // And the marker cannot be asserted by a caller to get past either: the
    // only thing that sets it is the preview's own rolled-back subtransaction.
    await db.expectRejection(
      () =>
        db.asUser(offered.userId, async (session) => {
          await session.sql(`select set_config('app.r4_handover_simulation', 'on', true)`)
          return session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [id])
        }),
      /Record the protection decision before handing the vehicle over/i,
    )
  })

  it('refuses handover once protection is offered at checkout, and accepts a recorded decision', async () => {
    const offered = await signUp(db, {
      email: 'protection-checkout@example.test',
      fullName: 'Checkout Owner',
      organizationName: 'Checkout Protection Agency',
      currency: 'USD',
    })
    const org = offered.organizationId!
    const product = await createProtection({
      name: 'Offered at checkout',
      organization: org,
      actor: offered.userId,
    })
    await db.asUser(offered.userId, (session) =>
      session.sql(
        `select public.optional_product_set_protection_configuration(
           $1, null, 'damage_waiver', null, null, null, null, true)`,
        [product],
      ),
    )

    const blocked = await createRental({
      organization: org,
      actor: offered.userId,
      startsAt: '2020-03-01T09:00:00Z',
      endsAt: '2020-03-04T09:00:00Z',
    })
    await db.asUser(offered.userId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [blocked.id]),
    )
    await db.expectRejection(
      () =>
        db.asUser(offered.userId, (session) =>
          session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [blocked.id]),
        ),
      /Record the protection decision before handing the vehicle over/i,
    )

    await db.asUser(offered.userId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'declined', $2)`, [
        blocked.id,
        product,
      ]),
    )
    await db.asUser(offered.userId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [blocked.id]),
    )
    const [row] = await db.sql<{ status: string; protection_decision: string }>(
      `select status, protection_decision from public.rentals where id = $1`,
      [blocked.id],
    )
    expect(row).toMatchObject({ status: 'active', protection_decision: 'declined' })
  })
})

describe('recording a decision does not invalidate an outstanding amendment quote', () => {
  /*
   * `app.r4_rental_fingerprint` hashes the whole rentals row, and the decision
   * lives on that row. Without the fingerprint correction, the checkout guard
   * demands a decision, recording one moves the fingerprint, and the
   * confirmation refuses with 40001 -- for ever, because each attempt stamps a
   * fresh timestamp. Both of these fail without it.
   */
  async function agencyOfferingProtection(email: string, name: string) {
    const owner = await signUp(db, {
      email,
      fullName: name,
      organizationName: name,
      currency: 'USD',
    })
    const product = await createProtection({
      name: 'Offered package',
      organization: owner.organizationId!,
      actor: owner.userId,
    })
    await db.asUser(owner.userId, (session) =>
      session.sql(
        `select public.optional_product_set_protection_configuration(
           $1, null, 'damage_waiver', null, null, null, null, true)`,
        [product],
      ),
    )
    return { owner, product }
  }

  it('confirms an early handover after the decision is recorded', async () => {
    const { owner, product } = await agencyOfferingProtection(
      'protection-handover-quote@example.test',
      'Handover Quote Agency',
    )
    const { id } = await createRental({
      organization: owner.organizationId!,
      actor: owner.userId,
      startsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      endsAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    })
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [id]),
    )

    // 20261223100000 added p_base_daily_rate_minor as an eighth argument, so
    // every argument is passed explicitly here.
    const preview = `select public.rental_early_handover_preview(
         $1::uuid, clock_timestamp(), false, 500,
         null::smallint, null::text, false, null::bigint) as preview`

    // The quote comes first, before the customer has answered, and it prices a
    // handover rather than performing one. A desk must be able to take it with
    // nothing recorded.
    const [firstQuote] = await db.asUser(owner.userId, (session) =>
      session.sql<{ preview: { quote_id: string; revised_total_minor: number } }>(preview, [id]),
    )
    expect(firstQuote!.preview.quote_id).toBeTruthy()
    expect(typeof firstQuote!.preview.revised_total_minor).toBe('number')
    // Simulating a handover records nothing, and leaks no exemption past the
    // subtransaction that rolled back.
    expect((await decisionOf(id)).protection_decision).toBe('not_recorded')
    await db.expectRejection(
      () =>
        db.asUser(owner.userId, (session) =>
          session.sql(`select public.rental_early_handover_confirm($1)`, [
            firstQuote!.preview.quote_id,
          ]),
        ),
      /Record the protection decision before handing the vehicle over/i,
    )

    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'declined', $2)`, [
        id,
        product,
      ]),
    )
    const [quote] = await db.asUser(owner.userId, (session) =>
      session.sql<{ preview: { quote_id: string } }>(preview, [id]),
    )

    // A change of mind between the quote and its confirmation. This is the
    // write that moved the fingerprint before 20270123100000 excluded the
    // decision columns from it, and it is what makes this test fail without
    // that correction.
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'not_applicable', null)`, [
        id,
      ]),
    )
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_early_handover_confirm($1)`, [quote!.preview.quote_id]),
    )

    const [row] = await db.sql<{ status: string; protection_decision: string }>(
      `select status, protection_decision from public.rentals where id = $1`,
      [id],
    )
    expect(row).toMatchObject({ status: 'active', protection_decision: 'not_applicable' })
  })

  it('confirms an extension after the decision is recorded', async () => {
    const { owner, product } = await agencyOfferingProtection(
      'protection-extension-quote@example.test',
      'Extension Quote Agency',
    )
    const { id } = await createRental({
      organization: owner.organizationId!,
      actor: owner.userId,
    })
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [id]),
    )

    const [quote] = await db.asUser(owner.userId, (session) =>
      session.sql<{ preview: { quote_id: string } }>(
        `select public.rental_extension_preview($1, '2040-01-06T09:00:00Z'::timestamptz, 20000, 'Extension') as preview`,
        [id],
      ),
    )
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'not_applicable', $2)`, [
        id,
        product,
      ]),
    )
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_extension_confirm($1)`, [quote!.preview.quote_id]),
    )

    const [row] = await db.sql<{ ends_at: string; protection_decision: string }>(
      `select ends_at, protection_decision from public.rentals where id = $1`,
      [id],
    )
    expect(row!.protection_decision).toBe('not_applicable')
    expect(new Date(row!.ends_at).toISOString()).toBe('2040-01-06T09:00:00.000Z')
  })

  it('names protection as protection in the extension preview, rather than leaving it to the description', async () => {
    const product = await createProtection({ name: 'Extendable protection' })
    const { id } = await createRental()
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, product],
      ),
    )
    await db.asUser(ownerId, (session) => session.sql(`select public.rental_confirm($1)`, [id]))

    const [row] = await db.asUser(ownerId, (session) =>
      session.sql<{
        preview: { additional_products: { description: string; lifecycle_class: string }[] }
      }>(
        `select public.rental_extension_preview($1, '2040-01-06T09:00:00Z'::timestamptz, 20000, 'Extension') as preview`,
        [id],
      ),
    )
    const added = row!.preview.additional_products
    expect(added.length).toBeGreaterThan(0)
    const protection = added.filter((line) => line.lifecycle_class === 'full_duration_protection')
    expect(protection).toHaveLength(1)
    // The description is not the discriminator, and must not have to be.
    expect(protection[0]!.description).toContain('Extendable protection')
  })

  it('tells both amendment previews what is actually on file, in every state', async () => {
    // Without this the payloads carry no decision at all, the interface falls
    // back to "not recorded", and an extension that is adding cover says the
    // opposite directly above the line it charges for.
    const product = await createProtection({ name: 'Disclosed protection' })

    async function extensionDecision(rentalId: string) {
      const [row] = await db.asUser(ownerId, (session) =>
        session.sql<{ preview: { protection_decision: string } }>(
          `select public.rental_extension_preview($1, '2040-01-06T09:00:00Z'::timestamptz, 20000, 'Extension') as preview`,
          [rentalId],
        ),
      )
      return row!.preview.protection_decision
    }

    async function handoverDecision(rentalId: string) {
      const [row] = await db.asUser(ownerId, (session) =>
        session.sql<{ preview: { protection_decision: string; protection_accepted: boolean } }>(
          `select public.rental_early_handover_preview(
             $1::uuid, clock_timestamp(), false, 500,
             null::smallint, null::text, false, null::bigint) as preview`,
          [rentalId],
        ),
      )
      return row!.preview
    }

    // A rental each, so the four states are read from four different rentals
    // rather than one being walked through them.
    const notRecorded = await createRental()
    const declined = await createRental()
    const notApplicable = await createRental()
    const accepted = await createRental()

    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'declined', $2)`, [
        declined.id,
        product,
      ]),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'not_applicable', null)`, [
        notApplicable.id,
      ]),
    )
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [accepted.id, product],
      ),
    )

    for (const [rental, expected] of [
      [notRecorded, 'not_recorded'],
      [declined, 'declined'],
      [notApplicable, 'not_applicable'],
      [accepted, 'accepted'],
    ] as const) {
      await db.asUser(ownerId, (session) =>
        session.sql(`select public.rental_confirm($1)`, [rental.id]),
      )
      expect(await extensionDecision(rental.id), `extension ${expected}`).toBe(expected)
      const handover = await handoverDecision(rental.id)
      expect(handover.protection_decision, `handover ${expected}`).toBe(expected)
      // The legacy boolean stays, and is still false for three of the four --
      // which is exactly why it could not be the discriminator.
      expect(handover.protection_accepted).toBe(expected === 'accepted')
    }
  })

  it('accepts protection at an early handover, in one transaction', async () => {
    const { owner, product } = await agencyOfferingProtection(
      'protection-handover-accept@example.test',
      'Handover Accept Agency',
    )
    const scheduledStart = new Date(Date.now() + 2 * 86_400_000).toISOString()
    const { id } = await createRental({
      organization: owner.organizationId!,
      actor: owner.userId,
      startsAt: scheduledStart,
      endsAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    })
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [id]),
    )

    const [quote] = await db.asUser(owner.userId, (session) =>
      session.sql<{ preview: { quote_id: string } }>(
        `select public.rental_early_handover_preview(
           $1::uuid, clock_timestamp(), false, 500,
           null::smallint, null::text, false, null::bigint) as preview`,
        [id],
      ),
    )
    // Attaching posts nothing: no charge exists until the handover is confirmed.
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_early_handover_quote_set_protection($1, $2)`, [
        quote!.preview.quote_id,
        product,
      ]),
    )
    expect((await decisionOf(id)).protection_decision).toBe('not_recorded')
    const [beforeConfirm] = await db.sql<{ count: number }>(
      `select count(*)::int as count from public.rental_line_item_optional_products
        where rental_id = $1`,
      [id],
    )
    expect(beforeConfirm!.count).toBe(0)

    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_early_handover_confirm($1)`, [quote!.preview.quote_id]),
    )

    const [rental] = await db.sql<{ status: string; protection_decision: string }>(
      `select status, protection_decision from public.rentals where id = $1`,
      [id],
    )
    expect(rental).toMatchObject({ status: 'active', protection_decision: 'accepted' })

    const [consumed] = await db.sql<{ consumed: boolean }>(
      `select consumed_at is not null as consumed from app.rental_early_handover_quotes where id = $1`,
      [quote!.preview.quote_id],
    )
    expect(consumed!.consumed).toBe(true)

    // Exactly one protection line, with no reversal/replacement pair: the
    // pre-service repricing trigger never reaches it, because the line does not
    // exist until after the schedule amendment that fires that trigger.
    const lines = await db.sql<{ service_starts_at: string }>(
      `select f.service_starts_at
         from public.rental_line_item_optional_products f
        where f.rental_id = $1 and f.lifecycle_class = 'full_duration_protection'
          and not exists (
            select 1 from public.rental_line_items rev
             where rev.reverses_line_item_id = f.line_item_id
          )`,
      [id],
    )
    expect(lines).toHaveLength(1)

    // Cover starts at the handover, not at the start it replaced. Posted before
    // the amendment this would have been the scheduled start, and the car would
    // have been on the road uncovered.
    expect(Date.parse(lines[0]!.service_starts_at)).toBeLessThan(Date.parse(scheduledStart))
  })

  it('still refuses the quote when a fact really did change, with protection attached', async () => {
    const { owner, product } = await agencyOfferingProtection(
      'protection-handover-stale@example.test',
      'Handover Stale Agency',
    )
    const { id } = await createRental({
      organization: owner.organizationId!,
      actor: owner.userId,
      startsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      endsAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    })
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [id]),
    )
    const [quote] = await db.asUser(owner.userId, (session) =>
      session.sql<{ preview: { quote_id: string } }>(
        `select public.rental_early_handover_preview(
           $1::uuid, clock_timestamp(), false, 500,
           null::smallint, null::text, false, null::bigint) as preview`,
        [id],
      ),
    )
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_early_handover_quote_set_protection($1, $2)`, [
        quote!.preview.quote_id,
        product,
      ]),
    )

    // A real financial change to the rental, after the quote was issued. The
    // fingerprint has to still catch this; it was not weakened to make the
    // protection post fit.
    await db.asUser(owner.userId, (session) =>
      session.sql(
        `select public.rental_add_charge($1, 'cleaning', 'Valet', 1, 4000, false, '{}'::uuid[], 7)`,
        [id],
      ),
    )
    await db.expectRejection(
      () =>
        db.asUser(owner.userId, (session) =>
          session.sql(`select public.rental_early_handover_confirm($1)`, [quote!.preview.quote_id]),
        ),
      /facts changed after preview/i,
    )
  })

  it('leaves the ordinary check-out path with accepted protection working', async () => {
    const { owner, product } = await agencyOfferingProtection(
      'protection-ordinary-accept@example.test',
      'Ordinary Accept Agency',
    )
    const { id } = await createRental({
      organization: owner.organizationId!,
      actor: owner.userId,
      startsAt: '2020-07-01T09:00:00Z',
      endsAt: '2020-07-04T09:00:00Z',
    })
    await db.asUser(owner.userId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, product],
      ),
    )
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [id]),
    )
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [id]),
    )
    const [row] = await db.sql<{ status: string; protection_decision: string }>(
      `select status, protection_decision from public.rentals where id = $1`,
      [id],
    )
    expect(row).toMatchObject({ status: 'active', protection_decision: 'accepted' })
  })

  it('still refuses a quote once protection is actually sold, because the money moved', async () => {
    const { owner, product } = await agencyOfferingProtection(
      'protection-accept-quote@example.test',
      'Accepted Quote Agency',
    )
    const { id } = await createRental({
      organization: owner.organizationId!,
      actor: owner.userId,
    })
    await db.asUser(owner.userId, (session) =>
      session.sql(`select public.rental_confirm($1)`, [id]),
    )
    const [quote] = await db.asUser(owner.userId, (session) =>
      session.sql<{ preview: { quote_id: string } }>(
        `select public.rental_extension_preview($1, '2040-01-06T09:00:00Z'::timestamptz, 20000, 'Extension') as preview`,
        [id],
      ),
    )
    await db.asUser(owner.userId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, product],
      ),
    )
    await db.expectRejection(
      () =>
        db.asUser(owner.userId, (session) =>
          session.sql(`select public.rental_extension_confirm($1)`, [quote!.preview.quote_id]),
        ),
      /facts changed after preview/i,
    )
  })
})

describe('a correction moves the decision but never rewrites it', () => {
  type EventRow = {
    from_decision: string
    to_decision: string
    protection_package_id: string | null
    recorded_by: string | null
    line_item_id: string | null
  }

  async function historyOf(rentalId: string): Promise<EventRow[]> {
    return db.sql<EventRow>(
      `select from_decision, to_decision, protection_package_id, recorded_by, line_item_id
         from public.rental_protection_decision_events
        where rental_id = $1 order by recorded_at, from_decision`,
      [rentalId],
    )
  }

  it('keeps the acceptance, its actor and its moment after a manager reverses the charge', async () => {
    const product = await createProtection({ name: 'Corrected protection' })
    const { id } = await createRental()
    const [line] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid()) as id`,
        [id, product],
      ),
    )
    expect((await decisionOf(id)).protection_decision).toBe('accepted')

    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_correct_optional_product_charge($1, 'duplicate_post', 'Posted twice at the desk by mistake')`,
        [line!.id],
      ),
    )

    // The current state moved with the ledger, which is correct.
    const after = await decisionOf(id)
    expect(after.protection_decision).toBe('not_recorded')
    expect(after.protection_decision_at).toBeNull()

    // And the acceptance is still answerable, which is what the directive
    // requires: a correction may not rewrite the protection decision.
    const history = await historyOf(id)
    expect(history).toHaveLength(2)
    expect(history[0]).toMatchObject({
      from_decision: 'not_recorded',
      to_decision: 'accepted',
      protection_package_id: product,
      recorded_by: ownerId,
      line_item_id: line!.id,
    })
    expect(history[1]).toMatchObject({ from_decision: 'accepted', to_decision: 'not_recorded' })
  })

  it('records a staff decision with no line behind it, and refuses to be rewritten', async () => {
    const { id } = await createRental()
    await db.asUser(staffId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'declined', null)`, [id]),
    )
    const history = await historyOf(id)
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({
      from_decision: 'not_recorded',
      to_decision: 'declined',
      recorded_by: staffId,
      line_item_id: null,
    })

    // Append-only is enforced, not intended. No client role can reach it at
    // all, and neither of these works even from a definer.
    const [privileges] = await db.sql<{ writable: boolean }>(
      `select (has_table_privilege('authenticated', 'public.rental_protection_decision_events', 'INSERT')
               or has_table_privilege('authenticated', 'public.rental_protection_decision_events', 'UPDATE')
               or has_table_privilege('authenticated', 'public.rental_protection_decision_events', 'DELETE'))
              as writable`,
    )
    expect(privileges!.writable).toBe(false)
    await db.expectRejection(
      () =>
        db.sql(
          `update public.rental_protection_decision_events set to_decision = 'accepted' where rental_id = $1`,
          [id],
        ),
      /append-only/i,
    )
    await db.expectRejection(
      () =>
        db.sql(`delete from public.rental_protection_decision_events where rental_id = $1`, [id]),
      /append-only/i,
    )
  })
})

describe('the decision and the ledger cannot disagree', () => {
  it('overrides a recorded decline the moment protection is actually sold', async () => {
    const product = await createProtection({ name: 'Late acceptance protection' })
    const { id } = await createRental()
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_record_protection_decision($1, 'declined', $2)`, [
        id,
        product,
      ]),
    )
    expect((await decisionOf(id)).protection_decision).toBe('declined')

    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, product],
      ),
    )
    const after = await decisionOf(id)
    expect(after.protection_decision).toBe('accepted')
    expect(after.protection_package_id).toBe(product)
  })

  /*
   * A PRE-EXISTING DEFECT, characterised here rather than fixed.
   *
   * `app.capture_optional_product_line` (20261214100000:335-415) assigns
   * `v_is_extension` only inside its catalogue-product branch. The manual
   * `kind = 'insurance'` branch leaves it null, and the insert then violates
   * `rental_line_item_optional_products.is_extension`, which is NOT NULL. So a
   * manual protection charge cannot be posted at all, on any rental, and never
   * could -- the existing suite only ever exercises this path on a commenced
   * rental, where an earlier guard refuses first and the insert is never
   * reached.
   *
   * It is not mine to fix: that function carries corrections from three later
   * migrations, this programme has no mandate to change the manual charge
   * path, and the honest consequence for the decision model is simply that
   * there is no second posting path to derive an acceptance from. This test
   * records the behaviour so the defect is visible, and will fail loudly if
   * somebody repairs it -- at which point the assertion below becomes the
   * acceptance assertion instead.
   */
  it('cannot post a manual insurance charge at all, so no decision follows from it', async () => {
    const { id } = await createRental()
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_add_charge($1, 'insurance', 'Manual protection', 3, 2500, false, '{}'::uuid[], 5)`,
            [id],
          ),
        ),
      /is_extension/i,
    )
    expect((await decisionOf(id)).protection_decision).toBe('not_recorded')
  })
})

describe('what this capability is not allowed to have moved', () => {
  it('leaves the deposit requirement untouched by any protection decision', async () => {
    const product = await createProtection({ name: 'Deposit-neutral protection' })
    const { id } = await createRental()
    const [before] = await db.sql<{ deposit_minor: number }>(
      `select deposit_minor from public.rentals where id = $1`,
      [id],
    )
    await db.asUser(ownerId, (session) =>
      session.sql(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
        [id, product],
      ),
    )
    const [after] = await db.sql<{ deposit_minor: number }>(
      `select deposit_minor from public.rentals where id = $1`,
      [id],
    )
    expect(after!.deposit_minor).toBe(before!.deposit_minor)
  })

  it('keeps protection locked after handover, through every pathway this migration touched', async () => {
    const product = await createProtection({ name: 'Locked protection' })
    const { id } = await createRental({
      startsAt: '2020-04-01T09:00:00Z',
      endsAt: '2020-04-10T09:00:00Z',
    })
    const [line] = await db.asUser(ownerId, (session) =>
      session.sql<{ id: string }>(
        `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid()) as id`,
        [id, product],
      ),
    )
    await db.asUser(ownerId, (session) => session.sql(`select public.rental_confirm($1)`, [id]))
    await db.asUser(ownerId, (session) =>
      session.sql(`select public.rental_check_out($1, 100, null, null, now())`, [id]),
    )
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(`select public.rental_reverse_charge($1, 'Remove after handover')`, [
            line!.id,
          ]),
        ),
      /locked after the vehicle has been handed over/i,
    )
    const late = await createProtection({ name: 'Late protection' })
    await db.expectRejection(
      () =>
        db.asUser(ownerId, (session) =>
          session.sql(
            `select public.rental_add_optional_product($1, $2, 1, 2500, '{}'::uuid[], gen_random_uuid())`,
            [id, late],
          ),
        ),
      /Protection must be accepted before rental commencement/i,
    )
    // The decision still reflects the protection that is actually on file.
    expect((await decisionOf(id)).protection_decision).toBe('accepted')
  })
})
