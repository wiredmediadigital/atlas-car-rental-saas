import { useQuery } from '@tanstack/react-query'

import { useOrganization } from '@/features/workspace/workspace-context'

import { fetchRentalTaxDocumentFacts, fetchTaxDependents, listOrganizationTaxes } from './api'

export const taxConfigurationQueryKey = (organizationId: string) =>
  ['organization', organizationId, 'tax-configuration'] as const

export function useOrganizationTaxes() {
  const organization = useOrganization()
  return useQuery({
    queryKey: taxConfigurationQueryKey(organization.id),
    queryFn: () => listOrganizationTaxes(organization.id),
  })
}

/**
 * W2-F03. Only fetched once an administrator has asked to archive a tax: it is
 * the answer to a question they have just asked, not a background cost on
 * every settings page.
 */
export function useTaxDependents(taxId: string | null) {
  const organization = useOrganization()
  return useQuery({
    queryKey: ['organization', organization.id, 'tax-dependents', taxId ?? 'none'],
    queryFn: () => fetchTaxDependents(taxId!),
    enabled: Boolean(taxId),
  })
}

export function useRentalTaxDocumentFacts(rentalId: string | undefined) {
  const organization = useOrganization()
  return useQuery({
    queryKey: [
      'organization',
      organization.id,
      'rentals',
      'tax-document-facts',
      rentalId ?? 'none',
    ],
    queryFn: () => fetchRentalTaxDocumentFacts(rentalId!),
    enabled: Boolean(rentalId),
  })
}
