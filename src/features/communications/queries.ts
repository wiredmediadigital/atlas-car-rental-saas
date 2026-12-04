import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useOrganization } from '@/features/workspace/workspace-context'

import {
  fetchCustomerMessages,
  fetchRentalMessages,
  fetchReminderPreference,
  setReminderPreference,
} from './api'

/**
 * Query keys for the message log.
 *
 * Every key starts with the organization id, so switching agency cannot serve
 * one agency's correspondence from the cache of another, and the workspace
 * switcher's blanket `['organization']` invalidation reaches all of them.
 */
export const communicationKeys = {
  all: (organizationId: string) => ['organization', organizationId, 'communications'] as const,
  forRental: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'communications', 'rental', rentalId] as const,
  forCustomer: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'communications', 'customer', customerId] as const,
  preference: (organizationId: string, customerId: string) =>
    ['organization', organizationId, 'communications', 'preference', customerId] as const,
}

export function useRentalMessages(rentalId: string) {
  const organization = useOrganization()

  return useQuery({
    queryKey: communicationKeys.forRental(organization.id, rentalId),
    queryFn: () => fetchRentalMessages(rentalId),
  })
}

export function useCustomerMessages(customerId: string) {
  const organization = useOrganization()

  return useQuery({
    queryKey: communicationKeys.forCustomer(organization.id, customerId),
    queryFn: () => fetchCustomerMessages(customerId),
  })
}

export function useReminderPreference(customerId: string) {
  const organization = useOrganization()

  return useQuery({
    queryKey: communicationKeys.preference(organization.id, customerId),
    queryFn: () => fetchReminderPreference(customerId),
  })
}

/**
 * Switching reminders off, or back on.
 *
 * Invalidates the customer as well as the log: the preference lives on the
 * customer record, and a profile still showing "reminders on" after somebody
 * switched them off is the kind of disagreement that gets a customer two
 * messages they asked not to have.
 */
export function useSetReminderPreference(customerId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (optedOut: boolean) => setReminderPreference(customerId, optedOut),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: communicationKeys.all(organization.id) }),
        client.invalidateQueries({ queryKey: ['organization', organization.id, 'customers'] }),
      ]),
  })
}
