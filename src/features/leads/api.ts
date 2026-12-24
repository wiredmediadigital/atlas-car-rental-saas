import { getSupabaseClient } from '@/lib/supabase/client'
import { AppError, toAppError } from '@/lib/supabase/errors'
import type { BookingLeadRow, ConvertBookingLeadArgs, Json } from '@/types/database'

/** The statuses a lead moves through. Mirrors public.booking_lead_status. */
export type LeadStatus = 'new' | 'contacted' | 'converted' | 'declined' | 'lapsed'

/** Worked, or waiting to be: the ones that still hold a claim on a car. */
export const LIVE_STATUSES: readonly LeadStatus[] = ['new', 'contacted']

export interface Lead {
  id: string
  reference: string
  status: LeadStatus
  vehicleId: string
  vehicleLabel: string
  startsAt: string
  endsAt: string
  fullName: string
  email: string
  phone: string | null
  phoneCountryCode?: string | null
  phoneE164?: string | null
  note: string | null
  currency: string
  dailyRateMinor: number
  billableDays: number
  quotedTotalMinor: number
  convertedRentalId: string | null
  createdAt: string
}

/**
 * The shape this query actually returns.
 *
 * It is deliberately NOT `BookingLeadRow`: the select names a subset of the
 * columns and embeds the vehicle, so the full row type would both overstate
 * what arrives and lack `vehicles`. Picking from the shared contract keeps the
 * two tied together -- rename or drop a column there and this stops compiling,
 * which is the whole point of having one authoritative schema contract.
 */
type LeadQueryRow = Pick<
  BookingLeadRow,
  | 'id'
  | 'reference'
  | 'status'
  | 'vehicle_id'
  | 'starts_at'
  | 'ends_at'
  | 'full_name'
  | 'email'
  | 'phone'
  | 'phone_country_code'
  | 'phone_e164'
  | 'note'
  | 'currency'
  | 'daily_rate_minor'
  | 'billable_days'
  | 'quoted_total_minor'
  | 'converted_rental_id'
  | 'created_at'
> & {
  vehicles: { make: string; model: string } | { make: string; model: string }[] | null
}

function vehicleLabel(row: LeadQueryRow): string {
  const vehicle = Array.isArray(row.vehicles) ? row.vehicles[0] : row.vehicles
  if (vehicle === null || vehicle === undefined) return 'Vehicle'
  return `${vehicle.make} ${vehicle.model}`
}

function toLead(row: LeadQueryRow): Lead {
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    vehicleId: row.vehicle_id,
    vehicleLabel: vehicleLabel(row),
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    phoneCountryCode: row.phone_country_code,
    phoneE164: row.phone_e164,
    note: row.note,
    currency: row.currency,
    dailyRateMinor: Number(row.daily_rate_minor),
    billableDays: row.billable_days,
    quotedTotalMinor: Number(row.quoted_total_minor),
    convertedRentalId: row.converted_rental_id,
    createdAt: row.created_at,
  }
}

/**
 * Every request this agency has received, oldest first.
 *
 * OLDEST FIRST, which is the opposite of most lists here. A lead is somebody
 * waiting for an answer, and the one who has waited longest is the one whose
 * patience is nearest its end. Sorting newest-first would bury them under
 * every request that arrived after.
 */
export async function fetchLeads(organizationId: string): Promise<Lead[]> {
  const { data, error } = await getSupabaseClient()
    .from('booking_leads')
    .select(
      `id, reference, status, vehicle_id, starts_at, ends_at, full_name, email, phone,
       phone_country_code, phone_e164, note,
       currency, daily_rate_minor, billable_days, quoted_total_minor, converted_rental_id,
       created_at, vehicles ( make, model )`,
    )
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: true })

  if (error) throw toAppError(error)
  return ((data ?? []) as unknown as LeadQueryRow[]).map(toLead)
}

export async function setLeadStatus(leadId: string, status: LeadStatus): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('booking_leads')
    .update({ status })
    .eq('id', leadId)
  if (error) throw toAppError(error)
}

/**
 * Deletes a lead outright.
 *
 * The DPA promises an agency can act on a renter's request to be forgotten,
 * and without this the promise is empty. A manager's decision, enforced by the
 * delete policy (20261113100900), not by hiding the button.
 */
export async function deleteLead(leadId: string): Promise<void> {
  const { error } = await getSupabaseClient().from('booking_leads').delete().eq('id', leadId)
  if (error) throw toAppError(error)
}

/**
 * The leads that are asking for the same car over the same dates as another.
 *
 * WHY THIS MATTERS AT ALL: a lead holds nothing. Two people can ask for the
 * same car on the same weekend, and both will sit in the queue looking equally
 * answerable until somebody converts one and the other turns into an apology.
 * Flagging the collision is the difference between choosing which to answer
 * and finding out afterwards.
 *
 * Only LIVE leads collide. A converted lead already took the car -- the rental
 * is the thing holding it now, and the conversion dialog re-checks that
 * anyway. A declined or lapsed one is nobody's claim. Including either would
 * mean flagging every new request against the history of its own vehicle, and
 * a warning that is always on is a warning nobody reads.
 *
 * Touching at the boundary is not an overlap: one hire ending at ten and
 * another starting at ten is the back-to-back booking the exclusion constraint
 * already allows (`[)` ranges, 20260813090400).
 */
export function overlappingLeadIds(leads: readonly Lead[]): Set<string> {
  const live = leads.filter((lead) => LIVE_STATUSES.includes(lead.status))
  const flagged = new Set<string>()

  for (let i = 0; i < live.length; i += 1) {
    for (let j = i + 1; j < live.length; j += 1) {
      const a = live[i]!
      const b = live[j]!
      if (a.vehicleId !== b.vehicleId) continue
      if (
        Date.parse(a.startsAt) < Date.parse(b.endsAt) &&
        Date.parse(b.startsAt) < Date.parse(a.endsAt)
      ) {
        flagged.add(a.id)
        flagged.add(b.id)
      }
    }
  }

  return flagged
}

export interface ConvertedLead {
  customerId: string
  rentalId: string
}

/** Corrections staff make on the way through. Everything is optional. */
/**
 * Declared as a type alias rather than an interface on purpose.
 *
 * This value is sent as the `p_customer_overrides` jsonb argument, whose
 * contract type is `Json`. TypeScript gives a type alias an implicit index
 * signature and an interface none, so an interface here is not assignable to
 * `Json` and the call site needs a cast -- the sort of cast that later hides a
 * genuine mismatch. The alias keeps the argument checked against the real RPC
 * contract instead.
 */
export type CustomerOverrides = {
  first_name?: string
  last_name?: string
  email?: string
  phone?: string
  identity_decisions?: readonly {
    matched_customer_id: string
    match_kind: 'email' | 'phone'
    reason: string
  }[]
}

export interface ConvertLeadOptions {
  existingCustomerId?: string | null
  restrictedApprovalReason?: string | null
}

/**
 * The exact argument set to send `public.convert_booking_lead`.
 *
 * W2-F. PostgREST resolves an overloaded function by the SET OF ARGUMENT NAMES
 * in the body, and this function has three signatures in
 * 20270107100000_wave2_booking_conversion.sql:
 *
 *   (p_lead_id, p_customer_overrides)
 *   (p_lead_id, p_customer_overrides, p_base_tax_ids)
 *   (p_lead_id, p_customer_overrides, p_base_tax_ids,
 *    p_existing_customer_id, p_restricted_approval_reason)
 *
 * None of the three carries a default for p_base_tax_ids, so an argument set
 * that drops it while keeping p_existing_customer_id and
 * p_restricted_approval_reason matches NO overload and comes back as PGRST202
 * — "could not find the function in the schema cache" — in front of a member
 * of staff holding a booking request. That set is what a conditional spread
 * over p_base_tax_ids alone produced. It was unreachable only because the one
 * caller always passes taxes, which is a property of a caller rather than of
 * this function.
 *
 * So the choice is made once, here, and only two sets can ever leave:
 *
 *   taxes not supplied AND no conversion option  → the two-argument overload,
 *     which lets the database resolve a single active tax itself.
 *   anything else → the five-argument overload, with p_base_tax_ids explicitly
 *     null when the caller supplied no selection. Null is what the function
 *     already reads as "no selection": with more than one active tax it
 *     refuses and asks for the taxes, which is the correct refusal rather than
 *     a silently different price.
 *
 * Dropping the options to reach the shorter overload is never an answer: an
 * ignored p_existing_customer_id would create a SECOND customer record for a
 * person the desk had just picked off the list.
 */
export function convertBookingLeadArgs(
  leadId: string,
  overrides: CustomerOverrides,
  taxIds: readonly string[] | null | undefined,
  options: ConvertLeadOptions,
): ConvertBookingLeadArgs {
  const existingCustomerId = options.existingCustomerId ?? null
  const restrictedApprovalReason = options.restrictedApprovalReason ?? null
  /*
   * `overrides` is cast once, here, and only on this field.
   *
   * `CustomerOverrides.identity_decisions` is a `readonly` array, and `Json`'s
   * array member is mutable, so the two are not assignable even though the
   * value serialises to jsonb perfectly well. The cast is confined to the
   * payload field at the serialisation boundary; it does NOT widen the argument
   * object, so the three-overload discrimination below is still fully checked
   * -- which is the part that was hiding a PGRST202 before.
   */
  const base = { p_lead_id: leadId, p_customer_overrides: overrides as Json }

  if (taxIds === undefined && existingCustomerId === null && restrictedApprovalReason === null) {
    return base
  }

  return {
    ...base,
    p_base_tax_ids: taxIds === undefined ? null : [...(taxIds ?? [])],
    p_existing_customer_id: existingCustomerId,
    p_restricted_approval_reason: restrictedApprovalReason,
  }
}

/**
 * Turns a lead into a customer and a reserved rental.
 *
 * One call, one transaction. The function locks the lead before it reads the
 * status, re-checks that the car is still free, and prices the rental from the
 * vehicle as it is today -- so everything this returns either happened wholly
 * or not at all.
 */
export async function convertLead(
  leadId: string,
  overrides: CustomerOverrides = {},
  taxIds?: readonly string[] | null,
  options: ConvertLeadOptions = {},
): Promise<ConvertedLead> {
  const { data, error } = await getSupabaseClient().rpc(
    'convert_booking_lead',
    convertBookingLeadArgs(leadId, overrides, taxIds, options),
  )

  if (error) throw toAppError(error)
  const row = data?.[0]
  if (!row) throw new AppError('unknown', 'The booking request could not be converted.')
  return { customerId: row.customer_id, rentalId: row.rental_id }
}

/**
 * What the car costs per day now, against what the lead was quoted.
 *
 * Read separately rather than carried on the lead on purpose: the snapshot is
 * what the renter was told, and this is what the rental will charge. Staff are
 * shown both and decide; neither figure is applied quietly over the other.
 */
export async function fetchCurrentDailyRate(
  vehicleId: string,
): Promise<{ dailyRateMinor: number; currency: string } | null> {
  const { data, error } = await getSupabaseClient()
    .from('vehicles')
    .select('daily_rate_minor, currency')
    .eq('id', vehicleId)
    .maybeSingle()

  if (error) throw toAppError(error)
  if (!data) return null
  return { dailyRateMinor: Number(data.daily_rate_minor), currency: data.currency }
}
