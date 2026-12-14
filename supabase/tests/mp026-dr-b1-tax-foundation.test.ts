// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let organizationId: string

beforeAll(async () => {
  db = await TestDatabase.create()
  const owner = await signUp(db, {
    email: 'mp026-dr-b1-owner@example.test',
    fullName: 'B1 Owner',
    organizationName: 'B1 Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!
})

afterAll(async () => {
  await db?.close()
})

describe('MP-026 DR-B1 international tax foundation', () => {
  it('preserves exact percentage precision and versions changes immutably', async () => {
    const taxId = await db.asUser(ownerId, async () => {
      const rows = await db.sql<{ id: string }>(
        `select public.organization_tax_create($1, 'vat', 'VAT', 99750, 'VAT-REG-1') as id`,
        [organizationId],
      )
      return rows[0]!.id
    })

    const first = await db.sql<{
      version: number
      rate_ppm: number
      registration_identifier: string
    }>(
      `select version, rate_ppm, registration_identifier
         from public.organization_tax_versions
        where tax_id = $1 and effective_to is null`,
      [taxId],
    )
    expect(first[0]).toMatchObject({
      version: 1,
      rate_ppm: 99750,
      registration_identifier: 'VAT-REG-1',
    })

    expect(
      (
        await db.sql<{ amount: number }>(`select app.tax_component_minor(10000, 99750) as amount`)
      )[0]?.amount,
    ).toBe(998)
    expect(
      (
        await db.sql<{ amount: number }>(`select app.tax_component_minor(-10000, 99750) as amount`)
      )[0]?.amount,
    ).toBe(-998)

    await db.asUser(ownerId, async () => {
      await db.sql(`select public.organization_tax_update($1, 'VAT', 100000, 'VAT-REG-2')`, [taxId])
    })
    const versions = await db.sql<{
      version: number
      rate_ppm: number
      effective_to: string | null
    }>(
      `select version, rate_ppm, effective_to from public.organization_tax_versions where tax_id = $1 order by version`,
      [taxId],
    )
    expect(versions).toHaveLength(2)
    expect(versions[0]).toMatchObject({ version: 1, rate_ppm: 99750 })
    expect(versions[0]!.effective_to).not.toBeNull()
    expect(versions[1]).toMatchObject({ version: 2, rate_ppm: 100000, effective_to: null })
  })

  it('reports the B1 stop boundary instead of silently choosing one of multiple taxes', async () => {
    await db.asUser(ownerId, async () => {
      await db.sql(
        `select public.organization_tax_create($1, 'local', 'Local levy', 25000, null)`,
        [organizationId],
      )
    })

    const rows = await db.asUser(ownerId, (session) =>
      session.sql<{
        active_tax_count: number
        legacy_compatible: boolean
        transaction_block_reason: string | null
      }>(
        `select active_tax_count, legacy_compatible, transaction_block_reason
           from public.organization_tax_list($1) limit 1`,
        [organizationId],
      ),
    )
    expect(rows[0]).toMatchObject({
      active_tax_count: 3,
      legacy_compatible: false,
      transaction_block_reason: 'Multiple taxes require DR-B2 charge selection.',
    })
  })

  it('does not expose the configuration RPC to anonymous callers', async () => {
    await expect(
      db.asAnon((session) =>
        session.sql(`select * from public.organization_tax_list($1)`, [organizationId]),
      ),
    ).rejects.toThrow()
  })

  it('restores an archived tax identity without changing its immutable versions', async () => {
    const taxId = await db.asUser(
      ownerId,
      async () =>
        (
          await db.sql<{ id: string }>(
            `select public.organization_tax_create($1, 'restore-me', 'Restore me', 75000, null) as id`,
            [organizationId],
          )
        )[0]!.id,
    )
    await db.asUser(ownerId, () => db.sql(`select public.organization_tax_archive($1)`, [taxId]))
    await db.asUser(ownerId, () => db.sql(`select public.organization_tax_restore($1)`, [taxId]))
    const state = await db.sql<{ archived_at: string | null; versions: number }>(
      `select t.archived_at, (select count(*)::int from public.organization_tax_versions v where v.tax_id=t.id) versions
         from public.organization_taxes t where t.id=$1`,
      [taxId],
    )
    expect(state[0]).toEqual({ archived_at: null, versions: 1 })
  })
})
