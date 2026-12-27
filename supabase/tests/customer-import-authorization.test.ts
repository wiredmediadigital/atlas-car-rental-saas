// @vitest-environment node
/**
 * W2-I Finding D: the mandatory customer phone rule, enforced where the write
 * actually happens.
 *
 * `20270110100000` put `phone_e164 is not null` into the `customers_insert`
 * RLS policy. The first test below is the reason that was not enough:
 * `public.customers` is not FORCE RLS and `public.customer_import_create` is
 * SECURITY DEFINER owned by the table owner, so the policy never ran for the
 * one INSERT path `authenticated` can reach — and that path is granted to
 * every staff member. These assert the privilege model itself rather than
 * trusting that a policy which mentions the column is therefore enforcing it.
 *
 * The import is gated, not removed: a genuine historical import still works,
 * through a manager-opened, agency-scoped, expiring authorization.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase
let ownerId: string
let managerId: string
let staffId: string
let organizationId: string
let otherOwnerId: string
let otherOrganizationId: string

let seq = 0

/** A historical row as a CSV would carry it: a number, no country, no E.164. */
function legacyRow(firstName: string) {
  seq += 1
  return {
    customer_type: 'individual',
    first_name: firstName,
    last_name: `Import ${seq}`,
    email: `legacy-${seq}@import.test`,
    phone: '06 12 34 56 78',
  }
}

type Imported = {
  id: string
  phone: string | null
  phone_country_code: string | null
  phone_e164: string | null
}

const importAs = (userId: string, orgId: string, row: Record<string, unknown>) =>
  db.asUser(userId, (session) =>
    session.sql<Imported>(
      `select id, phone, phone_country_code, phone_e164
         from public.customer_import_create($1, $2::jsonb)`,
      [orgId, JSON.stringify(row)],
    ),
  )

const openAuthorization = (
  userId: string,
  orgId: string,
  reason = 'Migrating the 2019 customer book',
  minutes = 60,
) =>
  db.asUser(userId, (session) =>
    session.sql<{ id: string; expires_at: string; imported_count: number }>(
      `select id, expires_at, imported_count
         from public.customer_import_session_open($1, $2, $3)`,
      [orgId, reason, minutes],
    ),
  )

beforeAll(async () => {
  db = await TestDatabase.create()

  const owner = await signUp(db, {
    email: 'owner@customer-import.test',
    fullName: 'Import Owner',
    organizationName: 'Import Agency',
  })
  ownerId = owner.userId
  organizationId = owner.organizationId!

  const manager = await signUp(db, { email: 'manager@customer-import.test' })
  managerId = manager.userId
  await addMember(db, organizationId, managerId, 'manager')

  const staff = await signUp(db, { email: 'staff@customer-import.test' })
  staffId = staff.userId
  await addMember(db, organizationId, staffId, 'staff')

  const other = await signUp(db, {
    email: 'owner@other-import.test',
    organizationName: 'Other Import Agency',
  })
  otherOwnerId = other.userId
  otherOrganizationId = other.organizationId!
}, 600_000)

afterAll(async () => db?.close())

describe('the privilege model the rule actually has to survive', () => {
  it('still runs the import as a definer on a table where RLS does not force', async () => {
    const [facts] = await db.sql<{
      import_is_definer: boolean
      import_owner: string
      customers_force_rls: boolean
      authenticated_may_insert: boolean
      authenticated_may_import: boolean
    }>(
      `select p.prosecdef as import_is_definer,
              pg_catalog.pg_get_userbyid(p.proowner)::text as import_owner,
              c.relforcerowsecurity as customers_force_rls,
              has_table_privilege('authenticated', 'public.customers', 'insert')
                as authenticated_may_insert,
              has_function_privilege('authenticated',
                'public.customer_import_create(uuid,jsonb)', 'execute') as authenticated_may_import
         from pg_catalog.pg_proc p
         join pg_catalog.pg_namespace n on n.oid = p.pronamespace
         cross join pg_catalog.pg_class c
        where n.nspname = 'public' and p.proname = 'customer_import_create'
          and c.oid = 'public.customers'::regclass`,
    )
    // Every one of these is why the RLS policy could not be the boundary. If a
    // later change makes customers FORCE RLS, or drops the authenticated grant
    // on the import RPC, this test should be read again rather than updated.
    expect(facts).toEqual({
      import_is_definer: true,
      import_owner: 'postgres',
      customers_force_rls: false,
      authenticated_may_insert: false,
      authenticated_may_import: true,
    })
  })

  it('grants anon nothing on the import or its authorization', async () => {
    const [grants] = await db.sql<Record<string, boolean>>(
      `select
         has_function_privilege('anon', 'public.customer_import_create(uuid,jsonb)', 'execute')
           as anon_import,
         has_function_privilege('anon',
           'public.customer_import_session_open(uuid,text,integer)', 'execute') as anon_open,
         has_function_privilege('authenticated',
           'app.customer_import_session_claim(uuid,uuid)', 'execute') as client_claim,
         has_table_privilege('authenticated', 'public.customer_import_sessions', 'insert')
           as client_writes`,
    )
    expect(grants).toEqual({
      anon_import: false,
      anon_open: false,
      client_claim: false,
      client_writes: false,
    })
  })
})

describe('a direct API call by an ordinary authenticated user', () => {
  it('refuses to create a phone-less customer through the import RPC', async () => {
    const message = await db.asUser(staffId, (session) =>
      session.expectRejection(
        () =>
          session.sql(`select public.customer_import_create($1, $2::jsonb)`, [
            organizationId,
            JSON.stringify(legacyRow('Unauthorized')),
          ]),
        /country-qualified phone is required/i,
      ),
    )
    expect(message).toMatch(/authorize a customer import/i)

    const [count] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.customers
        where organization_id = $1 and first_name = 'Unauthorized'`,
      [organizationId],
    )
    expect(count!.n).toBe(0)
  })

  it('refuses an owner and a manager the same way until one is authorized', async () => {
    for (const actor of [ownerId, managerId]) {
      await db.asUser(actor, (session) =>
        session.expectRejection(
          () =>
            session.sql(`select public.customer_import_create($1, $2::jsonb)`, [
              organizationId,
              JSON.stringify(legacyRow('StillRefused')),
            ]),
          /country-qualified phone is required/i,
        ),
      )
    }
  })

  it('does not let a staff member authorize their own exception', async () => {
    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () =>
          session.sql(`select public.customer_import_session_open($1, $2, 60)`, [
            organizationId,
            'Let me in',
          ]),
        /only a manager can authorize/i,
      ),
    )
  })

  it('does not let an unverified second factor authorize one either', async () => {
    await db.asUser(
      managerId,
      (session) =>
        session.expectRejection(
          () =>
            session.sql(`select public.customer_import_session_open($1, $2, 60)`, [
              organizationId,
              'Importing from the old system',
            ]),
          /only a manager can authorize/i,
        ),
      { aal: 'aal1' },
    )
  })

  it('does not let a client write the authorization table directly', async () => {
    await db.asUser(staffId, async (session) => {
      await session.expectRejection(() =>
        session.sql(
          `insert into public.customer_import_sessions (organization_id, reason, opened_by, expires_at)
           values ($1, 'Forged', $2, now() + interval '1 hour')`,
          [organizationId, staffId],
        ),
      )
      await session.expectRejection(() =>
        session.sql(
          `update public.customer_import_sessions set expires_at = now() + interval '1 day'`,
        ),
      )
    })
  })
})

describe('the authorized legacy import path', () => {
  it('requires a reason and a sane window', async () => {
    await db.asUser(managerId, async (session) => {
      await session.expectRejection(
        () =>
          session.sql(`select public.customer_import_session_open($1, $2, 60)`, [
            organizationId,
            '  ',
          ]),
        /reason between 3 and 500/i,
      )
      await session.expectRejection(
        () =>
          session.sql(`select public.customer_import_session_open($1, $2, $3)`, [
            organizationId,
            'Migrating the 2019 customer book',
            0,
          ]),
        /between 1 and 480 minutes/i,
      )
    })
  })

  it('imports a historical customer with no phone identity once authorized', async () => {
    const [opened] = await openAuthorization(managerId, organizationId)
    expect(opened!.imported_count).toBe(0)

    const [imported] = await importAs(managerId, organizationId, legacyRow('Authorized'))
    expect(imported).toMatchObject({
      phone: '06 12 34 56 78',
      phone_country_code: null,
      phone_e164: null,
    })

    const [session] = await db.sql<{ imported_count: number; reason: string; opened_by: string }>(
      `select imported_count, reason, opened_by from public.customer_import_sessions where id = $1`,
      [opened!.id],
    )
    expect(session).toEqual({
      imported_count: 1,
      reason: 'Migrating the 2019 customer book',
      opened_by: managerId,
    })
  })

  it('still discards a country and E.164 pair the file claims', async () => {
    await openAuthorization(managerId, organizationId)
    const [imported] = await importAs(managerId, organizationId, {
      ...legacyRow('Forged'),
      phone: '06 12 34 56 78',
      phone_country_code: 'US',
      phone_e164: '+12025550100',
    })
    // The import verifies no country, so it claims none — and never guesses one
    // from nationality, address, locale or the agency.
    expect(imported).toMatchObject({
      phone: '06 12 34 56 78',
      phone_country_code: null,
      phone_e164: null,
    })
  })

  it('is scoped to the person who was authorized, not to the agency at large', async () => {
    await openAuthorization(managerId, organizationId)
    await db.asUser(staffId, (session) =>
      session.expectRejection(
        () =>
          session.sql(`select public.customer_import_create($1, $2::jsonb)`, [
            organizationId,
            JSON.stringify(legacyRow('Borrowed')),
          ]),
        /country-qualified phone is required/i,
      ),
    )
  })

  it('stops when the window expires', async () => {
    const [opened] = await openAuthorization(managerId, organizationId, 'Overnight migration', 5)
    // Age the whole window rather than only its end, so the row still honours
    // its own `expires_at > opened_at` constraint while being firmly past.
    await db.sql(
      `update public.customer_import_sessions
          set opened_at = now() - interval '2 hours', expires_at = now() - interval '1 hour'
        where id = $1`,
      [opened!.id],
    )
    await db.asUser(managerId, (session) =>
      session.expectRejection(
        () =>
          session.sql(`select public.customer_import_create($1, $2::jsonb)`, [
            organizationId,
            JSON.stringify(legacyRow('Expired')),
          ]),
        /country-qualified phone is required/i,
      ),
    )
  })

  it('stops when it is closed, and closing twice is not an error', async () => {
    const [opened] = await openAuthorization(managerId, organizationId)
    await db.asUser(managerId, (session) =>
      session.sql(`select public.customer_import_session_close($1)`, [opened!.id]),
    )
    await db.asUser(managerId, (session) =>
      session.expectRejection(() =>
        session.sql(`select public.customer_import_create($1, $2::jsonb)`, [
          organizationId,
          JSON.stringify(legacyRow('Closed')),
        ]),
      ),
    )
    const [closedAgain] = await db.asUser(managerId, (session) =>
      session.sql<{ closed_at: string }>(
        `select closed_at from public.customer_import_session_close($1)`,
        [opened!.id],
      ),
    )
    expect(closedAgain!.closed_at).not.toBeNull()
  })

  it('supersedes a previous window rather than stacking them', async () => {
    await openAuthorization(managerId, organizationId, 'First attempt')
    await openAuthorization(managerId, organizationId, 'Second attempt')
    const [open] = await db.sql<{ n: number }>(
      `select count(*)::int as n from public.customer_import_sessions
        where organization_id = $1 and opened_by = $2 and closed_at is null`,
      [organizationId, managerId],
    )
    expect(open!.n).toBe(1)
  })
})

describe('tenant isolation', () => {
  it('refuses to authorize an import in an agency the caller is not in', async () => {
    await db.asUser(managerId, (session) =>
      session.expectRejection(
        () =>
          session.sql(`select public.customer_import_session_open($1, $2, 60)`, [
            otherOrganizationId,
            'Not my agency',
          ]),
        /only a manager can authorize/i,
      ),
    )
  })

  it('does not let an authorization in one agency import into another', async () => {
    await openAuthorization(managerId, organizationId)
    await db.asUser(managerId, (session) =>
      session.expectRejection(
        () =>
          session.sql(`select public.customer_import_create($1, $2::jsonb)`, [
            otherOrganizationId,
            JSON.stringify(legacyRow('CrossTenant')),
          ]),
        /permission to import/i,
      ),
    )
  })

  it('does not let another agency close or read this one’s authorization', async () => {
    const [opened] = await openAuthorization(managerId, organizationId)
    await db.asUser(otherOwnerId, async (session) => {
      await session.expectRejection(
        () => session.sql(`select public.customer_import_session_close($1)`, [opened!.id]),
        /was not found/i,
      )
      const rows = await session.sql(
        `select id from public.customer_import_sessions where id = $1`,
        [opened!.id],
      )
      expect(rows).toEqual([])
    })
  })
})

describe('customers that already exist without a phone', () => {
  it('leaves a legacy record readable, editable and uninvalidated', async () => {
    // A row that predates the rule, inserted the way history left it.
    const [legacy] = await db.sql<{ id: string }>(
      `insert into public.customers (organization_id, first_name, last_name, phone)
       values ($1, 'Historic', 'Record', '01 02 03 04 05') returning id`,
      [organizationId],
    )

    await db.asUser(staffId, async (session) => {
      const [visible] = await session.sql<{ phone_e164: string | null }>(
        `select phone_e164 from public.customers where id = $1`,
        [legacy!.id],
      )
      expect(visible!.phone_e164).toBeNull()

      // Unrelated edits keep working: nobody is asked for a phone number to
      // write a note or to archive and restore the record.
      await session.sql(
        `update public.customers set notes = 'Called about an invoice' where id = $1`,
        [legacy!.id],
      )
      await session.sql(`update public.customers set archived_at = now() where id = $1`, [
        legacy!.id,
      ])
      await session.sql(`update public.customers set archived_at = null where id = $1`, [
        legacy!.id,
      ])
    })

    const [after] = await db.sql<{ phone: string; phone_e164: string | null; notes: string }>(
      `select phone, phone_e164, notes from public.customers where id = $1`,
      [legacy!.id],
    )
    expect(after).toEqual({
      phone: '01 02 03 04 05',
      phone_e164: null,
      notes: 'Called about an invoice',
    })
  })

  it('does not invent a country for one, from any source', async () => {
    const [legacy] = await db.sql<{ id: string }>(
      `insert into public.customers
         (organization_id, first_name, last_name, phone, nationality_country_code,
          country_code, preferred_locale)
       values ($1, 'Nationality', 'Hint', '01 02 03 04 05', 'FR', 'FR', 'fr-FR')
       returning id`,
      [organizationId],
    )
    const [row] = await db.sql<{ phone_country_code: string | null; phone_e164: string | null }>(
      `select phone_country_code, phone_e164 from public.customers where id = $1`,
      [legacy!.id],
    )
    expect(row).toEqual({ phone_country_code: null, phone_e164: null })
  })
})

/**
 * The question an exception always has to answer: having been granted once,
 * what else does it now permit?
 *
 * An open authorization is the one state in which this agency may create a
 * customer with no phone identity, and it is held by a real person for a real
 * hour. If it also loosened the ORDINARY create path, then every customer
 * added at the desk during that hour -- a walk-in, a telephone booking, a lead
 * conversion -- could quietly be recorded without a verified telephone, and
 * nothing afterwards would distinguish those from the imported ones. The
 * authorization would stop being an exception for historical records and
 * become a mode the product can be left running in.
 *
 * So these do not ask whether the import works, which the suites above cover.
 * They hold an authorization OPEN and then try every other way into
 * `public.customers`.
 */
describe('an open authorization is not a reusable bypass of interactive enforcement', () => {
  /** The interactive create, exactly as the phone-identity Edge Function calls it. */
  const interactiveCreate = (actor: string, details: Record<string, unknown>) =>
    db.asServiceRole(actor, (session) =>
      session.sql<{ id: string }>(
        `select id
           from public.customer_create_with_phone_identity($1, true, $2, $3::jsonb, '[]'::jsonb)`,
        [actor, organizationId, JSON.stringify(details)],
      ),
    )

  const importedCount = async (sessionId: string) => {
    const [row] = await db.sql<{ imported_count: number }>(
      `select imported_count from public.customer_import_sessions where id = $1`,
      [sessionId],
    )
    return row!.imported_count
  }

  it('still refuses the interactive create path a customer with no phone identity', async () => {
    const [session] = await openAuthorization(managerId, organizationId)

    await expect(
      interactiveCreate(managerId, {
        customer_type: 'individual',
        first_name: 'Walk',
        last_name: 'In',
        email: 'walk-in@import-bypass.test',
        phone: '06 99 88 77 66',
      }),
    ).rejects.toThrow(/country-qualified phone is required for a new customer/i)

    // The refusal is not an accident of this payload: the same call carrying an
    // identity succeeds inside the same open window.
    const created = await interactiveCreate(managerId, {
      customer_type: 'individual',
      first_name: 'Walk',
      last_name: 'In Verified',
      email: 'walk-in-ok@import-bypass.test',
      phone: '06 99 88 77 66',
      phone_country_code: 'FR',
      phone_e164: '+33699887766',
    })
    expect(created[0]!.id).toBeTruthy()

    // And the authorization was not drawn on by either call.
    expect(await importedCount(session!.id)).toBe(0)
  })

  /**
   * The direct write is closed one level lower than the policy suggests.
   *
   * `20270110100000` put `phone_e164 is not null` into the `customers_insert`
   * policy, which reads as though RLS were the boundary. It is not:
   * `authenticated` holds SELECT, UPDATE and DELETE on `public.customers` and
   * no INSERT at all, on the table or on any column, so the policy never gets
   * to run and the refusal is a flat `permission denied`. That is the stronger
   * of the two and worth pinning, because a grant restored for some unrelated
   * convenience would hand the whole question back to a policy nothing has
   * been exercising -- and would do it silently.
   */
  it('does not open a direct write for the authorized person', async () => {
    await openAuthorization(managerId, organizationId)

    const [grants] = await db.sql<{ insert_grants: number }>(
      `select count(*)::int as insert_grants
         from information_schema.column_privileges
        where table_schema = 'public' and table_name = 'customers'
          and grantee = 'authenticated' and privilege_type = 'INSERT'`,
    )
    expect(grants!.insert_grants).toBe(0)

    await expect(
      db.asUser(managerId, (session) =>
        session.sql(
          `insert into public.customers (organization_id, first_name, last_name, email, phone)
           values ($1, 'Direct', 'Write', 'direct@import-bypass.test', '06 00 00 00 01')`,
          [organizationId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i)

    // And supplying the identity the policy asks for buys nothing either.
    await expect(
      db.asUser(managerId, (session) =>
        session.sql(
          `insert into public.customers
             (organization_id, first_name, last_name, email, phone, phone_country_code, phone_e164)
           values ($1, 'Direct', 'Forged', 'forged@import-bypass.test',
                   '06 00 00 00 02', 'FR', '+33600000002')`,
          [organizationId],
        ),
      ),
    ).rejects.toThrow(/permission denied/i)

    // The policy is still there as the second line, should a grant return.
    const [policy] = await db.sql<{ withcheck: string }>(
      `select pg_get_expr(polwithcheck, polrelid) as withcheck from pg_policy
        where polrelid = 'public.customers'::regclass and polname = 'customers_insert'`,
    )
    expect(policy!.withcheck).toMatch(/phone_e164 IS NOT NULL/i)
  })

  it('is spent one imported record at a time and never by anything else', async () => {
    const [session] = await openAuthorization(managerId, organizationId)
    expect(await importedCount(session!.id)).toBe(0)

    await importAs(managerId, organizationId, legacyRow('Counted'))
    expect(await importedCount(session!.id)).toBe(1)

    // An interactive create in the same window is not an import and does not
    // draw on the authorization.
    await interactiveCreate(managerId, {
      customer_type: 'individual',
      first_name: 'Not',
      last_name: 'An Import',
      email: 'not-an-import@import-bypass.test',
      phone: '06 00 00 00 03',
      phone_country_code: 'FR',
      phone_e164: '+33600000003',
    })
    expect(await importedCount(session!.id)).toBe(1)
  })

  it('leaves the ordinary rule in force the moment the window closes', async () => {
    const [session] = await openAuthorization(managerId, organizationId)
    await db.asUser(managerId, (s) =>
      s.sql(`select 1 from public.customer_import_session_close($1)`, [session!.id]),
    )

    await expect(importAs(managerId, organizationId, legacyRow('After Close'))).rejects.toThrow(
      /country-qualified phone is required/i,
    )
  })
})

describe('account closure', () => {
  it('names the authorizations in the purge inventory', async () => {
    const [agreement] = await db.sql<{ listed: boolean; agree: boolean }>(
      `select 'customer_import_sessions' = any(app.organization_purge_tables()) as listed,
              app.organization_purge_lists_agree() as agree`,
    )
    expect(agreement).toEqual({ listed: true, agree: true })
  })
})

/**
 * R-1 / D-9: the authorization is re-checked when it is spent, not only when it
 * is opened.
 *
 * Before `20270121100000` the claim matched on `opened_by` and a live window
 * and nothing else, so a manager who opened a session and was then demoted kept
 * creating phone-less customers for the rest of it — up to eight hours past the
 * moment the agency decided they should not. These tests pin both halves: the
 * demotion ends it immediately, and nothing else about the path moved.
 *
 * The demotion is applied with a direct UPDATE as the superuser because that is
 * what the product's own team screens do to the same row; what is under test is
 * the claim's reaction to the row, not the route by which it changed.
 */
describe('an import authorization follows the role, not the session window', () => {
  const demote = (userId: string, role: 'owner' | 'admin' | 'manager' | 'staff') =>
    db.sql(`update public.organization_members set role = $1 where user_id = $2`, [role, userId])

  const countOf = async (sessionId: string) => {
    const [row] = await db.sql<{ imported_count: number }>(
      `select imported_count from public.customer_import_sessions where id = $1`,
      [sessionId],
    )
    return row!.imported_count
  }

  afterAll(async () => {
    await demote(managerId, 'manager')
  })

  it('imports while the opener is still a manager', async () => {
    await demote(managerId, 'manager')
    const [session] = await openAuthorization(managerId, organizationId)

    const [imported] = await importAs(managerId, organizationId, legacyRow('Still A Manager'))

    expect(imported!.phone_e164).toBeNull()
    expect(await countOf(session!.id)).toBe(1)
  })

  it('refuses the moment the opener is demoted, inside the same open window', async () => {
    await demote(managerId, 'manager')
    const [session] = await openAuthorization(managerId, organizationId)
    await importAs(managerId, organizationId, legacyRow('Before Demotion'))
    expect(await countOf(session!.id)).toBe(1)

    await demote(managerId, 'staff')

    await expect(
      importAs(managerId, organizationId, legacyRow('After Demotion')),
    ).rejects.toThrow(/country-qualified phone is required/i)

    // A refused claim spends nothing: the counter is the agency's record of how
    // much of the exception was actually used.
    expect(await countOf(session!.id)).toBe(1)
  })

  it('leaves the session open and auditable rather than deleting it', async () => {
    await demote(managerId, 'manager')
    const [session] = await openAuthorization(managerId, organizationId, 'Demotion audit')
    await demote(managerId, 'staff')

    await expect(
      importAs(managerId, organizationId, legacyRow('Audit Trail')),
    ).rejects.toThrow(/country-qualified phone is required/i)

    const [row] = await db.sql<{ closed_at: string | null; reason: string }>(
      `select closed_at, reason from public.customer_import_sessions where id = $1`,
      [session!.id],
    )
    expect(row).toMatchObject({ closed_at: null, reason: 'Demotion audit' })
  })

  it('works again if the person is restored to manager inside the window', async () => {
    await demote(managerId, 'manager')
    const [session] = await openAuthorization(managerId, organizationId)
    await demote(managerId, 'staff')
    await expect(
      importAs(managerId, organizationId, legacyRow('While Demoted')),
    ).rejects.toThrow(/country-qualified phone is required/i)

    await demote(managerId, 'manager')

    const [imported] = await importAs(managerId, organizationId, legacyRow('Restored'))
    expect(imported!.phone_e164).toBeNull()
    expect(await countOf(session!.id)).toBe(1)
  })

  it('still lets an owner spend their own authorization — the predicate is a minimum', async () => {
    const [session] = await openAuthorization(ownerId, organizationId)

    const [imported] = await importAs(ownerId, organizationId, legacyRow('Owner Import'))

    expect(imported!.phone_e164).toBeNull()
    expect(await countOf(session!.id)).toBe(1)
  })

  it('does not let a promotion inherit somebody else’s authorization', async () => {
    await demote(managerId, 'manager')
    await openAuthorization(managerId, organizationId)

    // The staff member is promoted to manager. They now satisfy the new
    // predicate — and must still be refused, because the session is not theirs.
    await demote(staffId, 'manager')
    try {
      await expect(
        importAs(staffId, organizationId, legacyRow('Borrowed Session')),
      ).rejects.toThrow(/country-qualified phone is required/i)
    } finally {
      await demote(staffId, 'staff')
    }
  })

  it('keeps the claim unreachable from a client session', async () => {
    const [row] = await db.sql<{ anon: boolean; authed: boolean; svc: boolean }>(
      `select has_function_privilege('anon', 'app.customer_import_session_claim(uuid,uuid)', 'EXECUTE') as anon,
              has_function_privilege('authenticated', 'app.customer_import_session_claim(uuid,uuid)', 'EXECUTE') as authed,
              has_function_privilege('service_role', 'app.customer_import_session_claim(uuid,uuid)', 'EXECUTE') as svc`,
    )
    expect(row).toEqual({ anon: false, authed: false, svc: false })
  })
})
