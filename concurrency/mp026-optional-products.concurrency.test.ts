/**
 * Optional Product duplicate selection is serialized by the rental lock in
 * the authoritative posting RPC. This must hold across independent PostgreSQL
 * sessions; the PGlite application tests cannot exercise lock contention.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { seedFixture, startWorld, type Fixture, type Session, type World } from './support/world'

let world: World
let setup: Session
let fixture: Fixture

beforeAll(async () => {
  world = await startWorld()
  setup = await world.open()
  fixture = await seedFixture(setup, 'opd')
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

describe('Optional Product selection under concurrent PostgreSQL sessions', () => {
  it('posts one charge when two staff requests select the same product concurrently', async () => {
    await setup.asUser(fixture.ownerId)
    const [created] = await setup.query<{ id: string }>(
      `select public.optional_product_create(
         $1, 'Concurrent GPS', null, 'other', 1000, 'USD', 'per_unit',
         'standard', '{}'::uuid[]
       ) as id`,
      [fixture.organizationId],
    )

    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const requests = await Promise.allSettled([
      a.query(`select public.rental_add_optional_product($1, $2, 1, 1000, '{}'::uuid[], $3)`, [
        fixture.rentalId,
        created!.id,
        crypto.randomUUID(),
      ]),
      b.query(`select public.rental_add_optional_product($1, $2, 1, 1000, '{}'::uuid[], $3)`, [
        fixture.rentalId,
        created!.id,
        crypto.randomUUID(),
      ]),
    ])

    expect(requests.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    const [rows] = await setup.query<{ count: number; total: string }>(
      `select count(*)::int as count, coalesce(sum(amount_minor), 0)::text as total
         from public.rental_line_items
        where rental_id = $1 and kind = 'other' and description like 'Concurrent GPS%'`,
      [fixture.rentalId],
    )
    expect(rows).toEqual({ count: 1, total: '1000' })

    await a.end()
    await b.end()
  }, 120_000)

  it('allows one concurrent manager correction and preserves one exact audited reversal', async () => {
    await setup.reset()
    const [manager] = await setup.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data)
       values ('opd-correction-manager@concurrency.invalid', '{"full_name":"Correction Manager"}')
       returning id`,
    )
    await setup.query(
      `insert into public.organization_members (organization_id, user_id, role)
       values ($1, $2, 'manager')`,
      [fixture.organizationId, manager!.id],
    )

    await setup.asUser(fixture.ownerId)
    const [product] = await setup.query<{ id: string }>(
      `select public.optional_product_create(
         $1, 'Correction Race Product', null, 'other', 1000, 'USD', 'per_day',
         'standard', '{}'::uuid[]
       ) as id`,
      [fixture.organizationId],
    )
    const [rental] = await setup.query<{ id: string }>(
      `select id from public.rental_create_taxed(
         $1, $2, $2, now() - interval '2 days', now() + interval '3 days', 5,
         '{}'::uuid[], '{}'::uuid[], null, null, null, 0, 'daily', 5000,
         0, 0, 0, null, '[]'::jsonb, false, gen_random_uuid()
       )`,
      [fixture.vehicleId, fixture.customerId],
    )
    await setup.query(`select public.rental_confirm($1)`, [rental!.id])
    await setup.query(`select public.rental_check_out($1, 100, null, null, now())`, [rental!.id])
    const [line] = await setup.query<{ id: string }>(
      `select public.rental_add_optional_product($1, $2, 1, 1000, '{}'::uuid[], gen_random_uuid()) as id`,
      [rental!.id, product!.id],
    )

    const first = await world.open()
    const second = await world.open()
    await first.asUser(manager!.id)
    await second.asUser(manager!.id)
    const correctionResults = await Promise.allSettled([
      first.query(
        `select public.rental_correct_optional_product_charge(
           $1, 'duplicate_post', 'Concurrent duplicate billing review confirmed'
         )`,
        [line!.id],
      ),
      second.query(
        `select public.rental_correct_optional_product_charge(
           $1, 'duplicate_post', 'Concurrent duplicate billing review confirmed'
         )`,
        [line!.id],
      ),
    ])
    expect(correctionResults.filter((result) => result.status === 'fulfilled')).toHaveLength(1)

    const [reversal] = await setup.query<{
      count: number
      amount_minor: string
      reason: string
      created_by: string
    }>(
      `select count(*)::int as count, sum(r.amount_minor)::text as amount_minor,
              min(r.reversal_reason) as reason, min(r.created_by::text) as created_by
         from public.rental_line_items r where r.reverses_line_item_id = $1`,
      [line!.id],
    )
    expect(reversal).toMatchObject({
      count: 1,
      amount_minor: '-3000',
      created_by: manager!.id,
    })
    expect(reversal!.reason).toContain('duplicate_post')
    await first.end()
    await second.end()
  }, 120_000)
})
