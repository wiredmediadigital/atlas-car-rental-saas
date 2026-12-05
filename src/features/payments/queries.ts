import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'

import { useOrganization } from '@/features/workspace/workspace-context'

import {
  allocatePayment,
  fetchAccountBalance,
  fetchAllocatableInvoices,
  fetchAllocationLedger,
  fetchMoneySummary,
  fetchOutstandingBalances,
  fetchPaymentLedger,
  reverseAllocation,
  type AllocationLedgerQuery,
  type OutstandingQuery,
  type PaymentLedgerQuery,
} from './api'

/**
 * Query keys for the money module.
 *
 * Every key starts with the organization id, so switching agency cannot serve
 * one agency's money from the cache of another, and the workspace switcher's
 * blanket `['organization']` invalidation reaches all of them.
 */
export const paymentKeys = {
  all: (organizationId: string) => ['organization', organizationId, 'payments'] as const,
  ledger: (organizationId: string, query: Omit<PaymentLedgerQuery, 'organizationId'>) =>
    ['organization', organizationId, 'payments', 'ledger', query] as const,
  allocations: (organizationId: string, query: Omit<AllocationLedgerQuery, 'organizationId'>) =>
    ['organization', organizationId, 'payments', 'allocations', query] as const,
  outstanding: (organizationId: string, query: Omit<OutstandingQuery, 'organizationId'>) =>
    ['organization', organizationId, 'payments', 'outstanding', query] as const,
  allocatable: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'payments', 'allocatable', customerId] as const,
  account: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'payments', 'account', customerId] as const,
  summary: (organizationId: string) =>
    ['organization', organizationId, 'payments', 'summary'] as const,
}

/**
 * Allocating money touches more than the allocation.
 *
 * The money moves onto the booking through `customer_apply_credit`, so the
 * rental's paid figure changes, the invoice's settlement changes and the
 * outstanding list shortens. Refreshing only the allocation would leave the
 * desk looking at a balance it had just settled.
 */
function invalidateMoney(client: QueryClient, organizationId: string) {
  return Promise.all([
    client.invalidateQueries({ queryKey: paymentKeys.all(organizationId) }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'rentals'] }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'invoices'] }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'customers'] }),
  ])
}

export function usePaymentLedger(query: Omit<PaymentLedgerQuery, 'organizationId'>) {
  const organization = useOrganization()

  return useQuery({
    queryKey: paymentKeys.ledger(organization.id, query),
    queryFn: () => fetchPaymentLedger({ organizationId: organization.id, ...query }),
    // Paging and filtering should not blank the table between pages; a list
    // that empties and refills reads as "nothing found" for a moment.
    placeholderData: keepPreviousData,
  })
}

export function useAllocationLedger(query: Omit<AllocationLedgerQuery, 'organizationId'>) {
  const organization = useOrganization()

  return useQuery({
    queryKey: paymentKeys.allocations(organization.id, query),
    queryFn: () => fetchAllocationLedger({ organizationId: organization.id, ...query }),
    placeholderData: keepPreviousData,
  })
}

export function useOutstandingBalances(query: Omit<OutstandingQuery, 'organizationId'>) {
  const organization = useOrganization()

  return useQuery({
    queryKey: paymentKeys.outstanding(organization.id, query),
    queryFn: () => fetchOutstandingBalances({ organizationId: organization.id, ...query }),
    placeholderData: keepPreviousData,
  })
}

/**
 * The agency-wide totals above the tabs.
 *
 * Keyed on the organization alone, with no filter in the key: these figures
 * describe the whole agency on purpose, so narrowing the table underneath
 * must not move them. `invalidateMoney` already reaches this key through
 * `paymentKeys.all`, so assigning a payment refreshes the cards with it.
 */
export function useMoneySummary() {
  const organization = useOrganization()

  return useQuery({
    queryKey: paymentKeys.summary(organization.id),
    queryFn: () => fetchMoneySummary(organization.id),
  })
}

export function useAllocatableInvoices(customerId: string | null) {
  const organization = useOrganization()

  return useQuery({
    queryKey: paymentKeys.allocatable(organization.id, customerId ?? 'none'),
    queryFn: () => fetchAllocatableInvoices(organization.id, customerId!),
    enabled: customerId !== null,
  })
}

export function useAccountBalance(customerId: string | null) {
  const organization = useOrganization()

  return useQuery({
    queryKey: paymentKeys.account(organization.id, customerId ?? 'none'),
    queryFn: () => fetchAccountBalance(customerId!),
    enabled: customerId !== null,
  })
}

export function useAllocatePayment() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: allocatePayment,
    onSuccess: () => invalidateMoney(client, organization.id),
  })
}

export function useReverseAllocation() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: reverseAllocation,
    onSuccess: () => invalidateMoney(client, organization.id),
  })
}
