import { getSupabaseClient } from '@/lib/supabase/client'
import { toAppError } from '@/lib/supabase/errors'
import type {
  AllocationLedgerEntry,
  CustomerAccountBalanceRow,
  OutstandingBalance,
  PaymentAllocationStatus,
  PaymentDirection,
  PaymentLedgerEntry,
  PaymentMethod,
  PaymentPurpose,
} from '@/types/database'

/**
 * Everything the money module asks of the database.
 *
 * THREE READS AND TWO WRITES, and the division matters. The reads are views —
 * `payment_ledger`, `allocation_ledger`, `outstanding_balances` — which are
 * projections of `payments`, `payment_allocations` and `rentals`. Nothing
 * here keeps its own figures, and nothing here may: a second place holding
 * "how much has been allocated" is a second answer waiting to disagree with
 * the first.
 *
 * The writes are both RPCs. Allocating money has to lock the payment, check
 * the agency's subscription, refuse four shapes of payment and move the money
 * through `customer_apply_credit`, all in one transaction. As client writes
 * those would be four round trips with no transaction around them, and a
 * dropped connection in the middle would leave an allocation recorded against
 * money that never moved.
 *
 * `allocatePayment` carries an idempotency key for the reason every money
 * path in this product does: a retry after a lost response must return the
 * allocation the first attempt created, not make a second one. The guarantee
 * is a unique index in the database, not a check here.
 *
 * Tenancy is never a `where` clause the caller could forget. All three views
 * are `security_invoker`, so Row Level Security decides every row; the
 * organization filters below narrow a result, they do not guard it.
 */

export type { PaymentAllocationStatus } from '@/types/database'

export const PAYMENT_PAGE_SIZE = 25

/** PostgREST `or=` values are comma-separated, so a comma in the term would split it. */
function escapeForOrFilter(term: string): string {
  return term.replace(/[,()]/g, ' ').trim()
}

export interface Paged<T> {
  readonly rows: T[]
  readonly total: number
  readonly page: number
  readonly pageSize: number
  readonly pageCount: number
}

function paged<T>(rows: T[], count: number | null, page: number, pageSize: number): Paged<T> {
  const total = count ?? 0
  return { rows, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) }
}

// -----------------------------------------------------------------------------
// The payment ledger
// -----------------------------------------------------------------------------

export type PaymentDirectionFilter = PaymentDirection | 'any'
export type PaymentPurposeFilter = PaymentPurpose | 'any'
export type AllocationFilter = PaymentAllocationStatus | 'any' | 'outstanding'

export interface PaymentLedgerQuery {
  readonly organizationId: string
  /** Over the payment reference, the customer's name and the booking reference. */
  readonly search?: string
  readonly direction?: PaymentDirectionFilter
  readonly purpose?: PaymentPurposeFilter
  readonly allocation?: AllocationFilter
  readonly customerId?: string
  /** Inclusive, as ISO dates. */
  readonly from?: string
  readonly to?: string
  readonly includeVoided?: boolean
  readonly page?: number
  readonly pageSize?: number
}

export async function fetchPaymentLedger(
  query: PaymentLedgerQuery,
): Promise<Paged<PaymentLedgerEntry>> {
  const page = Math.max(1, query.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? PAYMENT_PAGE_SIZE))

  let request = getSupabaseClient()
    .from('payment_ledger')
    .select('*', { count: 'exact' })
    .eq('organization_id', query.organizationId)

  if (query.direction && query.direction !== 'any') {
    request = request.eq('direction', query.direction)
  }
  if (query.purpose && query.purpose !== 'any') request = request.eq('purpose', query.purpose)
  if (query.customerId) request = request.eq('customer_id', query.customerId)
  if (query.from) request = request.gte('paid_at', query.from)
  if (query.to) request = request.lte('paid_at', query.to)

  // Voided entries are kept out of the default list and never hidden
  // altogether: a payment that vanishes when it is reversed leaves an agency
  // unable to explain a figure that changed.
  if (!query.includeVoided) request = request.is('voided_at', null)

  if (query.allocation && query.allocation !== 'any') {
    if (query.allocation === 'outstanding') {
      // The working list: money received that somebody still has to assign.
      request = request.in('allocation_status', ['unallocated', 'part_allocated'])
    } else {
      request = request.eq('allocation_status', query.allocation)
    }
  }

  const search = escapeForOrFilter(query.search ?? '')
  if (search.length > 0) {
    const pattern = `%${search}%`
    request = request.or(
      [
        `reference.ilike.${pattern}`,
        `customer_name.ilike.${pattern}`,
        `rental_reference.ilike.${pattern}`,
      ].join(','),
    )
  }

  const from = (page - 1) * pageSize
  const { data, error, count } = await request
    .order('paid_at', { ascending: false })
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1)

  if (error) throw toAppError(error)
  return paged(data ?? [], count, page, pageSize)
}

// -----------------------------------------------------------------------------
// The allocation ledger
// -----------------------------------------------------------------------------

export interface AllocationLedgerQuery {
  readonly organizationId: string
  /** Over the invoice number, the customer's name and the booking reference. */
  readonly search?: string
  readonly paymentId?: string
  readonly invoiceId?: string
  readonly customerId?: string
  /** Hide the decisions that have been reversed, and the reversals themselves. */
  readonly effectiveOnly?: boolean
  readonly from?: string
  readonly to?: string
  readonly page?: number
  readonly pageSize?: number
}

export async function fetchAllocationLedger(
  query: AllocationLedgerQuery,
): Promise<Paged<AllocationLedgerEntry>> {
  const page = Math.max(1, query.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? PAYMENT_PAGE_SIZE))

  let request = getSupabaseClient()
    .from('allocation_ledger')
    .select('*', { count: 'exact' })
    .eq('organization_id', query.organizationId)

  if (query.paymentId) request = request.eq('payment_id', query.paymentId)
  if (query.invoiceId) request = request.eq('invoice_id', query.invoiceId)
  if (query.customerId) request = request.eq('customer_id', query.customerId)
  if (query.effectiveOnly) request = request.eq('is_effective', true)
  if (query.from) request = request.gte('created_at', query.from)
  if (query.to) request = request.lte('created_at', query.to)

  const search = escapeForOrFilter(query.search ?? '')
  if (search.length > 0) {
    const pattern = `%${search}%`
    request = request.or(
      [
        `invoice_number.ilike.${pattern}`,
        `customer_name.ilike.${pattern}`,
        `rental_reference.ilike.${pattern}`,
        `payment_reference.ilike.${pattern}`,
      ].join(','),
    )
  }

  const from = (page - 1) * pageSize
  const { data, error, count } = await request
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1)

  if (error) throw toAppError(error)
  return paged(data ?? [], count, page, pageSize)
}

// -----------------------------------------------------------------------------
// What is still owed
// -----------------------------------------------------------------------------

export type OutstandingScope = 'all' | 'finished' | 'live' | 'overdue'

export interface OutstandingQuery {
  readonly organizationId: string
  /** Over the booking reference, the customer's name, the plate and the invoice. */
  readonly search?: string
  readonly customerId?: string
  readonly scope?: OutstandingScope
  readonly page?: number
  readonly pageSize?: number
}

export async function fetchOutstandingBalances(
  query: OutstandingQuery,
): Promise<Paged<OutstandingBalance>> {
  const page = Math.max(1, query.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? PAYMENT_PAGE_SIZE))

  let request = getSupabaseClient()
    .from('outstanding_balances')
    .select('*', { count: 'exact' })
    .eq('organization_id', query.organizationId)

  if (query.customerId) request = request.eq('customer_id', query.customerId)

  // A finished hire that still owes money is the case most likely to go
  // uncollected, so it is a scope of its own rather than something to find by
  // scrolling.
  if (query.scope === 'finished') request = request.eq('is_finished', true)
  if (query.scope === 'live') request = request.eq('is_finished', false)
  if (query.scope === 'overdue') request = request.eq('is_overdue', true)

  const search = escapeForOrFilter(query.search ?? '')
  if (search.length > 0) {
    const pattern = `%${search}%`
    request = request.or(
      [
        `reference.ilike.${pattern}`,
        `customer_name.ilike.${pattern}`,
        `vehicle_plate.ilike.${pattern}`,
        `invoice_number.ilike.${pattern}`,
      ].join(','),
    )
  }

  const from = (page - 1) * pageSize
  const { data, error, count } = await request
    .order('days_outstanding', { ascending: false })
    .order('reference', { ascending: true })
    .range(from, from + pageSize - 1)

  if (error) throw toAppError(error)
  return paged(data ?? [], count, page, pageSize)
}

/**
 * The invoices one customer could have a payment assigned to.
 *
 * Read off `outstanding_balances` rather than the invoice table, because the
 * question is not "which invoices exist" but "which bookings of theirs still
 * owe money and carry a document to put it against".
 */
export async function fetchAllocatableInvoices(
  organizationId: string,
  customerId: string,
): Promise<OutstandingBalance[]> {
  const { data, error } = await getSupabaseClient()
    .from('outstanding_balances')
    .select('*')
    .eq('organization_id', organizationId)
    .eq('customer_id', customerId)
    .not('invoice_id', 'is', null)
    .order('days_outstanding', { ascending: false })
    .limit(50)

  if (error) throw toAppError(error)
  return data ?? []
}

/** What the agency is holding for one customer that belongs to no booking. */
export async function fetchAccountBalance(
  customerId: string,
): Promise<CustomerAccountBalanceRow[]> {
  const { data, error } = await getSupabaseClient().rpc('customer_account_balance', {
    p_customer_id: customerId,
  })
  if (error) throw toAppError(error)
  return data ?? []
}

// -----------------------------------------------------------------------------
// The two decisions
// -----------------------------------------------------------------------------

export interface AllocateInput {
  readonly paymentId: string
  readonly invoiceId: string
  readonly amountMinor: number
  /** Minted per attempt by the caller, so a retry cannot become a second row. */
  readonly idempotencyKey: string
}

export async function allocatePayment(input: AllocateInput): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('payment_allocate', {
    p_payment_id: input.paymentId,
    p_invoice_id: input.invoiceId,
    p_amount_minor: input.amountMinor,
    p_idempotency_key: input.idempotencyKey,
  })
  if (error) throw toAppError(error)
  return (data as unknown as { id: string }).id
}

export interface ReverseInput {
  readonly allocationId: string
  /** Required by the database: a decision that changed has to say why. */
  readonly reason: string
}

export async function reverseAllocation(input: ReverseInput): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('payment_allocation_reverse', {
    p_allocation_id: input.allocationId,
    p_reason: input.reason,
  })
  if (error) throw toAppError(error)
  return (data as unknown as { id: string }).id
}

export type { AllocationLedgerEntry, OutstandingBalance, PaymentLedgerEntry, PaymentMethod }
