import { getSupabaseClient } from '@/lib/supabase/client'
import { AppError, toAppError, type AppErrorKind } from '@/lib/supabase/errors'
import { normalisePhoneE164 } from '@/lib/phone'
import { collectForExport, type CollectedRows } from '@/lib/export/csv-export'
import type {
  Customer,
  CustomerAccountBalanceRow,
  CustomerDirectoryEntry,
  CustomerDocument,
  CustomerDuplicateRow,
  CustomerFinancialSummaryRow,
  CustomerRentalSummaryRow,
  CustomerPaymentEntry,
  Payment,
  PaymentMethod,
  CustomerUsageRow,
  RentalBoardEntry,
  TablesUpdate,
  CustomerEligibilityState,
} from '@/types/database'

import { documentNumberKey } from './identity'
import type { CustomerDocumentFormValues, CustomerFormValues } from './schemas'

export const CUSTOMER_SORTS = {
  name: { column: 'display_name', ascending: true, label: 'Name (A–Z)' },
  name_desc: { column: 'display_name', ascending: false, label: 'Name (Z–A)' },
  newest: { column: 'created_at', ascending: false, label: 'Recently added' },
  oldest: { column: 'created_at', ascending: true, label: 'Oldest first' },
  last_rental: { column: 'last_rental_ends_at', ascending: false, label: 'Most recent rental' },
  most_rentals: { column: 'rental_count', ascending: false, label: 'Most rentals' },
} as const

export type CustomerSort = keyof typeof CUSTOMER_SORTS

export type LicenceFilter = 'any' | 'valid' | 'expired' | 'missing'
export type RentalFilter = 'any' | 'active' | 'outstanding' | 'never'

function isCustomerFunctionResponse(value: unknown): value is { customer: Customer } {
  return typeof value === 'object' && value !== null && 'customer' in value
}

/**
 * Turns a failed `customer-phone-identity` invocation into the refusal the
 * server actually made.
 *
 * Every failure used to arrive as one sentence -- "Check the phone country and
 * number" -- regardless of what went wrong. A manager whose agency is billing
 * restricted, a user who had not completed the second factor, and someone whose
 * colleague had edited the same customer a moment earlier were all told to look
 * at a phone number, on a screen where they may not have touched one. That is
 * the same defect UAT-002 raised about constraint errors: being told that
 * something is wrong and not what.
 *
 * The function already answers with a specific sentence and an HTTP status.
 * supabase-js leaves that body unread on `error.context`, so it is read here
 * and mapped to the error kind the rest of the app branches on.
 */
async function customerFunctionFailure(error: unknown, fallbackField?: string): Promise<AppError> {
  const context: unknown = (error as { context?: unknown }).context

  if (context instanceof Response) {
    let message = ''
    try {
      const body: unknown = await context.json()
      const text = (body as { error?: unknown } | null)?.error
      if (typeof text === 'string' && text.trim() !== '') message = text.trim()
    } catch {
      // A body that cannot be read leaves the status to speak for itself.
    }

    const kind: AppErrorKind =
      context.status === 403
        ? 'permission'
        : context.status === 409
          ? 'conflict'
          : context.status === 400
            ? 'validation'
            : context.status === 404
              ? 'notFound'
              : 'unknown'

    return new AppError(kind, message === '' ? FUNCTION_FALLBACK_MESSAGE : message, {
      code: String(context.status),
      // Only a validation refusal belongs on a field; a permission or conflict
      // refusal is about the request, not about what was typed.
      field: kind === 'validation' ? fallbackField : undefined,
    })
  }

  const raw = error instanceof Error ? error.message : ''
  if (/failed to fetch|networkerror|load failed/i.test(raw)) {
    return new AppError('network', 'Could not reach the server. Check your connection and retry.')
  }
  return new AppError('unknown', FUNCTION_FALLBACK_MESSAGE)
}

const FUNCTION_FALLBACK_MESSAGE = 'The customer could not be saved. Please try again.'

export interface CustomerQuery {
  readonly organizationId: string
  readonly search?: string
  readonly countries?: readonly string[]
  readonly licence?: LicenceFilter
  readonly rental?: RentalFilter
  readonly includeArchived?: boolean
  readonly sort?: CustomerSort
  readonly page?: number
  readonly pageSize?: number
}

export interface CustomerPage {
  readonly rows: CustomerDirectoryEntry[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
  readonly pageCount: number
}

export type CustomerEligibilityReasonCategory =
  'safety' | 'conduct' | 'identity_verification' | 'documentation' | 'incident' | 'other'

export interface CustomerEligibilityChange {
  readonly customerId: string
  readonly newState: CustomerEligibilityState
  readonly reasonCategory: CustomerEligibilityReasonCategory
  readonly reason: string
  readonly confidentialExplanation?: string | null
  readonly relatedRentalId?: string | null
  readonly relatedIncidentId?: string | null
  readonly reviewOn?: string | null
}

export const DEFAULT_PAGE_SIZE = 25

/** PostgREST `or=` values are comma-separated, so a comma in the term would split it. */
function escapeForOrFilter(term: string): string {
  return term.replace(/[,()]/g, ' ').trim()
}

/**
 * Finds customer ids whose identification matches a search term.
 *
 * Kept as a separate, narrow query rather than folded into the directory view.
 * Putting a concatenation of every document number into a view column would make
 * it selectable by anything that can read the list, for no benefit — this way
 * the numbers stay in `customer_documents`, where reading them is already the
 * thing the policy governs.
 */
async function findCustomerIdsByDocument(organizationId: string, term: string): Promise<string[]> {
  const key = documentNumberKey(term)
  // Below four characters a document search matches most of the fleet's
  // paperwork and is not what the person meant.
  if (key.length < 4) return []

  const { data, error } = await getSupabaseClient()
    .from('customer_documents')
    .select('customer_id')
    .eq('organization_id', organizationId)
    .ilike('document_number_normalized', `%${key}%`)
    .limit(200)

  if (error) throw toAppError(error)
  return [...new Set((data ?? []).map((row) => row.customer_id))]
}

/**
 * One page of the customer list.
 *
 * Reads the `customer_directory` view, which already carries identification
 * validity, rental context and an unambiguous outstanding balance — so a page of
 * twenty-five customers is one request rather than twenty-five requests for
 * documents plus twenty-five for rentals.
 *
 * Tenancy is not a `where` clause the caller could forget: the view is SECURITY
 * INVOKER, so RLS scopes it. The organization filter narrows, it does not guard.
 */
export async function fetchCustomers(query: CustomerQuery): Promise<CustomerPage> {
  const supabase = getSupabaseClient()
  const page = Math.max(1, query.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE))
  const sort = CUSTOMER_SORTS[query.sort ?? 'name']

  let request = supabase
    .from('customer_directory')
    .select('*', { count: 'exact' })
    .eq('organization_id', query.organizationId)

  if (!query.includeArchived) {
    request = request.is('archived_at', null)
  }

  const search = escapeForOrFilter(query.search ?? '')
  if (search.length > 0) {
    const pattern = `%${search}%`
    const clauses = [
      `display_name.ilike.${pattern}`,
      `email.ilike.${pattern}`,
      `phone.ilike.${pattern}`,
      `secondary_phone.ilike.${pattern}`,
    ]

    // A passport typed without spacing still has to find its customer.
    const matchedByDocument = await findCustomerIdsByDocument(query.organizationId, search)
    if (matchedByDocument.length > 0) {
      clauses.push(`customer_id.in.(${matchedByDocument.join(',')})`)
    }

    request = request.or(clauses.join(','))
  }

  if (query.countries && query.countries.length > 0) {
    request = request.in('nationality_country_code', [...query.countries])
  }

  const today = new Date().toISOString().slice(0, 10)
  if (query.licence === 'valid') {
    request = request.gte('driver_license_expires_on', today)
  } else if (query.licence === 'expired') {
    request = request.lt('driver_license_expires_on', today)
  } else if (query.licence === 'missing') {
    request = request.eq('has_driver_license', false)
  }

  if (query.rental === 'active') {
    request = request.not('active_rental_id', 'is', null)
  } else if (query.rental === 'outstanding') {
    request = request.gt('outstanding_currency_count', 0)
  } else if (query.rental === 'never') {
    request = request.eq('rental_count', 0)
  }

  const from = (page - 1) * pageSize
  const { data, error, count } = await request
    .order(sort.column, { ascending: sort.ascending, nullsFirst: false })
    // Stable tiebreaker: without one, two customers sharing a sort value can swap
    // between pages and appear twice or not at all.
    .order('customer_id', { ascending: true })
    .range(from, from + pageSize - 1)

  if (error) throw toAppError(error)

  const ids = (data ?? []).map((row) => row.customer_id)
  const eligibilityById = new Map<string, CustomerEligibilityState>()
  if (ids.length > 0) {
    const { data: states, error: stateError } = await supabase
      .from('customers')
      .select('id, eligibility_state')
      .in('id', ids)
    if (stateError) throw toAppError(stateError)
    for (const state of states ?? []) eligibilityById.set(state.id, state.eligibility_state)
  }

  const rows = (data ?? []).map((row) => ({
    ...row,
    eligibility_state: eligibilityById.get(row.customer_id),
  }))
  const total = count ?? 0
  return {
    rows,
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  }
}

/** Distinct nationalities present in the agency, for the filter menu. */
export async function fetchCustomerCountries(organizationId: string): Promise<string[]> {
  const { data, error } = await getSupabaseClient()
    .from('customers')
    .select('nationality_country_code')
    .eq('organization_id', organizationId)
    .not('nationality_country_code', 'is', null)
    .order('nationality_country_code')

  if (error) throw toAppError(error)
  return [
    ...new Set(
      (data ?? []).flatMap((row) =>
        row.nationality_country_code ? [row.nationality_country_code] : [],
      ),
    ),
  ]
}

/**
 * One customer, with the two facts the profile needs that the list view has no
 * business carrying.
 *
 * `public.customer_directory` is a LIST read model and was never widened for
 * either of these, so both come from the row itself. Without them the edit
 * form opened with "Not recorded" against the phone country of a customer who
 * HAS a validated identity, and a member of staff correcting that person's
 * number was refused by the Edge Function with no indication that a country
 * had to be chosen.
 *
 * `has_phone_identity` rather than the E.164 value: the screen only has to
 * know whether an identity exists, and a normalized identifier that nothing
 * displays does not belong in the browser.
 */
export interface CustomerProfile extends CustomerDirectoryEntry {
  readonly phone_country_code: string | null
  readonly has_phone_identity: boolean
}

/**
 * One customer.
 *
 * An id from another agency and an id that does not exist produce the same
 * error. Distinguishing them would confirm that an identifier belongs to
 * somebody, which is exactly the leak a deep link must not have.
 */
export async function fetchCustomer(customerId: string): Promise<CustomerProfile> {
  const { data, error } = await getSupabaseClient()
    .from('customer_directory')
    .select('*')
    .eq('customer_id', customerId)
    .maybeSingle()

  if (error) throw toAppError(error)
  if (!data) throw new AppError('notFound', 'This customer could not be found.')

  /*
   * `phone_country_code` and `phone_e164` were added by 20270105100000 and are
   * not in the generated type snapshot yet, so this one read goes through the
   * same narrow local shape the eligibility history uses rather than loosening
   * the typed client everywhere else.
   */
  const client = getSupabaseClient() as unknown as UntypedTableClient
  const { data: row, error: rowError } = await client
    .from('customers')
    .select('eligibility_state, phone_country_code, phone_e164')
    .eq('id', customerId)
    .maybeSingle()
  if (rowError) throw toAppError(rowError)
  if (typeof row !== 'object' || row === null) {
    throw new AppError('notFound', 'This customer could not be found.')
  }

  const fields = row as Record<string, unknown>
  return {
    ...data,
    eligibility_state: eligibilityState(fields, 'eligibility_state'),
    phone_country_code: nullableText(fields, 'phone_country_code'),
    has_phone_identity: nullableText(fields, 'phone_e164') !== null,
  }
}

export async function transitionCustomerEligibility(
  input: CustomerEligibilityChange,
): Promise<void> {
  const { error } = await getSupabaseClient().rpc('customer_eligibility_transition', {
    p_customer_id: input.customerId,
    p_new_state: input.newState,
    p_reason_category: input.reasonCategory,
    p_reason: input.reason,
    p_confidential_explanation: input.confidentialExplanation ?? null,
    p_related_rental_id: input.relatedRentalId ?? null,
    p_related_incident_id: input.relatedIncidentId ?? null,
    p_review_on: input.reviewOn ?? null,
  })
  if (error) throw toAppError(error)
}

export async function reinstateCustomerEligibility(input: {
  readonly customerId: string
  readonly reasonCategory: CustomerEligibilityReasonCategory
  readonly reason: string
  readonly confidentialExplanation?: string | null
}): Promise<void> {
  const { error } = await getSupabaseClient().rpc('customer_eligibility_reinstate', {
    p_customer_id: input.customerId,
    p_reason_category: input.reasonCategory,
    p_reason: input.reason,
    p_confidential_explanation: input.confidentialExplanation ?? null,
  })
  if (error) throw toAppError(error)
}

/**
 * A manager's one-time, rental-and-person-specific approval for a Restricted
 * customer. The database consumes it only when the rental is confirmed.
 */
export async function approveRestrictedCustomerCommitment(input: {
  readonly rentalId: string
  readonly customerId: string
  readonly reason: string
}): Promise<void> {
  const { error } = await getSupabaseClient().rpc('customer_eligibility_approve_commitment', {
    p_rental_id: input.rentalId,
    p_customer_id: input.customerId,
    p_reason: input.reason.trim(),
  })
  if (error) throw toAppError(error)
}

/**
 * The management record of how a customer's rental eligibility got where it is.
 *
 * W2-C. `customer_eligibility_events` has been written since the eligibility
 * work shipped and read by nothing: every decision -- who flagged a customer,
 * why, what the status was before, which rental or incident it came from --
 * was recorded and then invisible, which is a worse position than not
 * recording it. A manager taking a case over could see "Restricted" and
 * nothing else.
 *
 * READ-ONLY, AND APPEND-ONLY IN THE DATABASE. There is no update and no delete
 * here or in the schema; a correction is another event.
 *
 * AUTHORIZATION. The table grants SELECT to `authenticated` and then narrows
 * it with an RLS policy to `app.has_min_role(organization_id, 'manager')`, so
 * this returns nothing at all to ordinary staff -- the server is the gate.
 * `includeConfidential` is the second half of the same decision: a caller not
 * entitled to the confidential management explanation does not ASK for the
 * column. Requesting what a role cannot have and then hiding it in the browser
 * is how a field ends up in a network tab.
 *
 * Bounded on purpose. A customer with years of history is not a page anyone
 * reads to the end, and an unbounded select is a slow screen in the one agency
 * that has the most of it.
 */
export const ELIGIBILITY_HISTORY_LIMIT = 50

export interface CustomerEligibilityHistoryEntry {
  readonly id: string
  readonly eventKind: 'status_change' | 'reinstatement'
  readonly previousState: CustomerEligibilityState
  readonly newState: CustomerEligibilityState
  readonly reasonCategory: CustomerEligibilityReasonCategory
  readonly reason: string
  /** Management-only. Null when withheld, and absent from the request itself. */
  readonly confidentialExplanation: string | null
  readonly relatedRentalReference: string | null
  readonly relatedIncidentReference: string | null
  readonly reviewOn: string | null
  readonly actorId: string
  readonly createdAt: string
}

/*
 * `customer_eligibility_events` is not in the generated database type snapshot
 * yet, so this read is kept behind a narrow local shape -- the same treatment
 * `adjustDepositRequirement` gives its RPC -- rather than loosening the typed
 * client for everything else. Rows arrive `unknown` and are read field by
 * field below, because an un-narrowed cast asserts a shape nobody checked.
 */
interface UntypedRowsResult {
  data: unknown
  error: unknown
}

interface UntypedSelectBuilder extends PromiseLike<UntypedRowsResult> {
  eq: (column: string, value: string) => UntypedSelectBuilder
  order: (column: string, options: { ascending: boolean }) => UntypedSelectBuilder
  limit: (count: number) => UntypedSelectBuilder
  maybeSingle: () => PromiseLike<UntypedRowsResult>
}

interface UntypedTableClient {
  from: (table: string) => { select: (columns: string) => UntypedSelectBuilder }
}

function text(row: Record<string, unknown>, key: string): string {
  const value = row[key]
  return typeof value === 'string' ? value : ''
}

function nullableText(row: Record<string, unknown>, key: string): string | null {
  const value = row[key]
  return typeof value === 'string' && value !== '' ? value : null
}

const ELIGIBILITY_STATES: readonly CustomerEligibilityState[] = [
  'can_rent',
  'flagged',
  'restricted',
  'do_not_rent',
]

function eligibilityState(row: Record<string, unknown>, key: string): CustomerEligibilityState {
  const value = row[key]
  return ELIGIBILITY_STATES.find((state) => state === value) ?? 'can_rent'
}

const REASON_CATEGORIES: readonly CustomerEligibilityReasonCategory[] = [
  'safety',
  'conduct',
  'identity_verification',
  'documentation',
  'incident',
  'other',
]

function reasonCategory(row: Record<string, unknown>): CustomerEligibilityReasonCategory {
  const value = row.reason_category
  return REASON_CATEGORIES.find((category) => category === value) ?? 'other'
}

/** The columns asked for, which is where the authorization decision shows. */
const ELIGIBILITY_HISTORY_COLUMNS =
  'id, event_kind, previous_state, new_state, reason_category, reason, related_rental_id, related_incident_id, review_on, actor_id, created_at'

export async function fetchCustomerEligibilityHistory(
  customerId: string,
  options: { includeConfidential: boolean },
): Promise<CustomerEligibilityHistoryEntry[]> {
  const client = getSupabaseClient() as unknown as UntypedTableClient
  const columns = options.includeConfidential
    ? ELIGIBILITY_HISTORY_COLUMNS + ', confidential_explanation'
    : ELIGIBILITY_HISTORY_COLUMNS

  const { data, error } = await client
    .from('customer_eligibility_events')
    .select(columns)
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(ELIGIBILITY_HISTORY_LIMIT)

  if (error) throw toAppError(error)

  const rows = (Array.isArray(data) ? data : []).filter(
    (row): row is Record<string, unknown> => typeof row === 'object' && row !== null,
  )
  if (rows.length === 0) return []

  // References are resolved separately rather than embedded: both foreign keys
  // are composite (id, organization_id), and a reference is a label the desk
  // recognises where a UUID is not.
  const relatedIds = (key: string): string[] => [
    ...new Set(rows.map((row) => nullableText(row, key)).filter((id): id is string => id !== null)),
  ]

  const [rentalReferences, incidentReferences] = await Promise.all([
    referenceMap('rentals', relatedIds('related_rental_id')),
    referenceMap('incidents', relatedIds('related_incident_id')),
  ])

  return rows.map((row) => ({
    id: text(row, 'id'),
    eventKind:
      row.event_kind === 'reinstatement' ? ('reinstatement' as const) : ('status_change' as const),
    previousState: eligibilityState(row, 'previous_state'),
    newState: eligibilityState(row, 'new_state'),
    reasonCategory: reasonCategory(row),
    reason: text(row, 'reason'),
    confidentialExplanation: options.includeConfidential
      ? nullableText(row, 'confidential_explanation')
      : null,
    relatedRentalReference:
      rentalReferences.get(nullableText(row, 'related_rental_id') ?? '') ?? null,
    relatedIncidentReference:
      incidentReferences.get(nullableText(row, 'related_incident_id') ?? '') ?? null,
    reviewOn: nullableText(row, 'review_on'),
    actorId: text(row, 'actor_id'),
    createdAt: text(row, 'created_at'),
  }))
}

/** id to human reference, for the rentals and incidents an event points at. */
async function referenceMap(
  table: 'rentals' | 'incidents',
  ids: readonly string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map<string, string>()

  const { data, error } = await getSupabaseClient()
    .from(table)
    .select('id, reference')
    .in('id', [...ids])

  // A reference that cannot be read leaves the event showing without a label
  // rather than failing the whole history: the event is the record, and the
  // reference is a convenience on top of it.
  if (error) return new Map<string, string>()
  return new Map((data ?? []).map((row) => [row.id, row.reference]))
}

/**
 * The rental eligibility of several people at once.
 *
 * W2-F05 and W2-F06. `customers.eligibility_state` is readable by every member
 * of the agency, so an advisory costs no new privilege and leaks nothing: the
 * reason behind a decision lives on `customer_eligibility_events`, which is
 * management-only at the database and is not read here.
 */
export async function fetchCustomerEligibilityStates(
  customerIds: readonly string[],
): Promise<Map<string, CustomerEligibilityState>> {
  const ids = [...new Set(customerIds)].filter((id) => id.length > 0)
  if (ids.length === 0) return new Map()

  const { data, error } = await getSupabaseClient()
    .from('customers')
    .select('id, eligibility_state')
    .in('id', ids)
  if (error) throw toAppError(error)
  return new Map((data ?? []).map((row) => [row.id, row.eligibility_state]))
}

/**
 * One management approval of a Restricted customer's commitment to one rental.
 *
 * W2-F07. The screen used to read nothing but the customer ids of approvals
 * that had not been consumed yet, which is why it could say "approval required"
 * and "approval already recorded" in the same breath and could say nothing at
 * all once the reservation was confirmed. The record carries who, when and why;
 * all of it is management-only at the database, by the RLS policy on the table.
 */
export interface RestrictedCommitmentApproval {
  readonly id: string
  readonly customerId: string
  readonly reason: string
  readonly actorId: string
  readonly createdAt: string
  /** Set when the confirmation transaction used it. One approval, one rental. */
  readonly consumedAt: string | null
}

/**
 * Every management approval recorded against this rental, used or not.
 *
 * Deliberately not filtered to the unused ones: a confirmed reservation still
 * has to be able to show the approval it was confirmed on.
 */
export async function fetchRestrictedCommitmentApprovals(
  rentalId: string,
): Promise<RestrictedCommitmentApproval[]> {
  const { data, error } = await getSupabaseClient()
    .from('customer_eligibility_commitment_approvals')
    .select('id, customer_id, reason, actor_id, created_at, consumed_at')
    .eq('rental_id', rentalId)
    .order('created_at', { ascending: true })
  if (error) throw toAppError(error)
  return (data ?? []).map((row) => ({
    id: row.id,
    customerId: row.customer_id,
    reason: row.reason,
    actorId: row.actor_id,
    createdAt: row.created_at,
    consumedAt: row.consumed_at,
  }))
}

interface CustomerWritePayload {
  customer_type: 'individual' | 'company'
  first_name: string | null
  last_name: string | null
  company_name: string | null
  email: string | null
  phone: string | null
  phone_country_code?: string | null
  phone_e164?: string | null
  secondary_phone: string | null
  date_of_birth: string | null
  nationality_country_code: string | null
  preferred_locale: string | null
  address_line1: string | null
  address_line2: string | null
  city: string | null
  region: string | null
  postal_code: string | null
  country_code: string | null
  notes: string | null
}

function toRow(values: CustomerFormValues, allowLegacyPhone = false): CustomerWritePayload {
  const phoneIdentity =
    values.phone && values.phoneCountryCode
      ? normalisePhoneE164(values.phone, values.phoneCountryCode)
      : null
  if (!allowLegacyPhone && (!values.phone || !phoneIdentity)) {
    throw new AppError('validation', 'Choose the phone country and enter a valid number.')
  }
  return {
    customer_type: values.customerType,
    first_name: values.firstName,
    last_name: values.lastName,
    company_name: values.companyName,
    email: values.email,
    phone: values.phone,
    phone_country_code: phoneIdentity?.countryCode ?? null,
    phone_e164: phoneIdentity?.e164 ?? null,
    secondary_phone: values.secondaryPhone,
    date_of_birth: values.dateOfBirth,
    nationality_country_code: values.nationalityCountryCode,
    preferred_locale: values.preferredLocale,
    address_line1: values.addressLine1,
    address_line2: values.addressLine2,
    city: values.city,
    region: values.region,
    postal_code: values.postalCode,
    country_code: values.countryCode,
    notes: values.notes,
  }
}

/**
 * The manager authorization a bulk customer import now runs inside.
 *
 * W2-D. `public.customer_import_create` writes customers with no
 * country-qualified telephone identity, which is the one exception to a rule
 * the rest of the product enforces everywhere. The exception is now explicit
 * and time-boxed: a manager opens an authorization with a reason, each
 * imported row consumes it, and it is closed when the run ends. Without an
 * open authorization every row is refused.
 *
 * The session is NOT passed to `customer_import_create`. The database claims
 * it from the caller's own open window, which is why the import has to be run
 * by the person who authorized it -- a staff member cannot import under a
 * manager's window. The screen is built for that, and says so, rather than for
 * a delegation nobody has approved.
 */
export const IMPORT_SESSION_MINUTES = 60

export interface CustomerImportSession {
  readonly id: string
}

/*
 * These two RPCs arrived with 20270113100000 and are not in the generated type
 * snapshot yet. The cast is kept narrow and local rather than loosening the
 * typed client; both call sites are here.
 */
interface UntypedRpcClient {
  rpc: (functionName: string, args: Record<string, unknown>) => PromiseLike<UntypedRowsResult>
}

export async function openCustomerImportSession(
  organizationId: string,
  reason: string,
  minutes: number = IMPORT_SESSION_MINUTES,
): Promise<CustomerImportSession> {
  const client = getSupabaseClient() as unknown as UntypedRpcClient
  const { data, error } = await client.rpc('customer_import_session_open', {
    p_organization_id: organizationId,
    p_reason: reason.trim(),
    p_minutes: minutes,
  })

  if (error) throw toAppError(error)

  // `Array.isArray` narrows `unknown` to `any[]`, so the element type is
  // restated here rather than inherited.
  const row: unknown = Array.isArray(data) ? (data as readonly unknown[])[0] : data
  const id =
    typeof row === 'object' && row !== null
      ? nullableText(row as Record<string, unknown>, 'id')
      : null
  if (id === null) {
    throw new AppError('unknown', 'The import could not be authorized. Try again.')
  }
  return { id }
}

export async function closeCustomerImportSession(sessionId: string): Promise<void> {
  const client = getSupabaseClient() as unknown as UntypedRpcClient
  const { error } = await client.rpc('customer_import_session_close', {
    p_session_id: sessionId,
  })
  if (error) throw toAppError(error)
}

export async function createCustomer(
  organizationId: string,
  values: CustomerFormValues,
  source: 'manual' | 'import' = 'manual',
  identityDecisions: readonly IdentityDifferentDecision[] = [],
): Promise<Customer> {
  const row = toRow(values, source === 'import')
  if (source === 'manual') {
    const result = await getSupabaseClient().functions.invoke('customer-phone-identity', {
      body: {
        operation: 'create',
        organizationId,
        customer: row,
        identityDecisions: identityDecisions.map((decision) => ({
          matched_customer_id: decision.matchedCustomerId,
          match_kind: decision.matchKind,
          reason: decision.reason,
        })),
      },
    })
    const resultData: unknown = result.data
    if (result.error) throw await customerFunctionFailure(result.error, 'phone')
    if (!isCustomerFunctionResponse(resultData)) {
      throw new AppError('unknown', FUNCTION_FALLBACK_MESSAGE)
    }
    return resultData.customer
  }

  const { data, error } = await getSupabaseClient().rpc(
    'customer_import_create' as never,
    {
      p_organization_id: organizationId,
      p_customer: row,
    } as never,
  )

  if (error) throw toAppError(error)
  if (!data) throw new AppError('unknown', 'The customer could not be saved.')
  return data
}

export async function updateCustomer(
  organizationId: string,
  customerId: string,
  values: CustomerFormValues,
): Promise<Customer> {
  const row = toRow(values, true)
  const result = await getSupabaseClient().functions.invoke('customer-phone-identity', {
    body: {
      operation: 'update',
      organizationId,
      customerId,
      customer: row,
    },
  })
  const resultData: unknown = result.data
  if (result.error) throw await customerFunctionFailure(result.error, 'phone')
  if (!isCustomerFunctionResponse(resultData)) {
    throw new AppError('unknown', FUNCTION_FALLBACK_MESSAGE)
  }
  return resultData.customer
}

/** Internal notes only — used by the profile's notes panel. */
export async function updateCustomerNotes(
  customerId: string,
  notes: string | null,
): Promise<Customer> {
  const { data, error } = await getSupabaseClient()
    .from('customers')
    .update({ notes })
    .eq('id', customerId)
    .select('*')
    .single()

  if (error) throw toAppError(error)
  return data
}

export async function archiveCustomer(customerId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('customers')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', customerId)

  if (error) throw toAppError(error)
}

export async function restoreCustomer(customerId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('customers')
    .update({ archived_at: null })
    .eq('id', customerId)

  if (error) throw toAppError(error)
}

/**
 * Permanent removal, possible only for a customer nothing financial refers to.
 * Rentals, rental_drivers and payments are ON DELETE RESTRICT, so this fails
 * rather than cascading through an agency's history.
 */
export async function deleteCustomer(customerId: string): Promise<void> {
  const { error } = await getSupabaseClient().from('customers').delete().eq('id', customerId)
  if (error) throw toAppError(error)
}

export async function fetchCustomerUsage(customerId: string): Promise<CustomerUsageRow> {
  const { data, error } = await getSupabaseClient().rpc('customer_usage', {
    p_customer_id: customerId,
  })

  if (error) throw toAppError(error)
  const row = data?.[0]
  if (!row) throw new AppError('notFound', 'This customer could not be found.')
  return row
}

export async function fetchRentalSummary(customerId: string): Promise<CustomerRentalSummaryRow> {
  const { data, error } = await getSupabaseClient().rpc('customer_rental_summary', {
    p_customer_id: customerId,
  })

  if (error) throw toAppError(error)
  return (
    data?.[0] ?? {
      rental_count: 0,
      completed_count: 0,
      cancelled_count: 0,
      draft_count: 0,
      contract_count: 0,
      first_rental_at: null,
      last_rental_ends_at: null,
      active_rental_id: null,
      upcoming_rental_id: null,
    }
  )
}

/**
 * Whether the active rental the directory names has already been returned.
 *
 * The directory view orders active rentals so a not-yet-returned one wins, so
 * a customer who still has a vehicle out keeps reading as renting. This only
 * answers the question for the rental the view actually picked.
 */
export async function fetchCustomerActiveRentalReturnedAt(
  customerId: string,
): Promise<string | null> {
  const { data, error } = await getSupabaseClient().rpc('customer_active_rental_returned_at', {
    p_customer_id: customerId,
  })
  if (error) throw toAppError(error)
  return data
}

export async function fetchCustomerLastReturnedAt(customerId: string): Promise<string | null> {
  const { data, error } = await getSupabaseClient().rpc('customer_last_returned_at', {
    p_customer_id: customerId,
  })
  if (error) throw toAppError(error)
  return data
}

/** One row per currency — never a mixed-currency total. */
export async function fetchFinancialSummary(
  customerId: string,
): Promise<CustomerFinancialSummaryRow[]> {
  const { data, error } = await getSupabaseClient().rpc('customer_financial_summary', {
    p_customer_id: customerId,
  })

  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * How many contracts the account shows before it stops.
 *
 * A customer's page is a profile, not the Rentals module: a hire company's
 * best customer can have hundreds of contracts, and loading all of them to
 * render the last few is a cost paid on every visit. The list says when it has
 * been cut short and the Rentals page holds the rest.
 */
export const CUSTOMER_RENTAL_LIMIT = 25

export type CustomerRentalEntry = RentalBoardEntry & {
  adjusted_obligation_minor: number
}

/**
 * The contracts this customer is the renter on, newest first.
 *
 * Cancelled bookings are included deliberately. They are the ones somebody
 * comes to this page looking for — a customer asking why they were charged, or
 * staff checking whether a booking was ever made — and leaving them out is how
 * a cancelled reservation became invisible everywhere except its own URL.
 */
export async function fetchCustomerRentals(customerId: string): Promise<CustomerRentalEntry[]> {
  const client = getSupabaseClient()
  const [rentalsResult, obligationsResult] = await Promise.all([
    client
      .from('rental_board')
      .select('*')
      .eq('customer_id', customerId)
      .order('starts_at', { ascending: false })
      .limit(CUSTOMER_RENTAL_LIMIT),
    client.from('customer_rental_obligation').select('*').eq('customer_id', customerId),
  ])

  if (rentalsResult.error) throw toAppError(rentalsResult.error)
  if (obligationsResult.error) throw toAppError(obligationsResult.error)
  const obligations = new Map(
    (obligationsResult.data ?? []).map((row) => [row.rental_id, row.adjusted_obligation_minor]),
  )
  return (rentalsResult.data ?? []).map((rental) => {
    const adjusted = obligations.get(rental.id)
    if (adjusted === undefined) {
      throw new AppError('unknown', 'The rental financial position could not be loaded.')
    }
    return { ...rental, adjusted_obligation_minor: adjusted }
  })
}

/**
 * How far back the money list goes before it stops.
 *
 * Same reasoning as the contracts list: a profile is not a ledger export, and
 * a customer of several years should not cost a thousand rows to render.
 */
export const CUSTOMER_PAYMENT_LIMIT = 50

/**
 * Every payment and refund on this customer, newest first, across all of their
 * contracts.
 *
 * Voided entries come back too, marked. They are part of what happened, and a
 * list that quietly dropped them would not reconcile against the receipts the
 * agency actually issued.
 */
export async function fetchCustomerPayments(customerId: string): Promise<CustomerPaymentEntry[]> {
  const { data, error } = await getSupabaseClient()
    .from('customer_payment_ledger')
    .select('*')
    .eq('customer_id', customerId)
    .order('paid_at', { ascending: false })
    .limit(CUSTOMER_PAYMENT_LIMIT)

  if (error) throw toAppError(error)
  return data ?? []
}

/**
 * What the agency is holding for this customer against no booking, per
 * currency. A currency that nets to nothing is not reported at all.
 */
export async function fetchCustomerAccountBalance(
  customerId: string,
): Promise<CustomerAccountBalanceRow[]> {
  const { data, error } = await getSupabaseClient().rpc('customer_account_balance', {
    p_customer_id: customerId,
  })

  if (error) throw toAppError(error)
  return data ?? []
}

export interface CustomerCreditInput {
  readonly amountMinor: number
  readonly currency: string
  readonly direction: 'inbound' | 'outbound'
  readonly method: PaymentMethod
  readonly paidAt: string | null
  readonly reference: string | null
  readonly notes: string | null
  /** One per payment the person is making, not one per attempt. */
  readonly idempotencyKey: string | null
}

/** Takes money onto a customer's account, or hands it back out. */
export async function recordCustomerCredit(
  customerId: string,
  input: CustomerCreditInput,
): Promise<Payment> {
  const { data, error } = await getSupabaseClient().rpc('customer_record_credit', {
    p_customer_id: customerId,
    p_amount_minor: input.amountMinor,
    p_currency: input.currency,
    p_direction: input.direction,
    p_method: input.method,
    p_paid_at: input.paidAt,
    p_reference: input.reference,
    p_notes: input.notes,
    p_idempotency_key: input.idempotencyKey,
  })

  if (error) throw toAppError(error)
  return firstPayment(data)
}

/**
 * Puts money held on the account against one of the customer's bookings.
 *
 * The key is required rather than optional. Without one this call failed
 * closed on its own balance cap when retried, so an operator who lost the
 * connection was shown an error for a credit that had in fact been applied —
 * and the obvious response, doing it again by hand, applied it twice.
 */
export async function applyCustomerCredit(
  customerId: string,
  rentalId: string,
  amountMinor: number,
  idempotencyKey: string,
): Promise<Payment> {
  const { data, error } = await getSupabaseClient().rpc('customer_apply_credit', {
    p_customer_id: customerId,
    p_rental_id: rentalId,
    p_amount_minor: amountMinor,
    p_idempotency_key: idempotencyKey,
  })

  if (error) throw toAppError(error)
  return firstPayment(data)
}

/** PostgREST returns a set for a function returning a composite type. */
function firstPayment(data: Payment | Payment[] | null): Payment {
  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new AppError('unknown', 'That payment could not be recorded.')
  return row
}

export interface DuplicateProbe {
  readonly organizationId: string
  readonly email?: string | null
  readonly phone?: string | null
  readonly documents?: readonly {
    document_type: string
    document_number: string
    issuing_country?: string | null
  }[]
  readonly excludeCustomerId?: string | null
}

export interface IdentityDifferentDecision {
  readonly matchedCustomerId: string
  readonly matchKind: 'email' | 'phone'
  readonly reason: string
}

/**
 * Candidate duplicates, with the reason each one matched.
 *
 * Never merges anything and never reaches outside the caller's agency — the
 * function asserts membership and RLS scopes every table it reads, so a hint
 * about another organization is not expressible.
 */
export async function findDuplicates(probe: DuplicateProbe): Promise<CustomerDuplicateRow[]> {
  const { data, error } = await getSupabaseClient().rpc('find_customer_duplicates', {
    p_organization_id: probe.organizationId,
    p_email: probe.email ?? null,
    p_phone: probe.phone ?? null,
    p_documents: (probe.documents ?? []) as never,
    p_exclude_customer_id: probe.excludeCustomerId ?? null,
  })

  if (error) throw toAppError(error)
  return data ?? []
}

// -----------------------------------------------------------------------------
// Documents
// -----------------------------------------------------------------------------

/**
 * Every column of an identification record EXCEPT the number itself.
 *
 * `authenticated` holds no SELECT on `document_number` since 20270218100000,
 * so `select('*')` is refused by the database rather than quietly returning
 * less. Listing the columns is what makes that refusal impossible to hit by
 * accident, and what makes adding a column a deliberate act.
 */
const DOCUMENT_COLUMNS =
  'id, organization_id, customer_id, document_type, document_number_normalized, document_number_masked, issuing_country, issued_on, expires_on, license_classes, notes, file_path, file_name, file_mime_type, file_size_bytes, uploaded_by, uploaded_at, created_by, created_at, updated_at' as const

/**
 * One identification number, in full, because somebody asked to see it.
 *
 * The number is not in the row this module reads. It comes from a function
 * that checks membership server-side and records who asked, so a reveal is an
 * event in the customer's history rather than a property of a payload that
 * was already on the screen.
 */
export async function revealCustomerDocumentNumber(documentId: string): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('customer_document_reveal', {
    p_document_id: documentId,
  })

  if (error) throw toAppError(error)
  if (typeof data !== 'string') {
    throw new AppError('unknown', 'That identification number could not be read.')
  }
  return data
}

export async function fetchCustomerDocuments(customerId: string): Promise<CustomerDocument[]> {
  const { data, error } = await getSupabaseClient()
    .from('customer_documents')
    .select(DOCUMENT_COLUMNS)
    .eq('customer_id', customerId)
    .order('document_type', { ascending: true })
    .order('expires_on', { ascending: false, nullsFirst: false })

  if (error) throw toAppError(error)
  return data ?? []
}

export async function createCustomerDocument(
  organizationId: string,
  customerId: string,
  values: CustomerDocumentFormValues,
): Promise<CustomerDocument> {
  const { data, error } = await getSupabaseClient()
    .from('customer_documents')
    .insert({
      organization_id: organizationId,
      customer_id: customerId,
      document_type: values.documentType,
      document_number: values.documentNumber,
      issuing_country: values.issuingCountry,
      issued_on: values.issuedOn,
      expires_on: values.expiresOn,
      license_classes: values.licenseClasses,
      notes: values.notes,
    })
    .select(DOCUMENT_COLUMNS)
    .single()

  if (error) throw toAppError(error)
  return data
}

export async function updateCustomerDocument(
  documentId: string,
  changes: TablesUpdate<'customer_documents'>,
): Promise<CustomerDocument> {
  const { data, error } = await getSupabaseClient()
    .from('customer_documents')
    .update(changes)
    .eq('id', documentId)
    .select(DOCUMENT_COLUMNS)
    .single()

  if (error) throw toAppError(error)
  return data
}

export async function deleteCustomerDocumentRow(documentId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('customer_documents')
    .delete()
    .eq('id', documentId)

  if (error) throw toAppError(error)
}

/**
 * Every customer matching a query, not just the page on screen.
 *
 * Pages through `fetchCustomers` rather than rebuilding the filters, so an export
 * cannot disagree with the list it was started from. The ceiling, the ordering
 * and the truncation flag all live in `collectForExport`, which is shared with
 * the other three exports — one place to change how much a file may hold.
 */
export async function fetchCustomersForExport(
  query: CustomerQuery,
): Promise<CollectedRows<CustomerDirectoryEntry>> {
  return collectForExport((page, pageSize) => fetchCustomers({ ...query, page, pageSize }))
}
