// @vitest-environment node
/**
 * Proves the dashboard read models are tenant-safe, rather than assuming they
 * are because the tables beneath them have RLS.
 *
 * That assumption is exactly where this class of bug hides. A function declared
 * SECURITY DEFINER, or a view created without `security_invoker`, runs with its
 * owner's privileges — and the owner is the table owner, who bypasses RLS. The
 * tables would still "have RLS" and the leak would still be total.
 *
 * So there are two layers of test here: structural checks that nothing in the
 * schema is capable of bypassing RLS, and behavioural checks that agency A
 * cannot obtain agency B's figures by any route the client can reach.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { TestDatabase, addMember, signUp } from './support/harness'

let db: TestDatabase

let agencyA: { userId: string; organizationId: string }
let agencyB: { userId: string; organizationId: string }

const PERIOD_FROM = '2031-01-01T00:00:00Z'
const PERIOD_TO = '2031-02-01T00:00:00Z'

/** Seeds one vehicle, one customer, one paid contract and one expense. */
async function seedFinancials(
  organizationId: string,
  plate: string,
  amountMinor: number,
): Promise<void> {
  const [vehicle] = await db.sql<{ id: string }>(
    `insert into public.vehicles (organization_id, make, model, registration_plate, currency)
     values ($1, 'Volvo', 'V60', $2, 'EUR') returning id`,
    [organizationId, plate],
  )
  const [customer] = await db.sql<{ id: string }>(
    `insert into public.customers (organization_id, first_name, last_name)
     values ($1, 'Test', 'Renter') returning id`,
    [organizationId],
  )
  const [rental] = await db.sql<{ id: string }>(
    `insert into public.rentals
       (organization_id, vehicle_id, customer_id, starts_at, ends_at, currency, status, total_minor)
     values ($1, $2, $3, '2031-01-05T09:00:00Z', '2031-01-09T09:00:00Z', 'EUR', 'completed', $4)
     returning id`,
    [organizationId, vehicle!.id, customer!.id, amountMinor],
  )
  await db.sql(
    `insert into public.payments (organization_id, rental_id, amount_minor, currency, paid_at)
     values ($1, $2, $3, 'EUR', '2031-01-06T10:00:00Z')`,
    [organizationId, rental!.id, amountMinor],
  )
  await db.sql(
    `insert into public.expenses (organization_id, vehicle_id, amount_minor, currency, incurred_on, allocation, category_id)
     values ($1, $2, $3, 'EUR', date '2031-01-07', 'vehicle',
             (select id from public.expense_categories
               where organization_id = $1 and system_key = 'fuel'))`,
    [organizationId, vehicle!.id, Math.round(amountMinor / 4)],
  )
}

beforeAll(async () => {
  db = await TestDatabase.create()

  const a = await signUp(db, {
    email: 'owner@alpha-analytics.test',
    organizationName: 'Alpha Analytics Rentals',
    currency: 'EUR',
    timeZone: 'Europe/Berlin',
  })
  const b = await signUp(db, {
    email: 'owner@beta-analytics.test',
    organizationName: 'Beta Analytics Rentals',
    currency: 'EUR',
    timeZone: 'Europe/Berlin',
  })
  if (!a.organizationId || !b.organizationId) throw new Error('Provisioning failed during setup.')

  agencyA = { userId: a.userId, organizationId: a.organizationId }
  agencyB = { userId: b.userId, organizationId: b.organizationId }

  await seedFinancials(agencyA.organizationId, 'ALPHA-1', 100_00)
  await seedFinancials(agencyB.organizationId, 'BETA-1', 999_99)
}, 120_000)

afterAll(async () => {
  await db?.close()
})

describe('nothing in the schema can bypass RLS', () => {
  it('declares every dashboard function SECURITY INVOKER', async () => {
    const definerFunctions = await db.sql<{ proname: string }>(`
      select p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.prosecdef
    `)

    /*
     * SECURITY DEFINER in `public` is reserved and enumerated. Each entry here
     * is a place where the application deliberately holds no write privilege of
     * its own, so the only way the row can be created is through a function
     * that checks the caller itself:
     *
     *   create_organization             — the provisioning entry point
     *   financing_generate_schedule     — writes financing_installments, which
     *   financing_activate_agreement      the application may only ever read
     *   gps_store_credential            — the four GPS credential functions
     *   gps_read_credential               reach Supabase Vault, which is
     *   gps_disconnect_connection         deliberately unreachable by every
     *   gps_claim_sync                    role the browser can hold. All four
     *                                     are granted to service_role alone.
     *
     * And the Team module, which is the largest block for one reason: the
     * client holds no INSERT, UPDATE or DELETE on organization_members,
     * organization_invitations or organization_team_events at all, so every
     * membership change has to run inside a function that establishes the caller
     * from auth.uid() and checks the role itself. Each of them does, and
     * supabase/tests/team.test.ts attacks each of them from every role.
     *
     * preview_team_invitation is the one function on this surface that answers a
     * question without checking membership — it is keyed only by a 256-bit token
     * — and it is granted to service_role alone, reached through the invitation
     * Edge Function.
     *
     * And Notifications, for the same reason as Team: the client holds no
     * privilege of any kind on the four notification tables, so reading the feed
     * and recording read/dismissed/snoozed state both have to happen inside a
     * function that establishes the caller from auth.uid(). The feed additionally
     * reads across rentals, vehicles, financing and tracking on the caller's
     * behalf, and decides which of those it is allowed to include from the
     * caller's CURRENT permissions — a definer that hands back less than the
     * caller could already query for themselves, never more. Notably absent from
     * this list is any function that CREATES a notification: there is none.
     *
     * And Billing, which is owner-only and server-written. The five public
     * functions read a projection no client role holds a privilege on, and each
     * one checks the caller against `owner` itself — the same threshold
     * src/lib/authz/permissions.ts declares for 'billing.manage'. There is no
     * definer function here that WRITES a billing row from a browser: every
     * write lives in `app`, granted to service_role alone, and a separate
     * assertion in the migration fails the deploy if `authenticated` can reach
     * one.
     *
     * And the bulk vehicle import, vehicles_import_batch: definer because the
     * vehicle-limit resolvers are granted to service_role alone. Because it
     * bypasses the vehicles_insert policy it re-checks has_min_role(..., 'manager')
     * and app.billing_require_write itself, and the per-row limit trigger still fires.
     *
     * And the fleet counter, vehicle_limit_status: definer for the same reason, so it
     * raises 42501 for a non-member before it returns anything.
     *
     * And mfa_generate_recovery_codes: definer because public.mfa_recovery_codes
     * has RLS on and a deny-all policy, so no browser role can read or write the
     * hashes. It acts only on auth.uid() and returns the plaintext codes once.
     * Its sibling, app.mfa_consume_recovery_code, lives in `app` for service_role.
     *
     * And mfa_record_enrolment: definer because the only write path into
     * public.security_events is app.record_security_event, which is granted to
     * service_role alone — the audit trail must not be writable by the people it
     * describes. It takes no arguments, acts only on auth.uid(), requires aal2
     * and returns nothing.
     *
     * And record_terms_acceptance: definer because what it writes is evidence
     * about the person writing it, and evidence a subject records under their
     * own grant is not evidence. It takes no arguments, acts only on auth.uid(),
     * takes the version and the moment from the server rather than the request,
     * and will not touch a row that already carries a date. It is deliberately
     * NOT gated on aal2 — a brand-new invited user has no second factor yet.
     * app.guard_terms_acceptance() closes the other way in: the two columns sit
     * inside the person's own UPDATE on profiles, so the trigger puts a recorded
     * acceptance back and makes a first stamp say what the server knows.
     *
     * And Incident, Maintenance and driver availability, added by their own
     * work packages. The browser holds SELECT on maintenance_records and no
     * write privilege at all, so every lifecycle change runs inside a function
     * that checks has_min_role itself and enforces rules a policy cannot
     * express: that only a scheduled record starts, that completing one record
     * does not release a vehicle another still restricts, and that a vehicle
     * and an incident belong to the same agency. The read-only members of the
     * group — maintenance_conflicts, maintenance_due_summary,
     * maintenance_actual_cost, maintenance_vehicle_downtime,
     * maintenance_fleet_downtime and driver_availability — are definer so they
     * can read across rentals, expenses and vehicles on the caller's behalf,
     * and each re-checks is_org_member before returning a row.
     * maintenance_fleet_downtime is the fleet-wide counterpart of
     * maintenance_vehicle_downtime, added so the Maintenance dashboard asks
     * one question instead of one per vehicle; it is scoped by
     * p_organization_id AND app.is_org_member(p_organization_id), and a
     * cross-agency caller gets 0 rather than another agency's minutes.
     *
     * And the three vehicle restriction actions, which replaced the operational
     * status dropdown. vehicles.status is no longer writable by any browser
     * role, so applying or releasing a restriction has to run inside a function
     * that names which restriction it is touching. All three check manager
     * membership. vehicle_return_to_service and
     * vehicle_resolve_legacy_maintenance also ask app.billing_require_write;
     * vehicle_take_off_road deliberately does not, for the reason written in
     * the header of 20261125130000.
     *
     * Anything else appearing in this list is a leak.
     *
     * Assignment lifecycle functions are also deliberate definer entry points:
     * rental_substitute_vehicle and rental_reschedule check staff membership
     * and tenant ownership; rental_swap_vehicle checks manager membership and
     * assignment invariants;
     * assignment_feature_eligibility is a read-only tenant-scoped projection;
     * set_assignment_feature_enabled checks organization admin membership and
     * records the activation audit. Their public privileges are explicitly
     * constrained by their migrations and their callers are authenticated.
     *
     * And the six security deposit entry points added by WP5.
     * rental_apply_deposit, rental_reverse_deposit_application,
     * rental_authorize_deposit_release, rental_cancel_deposit_release and
     * rental_settle_deposit_release all move customer money, so every one of
     * them checks MANAGER membership, calls app.billing_require_write and takes
     * the rental `for update` before reading a balance it is about to spend.
     * rental_deposit_position is a read-only tenant-scoped projection that
     * checks membership and returns figures derived from payment rows.
     *
     * They are definer for the same reason the lifecycle functions are:
     * public.payments carries no insert grant that would let a browser write
     * half of a deposit deduction, and that is the point.
     *
     * The controlled financial boundary is also enumerated here. payment_allocate
     * needs a definer lock on a payment after authenticated UPDATE was revoked;
     * rental_void_payment and financing_void_payment need the same boundary to
     * record an authorized void. Each checks tenant/role membership and the
     * authenticated billing write gate before mutating financial history.
     *
     * And the two WP9 exception entry points.
     * rental_correct_return_odometer writes rentals.return_odometer, which is
     * outside the column-level update grant, and posts a distance line past
     * app.guard_rental_distance_charge -- both deliberate, because being the
     * only way to change a finalised reading is what the operation is for.
     * rental_record_no_show writes rentals.no_show_at, which no client may set,
     * because a fact a client could write is a fact nobody can rely on.
     * Each restates, by hand, every check an invoker would have had applied to
     * it: membership, MANAGER role, and app.billing_require_write.
     *
     * And Optional Products, whose configuration tables have no direct client
     * write grants. The five catalogue functions check tenant membership,
     * administrator role and the billing write gate. Selection and atomic
     * rental creation resolve all catalogue/tax/price facts server-side;
     * preview and timeline establish tenant membership before returning facts.
     * The correction entry point is narrowly scoped to an authorized manager,
     * a pre-service whole-line correction and the established billing gate.
     *
     * And the three protection entry points added by 20270123100000, for the
     * same reason as the rest of that group: none of the tables they write
     * carries a client write grant.
     *
     * optional_product_set_protection_configuration and
     * optional_product_set_vehicles are catalogue administration. Both check
     * administrator membership and app.billing_require_write, take the product
     * `for update`, and validate their own arguments -- the classification
     * against the supported set and against the product's lifecycle, the
     * excess against zero, each vehicle against the product's own agency.
     * public.optional_product_vehicles is readable by a member and writable by
     * nobody, which is what makes the definer necessary.
     *
     * rental_early_handover_quote_set_protection writes only to an
     * app-schema quote row the browser cannot reach, after checking that the
     * quote is the caller's own, unconsumed and fresh, and that the package is
     * a non-archived protection product of that same agency. It exists because
     * accepting protection at an early handover has to be one transaction: the
     * line cannot be posted after the handover, must exist before it, and
     * invalidates the quote if posted between. It posts nothing itself.
     *
     * vehicle_category_set_deposit, which was the one member of its own family
     * that was NOT on this list and should have been from the day it was
     * written. RD-2 created it SECURITY INVOKER, and 20270208100000 grants
     * `authenticated` select on public.vehicle_categories and nothing else, so
     * it could not perform its own update: a manager setting a category
     * deposit from the product got "permission denied for table
     * vehicle_categories" and the policy did not move. Its five siblings --
     * create, update, archive, restore and list -- were definer already, for
     * exactly the reason this one needed to be. 20270220100000 corrects it
     * without touching a guard: membership, the manager threshold, the
     * non-negative check and `set search_path = ''` are all as they were, and
     * `authenticated` still holds no UPDATE on the table, which is what makes
     * the manager check the control rather than a formality. Attacked from
     * staff, from another agency and from anon in
     * supabase/tests/deposit-policy-rpc-access.test.ts.
     *
     * rental_record_protection_decision writes rentals.protection_decision and
     * its provenance, which sit outside the column-level update grant and are
     * additionally refused by app.guard_rental_protection_decision -- a
     * decision a client could set is a decision nobody can rely on. It
     * restates every check an invoker would have had: tenant membership, staff
     * role and the billing write gate. It will not record an acceptance, which
     * can only follow from selling the product, and it resolves the frozen
     * terms from the catalogue and the rental rather than from its caller.
     */
    // This customer activity projection checks both tenant membership and staff role.
    expect(definerFunctions.map((row) => row.proname).sort()).toEqual([
      'accept_team_invitation',
      'assignment_feature_eligibility',
      'billing_access',
      'billing_available_plans',
      'billing_history',
      'billing_overview',
      'billing_set_email',
      'change_team_member_role',
      // The public conversion wrapper is the only new definer overload; the
      // shorter compatibility wrappers remain invokers.
      'convert_booking_lead',
      'create_organization',
      'create_team_invitation',
      // Both read one rental fact for a customer activity panel and check
      // tenant membership and staff role themselves before returning it.
      'customer_active_rental_returned_at',
      'customer_create_with_identity_decisions',
      'customer_create_with_phone_identity',
      'customer_eligibility_approve_commitment',
      'customer_eligibility_reinstate',
      'customer_eligibility_transition',
      'customer_import_create',
      // The lenient historical import is authorized per agency, for a short
      // window, by a manager with a reason. Both entry points establish tenant
      // membership and manager role themselves before touching the record, and
      // the close path reports another agency's authorization as not found.
      'customer_import_session_close',
      'customer_import_session_open',
      'customer_last_returned_at',
      'customer_update_with_phone_identity',
      'customer_usage',
      'driver_availability',
      'financing_activate_agreement',
      'financing_generate_schedule',
      'financing_void_payment',
      // Fleet composition by category. A read that checks membership itself.
      'fleet_composition_by_category',
      'gps_claim_action',
      'gps_claim_sync',
      'gps_disconnect_connection',
      'gps_read_credential',
      'gps_store_credential',
      'incident_create',
      'incident_resolve',
      'incident_update',
      'leave_organization',
      'maintenance_actual_cost',
      'maintenance_cancel',
      'maintenance_complete',
      'maintenance_conflicts',
      'maintenance_create',
      'maintenance_due_summary',
      'maintenance_fleet_downtime',
      'maintenance_link_expense',
      'maintenance_reschedule',
      'maintenance_set_service_plan',
      'maintenance_start',
      'maintenance_unlink_expense',
      'maintenance_vehicle_downtime',
      'mfa_generate_recovery_codes',
      'mfa_record_enrolment',
      'notification_dismiss',
      'notification_feed',
      'notification_mark_all_read',
      'notification_mark_read',
      'notification_preference_set',
      'notification_preferences_for',
      'notification_snooze',
      'notification_unread_count',
      'optional_product_archive',
      'optional_product_create',
      'optional_product_list',
      'optional_product_restore',
      'optional_product_set_protection_configuration',
      'optional_product_set_vehicles',
      'optional_product_update',
      // Reads ten history tables for one agency. Administrator-checked.
      'organization_audit_trail',
      // The agency's own data, and the list of it. Administrator-checked, and
      // deliberately not gated on billing: reading your own records is never
      // conditional on paying.
      'organization_export_manifest',
      'organization_export_page',
      // What has been failing in one agency. Administrator-checked.
      'organization_operational_summary',
      'organization_request_closure',
      'organization_restore',
      'organization_tax_archive',
      'organization_tax_create',
      'organization_tax_dependents',
      'organization_tax_restore',
      'organization_tax_update',
      'payment_allocate',
      'preview_team_invitation',
      // Writes four records as one package; checks the admin role itself.
      'protection_package_upsert',
      'record_invitation_delivery',
      /*
       * Counts one failure against an agency. Membership-checked, and
       * deliberately NOT rank-checked: the failures that matter most are the
       * ones at the desk, and requiring a rank would mean those were the ones
       * never recorded. It writes nothing a caller controls -- the surface,
       * the code and the message are all shaped or refused by the function.
       */
      'record_operational_event',
      'record_terms_acceptance',
      'remove_team_member',
      // Records a staff review on the rental. Checks the staff role itself.
      'rental_acknowledge_protection_terms',
      'rental_add_charge',
      'rental_add_optional_product',
      'rental_adjust_deposit_requirement',
      'rental_apply_deposit',
      'rental_authorize_deposit_release',
      'rental_cancel',
      'rental_cancel_deposit_release',
      'rental_cancel_taxed',
      // Reads one rental's return review. Membership-checked, and writes nothing.
      'rental_charge_review',
      'rental_check_in',
      'rental_check_out',
      'rental_complete',
      'rental_confirm',
      'rental_correct_optional_product_charge',
      'rental_correct_return_odometer',
      'rental_create_taxed',
      'rental_create_taxed_with_optional_products',
      // UAT P1. Reads one rental's damage assessments, including those that
      // raised no charge. It checks membership on the rental itself.
      'rental_damage_assessment_list',
      'rental_deposit_position',
      'rental_deposit_requirement_history',
      'rental_early_handover_confirm',
      'rental_early_handover_preview',
      'rental_early_handover_quote_set_protection',
      'rental_extend',
      'rental_extension_confirm',
      'rental_extension_preview',
      'rental_invoice_reissue_confirm',
      'rental_invoice_reissue_preview',
      'rental_optional_product_preview',
      'rental_optional_product_timeline',
      // E-4. A manager assesses; the function checks the manager role itself.
      'rental_propose_damage_charge',
      // Posting a proposal reaches the taxed line-item path, which is definer.
      // Each checks the staff role and the agency's billing state itself.
      'rental_proposed_charge_confirm',
      'rental_proposed_charge_waive',
      'rental_proposed_charges_list',
      'rental_record_no_show',
      'rental_record_no_show_taxed',
      'rental_record_protection_decision',
      'rental_reprice',
      'rental_reschedule',
      'rental_reverse_deposit_application',
      'rental_set_cancellation_fee_taxed',
      'rental_settle_deposit_release',
      'rental_substitute_vehicle',
      'rental_swap_vehicle',
      'rental_tax_document_facts',
      'rental_void_payment',
      'resend_team_invitation',
      'revoke_team_invitation',
      'set_assignment_feature_enabled',
      'team_directory',
      'team_events',
      'team_invitation_message',
      'team_invitations',
      'team_seat_summary',
      'transfer_organization_ownership',
      // Vehicle categories. Each checks membership and the manager role on the
      // agency itself, and the table takes no client write at any role.
      'vehicle_category_archive',
      'vehicle_category_create',
      'vehicle_category_list',
      'vehicle_category_restore',
      'vehicle_category_set_deposit',
      'vehicle_category_update',
      // Retiring a vehicle and undoing it. Both check for an administrator
      // themselves, and the table takes no client write at any role.
      'vehicle_disposal_reverse',
      'vehicle_dispose',
      'vehicle_limit_status',
      'vehicle_resolve_legacy_maintenance',
      'vehicle_return_to_service',
      'vehicle_set_category',
      'vehicle_take_off_road',
      'vehicles_import_batch',
    ])
  })

  it('creates every view with security_invoker', async () => {
    const views = await db.sql<{ relname: string; reloptions: string | null }>(`
      select c.relname, array_to_string(c.reloptions, ',') as reloptions
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('v', 'm')
    `)

    expect(views.length).toBeGreaterThan(0)
    for (const view of views) {
      expect(view.reloptions ?? '', `view ${view.relname}`).toContain('security_invoker=true')
    }
  })

  it('fails the deploy guard if a bypassing view is introduced', async () => {
    await db.exec(`create view public.leaky_view as select * from public.vehicles;`)

    try {
      await db.expectRejection(
        () => db.sql(`select app.assert_views_are_security_invoker()`),
        /leaky_view/,
      )
    } finally {
      await db.exec(`drop view if exists public.leaky_view;`)
    }
  })
})

describe('agency A cannot obtain agency B analytics', () => {
  it('refuses the overview for an agency the caller does not belong to', async () => {
    await db.expectRejection(
      () =>
        db.asUser(agencyA.userId, (session) =>
          session.sql(
            `select * from public.organization_overview($1, $2::timestamptz, $3::timestamptz)`,
            [agencyB.organizationId, PERIOD_FROM, PERIOD_TO],
          ),
        ),
      /not a member of this organization/i,
    )
  })

  it('refuses the financial series for another agency', async () => {
    await db.expectRejection(
      () =>
        db.asUser(agencyA.userId, (session) =>
          session.sql(
            `select * from public.organization_financial_series($1, $2::date, $3::date, 'month')`,
            [agencyB.organizationId, '2031-01-01', '2031-03-01'],
          ),
        ),
      /not a member of this organization/i,
    )
  })

  it("reports only A's own figures, never a total contaminated by B", async () => {
    const [result] = await db.asUser(agencyA.userId, (session) =>
      session.sql<{ revenue_minor: number; expenses_minor: number; fleet_total: number }>(
        `select * from public.organization_overview($1, $2::timestamptz, $3::timestamptz)`,
        [agencyA.organizationId, PERIOD_FROM, PERIOD_TO],
      ),
    )

    // B booked 999.99 and A booked 100.00. A sees its own figure exactly.
    expect(result?.revenue_minor).toBe(100_00)
    expect(result?.expenses_minor).toBe(25_00)
    expect(result?.fleet_total).toBe(1)
  })

  it('is unaffected by how much data the other agency holds', async () => {
    const before = await db.asUser(agencyA.userId, (session) =>
      session.sql<{ revenue_minor: number }>(
        `select * from public.organization_overview($1, $2::timestamptz, $3::timestamptz)`,
        [agencyA.organizationId, PERIOD_FROM, PERIOD_TO],
      ),
    )

    await seedFinancials(agencyB.organizationId, 'BETA-2', 500_00)

    const after = await db.asUser(agencyA.userId, (session) =>
      session.sql<{ revenue_minor: number }>(
        `select * from public.organization_overview($1, $2::timestamptz, $3::timestamptz)`,
        [agencyA.organizationId, PERIOD_FROM, PERIOD_TO],
      ),
    )

    expect(after[0]?.revenue_minor).toBe(before[0]?.revenue_minor)
  })

  it('scopes the availability view to the caller regardless of what is asked for', async () => {
    const rows = await db.asUser(agencyA.userId, (session) =>
      session.sql<{ organization_id: string }>(
        // Deliberately asks for B's rows, with no tenant filter of its own.
        `select organization_id from public.vehicle_fleet where organization_id = $1`,
        [agencyB.organizationId],
      ),
    )

    expect(rows).toEqual([])
  })

  it('scopes an unfiltered availability query to the caller', async () => {
    const rows = await db.asUser(agencyA.userId, (session) =>
      session.sql<{ organization_id: string }>(`select organization_id from public.vehicle_fleet`),
    )

    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((row) => row.organization_id === agencyA.organizationId)).toBe(true)
  })

  it('refuses availability search against another agency', async () => {
    await db.expectRejection(
      () =>
        db.asUser(agencyA.userId, (session) =>
          session.sql(
            `select * from public.vehicles_available_between($1, now(), now() + interval '1 day')`,
            [agencyB.organizationId],
          ),
        ),
      /not a member of this organization/i,
    )
  })

  it('denies a suspended member who is still nominally attached to the agency', async () => {
    const exMember = await signUp(db, { email: 'ex@alpha-analytics.test' })
    await addMember(db, agencyA.organizationId, exMember.userId, 'manager')
    await db.sql(
      `update public.organization_members set status = 'suspended'
       where organization_id = $1 and user_id = $2`,
      [agencyA.organizationId, exMember.userId],
    )

    await db.expectRejection(
      () =>
        db.asUser(exMember.userId, (session) =>
          session.sql(
            `select * from public.organization_overview($1, $2::timestamptz, $3::timestamptz)`,
            [agencyA.organizationId, PERIOD_FROM, PERIOD_TO],
          ),
        ),
      /not a member of this organization/i,
    )
  })

  it('denies anon every analytics entry point', async () => {
    await db.asAnon(async (session) => {
      for (const statement of [
        `select * from public.organization_overview('00000000-0000-0000-0000-000000000000', now(), now() + interval '1 day')`,
        `select * from public.organization_financial_series('00000000-0000-0000-0000-000000000000', current_date, current_date + 1, 'month')`,
        `select * from public.vehicle_fleet`,
        `select * from public.vehicles_available_between('00000000-0000-0000-0000-000000000000', now(), now() + interval '1 day')`,
        // The reporting layer aggregates every sensitive domain at once, so it
        // is the single most valuable thing on the Data API to an unauthorised
        // caller.
        `select * from public.report_business_summary('00000000-0000-0000-0000-000000000000', current_date, current_date + 1)`,
        `select * from public.report_position_summary('00000000-0000-0000-0000-000000000000')`,
        `select * from public.report_fleet_performance('00000000-0000-0000-0000-000000000000', current_date, current_date + 1)`,
        `select * from public.report_customer_balances('00000000-0000-0000-0000-000000000000', null, 25, 0)`,
        `select * from public.report_financing_position('00000000-0000-0000-0000-000000000000')`,
        `select * from public.report_gps_coverage('00000000-0000-0000-0000-000000000000')`,
      ]) {
        await session.expectRejection(() => session.sql(statement), /permission denied/i)
      }
    })
  })

  it('refuses every report to an agency the caller does not belong to', async () => {
    await db.asUser(agencyA.userId, async (session) => {
      for (const statement of [
        `select * from public.report_business_summary($1, current_date, current_date + 1)`,
        `select * from public.report_position_summary($1)`,
        `select * from public.report_fleet_performance($1, current_date, current_date + 1)`,
        `select * from public.report_expense_breakdown($1, current_date, current_date + 1, 'category')`,
        `select * from public.report_customer_balances($1, null, 25, 0)`,
        `select * from public.report_financing_position($1)`,
        `select * from public.report_gps_coverage($1)`,
        `select * from public.report_compliance_summary($1, null)`,
      ]) {
        await session.expectRejection(
          () => session.sql(statement, [agencyB.organizationId]),
          /not permitted to view reports/i,
        )
      }
    })
  })
})
