// @vitest-environment node
/**
 * RD-2's two deposit-policy RPCs, called the way the product calls them.
 *
 * WHY THIS FILE EXISTS. `configurable-deposit-policies.test.ts` asserts the
 * policy RULES thoroughly — vehicle over category over agency, NULL meaning
 * inherit and 0 meaning explicitly none — and sets every policy it tests by
 * writing the table directly, as the ambient superuser. That proves the
 * resolution logic and proves nothing about whether a manager can actually set
 * a policy.
 *
 * They could not. `public.vehicle_category_set_deposit` was created SECURITY
 * INVOKER, and `authenticated` holds SELECT on `public.vehicle_categories` and
 * nothing else, so the UPDATE inside it was refused with "permission denied
 * for table vehicle_categories" for every caller that came through PostgREST —
 * which is every real one. `src/features/vehicles/categories.ts` is the only
 * caller in the product. 20270220100000 makes it SECURITY DEFINER, as all five
 * of its siblings already were.
 *
 * It survived because NO test called either RPC, at any role, at all. The only
 * caller in the whole suite was a real-PostgreSQL concurrency file that had
 * never been executed, because the memory floor for that gate had never been
 * met on the workstation. It failed on its first run, on the first line that
 * tried to write.
 *
 * So this file calls them as a signed-in person, with a role, and asserts what
 * that person may and may not do. A test that writes the table directly cannot
 * fail this way, which is the whole point of having it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let managerId: string
let staffId: string
let organizationId: string
let vehicleId: string

let outsiderId: string

let seq = 0

async function makeCategory(name: string, depositMinor: number | null): Promise<string> {
  const [row] = await db.sql<{ id: string }>(
    `insert into public.vehicle_categories (organization_id, name, deposit_minor)
     values ($1, $2, $3) returning id`,
    [organizationId, name, depositMinor],
  )
  return row!.id
}

async function categoryDeposit(id: string): Promise<number | null> {
  const [row] = await db.sql<{ deposit_minor: number | null }>(
    `select deposit_minor from public.vehicle_categories where id = $1`,
    [id],
  )
  return row!.deposit_minor === null ? null : Number(row!.deposit_minor)
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@deposit-rpc.test',
    fullName: 'Ola Owner',
    organizationName: 'Deposit RPC Agency',
    currency: 'USD',
  })
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'manager@deposit-rpc.test', fullName: 'Mo Manager' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, { email: 'staff@deposit-rpc.test', fullName: 'Sam Staff' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const outsider = await signUp(db, {
    email: 'outsider@deposit-rpc.test',
    fullName: 'Ona Outsider',
    organizationName: 'Another Agency',
    currency: 'USD',
  })
  outsiderId = outsider.userId

  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles
       (organization_id, make, model, registration_plate, currency, daily_rate_minor)
     values ($1,'Mazda','3','DEP-RPC-1','USD',5000) returning id`,
    [organizationId],
  )
  vehicleId = vehicle!.id
}, 180_000)

afterAll(async () => {
  await db?.close()
})

// -----------------------------------------------------------------------------
describe('setting a category deposit policy, as a signed-in manager', () => {
  /*
   * The defect, stated as the thing a person was trying to do. Before
   * 20270220100000 this raised "permission denied for table
   * vehicle_categories" and the policy did not move.
   */
  it('sets it', async () => {
    seq += 1
    const id = await makeCategory(`Sets ${seq}`, null)

    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_category_set_deposit($1, 25000)`, [id]),
    )

    expect(await categoryDeposit(id)).toBe(25000)
  })

  /*
   * NULL and 0 are different answers — inherit, against explicitly none — and
   * the RPC has to be able to produce both. A write path that can only set a
   * number would make "no deposit on this category" unreachable.
   */
  it('sets an explicit zero, which is not the same as clearing it', async () => {
    seq += 1
    const id = await makeCategory(`Zero ${seq}`, 30000)

    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_category_set_deposit($1, 0)`, [id]),
    )
    expect(await categoryDeposit(id)).toBe(0)

    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_category_set_deposit($1, null)`, [id]),
    )
    expect(await categoryDeposit(id)).toBeNull()
  })

  it('refuses a negative policy', async () => {
    seq += 1
    const id = await makeCategory(`Negative ${seq}`, null)

    await db.expectRejection(
      () =>
        db.asUser(managerId, (session) =>
          session.sql(`select public.vehicle_category_set_deposit($1, -1)`, [id]),
        ),
      /cannot be negative/i,
    )
    expect(await categoryDeposit(id)).toBeNull()
  })
})

// -----------------------------------------------------------------------------
describe('and the rights it does not hand out', () => {
  /*
   * SECURITY DEFINER means the function runs with the owner's rights, so the
   * checks inside it are the only thing standing between a caller and the
   * table. Each of these asserts one of them is still standing.
   */
  it('refuses staff, who may not set a policy', async () => {
    seq += 1
    const id = await makeCategory(`Staff ${seq}`, 12000)

    await db.expectRejection(
      () =>
        db.asUser(staffId, (session) =>
          session.sql(`select public.vehicle_category_set_deposit($1, 99000)`, [id]),
        ),
      /only a manager/i,
    )
    expect(await categoryDeposit(id)).toBe(12000)
  })

  /*
   * And refuses them without confirming the category exists. "Not found" and
   * "not yours" have to read the same, or the id itself becomes a probe.
   */
  it('refuses another agency, in words that do not confirm the category is real', async () => {
    seq += 1
    const id = await makeCategory(`Outsider ${seq}`, 12000)

    const message = await db.expectRejection(() =>
      db.asUser(outsiderId, (session) =>
        session.sql(`select public.vehicle_category_set_deposit($1, 99000)`, [id]),
      ),
    )
    expect(message).toMatch(/category not found/i)
    expect(message).not.toMatch(/permission|role|manager/i)
    expect(await categoryDeposit(id)).toBe(12000)
  })

  it('is closed to anon entirely', async () => {
    const [row] = await db.sql<{ anon: boolean }>(
      `select has_function_privilege('anon', 'public.vehicle_category_set_deposit(uuid,bigint)', 'EXECUTE') as anon`,
    )
    expect(row!.anon).toBe(false)
  })

  /*
   * The grant the function exists so that nobody needs. If this ever becomes
   * true, the manager check above stops being a control, because the desk can
   * write the column directly.
   */
  it('does not give the table away instead', async () => {
    const [row] = await db.sql<{ upd: boolean; sel: boolean }>(
      `select has_table_privilege('authenticated', 'public.vehicle_categories', 'UPDATE') as upd,
              has_table_privilege('authenticated', 'public.vehicle_categories', 'SELECT') as sel`,
    )
    expect(row!.upd).toBe(false)
    expect(row!.sel).toBe(true)
  })
})

// -----------------------------------------------------------------------------
describe('the vehicle-level override, which was never broken', () => {
  /*
   * Asserted because it is the same family and had the same amount of
   * coverage — none — and because it is SECURITY INVOKER on purpose:
   * `authenticated` does hold UPDATE on public.vehicles, and row-level
   * security is doing real work there. That difference should be deliberate
   * and visible rather than discovered.
   */
  it('lets a signed-in manager set and clear a vehicle override', async () => {
    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_set_deposit($1, 45000)`, [vehicleId]),
    )
    const [set] = await db.sql<{ deposit_minor: number | null }>(
      `select deposit_minor from public.vehicles where id = $1`,
      [vehicleId],
    )
    expect(Number(set!.deposit_minor)).toBe(45000)

    await db.asUser(managerId, (session) =>
      session.sql(`select public.vehicle_set_deposit($1, null)`, [vehicleId]),
    )
    const [cleared] = await db.sql<{ deposit_minor: number | null }>(
      `select deposit_minor from public.vehicles where id = $1`,
      [vehicleId],
    )
    expect(cleared!.deposit_minor).toBeNull()
  })
})

// -----------------------------------------------------------------------------
describe('the convention the missing keyword broke', () => {
  /*
   * Five of the six vehicle_category_* functions were SECURITY DEFINER and one
   * was not, and the one that was not was the one nobody called in a test.
   * Stated as a rule, a sixth arriving without the keyword fails here rather
   * than seven weeks later on the first machine large enough to run the
   * concurrency suite.
   */
  it('makes every vehicle_category_* function SECURITY DEFINER', async () => {
    const rows = await db.sql<{ sig: string; prosecdef: boolean }>(
      `select p.oid::regprocedure::text as sig, p.prosecdef
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname like 'vehicle\\_category\\_%'
        order by 1`,
    )

    expect(rows.length).toBeGreaterThanOrEqual(6)
    expect(rows.filter((row) => !row.prosecdef).map((row) => row.sig)).toEqual([])
  })

  /*
   * And pins the search_path on each of them. SECURITY DEFINER without that is
   * the classic escalation: the caller chooses which schema a bare table name
   * resolves to, and the function resolves it with the owner's rights.
   */
  it('pins search_path on every one of them', async () => {
    const rows = await db.sql<{ sig: string; proconfig: string[] | null }>(
      `select p.oid::regprocedure::text as sig, p.proconfig
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname like 'vehicle\\_category\\_%'
        order by 1`,
    )

    for (const row of rows) {
      expect(
        (row.proconfig ?? []).some((entry) => entry.startsWith('search_path=')),
        `${row.sig} does not pin search_path`,
      ).toBe(true)
    }
  })
})
