/**
 * The client-side view of the permission model.
 *
 * IMPORTANT: nothing here grants anything. Authorization is enforced by Row
 * Level Security in `supabase/migrations/20260813090600_rls.sql`; this module
 * exists so the interface can avoid *offering* an action the database is going
 * to refuse. Hiding a button is a courtesy, not a control.
 *
 * The matrix below mirrors the policy matrix in that migration one-for-one, and
 * `permissions.test.ts` reads the live policy expressions back out of Postgres
 * to prove the two have not drifted apart.
 */

export const ORG_ROLES = ['owner', 'admin', 'manager', 'staff'] as const

export type OrgRole = (typeof ORG_ROLES)[number]

/** Mirrors app.role_rank() in SQL. */
const ROLE_RANK: Readonly<Record<OrgRole, number>> = {
  owner: 40,
  admin: 30,
  manager: 20,
  staff: 10,
}

export const ROLE_LABELS: Readonly<Record<OrgRole, string>> = {
  owner: 'Owner',
  admin: 'Administrator',
  manager: 'Manager',
  staff: 'Staff',
}

export const ROLE_DESCRIPTIONS: Readonly<Record<OrgRole, string>> = {
  owner: 'Full control, including billing, ownership transfer and account closure.',
  admin: 'Manages the team, agency settings, financing and the whole fleet.',
  manager: 'Runs day-to-day operations: fleet, contracts, expenses and reporting.',
  staff: 'Front desk: books contracts, records customers and takes payments.',
}

export function isOrgRole(value: unknown): value is OrgRole {
  return typeof value === 'string' && (ORG_ROLES as readonly string[]).includes(value)
}

export function roleRank(role: OrgRole): number {
  return ROLE_RANK[role]
}

/** Mirrors app.has_min_role(). */
export function hasMinRole(role: OrgRole | null | undefined, minimum: OrgRole): boolean {
  if (!role) return false
  return ROLE_RANK[role] >= ROLE_RANK[minimum]
}

/**
 * Every action the interface gates, and the minimum role the database requires
 * for it. Keys are `<resource>.<action>` so a new module extends this list
 * without restructuring it.
 */
export const PERMISSIONS = {
  'organization.view': 'staff',
  'organization.update': 'admin',

  /*
   * Team.
   *
   * Viewing the roster stays with staff, as it always has. That is not a
   * concession: `profiles` is readable to anyone who shares an agency with you
   * and carries the address GoTrue holds, so the names and emails of colleagues
   * are already organization-internal information every member can reach.
   * Hiding the roster from the front desk would remove a page, not a capability.
   *
   * Everything that *changes* membership starts at administrator, and a manager
   * gains none of it by virtue of reading Reports and financing terms — running
   * the day and deciding who may run it are different authorities. The
   * invitation list and the membership history are administrator-only too:
   * both name people who are not members yet, or are no longer members.
   *
   * These four are not backed by a table policy. Since 20260821100000 the
   * client holds no write privilege on organization_members at all and every
   * change runs inside a database function that checks the caller itself; these
   * entries decide which controls to render, and nothing else.
   */
  'team.view': 'staff',
  'team.invite': 'admin',
  'team.update': 'admin',
  'team.remove': 'admin',
  'team.history': 'admin',
  'team.transferOwnership': 'owner',
  /*
   * Removing another member's second factor. An owner's alone, which is what
   * supabase/functions/_shared/mfa-reset.ts enforces — this entry only decides
   * whether the control is rendered. It survives both wind-downs; see
   * AVAILABLE_WHEN_RESTRICTED for why.
   */
  'team.resetFactor': 'owner',

  'vehicles.view': 'staff',
  'vehicles.create': 'manager',
  'vehicles.update': 'manager',
  'vehicles.delete': 'admin',

  'vehicleDocuments.view': 'staff',
  'vehicleDocuments.create': 'manager',
  'vehicleDocuments.update': 'manager',
  'vehicleDocuments.delete': 'admin',

  'customers.view': 'staff',
  'customers.create': 'staff',
  'customers.update': 'staff',
  'customers.archive': 'staff',
  // Permanent removal of a person's record, in line with vehicles.delete.
  'customers.delete': 'admin',

  // Recording identification is front-desk work; discarding it is not.
  'customerDocuments.view': 'staff',
  'customerDocuments.create': 'staff',
  'customerDocuments.update': 'staff',
  'customerDocuments.delete': 'manager',

  /*
   * Booking requests from an agency's public page.
   *
   * Working the queue is front-desk work: reading an enquiry, telephoning the
   * person, declining it, turning it into a rental. Deleting one is not --
   * it destroys a stranger's name, address and message with nothing to undo it
   * with, so it sits beside rentals.delete rather than beside the daily work.
   */
  'leads.view': 'staff',
  'leads.update': 'staff',
  'leads.convert': 'staff',
  'leads.delete': 'manager',

  'rentals.view': 'staff',
  'rentals.create': 'staff',
  'rentals.update': 'staff',
  'rentals.delete': 'manager',

  /*
   * Correcting a charge on a committed rental, by posting a reversal.
   *
   * Deliberately NOT 'staff', even though staff may add and (while the rental
   * is still a draft) remove charges. The database draws the same line in
   * rental_line_items_insert, and this mirrors it so the desk is told before
   * it acts rather than refused afterwards.
   */
  /*
   * Retiring a vehicle from the fleet.
   *
   * `vehicles.delete` is already a manager's, and taking a car off the road is
   * ordinary operational work. Recording that a vehicle was SOLD is neither:
   * it removes the car from the fleet, frees a place against the plan's
   * vehicle limit, and states what the agency received for it.
   * `vehicle_dispose` requires an administrator and this mirrors it, so the
   * interface draws the line where the database does.
   */
  'vehicles.retire': 'admin',

  'rentals.reverse_charge': 'manager',

  /*
   * Deciding a charge the agreed policy proposed.
   *
   * The desk's own work: it is at the desk that a customer disputes a fuel
   * gauge or explains why they were an hour late, and a decision that has to
   * wait for a manager is a decision taken without the customer in front of
   * anybody. `rental_proposed_charge_confirm` and `..._waive` both require
   * staff, and this mirrors them.
   *
   * Assessing damage is deliberately a manager's, and the database agrees:
   * `rental_propose_damage_charge` requires one. A damage figure is an opinion
   * about a repair, not a reading off an instrument.
   */
  'rentals.decide_proposed_charge': 'staff',
  'rentals.assess_damage': 'manager',

  /*
   * Agreeing pricing other than the vehicle's own.
   *
   * The vehicle is where pricing is configured, and booking at its price list
   * is the desk's ordinary work. Negotiating away from it is a commercial
   * decision about what the agency earns, so it sits with the people who make
   * those: `app.set_rental_pricing_terms` refuses the write itself, and this
   * mirrors the rule so the desk is told before it acts rather than after.
   */
  'rentals.negotiate_pricing': 'manager',

  /*
   * Invoicing mirrors the database, which mirrors the money.
   *
   * Anyone at the desk may look at an invoice and raise a draft; issuing one
   * is also the desk's job, because the desk is who hands a customer their
   * bill. Voiding and crediting are a manager's, because both change what the
   * agency has already told a customer they owe — and both leave a permanent
   * document behind either way. `rental_invoices_insert` and `_update` draw
   * the same line at staff, `_delete` at manager, and this mirrors them so
   * the desk is told before it acts rather than refused afterwards.
   */
  'invoices.view': 'staff',
  'invoices.issue': 'staff',
  'invoices.void': 'manager',
  'invoices.credit': 'manager',

  'payments.view': 'staff',
  'payments.create': 'staff',
  'payments.update': 'manager',
  'payments.delete': 'admin',

  // Everyone at the desk may see what the agency spends; recording it is a
  // manager's job, as it always was. Voiding sits with recording because a void
  // destroys nothing — it is the correction path, and making it rarer than the
  // mistake it fixes would only encourage worse corrections.
  'expenses.view': 'staff',
  'expenses.create': 'manager',
  'expenses.update': 'manager',
  'expenses.void': 'manager',
  'expenses.delete': 'admin',

  'incidents.view': 'staff',
  'incidents.create': 'staff',
  'incidents.update': 'staff',
  'maintenance.view': 'staff',
  'maintenance.create': 'manager',
  'maintenance.update': 'manager',
  'maintenance.complete': 'manager',
  'maintenance.cancel': 'manager',

  // A supplier is operational: a manager recording a repair must be able to add
  // the garage they just used. The category list is structural — renaming one
  // changes how every historical cost reads — so it belongs to an administrator.
  'expenseVendors.manage': 'manager',
  'expenseCategories.manage': 'admin',

  /*
   * Financing keeps the boundary the foundation set: terms are commercially
   * sensitive, so a manager may look and an administrator manages. Recording a
   * lender payment moves a balance and settles an obligation, so it sits with
   * the administrator who owns the agreement rather than with the manager who
   * files a fuel receipt. Only an owner may destroy an unused draft.
   */
  'financing.view': 'manager',
  'financing.create': 'admin',
  'financing.update': 'admin',
  'financing.delete': 'owner',

  'financingPayments.view': 'manager',
  'financingPayments.create': 'admin',
  'financingPayments.void': 'admin',

  'financingDocuments.view': 'manager',
  'financingDocuments.create': 'admin',
  'financingDocuments.delete': 'admin',

  'lenders.view': 'manager',
  'lenders.manage': 'admin',

  /*
   * Tracking. Seeing where the fleet is is operational information the person
   * running the day needs, so viewing sits with the manager alongside the cost
   * ledger and the financing terms they already read. Staff get nothing: a
   * front-desk clerk does not need every car's location, and a vehicle's
   * position during an active rental is a customer's movements.
   *
   * Administration matches Financing exactly. Linking a provider means handing
   * this product a credential to somebody else's system, and assigning a device
   * decides whose location the agency watches — both are an administrator's.
   */
  'gps.view': 'manager',
  'gps.connect': 'admin',
  'gps.assign': 'admin',
  'gps.sync': 'admin',

  'reports.view': 'manager',
  'billing.manage': 'owner',
} as const satisfies Record<string, OrgRole>

export type Permission = keyof typeof PERMISSIONS

export function requiredRoleFor(permission: Permission): OrgRole {
  return PERMISSIONS[permission]
}

/** True when a member holding `role` may attempt `permission`. */
export function can(role: OrgRole | null | undefined, permission: Permission): boolean {
  return hasMinRole(role, PERMISSIONS[permission])
}

/*
 * -----------------------------------------------------------------------------
 * The read-only wind-down, as the interface sees it
 * -----------------------------------------------------------------------------
 *
 * An agency with no live subscription keeps everything it can read and loses
 * everything it can write. The database decides that — 54 RLS policies and four
 * function guards, from 20261103100000 onwards. What follows is the same rule
 * expressed in the interface's own vocabulary, so that a control the database is
 * about to refuse is not offered in the first place.
 *
 * As everywhere else in this module: this grants nothing and secures nothing.
 * Deleting it would make the product rude, not insecure.
 */

/** The actions that only ever read. Everything else writes. */
const READ_ACTIONS: readonly string[] = ['view', 'history']

/**
 * Write actions that stay available to a restricted agency.
 *
 * Almost every one of them is a way OUT of the restriction, and a restriction
 * nobody can undo from inside is not a restriction but a trap.
 *
 *   billing.manage            Where the subscription is restarted.
 *   organization.update       The agency's own name, address and contact
 *                             details — several of which are exactly what
 *                             somebody corrects in order to start paying.
 *   team.update / team.remove Shrinking the team costs nothing and may be part
 *                             of winding down.
 *   team.transferOwnership    For an agency whose owner has gone, the only
 *                             route back to a paying subscription.
 *   team.resetFactor          Not a way out, and the one entry here that is
 *                             not. It is a way IN: a second factor is required
 *                             of everybody, so a member who has lost their
 *                             phone cannot reach their own records at all
 *                             until it is reset, and the only other route is
 *                             the operator running SQL by hand. The billing
 *                             gate exists to stop an unpaid agency creating
 *                             new value, not to strand its staff outside their
 *                             own data — the same reasoning that already
 *                             leaves recovery-code generation ungated.
 *
 * `team.invite` is deliberately NOT here: taking on new staff is growth, and
 * the database refuses it in public.create_team_invitation.
 *
 *   leads.delete            Not a way out either, and not a way in. It is an
 *                           obligation: the Data Processing Addendum promises
 *                           an agency can act on a renter's request to be
 *                           forgotten, and that promise does not lapse with a
 *                           subscription. booking_leads_delete is the one
 *                           write policy in the booking feature with no
 *                           billing gate (20261113100200), so withdrawing the
 *                           button here would hide a control the database
 *                           allows -- and leave an agency unable to honour an
 *                           erasure at exactly the moment they are least able
 *                           to pay to.
 */
const AVAILABLE_WHEN_RESTRICTED: readonly Permission[] = [
  'billing.manage',
  'organization.update',
  'team.update',
  'team.remove',
  'team.transferOwnership',
  'team.resetFactor',
  'leads.delete',
]

/**
 * Write actions that stay available to an agency that is CLOSING.
 *
 * Derived from the list above rather than written out again, because the two
 * answer different questions and the difference is the point. The billing list
 * asks "what may a lapsed agency still do?" — every entry is a way back to
 * paying. This one asks "what may a SUSPENDED agency still do?", and three of
 * those reasons stop being true:
 *
 *   billing.manage          REMOVED. Starting a subscription is not a way out
 *                           of closure, it is a way to prevent it: the purge
 *                           refuses while a subscription is live, so the agency
 *                           would be recorded `blocked` on every run and never
 *                           purged. Restoring is the way out, and it is free.
 *   team.update/team.remove REMOVED. Shrinking the team is part of winding
 *                           down a lapsed agency; during closure it is how a
 *                           compromised sole owner removes the administrators
 *                           who could press restore. The database refuses both
 *                           while closure state is not open.
 *   organization.update     KEPT. No gate covers it (organizations_update has
 *                           no write gate at all), and correcting the agency's
 *                           own details harms nothing.
 *   team.resetFactor        KEPT, and for its own reason rather than an
 *                           inherited one. A closing agency is read-only, but
 *                           its people still have to reach their records to
 *                           take them away before the purge, and a member who
 *                           loses their phone inside the grace period would
 *                           otherwise have no route back at all. It cannot
 *                           shrink the set of people who can restore either:
 *                           it removes an authenticator, never a membership.
 *   team.transferOwnership  KEPT. It keeps an owner rather than removing one,
 *                           so it cannot shrink the set of people who can
 *                           restore, and for an agency whose owner has gone it
 *                           is the only route to anyone who can.
 *
 * Restoring and requesting closure are not in this matrix at all: they are
 * decided by `closure.ts` against the role and the state, and by the database.
 */
const AVAILABLE_WHEN_CLOSING: readonly Permission[] = AVAILABLE_WHEN_RESTRICTED.filter(
  (permission) =>
    permission !== 'billing.manage' && permission !== 'team.update' && permission !== 'team.remove',
)

/** Whether `permission` is one the interface withdraws while billing-restricted. */
export function isWithdrawnWhenRestricted(permission: Permission): boolean {
  if (AVAILABLE_WHEN_RESTRICTED.includes(permission)) return false
  const action = permission.slice(permission.indexOf('.') + 1)
  return !READ_ACTIONS.includes(action)
}

/** Whether `permission` is one the interface withdraws while the agency is closing. */
export function isWithdrawnWhenClosing(permission: Permission): boolean {
  if (AVAILABLE_WHEN_CLOSING.includes(permission)) return false
  const action = permission.slice(permission.indexOf('.') + 1)
  return !READ_ACTIONS.includes(action)
}

/**
 * Every permission the interface withdraws, computed once.
 *
 * Exported so a test can print the whole list. A rule that classifies by naming
 * convention is only safe while somebody can see what it classified, and the
 * day a permission called `rentals.export` is added is the day that matters.
 */
export const WITHDRAWN_WHEN_RESTRICTED: readonly Permission[] = (
  Object.keys(PERMISSIONS) as Permission[]
).filter(isWithdrawnWhenRestricted)

/** The same list for a closing agency. Strictly larger: see AVAILABLE_WHEN_CLOSING. */
export const WITHDRAWN_WHEN_CLOSING: readonly Permission[] = (
  Object.keys(PERMISSIONS) as Permission[]
).filter(isWithdrawnWhenClosing)
