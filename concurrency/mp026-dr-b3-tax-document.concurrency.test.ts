/** MP-026 DR-B3 multi-tax document facts under independent PostgreSQL sessions. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  seedFixture,
  startWorld,
  subscribeFixture,
  type Fixture,
  type Session,
  type World,
} from './support/world'

let world: World
let fixture: Fixture
let setup: Session
let vatId: string
let localId: string
let rentalId: string

beforeAll(async () => {
  world = await startWorld()
  setup = await world.open()
  fixture = await seedFixture(setup, 'mp026-dr-b3')
  await subscribeFixture(setup, fixture.organizationId)

  await setup.asUser(fixture.ownerId)
  const [vat] = await setup.query<{ id: string }>(
    `select public.organization_tax_create($1, 'vat', 'VAT', 99750, 'VAT-CONC') as id`,
    [fixture.organizationId],
  )
  const [local] = await setup.query<{ id: string }>(
    `select public.organization_tax_create($1, 'local', 'Local tax', 50000, 'LOCAL-CONC') as id`,
    [fixture.organizationId],
  )
  vatId = vat!.id
  localId = local!.id

  const [rental] = await setup.query<{ id: string }>(
    `select id from public.rental_create_taxed(
       $1, $2, $2, '2039-03-01 09:00+00', '2039-03-04 09:00+00', 3,
       $3::uuid[], '{}', null, null, null, 0, 'daily', 5000, 0, 0, 0, null,
       '[]'::jsonb, false, gen_random_uuid()
     )`,
    [fixture.vehicleId, fixture.customerId, [vatId, localId]],
  )
  rentalId = rental!.id
}, 600_000)

afterAll(async () => {
  await world?.stop()
}, 120_000)

describe('MP-026 DR-B3 tax document concurrency', () => {
  it('serializes concurrent selected-tax charges without losing components', async () => {
    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const results = await Promise.allSettled([
      a.query(
        `select public.rental_add_charge($1, 'other', 'Concurrent A', 1, 1000, true, $2::uuid[], 1)`,
        [rentalId, [vatId, localId]],
      ),
      b.query(
        `select public.rental_add_charge($1, 'other', 'Concurrent B', 1, 1000, true, $2::uuid[], 2)`,
        [rentalId, [vatId, localId]],
      ),
    ])

    expect(results.every((result) => result.status === 'fulfilled')).toBe(true)
    const [rental] = await setup.query<{ tax_minor: string; total_minor: string }>(
      `select tax_minor, total_minor from public.rentals where id = $1`,
      [rentalId],
    )
    expect(rental).toEqual({ tax_minor: '2546', total_minor: '19546' })

    const components = await setup.query<{ description: string; component_count: string }>(
      `select l.description, count(s.*)::text as component_count
         from public.rental_line_items l
         left join public.rental_line_item_tax_snapshots s on s.rental_line_item_id = l.id
        where l.rental_id = $1 and l.description like 'Concurrent %'
        group by l.id, l.description order by l.description`,
      [rentalId],
    )
    expect(components).toEqual([
      { description: 'Concurrent A', component_count: '2' },
      { description: 'Concurrent B', component_count: '2' },
    ])

    await a.end()
    await b.end()
  })

  it('keeps a concurrent tax-version update and charge posting historically coherent', async () => {
    const a = await world.open()
    const b = await world.open()
    await a.asUser(fixture.ownerId)
    await b.asUser(fixture.ownerId)

    const results = await Promise.allSettled([
      a.query(`select public.organization_tax_update($1, 'VAT revised', 110000, 'VAT-CONC-2')`, [
        vatId,
      ]),
      b.query(
        `select public.rental_add_charge($1, 'other', 'Version race', 1, 1000, true, $2::uuid[], 3)`,
        [rentalId, [vatId, localId]],
      ),
    ])
    expect(results.every((result) => result.status === 'fulfilled')).toBe(true)

    const [row] = await setup.query<{ rate_ppm: string; registration_identifier: string }>(
      `select s.rate_ppm::text, s.registration_identifier
         from public.rental_line_item_tax_snapshots s
         join public.rental_line_items l on l.id = s.rental_line_item_id
        where l.rental_id = $1 and l.description = 'Version race'
          and s.tax_id = $2`,
      [rentalId, vatId],
    )
    expect(row).toBeTruthy()
    expect(
      (row!.rate_ppm === '99750' && row!.registration_identifier === 'VAT-CONC') ||
        (row!.rate_ppm === '110000' && row!.registration_identifier === 'VAT-CONC-2'),
    ).toBe(true)

    await a.end()
    await b.end()
  })
})
