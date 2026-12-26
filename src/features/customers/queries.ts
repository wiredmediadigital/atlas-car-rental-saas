import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'

import { useOrganization } from '@/features/workspace/workspace-context'
import type { CustomerDocument } from '@/types/database'

import {
  type CustomerEligibilityChange,
  type CustomerCreditInput,
  type IdentityDifferentDecision,
  type CustomerQuery,
  type DuplicateProbe,
  applyCustomerCredit,
  archiveCustomer,
  createCustomer,
  createCustomerDocument,
  deleteCustomer,
  fetchCustomer,
  fetchCustomerAccountBalance,
  fetchCustomerCountries,
  fetchCustomerDocuments,
  fetchCustomerPayments,
  fetchCustomerRentals,
  fetchCustomerActiveRentalReturnedAt,
  fetchCustomerLastReturnedAt,
  fetchCustomerEligibilityHistory,
  fetchCustomerEligibilityStates,
  fetchCustomerUsage,
  fetchCustomers,
  fetchFinancialSummary,
  fetchRentalSummary,
  findDuplicates,
  recordCustomerCredit,
  restoreCustomer,
  updateCustomer,
  updateCustomerNotes,
  transitionCustomerEligibility,
  reinstateCustomerEligibility,
} from './api'
import {
  deleteCustomerDocument,
  removeCustomerDocumentFile,
  uploadCustomerDocumentFile,
} from './documents'
import type { CustomerDocumentFormValues, CustomerFormValues } from './schemas'

/**
 * Query keys for customers.
 *
 * Prefixed with the organization id like every other module's, so switching
 * agency cannot serve a cached list from the previous one and the workspace
 * switcher's blanket `['organization']` invalidation reaches all of them.
 */
export const customerKeys = {
  all: (organizationId: string) => ['organization', organizationId, 'customers'] as const,
  list: (organizationId: string, query: Omit<CustomerQuery, 'organizationId'>) =>
    ['organization', organizationId, 'customers', 'list', query] as const,
  countries: (organizationId: string) =>
    ['organization', organizationId, 'customers', 'countries'] as const,
  detail: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'customers', 'detail', customerId] as const,
  documents: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'customers', 'documents', customerId] as const,
  usage: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'customers', 'usage', customerId] as const,
  rentals: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'customers', 'rentals', customerId] as const,
  rentalList: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'customers', 'rental-list', customerId] as const,
  eligibilityStates: (organizationId: string, customerIds: readonly string[]) =>
    ['organization', organizationId, 'customers', 'eligibility-states', customerIds] as const,
  lastReturned: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'customers', 'last-returned', customerId] as const,
  activeReturned: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'customers', 'active-returned', customerId] as const,
  payments: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'customers', 'payments', customerId] as const,
  accountBalance: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'customers', 'account-balance', customerId] as const,
  finance: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'customers', 'finance', customerId] as const,
  duplicates: (organizationId: string, probe: unknown) =>
    ['organization', organizationId, 'customers', 'duplicates', probe] as const,
  /*
   * The confidential flag is part of the key. Two roles asking about the same
   * customer are asking two different questions, and a manager's answer must
   * never be served from the cache to a session that is not entitled to it.
   */
  eligibilityHistory: (organizationId: string, customerId: string, includeConfidential: boolean) =>
    [
      'organization',
      organizationId,
      'customers',
      'eligibility-history',
      customerId,
      includeConfidential,
    ] as const,
}

/**
 * Anything that changed a customer can change the list, the filters and the
 * derived summaries. Invalidating the subtree is one line and cannot miss a key.
 */
async function invalidateCustomers(client: QueryClient, organizationId: string): Promise<void> {
  await client.invalidateQueries({ queryKey: customerKeys.all(organizationId) })
}

export function useCustomerList(
  query: Omit<CustomerQuery, 'organizationId'>,
  /**
   * `enabled: false` holds the request back entirely. The customer picker uses
   * it to ask for nobody until something worth searching has been typed —
   * otherwise opening a page would fetch a screenful of people's names, phone
   * numbers and addresses that nobody asked to see.
   */
  options: { enabled?: boolean } = {},
) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.list(organization.id, query),
    queryFn: () => fetchCustomers({ organizationId: organization.id, ...query }),
    // Keeps the current page on screen while the next loads, so typing in the
    // search box does not blank the table on every keystroke.
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    enabled: options.enabled ?? true,
  })
}

export function useCustomerCountries() {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.countries(organization.id),
    queryFn: () => fetchCustomerCountries(organization.id),
    staleTime: 5 * 60_000,
  })
}

export function useCustomer(customerId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.detail(organization.id, customerId ?? 'none'),
    queryFn: () => fetchCustomer(customerId!),
    enabled: Boolean(customerId),
    retry: false,
  })
}

export function useCustomerDocuments(customerId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.documents(organization.id, customerId ?? 'none'),
    queryFn: () => fetchCustomerDocuments(customerId!),
    enabled: Boolean(customerId),
  })
}

export function useCustomerUsage(customerId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.usage(organization.id, customerId ?? 'none'),
    queryFn: () => fetchCustomerUsage(customerId!),
    enabled: Boolean(customerId),
    retry: false,
  })
}

export function useCustomerRentalSummary(customerId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.rentals(organization.id, customerId ?? 'none'),
    queryFn: () => fetchRentalSummary(customerId!),
    enabled: Boolean(customerId),
    retry: false,
  })
}

/**
 * The contracts themselves, not the counts.
 *
 * `useCustomerRentalSummary` answers how many and when; this answers which.
 * Both are needed: a figure saying one booking was cancelled is only useful
 * next to the booking it is talking about.
 */
export function useCustomerRentals(customerId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.rentalList(organization.id, customerId ?? 'none'),
    queryFn: () => fetchCustomerRentals(customerId!),
    enabled: Boolean(customerId),
    retry: false,
  })
}

export function useCustomerActiveRentalReturnedAt(customerId: string | undefined) {
  const organization = useOrganization()
  return useQuery({
    queryKey: customerKeys.activeReturned(organization.id, customerId ?? 'none'),
    queryFn: () => fetchCustomerActiveRentalReturnedAt(customerId!),
    enabled: Boolean(customerId),
    retry: false,
  })
}

export function useCustomerLastReturnedAt(customerId: string | undefined) {
  const organization = useOrganization()
  return useQuery({
    queryKey: customerKeys.lastReturned(organization.id, customerId ?? 'none'),
    queryFn: () => fetchCustomerLastReturnedAt(customerId!),
    enabled: Boolean(customerId),
    retry: false,
  })
}

export function useCustomerPayments(customerId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.payments(organization.id, customerId ?? 'none'),
    queryFn: () => fetchCustomerPayments(customerId!),
    enabled: Boolean(customerId),
    retry: false,
  })
}

export function useCustomerAccountBalance(customerId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.accountBalance(organization.id, customerId ?? 'none'),
    queryFn: () => fetchCustomerAccountBalance(customerId!),
    enabled: Boolean(customerId),
    retry: false,
  })
}

export function useCustomerFinancialSummary(customerId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.finance(organization.id, customerId ?? 'none'),
    queryFn: () => fetchFinancialSummary(customerId!),
    enabled: Boolean(customerId),
    retry: false,
  })
}

/**
 * Looks for possible duplicates while a customer is being entered.
 *
 * Disabled until there is something worth matching on, so an empty form does not
 * ask the server whether nobody is somebody.
 */
export function useDuplicateCheck(probe: Omit<DuplicateProbe, 'organizationId'>, enabled: boolean) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.duplicates(organization.id, probe),
    queryFn: () => findDuplicates({ organizationId: organization.id, ...probe }),
    enabled,
    staleTime: 30_000,
    retry: false,
  })
}

// -----------------------------------------------------------------------------
// Mutations
// -----------------------------------------------------------------------------

/**
 * Money moving on or off a customer's account.
 *
 * Both of these reach further than the customers subtree: applying a credit
 * writes a payment on a booking, which changes what that rental has been paid
 * and what the desk's lists say about it. Invalidating the whole organization
 * prefix is blunt and cannot miss one of them, which is the right trade for a
 * write this rare.
 */
function useCustomerMoneyMutation<Variables>(
  mutationFn: (variables: Variables) => Promise<unknown>,
) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn,
    onSuccess: () => client.invalidateQueries({ queryKey: ['organization', organization.id] }),
  })
}

export function useRecordCustomerCredit(customerId: string) {
  return useCustomerMoneyMutation((input: CustomerCreditInput) =>
    recordCustomerCredit(customerId, input),
  )
}

export function useApplyCustomerCredit(customerId: string) {
  return useCustomerMoneyMutation(
    ({ rentalId, amountMinor, idempotencyKey }: ApplyCreditVariables) =>
      applyCustomerCredit(customerId, rentalId, amountMinor, idempotencyKey),
  )
}

export interface ApplyCreditVariables {
  readonly rentalId: string
  readonly amountMinor: number
  /*
   * Minted once per attempt by the caller, not here. A key generated inside
   * the mutation would be new on every retry, which is the same as having
   * none — and react-query retries with the variables it was given, so a key
   * placed here survives exactly as long as it should.
   */
  readonly idempotencyKey: string
}

export function useCreateCustomer() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      values: CustomerFormValues
      identityDecisions?: readonly IdentityDifferentDecision[]
    }) => createCustomer(organization.id, input.values, 'manual', input.identityDecisions),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

export function useUpdateCustomer(customerId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (values: CustomerFormValues) => updateCustomer(organization.id, customerId, values),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

export function useUpdateCustomerNotes(customerId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (notes: string | null) => updateCustomerNotes(customerId, notes),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

/**
 * The management eligibility record for one customer, read-only.
 *
 * W2-C. `enabled` is the role decision made once by the caller: an ordinary
 * member of staff does not ask. That is a courtesy to the server rather than a
 * control -- the RLS policy on `customer_eligibility_events` would answer an
 * unauthorized session with nothing -- but a screen that asks for what it may
 * not have and then hides the answer has already sent it to the browser.
 */
export function useCustomerEligibilityHistory(
  customerId: string | undefined,
  options: { enabled: boolean; includeConfidential: boolean },
) {
  const organization = useOrganization()

  return useQuery({
    queryKey: customerKeys.eligibilityHistory(
      organization.id,
      customerId ?? 'none',
      options.includeConfidential,
    ),
    queryFn: () =>
      fetchCustomerEligibilityHistory(customerId!, {
        includeConfidential: options.includeConfidential,
      }),
    enabled: options.enabled && Boolean(customerId),
    staleTime: 30_000,
  })
}

/**
 * The rental eligibility of the people on a booking, for an advisory.
 *
 * W2-F05 and W2-F06. The rental creation wizard had no eligibility integration
 * at all: a Flagged customer was booked with no advisory, and a Restricted or
 * Do-not-rent customer could be carried through every stage before the server
 * refused at confirmation. This is the read that lets the screen say so at the
 * point the person is chosen.
 *
 * `customers.eligibility_state` is readable by every member, so this is not a
 * privileged query and the advisory it feeds carries no management reasoning.
 */
export function useCustomerEligibilityStates(customerIds: readonly string[]) {
  const organization = useOrganization()
  const ids = [...new Set(customerIds)].filter((id) => id.length > 0).sort()

  return useQuery({
    queryKey: customerKeys.eligibilityStates(organization.id, ids),
    queryFn: () => fetchCustomerEligibilityStates(ids),
    enabled: ids.length > 0,
    staleTime: 10_000,
  })
}

export function useTransitionCustomerEligibility() {
  const organization = useOrganization()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: CustomerEligibilityChange) => transitionCustomerEligibility(input),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

export function useReinstateCustomerEligibility() {
  const organization = useOrganization()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: Parameters<typeof reinstateCustomerEligibility>[0]) =>
      reinstateCustomerEligibility(input),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

export function useArchiveCustomer(customerId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: () => archiveCustomer(customerId),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

export function useRestoreCustomer(customerId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: () => restoreCustomer(customerId),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

export function useDeleteCustomer(customerId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: () => deleteCustomer(customerId),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

export function useCreateCustomerDocument(customerId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (values: CustomerDocumentFormValues) =>
      createCustomerDocument(organization.id, customerId, values),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

export function useUploadDocumentFile(customerId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: ({ document, file }: { document: CustomerDocument; file: File }) =>
      uploadCustomerDocumentFile({
        organizationId: organization.id,
        customerId,
        document,
        file,
      }),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

export function useRemoveDocumentFile() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (document: CustomerDocument) => removeCustomerDocumentFile(document),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}

export function useDeleteCustomerDocument() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (document: CustomerDocument) => deleteCustomerDocument(document),
    onSuccess: () => invalidateCustomers(client, organization.id),
  })
}
