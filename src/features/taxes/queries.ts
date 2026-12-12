import { useQuery } from '@tanstack/react-query'

import { useOrganization } from '@/features/workspace/workspace-context'

import { fetchRentalTaxDocumentFacts, listOrganizationTaxes } from './api'

export const taxConfigurationQueryKey = (organizationId: string) =>
  ['organization', organizationId, 'tax-configuration'] as const

export function useOrganizationTaxes() {
  const organization = useOrganization()
  return useQuery({
    queryKey: taxConfigurationQueryKey(organization.id),
    queryFn: () => listOrganizationTaxes(organization.id),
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
