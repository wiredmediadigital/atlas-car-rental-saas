import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  keepPreviousData,
} from '@tanstack/react-query'
import { useMemo } from 'react'

import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import { AppError } from '@/lib/supabase/errors'
import {
  fetchVehicleCategories,
  fetchVehicleDepositPolicy,
  resolveVehicleDeposit,
} from './categories'
import type { VehicleImage } from '@/types/database'

import {
  type VehicleQuery,
  archiveVehicle,
  disposeVehicle,
  fetchVehicleDisposals,
  reverseVehicleDisposal,
  type DisposeVehicleInput,
  createVehicle,
  deleteVehicle,
  fetchFleetCounts,
  fetchPrimaryImages,
  fetchVehicle,
  fetchVehicleDocuments,
  fetchVehicleImages,
  fetchVehicleLimit,
  fetchVehicleMakes,
  fetchVehicleUsage,
  fetchVehicles,
  restoreVehicle,
  setPrimaryImage,
  resolveLegacyMaintenance,
  returnVehicleToService,
  takeVehicleOffRoad,
  updateOdometer,
  updateVehicle,
} from './api'
import { vehicleLimitCopy, type VehicleLimitStatus } from './limit'
import { fetchVehicleReadings } from './readings'
import { PHOTO_BUCKET, signMediaUrls, uploadVehiclePhoto, deleteVehiclePhoto } from './media'
import type { VehicleFormValues } from './schemas'

/**
 * Query keys for the fleet.
 *
 * Every key starts with the organization id, so switching agency cannot serve a
 * cached list from the previous one, and the workspace switcher's blanket
 * `['organization']` invalidation reaches all of them.
 */
export const vehicleKeys = {
  all: (organizationId: string) => ['organization', organizationId, 'vehicles'] as const,
  list: (organizationId: string, query: Omit<VehicleQuery, 'organizationId'>) =>
    ['organization', organizationId, 'vehicles', 'list', query] as const,
  counts: (organizationId: string) =>
    ['organization', organizationId, 'vehicles', 'counts'] as const,
  limit: (organizationId: string) => ['organization', organizationId, 'vehicles', 'limit'] as const,
  makes: (organizationId: string) => ['organization', organizationId, 'vehicles', 'makes'] as const,
  categories: (organizationId: string) =>
    ['organization', organizationId, 'vehicles', 'categories'] as const,
  detail: (organizationId: string, vehicleId: string) =>
    ['organization', organizationId, 'vehicles', 'detail', vehicleId] as const,
  usage: (organizationId: string, vehicleId: string) =>
    ['organization', organizationId, 'vehicles', 'usage', vehicleId] as const,
  readings: (organizationId: string, vehicleId: string) =>
    ['organization', organizationId, 'vehicles', 'readings', vehicleId] as const,
  images: (organizationId: string, vehicleId: string) =>
    ['organization', organizationId, 'vehicles', 'images', vehicleId] as const,
  documents: (organizationId: string, vehicleId: string) =>
    ['organization', organizationId, 'vehicles', 'documents', vehicleId] as const,
  thumbnails: (organizationId: string, paths: readonly string[]) =>
    ['organization', organizationId, 'vehicles', 'thumbnails', paths] as const,
  photoUrls: (organizationId: string, paths: readonly string[]) =>
    ['organization', organizationId, 'vehicles', 'photo-urls', paths] as const,
}

/**
 * Anything that changed a vehicle can change the list, the counts and the
 * filter menu. Invalidating the whole `vehicles` subtree is one line and cannot
 * miss a key; the alternative is a list of individual invalidations that goes
 * stale the first time somebody adds a query.
 */
async function invalidateFleet(client: QueryClient, organizationId: string): Promise<void> {
  await client.invalidateQueries({ queryKey: vehicleKeys.all(organizationId) })
}

/**
 * Everything that changes when a vehicle's restrictions change.
 *
 * A restriction is not a fleet-table detail: it decides which cars the rental
 * forms may offer, what the calendar shows free, and what the maintenance and
 * incident screens say about the vehicle. Invalidating only the fleet subtree
 * left a stale "Bookable now" on screen until somebody reloaded the page, which
 * is exactly what the owner saw. These are whole subtrees on purpose, so a
 * query added later cannot be forgotten here.
 */
export async function invalidateVehicleRestrictions(
  client: QueryClient,
  organizationId: string,
): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'vehicles'] }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'maintenance'] }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'rentals'] }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'availability'] }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'calendar'] }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'incidents'] }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'expenses'] }),
  ])
}

export function useVehicleList(query: Omit<VehicleQuery, 'organizationId'>) {
  const organization = useOrganization()

  return useQuery({
    queryKey: vehicleKeys.list(organization.id, query),
    queryFn: () => fetchVehicles({ organizationId: organization.id, ...query }),
    // Keeps the current page on screen while the next one loads, so typing in
    // the search box does not blank the table on every keystroke.
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })
}

export function useFleetCounts() {
  const organization = useOrganization()

  return useQuery({
    queryKey: vehicleKeys.counts(organization.id),
    queryFn: () => fetchFleetCounts(organization.id),
    staleTime: 30_000,
  })
}

/** The fleet against its plan's limit. Invalidated with every other vehicle query. */
export function useVehicleLimit() {
  const organization = useOrganization()

  return useQuery({
    queryKey: vehicleKeys.limit(organization.id),
    queryFn: () => fetchVehicleLimit(organization.id),
    staleTime: 30_000,
  })
}

export function useVehicleMakes() {
  const organization = useOrganization()

  return useQuery({
    queryKey: vehicleKeys.makes(organization.id),
    queryFn: () => fetchVehicleMakes(organization.id),
    staleTime: 5 * 60_000,
  })
}

/**
 * The agency's active commercial categories.
 *
 * One hook, used by the fleet list's filter and by both vehicle forms, so
 * there is one cache entry and one place that decides archived classes are
 * left out: filtering or assigning by a class nobody can use any more belongs
 * in a report, not on a working screen.
 */
export function useVehicleCategories() {
  const organization = useOrganization()

  return useQuery({
    queryKey: vehicleKeys.categories(organization.id),
    queryFn: () => fetchVehicleCategories(organization.id),
    staleTime: 5 * 60_000,
  })
}

/**
 * The deposit a vehicle would require today, and which level decided it.
 *
 * RD-2, section 6.5. Resolved by the DATABASE, every time, because the same
 * function decides what the confirmation trigger freezes -- so what the desk
 * is shown and what is actually agreed cannot drift. The browser never
 * computes the precedence and never submits an authoritative amount.
 *
 * Re-queried when the selected vehicle changes, which is what makes the
 * displayed figure follow a vehicle substitution.
 */
export function useResolvedDeposit(vehicleId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: [...vehicleKeys.detail(organization.id, vehicleId ?? 'none'), 'deposit-policy'],
    queryFn: () => resolveVehicleDeposit(vehicleId!),
    enabled: Boolean(vehicleId),
    staleTime: 60_000,
    retry: false,
  })
}

/**
 * RD-UAT-005-01. What the vehicle editor needs to describe the hierarchy: the
 * effective requirement, and what would apply if this vehicle's own override
 * were cleared.
 *
 * Distinct from `useResolvedDeposit`, which answers only the first and is
 * what the rental wizard asks. Handing the editor that answer and labelling
 * it "inherited" is the defect: a vehicle with a $750 override was told it
 * would inherit $750.00 from itself.
 */
export function useVehicleDepositPolicy(vehicleId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: [...vehicleKeys.detail(organization.id, vehicleId ?? 'none'), 'deposit-hierarchy'],
    queryFn: () => fetchVehicleDepositPolicy(vehicleId!),
    enabled: Boolean(vehicleId),
    staleTime: 60_000,
    retry: false,
  })
}

export function useVehicle(vehicleId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: vehicleKeys.detail(organization.id, vehicleId ?? 'none'),
    queryFn: () => fetchVehicle(vehicleId!),
    enabled: Boolean(vehicleId),
    retry: false,
  })
}

export function useVehicleUsage(vehicleId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: vehicleKeys.usage(organization.id, vehicleId ?? 'none'),
    queryFn: () => fetchVehicleUsage(vehicleId!),
    enabled: Boolean(vehicleId),
    retry: false,
  })
}

/**
 * The last readings actually recorded against a vehicle.
 *
 * Read on the screens that are about to ask somebody for a new one -- the
 * handover and return dialogs, and the vehicle's own page -- so the desk can
 * see what it is starting from. See `readings.ts` for which source is
 * authoritative and why a pickup percentage is not one.
 *
 * Short-lived on purpose. A reading goes stale the moment a colleague records a
 * handover on the same car, and every lifecycle mutation already invalidates
 * the whole `vehicles` subtree, which this key sits inside.
 */
export function useVehicleReadings(vehicleId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: vehicleKeys.readings(organization.id, vehicleId ?? 'none'),
    queryFn: () => fetchVehicleReadings(organization.id, vehicleId!),
    enabled: Boolean(vehicleId),
    staleTime: 15_000,
    retry: false,
  })
}

export function useVehicleImages(vehicleId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: vehicleKeys.images(organization.id, vehicleId ?? 'none'),
    queryFn: () => fetchVehicleImages(vehicleId!),
    enabled: Boolean(vehicleId),
  })
}

export function useVehicleDocuments(vehicleId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: vehicleKeys.documents(organization.id, vehicleId ?? 'none'),
    queryFn: () => fetchVehicleDocuments(vehicleId!),
    enabled: Boolean(vehicleId),
  })
}

/**
 * Signed thumbnail URLs for a page of vehicles.
 *
 * One request signs every key on the page. The full-size photo is never fetched
 * for a list row: `thumbnail_path` is a small copy made at upload time, and the
 * original is only used when no thumbnail exists.
 */
export function useVehicleThumbnails(vehicleIds: readonly string[]) {
  const organization = useOrganization()

  const imagesQuery = useQuery({
    queryKey: [...vehicleKeys.all(organization.id), 'primary-images', vehicleIds] as const,
    queryFn: () => fetchPrimaryImages(vehicleIds),
    enabled: vehicleIds.length > 0,
    staleTime: 60_000,
  })

  const images = useMemo(() => imagesQuery.data ?? [], [imagesQuery.data])
  const paths = useMemo(
    () => images.map((image) => image.thumbnail_path ?? image.storage_path),
    [images],
  )

  const urlsQuery = useQuery({
    queryKey: vehicleKeys.thumbnails(organization.id, paths),
    queryFn: () => signMediaUrls(PHOTO_BUCKET, paths),
    enabled: paths.length > 0,
    // Comfortably inside the signature's lifetime so a rendered URL never lapses.
    staleTime: 45 * 60_000,
  })

  return useMemo(() => {
    const byVehicle = new Map<string, string>()
    const urls = urlsQuery.data
    if (urls) {
      for (const image of images) {
        const url = urls.get(image.thumbnail_path ?? image.storage_path)
        if (url) byVehicle.set(image.vehicle_id, url)
      }
    }
    return byVehicle
  }, [images, urlsQuery.data])
}

/** Signed URLs for every photo of one vehicle, keyed by image id. */
export function useVehiclePhotoUrls(images: readonly VehicleImage[]) {
  const organization = useOrganization()
  const paths = useMemo(() => images.map((image) => image.storage_path), [images])

  const query = useQuery({
    queryKey: vehicleKeys.photoUrls(organization.id, paths),
    queryFn: () => signMediaUrls(PHOTO_BUCKET, paths),
    enabled: paths.length > 0,
    staleTime: 45 * 60_000,
  })

  return useMemo(() => {
    const byImage = new Map<string, string>()
    if (query.data) {
      for (const image of images) {
        const url = query.data.get(image.storage_path)
        if (url) byImage.set(image.id, url)
      }
    }
    return byImage
  }, [images, query.data])
}

// -----------------------------------------------------------------------------
// Mutations
// -----------------------------------------------------------------------------

/**
 * The database's fleet-limit refusal, said the way the Vehicles page says it.
 *
 * `toAppError` sees an error and nothing else: no agency, no tier, no reader. It
 * therefore words 55000 tier-neutrally and attaches the two numbers it read. Here
 * there IS an agency — `useVehicleLimit` has already cached its tier — so the
 * sentence becomes the same one the notice beside the list is showing, down to
 * the Upgrade it offers an owner.
 *
 * The NUMBERS stay the server's. The cached count can be up to 30s old, and the
 * limit that was actually compared is the one to report.
 *
 * Returns null, leaving the neutral sentence in place, whenever the tier is not
 * yet known. A guess here would be a sentence about an agency we cannot see.
 */
function limitRefusal(
  error: unknown,
  cached: VehicleLimitStatus | undefined,
  canManageBilling: boolean,
): AppError | null {
  if (!(error instanceof AppError) || error.code !== '55000' || cached === undefined) return null
  const detail = error.detail
  if (typeof detail?.['limit'] !== 'number' || typeof detail['count'] !== 'number') return null

  const copy = vehicleLimitCopy(
    { limit: detail['limit'], count: detail['count'], tier: cached.tier },
    canManageBilling,
  )
  if (!copy) return null
  return new AppError(error.kind, copy.sentence, { code: error.code, detail, cause: error })
}

/** Runs a fleet mutation, re-wording a limit refusal with the tier we hold. */
async function withLimitCopy<T>(
  run: () => Promise<T>,
  cached: VehicleLimitStatus | undefined,
  canManageBilling: boolean,
): Promise<T> {
  try {
    return await run()
  } catch (error) {
    throw limitRefusal(error, cached, canManageBilling) ?? error
  }
}

export function useCreateVehicle() {
  const organization = useOrganization()
  const client = useQueryClient()
  const canManageBilling = usePermission('billing.manage')

  return useMutation({
    mutationFn: (values: VehicleFormValues) =>
      withLimitCopy(
        () => createVehicle(organization.id, values),
        client.getQueryData<VehicleLimitStatus>(vehicleKeys.limit(organization.id)),
        canManageBilling,
      ),
    onSuccess: () => invalidateFleet(client, organization.id),
  })
}

export function useUpdateVehicle(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (values: VehicleFormValues) => updateVehicle(vehicleId, values),
    onSuccess: () => invalidateFleet(client, organization.id),
  })
}

/**
 * An operational restriction is applied and released by its own action.
 *
 * Nothing here is optimistic. A restriction decides whether a car can be hired
 * out, and the database is the only thing that knows whether releasing one is
 * safe -- Return to service is refused while maintenance is still open. Showing
 * the vehicle as free before the server has agreed would be showing a lie.
 */
/**
 * The disposals on one vehicle, reversed ones included.
 *
 * Under the vehicle key, so retiring or un-retiring refreshes the detail page
 * through the same invalidation the other restriction actions already perform.
 */
export function useVehicleDisposals(vehicleId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: ['organization', organization.id, 'vehicles', 'disposals', vehicleId ?? 'none'],
    queryFn: () => fetchVehicleDisposals(vehicleId!),
    enabled: Boolean(vehicleId),
  })
}

export function useDisposeVehicle(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: Omit<DisposeVehicleInput, 'vehicleId'>) =>
      disposeVehicle({ ...input, vehicleId }),
    onSuccess: () => invalidateVehicleRestrictions(client, organization.id),
  })
}

export function useReverseVehicleDisposal(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (reason: string) => reverseVehicleDisposal(vehicleId, reason),
    onSuccess: () => invalidateVehicleRestrictions(client, organization.id),
  })
}

export function useTakeVehicleOffRoad(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (reason: string) => takeVehicleOffRoad(vehicleId, reason),
    onSuccess: () => invalidateVehicleRestrictions(client, organization.id),
  })
}

export function useReturnVehicleToService(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: () => returnVehicleToService(vehicleId),
    onSuccess: () => invalidateVehicleRestrictions(client, organization.id),
  })
}

/** Resolves a restriction left behind by the old manual status. */
export function useResolveLegacyMaintenance(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (reason: string) => resolveLegacyMaintenance(vehicleId, reason),
    onSuccess: () => invalidateVehicleRestrictions(client, organization.id),
  })
}

export function useUpdateOdometer(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (odometer: number) => updateOdometer(vehicleId, odometer),
    onSuccess: () => invalidateFleet(client, organization.id),
  })
}

export function useArchiveVehicle(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: () => archiveVehicle(vehicleId),
    onSuccess: () => invalidateFleet(client, organization.id),
  })
}

/**
 * Return to fleet. The one path to the limit that stays visible at the ceiling:
 * Add and Import are hidden there, an archived vehicle's Return is not.
 */
export function useRestoreVehicle(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()
  const canManageBilling = usePermission('billing.manage')

  return useMutation({
    mutationFn: () =>
      withLimitCopy(
        () => restoreVehicle(vehicleId),
        client.getQueryData<VehicleLimitStatus>(vehicleKeys.limit(organization.id)),
        canManageBilling,
      ),
    onSuccess: () => invalidateFleet(client, organization.id),
  })
}

export function useDeleteVehicle(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: () => deleteVehicle(vehicleId),
    onSuccess: () => invalidateFleet(client, organization.id),
  })
}

export function useUploadVehiclePhoto(vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (file: File) =>
      uploadVehiclePhoto({ organizationId: organization.id, vehicleId, file }),
    onSuccess: () => invalidateFleet(client, organization.id),
  })
}

export function useDeleteVehiclePhoto(_vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (image: VehicleImage) => deleteVehiclePhoto(image),
    onSuccess: () => invalidateFleet(client, organization.id),
  })
}

export function useSetPrimaryPhoto(_vehicleId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (imageId: string) => setPrimaryImage(imageId),
    onSuccess: () => invalidateFleet(client, organization.id),
  })
}
