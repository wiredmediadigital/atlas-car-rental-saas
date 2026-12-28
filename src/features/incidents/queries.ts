import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOrganization } from '@/features/workspace/workspace-context'
import {
  createIncident,
  fetchIncident,
  fetchIncidentAttachments,
  fetchIncidentCost,
  fetchIncidentDashboard,
  fetchIncidentMaintenanceLinks,
  fetchIncidentRentalOption,
  fetchIncidentRentalOptions,
  fetchRentalIncidents,
  resolveIncident,
  updateIncident,
  uploadIncidentAttachment,
  type IncidentInput,
  type IncidentUpdateInput,
} from './api'

export const incidentKeys = {
  all: (org: string) => ['organization', org, 'incidents'] as const,
  detail: (org: string, id: string) => ['organization', org, 'incidents', 'detail', id] as const,
  attachments: (org: string, id: string) =>
    ['organization', org, 'incidents', 'attachments', id] as const,
  dashboard: (org: string) => ['organization', org, 'incidents', 'dashboard'] as const,
  maintenanceLinks: (org: string) =>
    ['organization', org, 'incidents', 'maintenance-links'] as const,
  cost: (org: string, id: string) => ['organization', org, 'incidents', 'cost', id] as const,
  forRental: (org: string, rentalId: string) =>
    ['organization', org, 'incidents', 'for-rental', rentalId] as const,
}

/**
 * The incidents a damage assessment on this rental can be made against.
 *
 * Under `incidentKeys.all`, so reporting or resolving an incident refreshes it
 * through the invalidation those mutations already perform.
 */
export function useRentalIncidents(rentalId: string | undefined) {
  const org = useOrganization()
  return useQuery({
    queryKey: incidentKeys.forRental(org.id, rentalId ?? 'none'),
    queryFn: () => fetchRentalIncidents(rentalId!),
    enabled: Boolean(rentalId),
    staleTime: 15_000,
  })
}

/**
 * The complete incident list the dashboard counts and lists from.
 *
 * Under `incidentKeys.all`, so reporting, editing and resolving an incident all
 * refresh it through the invalidation those mutations already perform.
 */
export function useIncidentDashboard() {
  const org = useOrganization()
  return useQuery({
    queryKey: incidentKeys.dashboard(org.id),
    queryFn: () => fetchIncidentDashboard(org.id),
    staleTime: 15_000,
  })
}

/**
 * How much maintenance each incident raised, and how much is still open.
 *
 * Deliberately under the INCIDENTS key although it reads `maintenance_records`.
 * `invalidateVehicleRestrictions` — which every maintenance mutation runs —
 * already invalidates the incidents namespace as well as the maintenance one,
 * so starting, completing or cancelling a job refreshes this, and so does
 * resolving an incident. One key, both directions covered.
 */
export function useIncidentMaintenanceLinks() {
  const org = useOrganization()
  return useQuery({
    queryKey: incidentKeys.maintenanceLinks(org.id),
    queryFn: () => fetchIncidentMaintenanceLinks(org.id),
    staleTime: 15_000,
  })
}

export function useIncident(id: string | undefined) {
  const org = useOrganization()
  return useQuery({
    queryKey: incidentKeys.detail(org.id, id ?? 'none'),
    queryFn: () => fetchIncident(id!),
    enabled: Boolean(id),
    retry: false,
  })
}
/**
 * What this incident has cost, one row per currency.
 *
 * Under `incidentKeys.all`, so recording a cost against the incident or
 * against maintenance work raised from it refreshes this through the
 * invalidation those mutations already perform.
 */
export function useIncidentCost(id: string | undefined) {
  const org = useOrganization()
  return useQuery({
    queryKey: incidentKeys.cost(org.id, id ?? 'none'),
    queryFn: () => fetchIncidentCost(id!),
    enabled: Boolean(id),
  })
}

export function useIncidentAttachments(id: string | undefined) {
  const org = useOrganization()
  return useQuery({
    queryKey: incidentKeys.attachments(org.id, id ?? 'none'),
    queryFn: () => fetchIncidentAttachments(id!),
    enabled: Boolean(id),
  })
}

export function useIncidentRentalOptions(vehicleId: string | undefined) {
  const org = useOrganization()
  return useQuery({
    queryKey: [...incidentKeys.all(org.id), 'rental-options', vehicleId ?? 'none'] as const,
    queryFn: () => fetchIncidentRentalOptions(org.id, vehicleId!),
    enabled: Boolean(vehicleId),
    staleTime: 30_000,
  })
}

export function useIncidentRentalOption(id: string | undefined) {
  const org = useOrganization()
  return useQuery({
    queryKey: [...incidentKeys.all(org.id), 'rental-option', id ?? 'none'] as const,
    queryFn: () => fetchIncidentRentalOption(id!),
    enabled: Boolean(id),
    staleTime: 30_000,
  })
}
export function useCreateIncident() {
  const org = useOrganization()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: IncidentInput) => createIncident(org.id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: incidentKeys.all(org.id) }),
  })
}
export function useResolveIncident(id: string) {
  const org = useOrganization()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (notes: string) => resolveIncident(id, notes),
    onSuccess: () => qc.invalidateQueries({ queryKey: incidentKeys.all(org.id) }),
  })
}

export function useUpdateIncident(id: string) {
  const org = useOrganization()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: IncidentUpdateInput) => updateIncident(id, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: incidentKeys.all(org.id) }),
  })
}
export function useUploadIncidentAttachment(id: string) {
  const org = useOrganization()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ file, kind }: { file: File; kind: 'photo' | 'document' }) =>
      uploadIncidentAttachment(org.id, id, file, kind),
    onSuccess: () => qc.invalidateQueries({ queryKey: incidentKeys.attachments(org.id, id) }),
  })
}
