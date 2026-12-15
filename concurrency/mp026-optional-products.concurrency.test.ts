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
})
