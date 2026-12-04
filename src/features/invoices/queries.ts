import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'

import { useOrganization } from '@/features/workspace/workspace-context'

import {
  creditInvoice,
  discardDraft,
  draftInvoice,
  fetchInvoiceDetail,
  fetchInvoices,
  fetchInvoicePosition,
  fetchRentalInvoices,
  issueInvoice,
  reissueInvoice,
  voidInvoice,
  type InvoiceQuery,
} from './api'

/**
 * Query keys for invoicing.
 *
 * Every key starts with the organization id, so switching agency cannot serve
 * one agency's invoices from the cache of another, and the workspace
 * switcher's blanket `['organization']` invalidation reaches all of them.
 */
export const invoiceKeys = {
  all: (organizationId: string) => ['organization', organizationId, 'invoices'] as const,
  list: (organizationId: string, query: Omit<InvoiceQuery, 'organizationId'>) =>
    ['organization', organizationId, 'invoices', 'list', query] as const,
  forRental: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'invoices', 'rental', rentalId] as const,
  detail: (organizationId: string, invoiceId: string) =>
    ['organization', organizationId, 'invoices', 'detail', invoiceId] as const,
  position: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'invoices', 'position', rentalId] as const,
}

/**
 * Invoicing touches the rental it documents, so both are invalidated.
 *
 * A rental's panel shows whether it has been invoiced, and the rentals list
 * shows what is owed. Refreshing only the invoice would leave the desk
 * looking at a rental that still says "not invoiced" next to an invoice it
 * just raised.
 */
function invalidateInvoices(client: QueryClient, organizationId: string) {
  return Promise.all([
    client.invalidateQueries({ queryKey: invoiceKeys.all(organizationId) }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'rentals'] }),
  ])
}

export function useInvoices(query: Omit<InvoiceQuery, 'organizationId'>) {
  const organization = useOrganization()

  return useQuery({
    queryKey: invoiceKeys.list(organization.id, query),
    queryFn: () => fetchInvoices({ organizationId: organization.id, ...query }),
    // Paging and filtering should not blank the table between pages; a list
    // that empties and refills reads as "nothing found" for a moment.
    placeholderData: keepPreviousData,
  })
}

export function useRentalInvoices(rentalId: string) {
  const organization = useOrganization()

  return useQuery({
    queryKey: invoiceKeys.forRental(organization.id, rentalId),
    queryFn: () => fetchRentalInvoices(rentalId),
  })
}

export function useInvoiceDetail(invoiceId: string | null) {
  const organization = useOrganization()

  return useQuery({
    queryKey: invoiceKeys.detail(organization.id, invoiceId ?? 'none'),
    queryFn: () => fetchInvoiceDetail(invoiceId!),
    enabled: invoiceId !== null,
  })
}

export function useDraftInvoice() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (rentalId: string) => draftInvoice(rentalId),
    onSuccess: () => invalidateInvoices(client, organization.id),
  })
}

/**
 * Issuing.
 *
 * Deliberately not optimistic, and deliberately keyed.
 *
 * Not optimistic because issuing takes a number from the agency's own
 * sequence: a number shown before the server has agreed, and then changed,
 * is worse than a moment's wait — somebody will have written it down.
 *
 * Keyed because a lost response is indistinguishable from a failure, and the
 * obvious reaction to a failure is to press the button again. The key is
 * generated once per attempt-set by the caller and the database enforces it
 * with a unique index, so the second press returns the first invoice rather
 * than raising a second one against the same rental.
 */
export function useIssueInvoice() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: { rentalId: string; idempotencyKey: string }) => issueInvoice(input),
    onSuccess: () => invalidateInvoices(client, organization.id),
  })
}

export function useVoidInvoice() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: { invoiceId: string; reason: string }) =>
      voidInvoice(input.invoiceId, input.reason),
    onSuccess: () => invalidateInvoices(client, organization.id),
  })
}

export function useCreditInvoice() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      invoiceId: string
      reason: string
      amountMinor: number | null
      idempotencyKey: string
    }) => creditInvoice(input),
    onSuccess: () => invalidateInvoices(client, organization.id),
  })
}

export function useDiscardDraft() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (invoiceId: string) => discardDraft(invoiceId),
    onSuccess: () => invalidateInvoices(client, organization.id),
  })
}

/**
 * Where the rental stands against the invoice it issued.
 *
 * Keyed on the rental rather than the invoice, because the question survives
 * the document: a rental whose invoice was credited in full still has a
 * position, and it is "nothing stands for this any more".
 */
export function useInvoicePosition(rentalId: string) {
  const organization = useOrganization()

  return useQuery({
    queryKey: invoiceKeys.position(organization.id, rentalId),
    queryFn: () => fetchInvoicePosition(rentalId),
  })
}

export function useReissueInvoice() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: { rentalId: string; reason: string; idempotencyKey: string }) =>
      reissueInvoice(input),
    onSuccess: () => invalidateInvoices(client, organization.id),
  })
}
