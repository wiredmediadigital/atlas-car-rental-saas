import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { useMemo } from 'react'

import { useAuth } from '@/features/auth/auth-context'
import { useOrganization, useWorkspace } from '@/features/workspace/workspace-context'
import {
  deniedAssignmentFeatureEligibility,
  type AssignmentFeatureEligibility,
} from './assignment-access'
import { AppError } from '@/lib/supabase/errors'
import { getSupabaseClient } from '@/lib/supabase/client'
import type { RentalConditionPhoto } from '@/types/database'

import {
  type AddChargeInput,
  type CreateRentalInput,
  type ExtendRentalInput,
  type HandoverInput,
  type EarlyHandoverPreview,
  type RecordPaymentInput,
  type RentalQuery,
  type CancelRentalInput,
  type SignContractInput,
  type UpdateRentalInput,
  addCharge,
  addOptionalProduct,
  cancelRental,
  checkInRental,
  checkOutRental,
  completeRental,
  confirmRental,
  createRental,
  deleteRental,
  extendRental,
  fetchRentalExtensionPreview,
  fetchEarlyHandoverPreview,
  fetchAvailableVehicleIds,
  fetchConditionPhotos,
  applyDeposit,
  adjustDepositRequirement,
  authorizeDepositRelease,
  cancelDepositRelease,
  fetchDepositPosition,
  fetchDepositReleases,
  fetchDepositRequirementHistory,
  reverseDepositApplication,
  settleDepositRelease,
  fetchPeriodConflicts,
  fetchDriverAvailability,
  fetchRental,
  fetchRentalBoardEntry,
  fetchRentalContracts,
  fetchRentalDrivers,
  moveRentalMoneyToAccount,
  fetchRentalAssignmentHistory,
  recordNoShow,
  correctReturnOdometer,
  setCancellationFee,
  fetchDistanceReconciliation,
  fetchRentalLineItems,
  fetchRentalPricingAmendments,
  fetchChargeReview,
  confirmProposedCharge,
  waiveProposedCharge,
  proposeDamageCharge,
  fetchDamageAssessments,
  type ConfirmProposedChargeInput,
  type ProposeDamageChargeInput,
  fetchRentalPayments,
  fetchRentalAllocationPosition,
  fetchRentalUsage,
  fetchDepositSummary,
  fetchRentalCount,
  fetchRentalSummary,
  fetchRentals,
  issueContract,
  listOptionalProducts,
  recordPayment,
  removeCharge,
  reverseCharge,
  signContract,
  repriceRental,
  substituteVehicle,
  swapActiveVehicle,
  updateRental,
  voidPayment,
} from './api'
import { optionalProductKeys, type OptionalProductRow } from './optional-products'
import { deleteConditionPhoto, signRentalUrls, uploadConditionPhoto } from './storage'

/**
 * Query keys for rentals.
 *
 * Every key starts with the organization id, so switching agency cannot serve a
 * cached list from the previous one, and the workspace switcher's blanket
 * `['organization']` invalidation reaches all of them.
 */
export const rentalKeys = {
  all: (organizationId: string) => ['organization', organizationId, 'rentals'] as const,
  list: (organizationId: string, query: Omit<RentalQuery, 'organizationId'>) =>
    ['organization', organizationId, 'rentals', 'list', query] as const,
  detail: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'detail', rentalId] as const,
  board: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'board', rentalId] as const,
  lines: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'lines', rentalId] as const,
  amendments: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'amendments', rentalId] as const,
  drivers: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'drivers', rentalId] as const,
  payments: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'payments', rentalId] as const,
  allocationPosition: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'allocation-position', rentalId] as const,
  depositPosition: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'deposit', rentalId] as const,
  depositReleases: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'deposit-releases', rentalId] as const,
  depositRequirementHistory: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'deposit-requirement-history', rentalId] as const,
  contracts: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'contracts', rentalId] as const,
  // The reading is part of the key: a different reading is a different
  // question, and the answer to the last one must not be shown against it.
  reconciliation: (organizationId: string, rentalId: string, returnOdometer: number | null) =>
    [
      'organization',
      organizationId,
      'rentals',
      'reconciliation',
      rentalId,
      returnOdometer,
    ] as const,
  photos: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'photos', rentalId] as const,
  summary: (organizationId: string, day: string) =>
    ['organization', organizationId, 'rentals', 'summary', day] as const,
  depositSummary: (organizationId: string) =>
    ['organization', organizationId, 'rentals', 'deposit-summary'] as const,
  anyRentals: (organizationId: string) =>
    ['organization', organizationId, 'rentals', 'any'] as const,
  usage: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'usage', rentalId] as const,
  availability: (organizationId: string, from: string, to: string, exclude: string | null) =>
    ['organization', organizationId, 'rentals', 'availability', from, to, exclude] as const,
  conflicts: (organizationId: string, vehicleId: string, from: string, to: string) =>
    ['organization', organizationId, 'rentals', 'conflicts', vehicleId, from, to] as const,
  photoUrls: (organizationId: string, paths: readonly string[]) =>
    ['organization', organizationId, 'rentals', 'photo-urls', paths] as const,
  assignmentHistory: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'assignment-history', rentalId] as const,
  chargeReview: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'charge-review', rentalId] as const,
  /*
   * Under the `rentals` prefix deliberately, so `invalidateRentals` already
   * carries it. An assessment covered in full by protection changes no money,
   * so nothing else on the page refetches when one is recorded; behind a key
   * outside that prefix it would stay invisible until somebody reloaded the
   * browser by hand.
   */
  damageAssessments: (organizationId: string, rentalId: string) =>
    ['organization', organizationId, 'rentals', 'damage-assessments', rentalId] as const,
}

/**
 * What the agreed policy calculated, and what the desk has decided about it.
 *
 * Decided proposals are returned too, so the return review can show what was
 * charged, what was waived and why, rather than emptying itself as decisions
 * are made and leaving the desk unsure whether anything happened.
 */
export function useChargeReview(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.chargeReview(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchChargeReview(rentalId!),
    enabled: Boolean(rentalId),
  })
}

/**
 * Every damage assessment on one rental, charged or covered in full.
 *
 * RC-UAT-001. `fetchDamageAssessments` and the function behind it were both
 * written, typed and covered by database tests when the assessment record was
 * introduced — and then nothing called either of them. An assessment with no
 * customer liability raises no proposal by design, so it appears in no charge
 * review; with no hook and no section reading it, a $350 assessment against a
 * zero excess was recorded correctly and then could not be seen anywhere in
 * the application. This is the reader that was missing.
 */
export function useDamageAssessments(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.damageAssessments(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchDamageAssessments(rentalId!),
    enabled: Boolean(rentalId),
  })
}

/**
 * Confirming posts a line item, so the whole rental is invalidated rather than
 * just the proposal list: the charges panel, the totals, the balance and the
 * deposit position all move together.
 */
export function useConfirmProposedCharge() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: ConfirmProposedChargeInput) => confirmProposedCharge(input),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useWaiveProposedCharge() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: ({ proposalId, reason }: { proposalId: string; reason: string }) =>
      waiveProposedCharge(proposalId, reason),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useProposeDamageCharge(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: Omit<ProposeDamageChargeInput, 'rentalId'>) =>
      proposeDamageCharge({ ...input, rentalId }),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useOptionalProducts(includeArchived = false) {
  const organization = useOrganization()
  return useQuery({
    queryKey: optionalProductKeys.list(organization.id, includeArchived),
    queryFn: async () =>
      (await listOptionalProducts(organization.id)).filter(
        (row) => includeArchived || !row.archived_at,
      ),
    staleTime: 15_000,
  })
}

export const assignmentKeys = {
  eligibility: (organizationId: string, userId: string) =>
    ['organization', organizationId, 'assignment-eligibility', userId] as const,
}

/** Server-owned, organization-scoped activation. Missing or failed reads deny access. */
export function useAssignmentFeatureEligibility(): AssignmentFeatureEligibility & {
  isLoading: boolean
  isError: boolean
} {
  const { user } = useAuth()
  const workspace = useWorkspace()
  const organizationId = workspace.organization?.id ?? null
  const userId = user?.id ?? null
  const query = useQuery({
    queryKey: assignmentKeys.eligibility(organizationId ?? 'none', userId ?? 'anonymous'),
    queryFn: async (): Promise<AssignmentFeatureEligibility> => {
      if (!organizationId) return deniedAssignmentFeatureEligibility
      const { data, error } = await getSupabaseClient().rpc('assignment_feature_eligibility', {
        p_organization_id: organizationId,
      })
      if (error) throw error
      const row = Array.isArray(data) ? data[0] : data
      return {
        enabled: row?.enabled === true,
        canViewHistory: row?.can_view_history === true,
        canSwap: row?.can_swap === true,
      }
    },
    enabled: Boolean(userId && organizationId && workspace.status === 'ready'),
    staleTime: 60_000,
    retry: false,
  })
  return {
    ...(query.data ?? deniedAssignmentFeatureEligibility),
    isLoading: query.isPending,
    isError: query.isError,
  }
}

/**
 * Anything that changes a rental can change the list, the fleet's occupancy and
 * the dashboard. Invalidating those three subtrees is one line each and cannot
 * miss a key; a hand-written list of individual invalidations goes stale the
 * first time somebody adds a query.
 */
async function invalidateRentals(client: QueryClient, organizationId: string): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: rentalKeys.all(organizationId) }),
    // A rental holds a vehicle, so occupancy and the overview move with it.
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'vehicles'] }),
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'overview'] }),
    // And the scheduling board draws the same contracts. Without this, checking
    // a vehicle out from the rental page left the Calendar showing it as still
    // reserved until something else happened to refetch.
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'calendar'] }),
    // Reports read the same money from the same tables, so a recorded
    // payment or cost has to move them too.
    client.invalidateQueries({ queryKey: ['organization', organizationId, 'reports'] }),
  ])
}

// -----------------------------------------------------------------------------
// Reading
// -----------------------------------------------------------------------------

export function useRentalList(query: Omit<RentalQuery, 'organizationId'>) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.list(organization.id, query),
    queryFn: () => fetchRentals({ organizationId: organization.id, ...query }),
    // Keeps the current page on screen while the next loads, so typing in the
    // search box does not blank the table on every keystroke.
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })
}

/** Today's collections, returns, overdue vehicles and unpaid balances. */
export function useRentalSummary(dayStart: string, dayEnd: string) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.summary(organization.id, dayStart),
    queryFn: () => fetchRentalSummary(organization.id, dayStart, dayEnd),
    staleTime: 30_000,
  })
}

/**
 * The agency deposit position, one row per currency.
 *
 * No `placeholderData`: a stale deposit total shown while a new one loads is a
 * figure a manager may act on. It loads, or it says it could not.
 */
export function useDepositSummary() {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.depositSummary(organization.id),
    queryFn: () => fetchDepositSummary(organization.id),
    staleTime: 30_000,
  })
}

/**
 * Whether the agency has ever written a contract, ignoring every filter.
 *
 * Only asked when the list came back empty, which is the only moment the
 * answer changes what the screen should say.
 */
export function useAgencyHasRentals(enabled: boolean) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.anyRentals(organization.id),
    queryFn: () => fetchRentalCount(organization.id),
    enabled,
    staleTime: 60_000,
  })
}

export function useRental(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.detail(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchRental(rentalId!),
    enabled: Boolean(rentalId),
    retry: false,
  })
}

export function useRentalBoardEntry(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.board(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchRentalBoardEntry(rentalId!),
    enabled: Boolean(rentalId),
    retry: false,
  })
}

export function useRentalLineItems(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.lines(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchRentalLineItems(rentalId!),
    enabled: Boolean(rentalId),
  })
}

/**
 * The financial consequence of a proposed return reading.
 *
 * Disabled until there is a reading to ask about: before then the answer is
 * "nobody knows yet", and a panel full of zeroes says something else.
 */
export function useDistanceReconciliation(
  rentalId: string | undefined,
  returnOdometer: number | null,
) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.reconciliation(organization.id, rentalId ?? 'none', returnOdometer),
    queryFn: () => fetchDistanceReconciliation(rentalId!, returnOdometer),
    enabled: Boolean(rentalId) && returnOdometer !== null,
    retry: false,
  })
}

export function useRentalPricingAmendments(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.amendments(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchRentalPricingAmendments(rentalId!),
    enabled: Boolean(rentalId),
  })
}

export function useRentalDrivers(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.drivers(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchRentalDrivers(rentalId!),
    enabled: Boolean(rentalId),
  })
}

export function useRentalPayments(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.payments(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchRentalPayments(rentalId!),
    enabled: Boolean(rentalId),
  })
}

/**
 * What stands allocated against this booking.
 *
 * Read beside the payments because the payments alone cannot answer it, and
 * the Void control on each of them depends on the answer.
 */
export function useRentalAllocationPosition(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.allocationPosition(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchRentalAllocationPosition(rentalId!),
    enabled: Boolean(rentalId),
  })
}

export function useRentalContracts(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.contracts(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchRentalContracts(rentalId!),
    enabled: Boolean(rentalId),
  })
}

export function useConditionPhotos(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.photos(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchConditionPhotos(rentalId!),
    enabled: Boolean(rentalId),
  })
}

export function useRentalUsage(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.usage(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchRentalUsage(rentalId!),
    enabled: Boolean(rentalId),
    retry: false,
  })
}

/** Signed URLs for a rental's condition photographs, keyed by photo id. */
export function useConditionPhotoUrls(photos: readonly RentalConditionPhoto[]) {
  const organization = useOrganization()
  const paths = useMemo(() => photos.map((photo) => photo.storage_path), [photos])

  const query = useQuery({
    queryKey: rentalKeys.photoUrls(organization.id, paths),
    queryFn: () => signRentalUrls(paths),
    enabled: paths.length > 0,
    // Comfortably inside the signature's lifetime so a rendered URL never lapses.
    staleTime: 45 * 60_000,
  })

  return useMemo(() => {
    const byPhoto = new Map<string, string>()
    if (query.data) {
      for (const photo of photos) {
        const url = query.data.get(photo.storage_path)
        if (url) byPhoto.set(photo.id, url)
      }
    }
    return byPhoto
  }, [photos, query.data])
}

/**
 * Which vehicles are free for a period.
 *
 * Only asked once both ends of the period are known; an availability answer for
 * half a period would be meaningless.
 */
export function useAvailableVehicles(
  from: string | null,
  to: string | null,
  excludeRentalId?: string,
) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.availability(
      organization.id,
      from ?? '',
      to ?? '',
      excludeRentalId ?? null,
    ),
    queryFn: () => fetchAvailableVehicleIds(organization.id, from!, to!, excludeRentalId),
    enabled: Boolean(from && to && from < to),
    staleTime: 10_000,
  })
}

export function usePeriodConflicts(
  vehicleId: string | null,
  from: string | null,
  to: string | null,
  excludeRentalId?: string,
) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.conflicts(organization.id, vehicleId ?? '', from ?? '', to ?? ''),
    queryFn: () => fetchPeriodConflicts(vehicleId!, from!, to!, excludeRentalId),
    enabled: Boolean(vehicleId && from && to && from < to),
  })
}

export function useDriverAvailability(
  customerIds: readonly string[],
  from: string | null,
  to: string | null,
  excludeRentalId?: string,
) {
  const organization = useOrganization()
  const ids = useMemo(() => [...new Set(customerIds)].sort(), [customerIds])

  return useQuery({
    queryKey: [
      'organization',
      organization.id,
      'rentals',
      'driver-availability',
      ids,
      from ?? '',
      to ?? '',
      excludeRentalId ?? null,
    ],
    queryFn: () => fetchDriverAvailability(organization.id, ids, from!, to!, excludeRentalId),
    enabled: ids.length > 0 && Boolean(from && to && from < to),
    staleTime: 5_000,
    retry: false,
  })
}

// -----------------------------------------------------------------------------
// Writing
// -----------------------------------------------------------------------------

export function useCreateRental() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    // The agency and the currency are the database's to derive, from the
    // vehicle the booking is for. A caller that stated them could state them
    // wrongly, and a contract quoting a currency its vehicle is not priced in
    // is a different quantity of money.
    mutationFn: (input: CreateRentalInput) => createRental(input),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useUpdateRental(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: Omit<UpdateRentalInput, 'rentalId'>) =>
      updateRental({ ...input, rentalId }),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useDeleteRental() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (rentalId: string) => deleteRental(rentalId),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

/**
 * The lifecycle steps.
 *
 * None of these is applied optimistically. Every one of them can be refused by
 * the database for a reason the screen cannot know — a vehicle taken in the
 * meantime, an odometer that would go backwards — and showing a rental as
 * confirmed before the server agrees would be showing a booking that does not
 * exist.
 */
export function useConfirmRental(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: () => confirmRental(rentalId),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useCheckOutRental(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: Omit<HandoverInput, 'rentalId'>) => checkOutRental({ ...input, rentalId }),
    /*
     * A FAILED HAND-OVER CHANGES THE RENTAL TOO, AND THAT IS WHY THIS
     * INVALIDATES ON ERROR AS WELL.
     *
     * Checking out is not one write. Accepting protection posts a real charge
     * line first, and the hand-over itself can still be refused after it --
     * by the odometer check, by the deposit guard, by an amendment quote that
     * no longer matches. The charge is committed; the rental stays reserved.
     *
     * Invalidating only on success left the screen believing no protection had
     * been sold, so the next attempt tried to sell it again and was refused
     * with "This rental already has protection", which names nothing the desk
     * did. Re-reading after a refusal is what lets the retry see the line that
     * actually exists and skip past it.
     */
    onSettled: () => invalidateRentals(client, organization.id),
  })
}

export function useEarlyHandoverPreview(input: {
  rentalId: string
  at: string | null
  reprice: boolean
  baseDailyRateMinor: number | null
  odometer: number | null
  fuelPercent: number | null
  notes: string | null
  issueAgreement: boolean
  enabled: boolean
}) {
  return useQuery<EarlyHandoverPreview>({
    queryKey: [
      'early-handover-preview',
      input.rentalId,
      input.at,
      input.reprice,
      input.baseDailyRateMinor,
      input.odometer,
      input.fuelPercent,
      input.notes,
      input.issueAgreement,
    ],
    queryFn: () =>
      fetchEarlyHandoverPreview({
        rentalId: input.rentalId,
        at: input.at!,
        reprice: input.reprice,
        baseDailyRateMinor: input.baseDailyRateMinor,
        odometer: input.odometer!,
        fuelPercent: input.fuelPercent,
        notes: input.notes,
        issueAgreement: input.issueAgreement,
      }),
    enabled: input.enabled && Boolean(input.at) && input.odometer !== null && input.odometer >= 0,
    staleTime: 0,
    retry: false,
  })
}

export function useCheckInRental(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: Omit<HandoverInput, 'rentalId'>) => checkInRental({ ...input, rentalId }),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useCompleteRental(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: () => completeRental(rentalId),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useRentalAssignmentHistory(rentalId: string) {
  const workspace = useWorkspace()
  const organizationId = workspace.organization?.id ?? null
  const access = useAssignmentFeatureEligibility()
  return useQuery({
    queryKey: rentalKeys.assignmentHistory(organizationId ?? 'none', rentalId),
    queryFn: () => fetchRentalAssignmentHistory(organizationId!, rentalId),
    enabled: Boolean(organizationId && rentalId && access.canViewHistory),
  })
}

export function useSwapActiveVehicle(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()
  const access = useAssignmentFeatureEligibility()
  return useMutation({
    mutationFn: (
      input: Omit<Parameters<typeof swapActiveVehicle>[0], 'rentalId' | 'organizationId'>,
    ) => {
      if (!access.canSwap) {
        throw new AppError(
          'permission',
          'Active vehicle swaps are not enabled for this organization.',
        )
      }
      return swapActiveVehicle({ ...input, rentalId, organizationId: organization.id })
    },
    onSuccess: async () => {
      await Promise.all([
        invalidateRentals(client, organization.id),
        client.invalidateQueries({
          queryKey: rentalKeys.assignmentHistory(organization.id, rentalId),
        }),
      ])
    },
  })
}

export function useCancelRental(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: CancelRentalInput) => cancelRental(rentalId, input),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

/**
 * Writes on the booking and on the customer's account at once, so the whole
 * organization prefix is invalidated rather than the rentals subtree: the
 * customer's money section is reading the other half of this.
 */
export interface MoveToAccountVariables {
  readonly amountMinor: number
  readonly idempotencyKey: string
}

export function useMoveToAccount(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    // The key travels in the variables so a react-query retry reuses it;
    // minting one inside would be new each attempt, which is the same as none.
    mutationFn: ({ amountMinor, idempotencyKey }: MoveToAccountVariables) =>
      moveRentalMoneyToAccount(rentalId, amountMinor, idempotencyKey),
    onSuccess: () => client.invalidateQueries({ queryKey: ['organization', organization.id] }),
  })
}

export function useSetCancellationFee(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: { feeMinor: number; taxIds: readonly string[] }) =>
      setCancellationFee(rentalId, input.feeMinor, input.taxIds),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

/**
 * Recording a no-show.
 *
 * Invalidates everything under the organization rather than only the rentals:
 * the booking closes, the vehicle is released onto the calendar, and the
 * customer's account position changes with whatever the agency kept.
 */
export function useRecordNoShow(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: { feeMinor: number; reason: string | null; taxIds: readonly string[] }) =>
      recordNoShow(rentalId, input.feeMinor, input.reason, input.taxIds),
    onSuccess: () => client.invalidateQueries({ queryKey: ['organization', organization.id] }),
  })
}

/**
 * Putting a finalised return reading right.
 *
 * The key is minted by the caller per attempt-set, for the reason every money
 * path in this product does it: a lost response is indistinguishable from a
 * failure, and the obvious reaction to a failure is to press the button
 * again.
 */
export function useCorrectReturnOdometer(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: { returnOdometer: number; reason: string; idempotencyKey: string }) =>
      correctReturnOdometer({ ...input, rentalId }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['organization', organization.id] }),
  })
}

export function useExtendRental(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: Omit<ExtendRentalInput, 'rentalId'>) =>
      extendRental({ ...input, rentalId }),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useRentalExtensionPreview(input: {
  rentalId: string
  newEndsAt: string | null
  chargeMinor: number | null
  description: string
  enabled: boolean
}) {
  return useQuery({
    queryKey: [
      'rental-extension-preview',
      input.rentalId,
      input.newEndsAt,
      input.chargeMinor,
      input.description,
    ],
    queryFn: () =>
      fetchRentalExtensionPreview({
        rentalId: input.rentalId,
        newEndsAt: input.newEndsAt!,
        chargeMinor: input.chargeMinor!,
        description: input.description,
      }),
    enabled:
      input.enabled &&
      Boolean(input.newEndsAt) &&
      input.chargeMinor !== null &&
      input.chargeMinor >= 0,
    staleTime: 0,
    retry: false,
  })
}

export function useSubstituteVehicle(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (vehicleId: string) => substituteVehicle(rentalId, vehicleId),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

/**
 * Rewrites the base charge from the booking's current rate and day count.
 *
 * Invalidates the whole rentals subtree because repricing moves the lines, the
 * totals and the figures every list shows.
 */
export function useRepriceRental(rentalId: string | undefined) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: () => {
      // The page builds this hook before the route parameter is read; the
      // button that calls it never renders without a rental.
      if (rentalId === undefined) throw new AppError('notFound', 'That rental could not be found.')
      return repriceRental(rentalId)
    },
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useAddCharge(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: Omit<AddChargeInput, 'organizationId' | 'rentalId'>) =>
      addCharge({ ...input, organizationId: organization.id, rentalId }),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useAddOptionalProduct(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { product: OptionalProductRow; quantity: number; requestId: string }) =>
      addOptionalProduct({ ...input, rentalId }),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useRemoveCharge() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (lineItemId: string) => removeCharge(lineItemId),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useReverseCharge() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: ({ lineItemId, reason }: { lineItemId: string; reason: string }) =>
      reverseCharge(lineItemId, reason),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useRecordPayment(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: Omit<RecordPaymentInput, 'rentalId'>) =>
      recordPayment({ ...input, rentalId }),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useVoidPayment() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string | null }) =>
      voidPayment(paymentId, reason),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useIssueContract(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (reason: string | null) => issueContract(rentalId, reason),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useSignContract() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: SignContractInput) => signContract(input),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useUploadConditionPhoto(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: { file: File; phase: 'pickup' | 'return'; caption: string | null }) =>
      uploadConditionPhoto({ ...input, organizationId: organization.id, rentalId }),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: rentalKeys.photos(organization.id, rentalId) }),
  })
}

export function useDeleteConditionPhoto(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (photo: RentalConditionPhoto) => deleteConditionPhoto(photo),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: rentalKeys.photos(organization.id, rentalId) }),
  })
}

/**
 * The authoritative deposit figures for one rental.
 *
 * Read from the database, never recomputed here: collected, applied, refunded,
 * held, outstanding, pending release and available are all derived from the
 * payment rows by app.rental_deposit_position.
 */
export function useDepositPosition(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.depositPosition(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchDepositPosition(rentalId!),
    enabled: Boolean(rentalId),
  })
}

/** Release authorizations, open and closed, newest first. */
export function useDepositReleases(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.depositReleases(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchDepositReleases(rentalId!),
    enabled: Boolean(rentalId),
  })
}

/**
 * W2-F01. How the frozen deposit requirement got where it is. Separate from the
 * position query on purpose: one answers what is required, the other what has
 * moved, and the screen has to be able to say either without the other.
 */
export function useDepositRequirementHistory(rentalId: string | undefined) {
  const organization = useOrganization()

  return useQuery({
    queryKey: rentalKeys.depositRequirementHistory(organization.id, rentalId ?? 'none'),
    queryFn: () => fetchDepositRequirementHistory(rentalId!),
    enabled: Boolean(rentalId),
  })
}

/**
 * The deposit mutations.
 *
 * Each one invalidates the rental queries, so the position, the releases and
 * the payment history all re-read from the database rather than being adjusted
 * in the browser. The database is the only place these figures are computed.
 */
export function useApplyDeposit(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      amountMinor: number
      lineItemId: string
      reason?: string
      idempotencyKey?: string
    }) => applyDeposit({ ...input, rentalId }),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useAdjustDepositRequirement(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: { requiredMinor: number; reason: string; waive: boolean }) =>
      adjustDepositRequirement({ ...input, rentalId }),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useReverseDepositApplication(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()
  void rentalId

  return useMutation({
    mutationFn: ({ transferId, reason }: { transferId: string; reason?: string }) =>
      reverseDepositApplication(transferId, reason),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useAuthorizeDepositRelease(rentalId: string) {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: { amountMinor: number; reason?: string }) =>
      authorizeDepositRelease({ ...input, rentalId }),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useCancelDepositRelease() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: ({ releaseId, reason }: { releaseId: string; reason?: string }) =>
      cancelDepositRelease(releaseId, reason),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}

export function useSettleDepositRelease() {
  const organization = useOrganization()
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: Parameters<typeof settleDepositRelease>[0]) => settleDepositRelease(input),
    onSuccess: () => invalidateRentals(client, organization.id),
  })
}
