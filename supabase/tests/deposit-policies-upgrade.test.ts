// @vitest-environment node
/**
 * Upgrading an agency that already has bookings, to configurable deposits.
 *
 * WHY THIS IS A SEPARATE FILE. `configurable-deposit-policies.test.ts`
 * replays every migration onto an empty database, so the BACKFILL in
 * `20270216100000` runs against no rows and proves nothing. The backfill is
 * the one step in that migration that touches data an agency already has:
 * every non-draft rental gets `deposit_policy_source = 'legacy'`.
 *
 * So this applies everything up to the migration BEFORE configurable
 * deposits, puts a real agency in — two reservations, a completed contract, a
 * cancelled booking, a draft, and a deposit already collected — and only then
 * applies the rest.
 *
 * WHAT IT HOLDS.
 *
 *   * NOT ONE DEPOSIT FIGURE MOVES. Every `deposit_minor` and every
 *     `deposit_held_minor` is the same after the upgrade as before it.
 *   * No money moves. Payments, their directions and their amounts are
 *     untouched.
 *   * A pre-existing contract is marked `legacy` — an honest "the source is
 *     not knowable", not an attribution invented after the fact.
 *   * A draft is NOT marked, because a draft has agreed nothing and will
 *     resolve its requirement when it is confirmed.
 *   * The new columns arrive NULL, which means inherit, and not 0, which
 *     would mean no deposit required.
 *   * One agency's upgrade does not reach another agency's rows.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

/** The migration immediately before `20270216100000_configurable_deposit_policies`. */
const BEFORE_POLICIES = '20270215100000'

let db: TestDatabase
let organizationId: string
let otherOrganizationId: string
let depositsBefore: Record<string, unknown>[]
let paymentsBefore: Record<string, unknown>[]
let draftId: string

interface Seeded {
  organizationId: string
  draftId: string
}

async function seedAgency(email: string, name: string, plate: string): Promise<Seeded> {
  const owner = await signUp(db, {
    email,
    organizationName: name,
    currency: 'EUR',
    timeZone: 'Europe/Lisbon',
  })
  if (!owner.organizationId) throw new Error(`${name} was not created`)
  const org = owner.organizationId

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency,
                                  daily_rate_minor)
     values ($1, 'Peugeot', '208', $2, 'EUR', 9000) returning id`,
    [org, plate],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Upgrade', 'Customer') returning id`,
    [org],
  )

  // One booking in each lifecycle state, each carrying a deposit requirement
  // that was decided under the old rules and must survive untouched.
  const states: [string, number, number][] = [
    ['draft', 11_100, 0],
    ['reserved', 22_200, 22_200],
    // A requirement that was agreed and not yet collected. There is no
    // `active` row here on purpose: the checkout guard refuses to hand over a
    // vehicle whose deposit is not collected, and seeding around a guard to
    // make a fixture prettier is how a test stops describing the product.
    ['reserved', 33_300, 0],
    ['completed', 44_400, 0],
    ['cancelled', 55_500, 0],
  ]

  let draft = ''
  let offset = 0
  for (const [status, depositMinor, collect] of states) {
    offset += 10
    const [rental] = await db.sql<{ id: string }>(
      `insert into public.rentals
         (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status,
          deposit_minor, daily_rate_minor, billable_days)
       values ($1,$2,$3,
               ('2040-01-01T09:00:00Z'::timestamptz + ($4::int * interval '1 day')),
               ('2040-01-04T09:00:00Z'::timestamptz + ($4::int * interval '1 day')),
               'EUR', $5, $6, 9000, 3)
       returning id`,
      [org, vehicle!.id, customer!.id, offset, status, depositMinor],
    )
    if (status === 'draft') draft = rental!.id
    if (collect > 0) {
      await db.sql(`select public.rental_record_payment($1, $2, 'inbound', 'deposit')`, [
        rental!.id,
        collect,
      ])
    }
  }

  return { organizationId: org, draftId: draft }
}

const snapshotDeposits = () =>
  db.sql<Record<string, unknown>>(
    `select r.id, r.organization_id, r.status, r.deposit_minor, r.deposit_held_minor
       from public.rentals r order by r.id`,
  )

const snapshotPayments = () =>
  db.sql<Record<string, unknown>>(
    `select p.id, p.organization_id, p.direction, p.purpose, p.amount_minor, p.currency
       from public.payments p order by p.id`,
  )

beforeAll(async () => {
  db = await TestDatabase.create({ upTo: BEFORE_POLICIES })

  const first = await seedAgency('owner@deposit-upgrade.test', 'Upgrade Deposits', 'UPG-1')
  organizationId = first.organizationId
  draftId = first.draftId

  const second = await seedAgency('other@deposit-upgrade.test', 'Other Agency', 'UPG-2')
  otherOrganizationId = second.organizationId

  depositsBefore = await snapshotDeposits()
  paymentsBefore = await snapshotPayments()

  await db.applyMigrationsAfter(BEFORE_POLICIES)
}, 600_000)

afterAll(async () => db?.close())

describe('the upgrade moves no money and no requirement', () => {
  it('leaves every deposit figure exactly as it was', async () => {
    expect(await snapshotDeposits()).toEqual(depositsBefore)
  })

  it('leaves every payment exactly as it was', async () => {
    expect(await snapshotPayments()).toEqual(paymentsBefore)
  })

  it('collects nothing and refunds nothing', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.payments
        where created_at > (select max(created_at) from public.rentals)`,
    )
    // Nothing was written after the seed: the migration moves no money.
    expect(Number(row!.n)).toBe(0)
  })
})

describe('what the backfill says about a contract it cannot explain', () => {
  it('marks every pre-existing non-draft rental legacy, not with an invented source', async () => {
    const rows = await db.sql<{ status: string; source: string | null }>(
      `select status, deposit_policy_source as source from public.rentals
        where organization_id = $1 order by status`,
      [organizationId],
    )

    for (const row of rows) {
      if (row.status === 'draft') continue
      expect(row.source).toBe('legacy')
    }
    expect(rows.filter((row) => row.status !== 'draft')).toHaveLength(4)
  })

  it('leaves a draft unmarked, because a draft has agreed nothing yet', async () => {
    const [row] = await db.sql<{ source: string | null }>(
      `select deposit_policy_source as source from public.rentals where id = $1`,
      [draftId],
    )

    expect(row!.source).toBeNull()
  })

  it('writes no source this product does not recognise', async () => {
    const [row] = await db.sql<{ n: string }>(
      `select count(*)::text n from public.rentals
        where deposit_policy_source is not null
          and deposit_policy_source not in ('vehicle','category','agency','none','legacy')`,
    )

    expect(Number(row!.n)).toBe(0)
  })
})

describe('the new columns arrive meaning inherit, not meaning nothing is required', () => {
  it('leaves every existing category override NULL rather than zero', async () => {
    const [row] = await db.sql<{ not_null: string }>(
      `select count(*) filter (where deposit_minor is not null)::text not_null
         from public.vehicle_categories`,
    )

    // NULL inherits; 0 would be an explicit "no deposit required", which is
    // a decision nobody made.
    expect(Number(row!.not_null)).toBe(0)
  })

  it('leaves every existing vehicle override NULL rather than zero', async () => {
    const [row] = await db.sql<{ not_null: string }>(
      `select count(*) filter (where deposit_minor is not null)::text not_null
         from public.vehicles`,
    )

    expect(Number(row!.not_null)).toBe(0)
  })

  it('resolves an upgraded fleet to the agency default, naming it as the source', async () => {
    const [vehicle] = await db.sql<{ id: string }>(
      `select id from public.vehicles where organization_id = $1 limit 1`,
      [organizationId],
    )
    await db.sql(
      `update public.organization_settings set default_deposit_minor = 40000
        where organization_id = $1`,
      [organizationId],
    )

    const [resolved] = await db.sql<{ amount_minor: string; source: string }>(
      `select amount_minor, source from app.resolve_deposit_requirement($1, $2)`,
      [organizationId, vehicle!.id],
    )

    expect(resolved!.source).toBe('agency')
    expect(Number(resolved!.amount_minor)).toBe(40_000)
  })
})

describe('one agency’s upgrade stays in that agency', () => {
  it('backfills the other agency’s rentals on their own terms, and no further', async () => {
    const rows = await db.sql<{ status: string; source: string | null }>(
      `select status, deposit_policy_source as source from public.rentals
        where organization_id = $1`,
      [otherOrganizationId],
    )

    expect(rows).toHaveLength(5)
    for (const row of rows) {
      expect(row.source).toBe(row.status === 'draft' ? null : 'legacy')
    }
  })

  it('leaves the other agency’s deposit figures untouched as well', async () => {
    const after = await snapshotDeposits()
    const mine = (rows: Record<string, unknown>[]) =>
      rows.filter((row) => row.organization_id === otherOrganizationId)

    expect(mine(after)).toEqual(mine(depositsBefore))
  })
})
